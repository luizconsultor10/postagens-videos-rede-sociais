const axios = require('axios');
const path = require('path');
const { getConfig } = require('../config');

function isConfigured() {
  const cfg = getConfig();
  return Boolean(
    cfg.instagramAccessToken &&
    cfg.instagramAccountId &&
    cfg.publicBaseUrl
  );
}

async function uploadToInstagram(post) {
  if (!isConfigured()) {
    throw new Error('Credenciais do Instagram ou URL pública não configuradas');
  }

  const cfg = getConfig();
  const token = cfg.instagramAccessToken;
  const igUserId = cfg.instagramAccountId;
  const baseUrl = cfg.publicBaseUrl.replace(/\/$/, '');

  const videoFilename = path.basename(post.videoPath);
  const videoUrl = `${baseUrl}/uploads/${encodeURIComponent(videoFilename)}`;

  const tagsText = Array.isArray(post.tags) && post.tags.length > 0
    ? '\n\n' + post.tags.map((t) => (t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`)).join(' ')
    : '';

  const caption = `${post.title}\n\n${post.description || ''}${tagsText}`.trim();

  const containerParams = {
    media_type: 'REELS',
    video_url: videoUrl,
    caption,
    access_token: token,
  };

  if (post.thumbnailPath) {
    const thumbFilename = path.basename(post.thumbnailPath);
    containerParams.cover_url = `${baseUrl}/uploads/${encodeURIComponent(thumbFilename)}`;
  }

  // 1. Criar container de mídia
  const createRes = await axios.post(
    `https://graph.facebook.com/v21.0/${igUserId}/media`,
    null,
    { params: containerParams }
  );

  const creationId = createRes.data.id;

  // 2. Aguardar processamento do vídeo (polling simples)
  let status = 'IN_PROGRESS';
  let attempts = 0;
  while (status === 'IN_PROGRESS' && attempts < 30) {
    await new Promise((r) => setTimeout(r, 5000));
    const statusRes = await axios.get(`https://graph.facebook.com/v21.0/${creationId}`, {
      params: { fields: 'status_code', access_token: token },
    });
    status = statusRes.data.status_code;
    attempts++;
  }

  if (status !== 'FINISHED') {
    throw new Error(`Instagram falhou ao processar vídeo (status: ${status})`);
  }

  // 3. Publicar container
  const publishRes = await axios.post(
    `https://graph.facebook.com/v21.0/${igUserId}/media_publish`,
    null,
    {
      params: {
        creation_id: creationId,
        access_token: token,
      },
    }
  );

  return {
    platform: 'instagram',
    id: publishRes.data.id,
  };
}

module.exports = {
  isConfigured,
  uploadToInstagram,
};
