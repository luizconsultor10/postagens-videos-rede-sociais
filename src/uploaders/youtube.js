const fs = require('fs');
const { google } = require('googleapis');
const { getConfig } = require('../config');

function isConfigured() {
  const cfg = getConfig();
  return Boolean(
    cfg.youtubeClientId &&
    cfg.youtubeClientSecret &&
    cfg.youtubeRefreshToken
  );
}

async function uploadToYouTube(post) {
  if (!isConfigured()) {
    throw new Error('Credenciais do YouTube não configuradas');
  }

  const cfg = getConfig();
  const oauth2Client = new google.auth.OAuth2(
    cfg.youtubeClientId,
    cfg.youtubeClientSecret,
    cfg.youtubeRedirectUri || 'http://localhost:3000/auth/youtube/callback'
  );

  oauth2Client.setCredentials({
    refresh_token: cfg.youtubeRefreshToken,
  });

  const youtube = google.youtube({ version: 'v3', auth: oauth2Client });

  const tags = Array.isArray(post.tags)
    ? post.tags
    : String(post.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: post.title,
        description: post.description || '',
        tags,
        categoryId: '22', // People & Blogs
      },
      status: {
        privacyStatus: post.privacy || 'public',
      },
    },
    media: {
      body: fs.createReadStream(post.videoPath),
    },
  });

  const videoId = res.data.id;

  // Upload thumbnail se fornecida
  if (post.thumbnailPath && fs.existsSync(post.thumbnailPath)) {
    await youtube.thumbnails.set({
      videoId,
      media: {
        body: fs.createReadStream(post.thumbnailPath),
      },
    });
  }

  return {
    platform: 'youtube',
    id: videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

module.exports = {
  isConfigured,
  uploadToYouTube,
};
