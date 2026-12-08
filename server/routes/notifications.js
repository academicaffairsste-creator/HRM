// In-app notifications for the signed-in user (every role).
import { Router } from 'express';
import { all, get, run } from '../db.js';

const r = Router();

r.get('/', (req, res) => {
  const items = all('SELECT id, title, body, link, read_at AS readAt, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id);
  const unread = get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n;
  res.json({ unread, items });
});

r.post('/read', (req, res) => {
  const id = req.body?.id;
  if (id) run("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ? AND read_at IS NULL", Number(id), req.user.id);
  else run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
});

export default r;
