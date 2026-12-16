const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'posts.json');

function ensureDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify([], null, 2), 'utf-8');
  }
}

function getAllPosts() {
  ensureDb();
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  return JSON.parse(raw);
}

function saveAllPosts(posts) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(posts, null, 2), 'utf-8');
}

function addPost(post) {
  const posts = getAllPosts();
  posts.unshift(post);
  saveAllPosts(posts);
  return post;
}

function updatePost(id, updates) {
  const posts = getAllPosts();
  const idx = posts.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  posts[idx] = { ...posts[idx], ...updates, updatedAt: new Date().toISOString() };
  saveAllPosts(posts);
  return posts[idx];
}

function deletePost(id) {
  const posts = getAllPosts();
  const filtered = posts.filter((p) => p.id !== id);
  saveAllPosts(filtered);
  return filtered.length !== posts.length;
}

module.exports = {
  getAllPosts,
  addPost,
  updatePost,
  deletePost,
};
