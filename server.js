require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const db = require('./src/db');
const { getConfig, saveConfig } = require('./src/config');
const { publishPost, startScheduler } = require('./src/scheduler');
const youtube = require('./src/uploaders/youtube');
const instagram = require('./src/uploaders/instagram');
const tiktok = require('./src/uploaders/tiktok');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB
});

// Status das configurações
app.get('/api/status', (req, res) => {
  res.json({
    dryRun: getConfig().dryRun !== false,
    platforms: {
      youtube: youtube.isConfigured(),
      instagram: instagram.isConfigured(),
      tiktok: tiktok.isConfigured(),
    },
  });
});

// Obter e salvar configurações de API
app.get('/api/config', (req, res) => {
  res.json(getConfig());
});

app.post('/api/config', (req, res) => {
  const updated = saveConfig(req.body || {});
  res.json(updated);
});

// Listar todas as postagens
app.get('/api/posts', (req, res) => {
  res.json(db.getAllPosts());
});

// Criar nova postagem (imediata ou agendada)
app.post(
  '/api/posts',
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const videoFile = req.files?.video?.[0];
      if (!videoFile) {
        return res.status(400).json({ error: 'O arquivo de vídeo é obrigatório.' });
      }

      const thumbnailFile = req.files?.thumbnail?.[0];
      const { title, description, tags, platforms, scheduledAt, publishNow, privacy } = req.body;

      if (!title) {
        return res.status(400).json({ error: 'O título é obrigatório.' });
      }

      const parsedPlatforms = typeof platforms === 'string' ? JSON.parse(platforms) : platforms;
      if (!Array.isArray(parsedPlatforms) || parsedPlatforms.length === 0) {
        return res.status(400).json({ error: 'Selecione pelo menos uma rede social.' });
      }

      const isImmediate = publishNow === 'true' || !scheduledAt;

      const post = {
        id: uuidv4(),
        title,
        description: description || '',
        tags: String(tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        platforms: parsedPlatforms,
        privacy: privacy || 'public',
        videoPath: videoFile.path,
        videoUrl: `/uploads/${path.basename(videoFile.path)}`,
        thumbnailPath: thumbnailFile ? thumbnailFile.path : null,
        thumbnailUrl: thumbnailFile ? `/uploads/${path.basename(thumbnailFile.path)}` : null,
        status: isImmediate ? 'publishing' : 'scheduled',
        scheduledAt: isImmediate ? null : new Date(scheduledAt).toISOString(),
        createdAt: new Date().toISOString(),
        results: null,
      };

      db.addPost(post);

      if (isImmediate) {
        const updated = await publishPost(post);
        return res.json(updated);
      }

      res.json(post);
    } catch (err) {
      console.error('Erro ao criar postagem:', err);
      res.status(500).json({ error: err.message });
    }
  }
);

// Publicar manualmente um post agendado/com falha
app.post('/api/posts/:id/publish', async (req, res) => {
  const posts = db.getAllPosts();
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Postagem não encontrada.' });

  const updated = await publishPost(post);
  res.json(updated);
});

// Excluir postagem
app.delete('/api/posts/:id', (req, res) => {
  const deleted = db.deletePost(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Postagem não encontrada.' });
  res.json({ success: true });
});

// Páginas de Termos de Uso e Política de Privacidade
app.get('/terms', (req, res) => {
  res.send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Termos de Uso</title></head><body style="font-family:sans-serif;max-width:700px;margin:40px auto;line-height:1.6;">
    <h1>Termos de Uso - Sistema de Postagens</h1>
    <p>Este aplicativo permite que criadores de conteúdo agendem e publiquem seus próprios vídeos no YouTube, Instagram e TikTok.</p>
    <p>O usuário é totalmente responsável pelo conteúdo publicado e pelo cumprimento das diretrizes de cada plataforma.</p>
  </body></html>`);
});

app.get('/privacy', (req, res) => {
  res.send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Política de Privacidade</title></head><body style="font-family:sans-serif;max-width:700px;margin:40px auto;line-height:1.6;">
    <h1>Política de Privacidade - Sistema de Postagens</h1>
    <p>Este aplicativo armazena localmente apenas os tokens de autenticação e os arquivos de vídeo necessários para realizar as postagens solicitadas pelo usuário.</p>
    <p>Nenhum dado pessoal ou vídeo é compartilhado com terceiros além das APIs oficiais escolhidas pelo usuário.</p>
  </body></html>`);
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  startScheduler();
});
