import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { get, run, all } from '../db.js';
import { COOKIE, issueToken, publicUser, requireAuth, loginGuard, loginFailed, loginOk } from '../auth.js';
import { bad } from '../util.js';

const r = Router();

r.post('/login', (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!username || !password) throw bad('Vui lòng nhập tên đăng nhập và mật khẩu');

  const key = `${username.toLowerCase()}|${req.ip}`;
  if (!loginGuard(key)) {
    return res.status(429).json({ error: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 5 phút.' });
  }
  const user = get('SELECT * FROM users WHERE username = ?', username);
  if (!user || !user.active || !bcrypt.compareSync(password, user.password_hash)) {
    loginFailed(key);
    return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng' });
  }
  loginOk(key);
  issueToken(res, user);
  res.json({ user: publicUser(user) });
});

r.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

r.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

r.post('/change-password', requireAuth, (req, res) => {
  const { current, next } = req.body ?? {};
  if (!bcrypt.compareSync(String(current ?? ''), req.user.password_hash)) throw bad('Mật khẩu hiện tại không đúng');
  if (String(next ?? '').length < 8) throw bad('Mật khẩu mới cần ít nhất 8 ký tự');
  run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(next), 10), req.user.id);
  res.json({ ok: true });
});

/** Departments known to the system (from employees and manager accounts). */
r.get('/departments', requireAuth, (_req, res) => {
  const rows = all(`SELECT department AS d FROM employees UNION SELECT department FROM users WHERE department IS NOT NULL ORDER BY 1`);
  res.json(rows.map((x) => x.d).filter(Boolean));
});

export default r;
