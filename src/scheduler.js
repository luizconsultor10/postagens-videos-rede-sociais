const cron = require('node-cron');
const db = require('./db');
const { getConfig } = require('./config');
const youtube = require('./uploaders/youtube');
const instagram = require('./uploaders/instagram');
const tiktok = require('./uploaders/tiktok');

async function publishPost(post) {
  const isDryRun = getConfig().dryRun !== false;
  db.updatePost(post.id, { status: 'publishing' });

  const results = {};
  let hasError = false;

  for (const platform of post.platforms) {
    try {
      if (isDryRun) {
        // Simula o envio quando DRY_RUN=true
        await new Promise((r) => setTimeout(r, 800));
        results[platform] = {
          success: true,
          simulated: true,
          message: `Simulação: vídeo "${post.title}" publicado no ${platform}`,
        };
      } else {
        let res;
        if (platform === 'youtube') {
          res = await youtube.uploadToYouTube(post);
        } else if (platform === 'instagram') {
          res = await instagram.uploadToInstagram(post);
        } else if (platform === 'tiktok') {
          res = await tiktok.uploadToTikTok(post);
        } else {
          throw new Error(`Plataforma desconhecida: ${platform}`);
        }
        results[platform] = { success: true, ...res };
      }
    } catch (err) {
      hasError = true;
      results[platform] = {
        success: false,
        error: err.response?.data?.error?.message || err.message,
      };
    }
  }

  const finalStatus = hasError ? 'partial_or_failed' : 'published';
  return db.updatePost(post.id, {
    status: finalStatus,
    results,
    publishedAt: new Date().toISOString(),
  });
}

function startScheduler() {
  // Verifica a cada minuto se há postagens agendadas prontas para envio
  cron.schedule('* * * * *', async () => {
    const now = new Date();
    const posts = db.getAllPosts();
    const duePosts = posts.filter(
      (p) => p.status === 'scheduled' && p.scheduledAt && new Date(p.scheduledAt) <= now
    );

    for (const post of duePosts) {
      console.log(`[Agendador] Publicando post "${post.title}" (${post.id})...`);
      try {
        await publishPost(post);
      } catch (err) {
        console.error(`[Agendador] Erro ao publicar ${post.id}:`, err);
      }
    }
  });

  console.log('[Agendador] Iniciado (verificando a cada 1 minuto).');
}

module.exports = {
  publishPost,
  startScheduler,
};
