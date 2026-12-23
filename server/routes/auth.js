import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { get, run, all } from '../db.js';
import { COOKIE, issueToken, publicUser, requireAuth, loginGuard, loginFailed, loginOk } from '../auth.js';
import { bad } from '../util.js';
import { logAudit } from '../audit.js';
import { DEMO_ACCOUNTS } from '../seed.js';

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
    logAudit({ username, action: 'Đăng nhập thất bại', entity: 'auth', ip: req.ip });
    return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng' });
  }
  loginOk(key);
  run("UPDATE users SET last_login_at = datetime('now','localtime') WHERE id = ?", user.id);
  logAudit({ user, action: 'Đăng nhập', entity: 'auth', ip: req.ip });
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
  if (String(next) === String(current)) throw bad('Mật khẩu mới phải khác mật khẩu hiện tại');
  run('UPDATE users SET password_hash = ?, must_change = 0 WHERE id = ?', bcrypt.hashSync(String(next), 10), req.user.id);
  const fresh = get('SELECT * FROM users WHERE id = ?', req.user.id);
  issueToken(res, fresh); // mật khẩu đổi thì phiên cũ hết hiệu lực; cấp phiên mới cho chính người này
  demoCache = null;
  logAudit({ user: req.user, action: 'Đổi mật khẩu', entity: 'auth', ip: req.ip });
  res.json({ ok: true, user: publicUser(fresh) });
});

/**
 * Tài khoản chạy thử cho trang đăng nhập. Chỉ hiện khi đặt DEMO_ACCOUNTS=1, và chỉ những tài khoản
 * còn đang dùng mật khẩu mẫu (đổi mật khẩu rồi thì tự biến mất khỏi danh sách).
 */
let demoCache = null;
r.get('/demo', (_req, res) => {
  if (!['1', 'true'].includes(String(process.env.DEMO_ACCOUNTS ?? '').toLowerCase())) return res.json([]);
  if (!demoCache || Date.now() - demoCache.at > 30_000) {
    const list = DEMO_ACCOUNTS.filter((a) => {
      const u = get('SELECT password_hash, active FROM users WHERE username = ?', a.username);
      return u?.active && bcrypt.compareSync(a.password, u.password_hash);
    }).map((a) => ({ username: a.username, password: a.password, label: a.role === 'manager' ? `TP ${a.department}` : a.role === 'admin' ? 'Quản trị HR' : 'Nhân sự' }));
    demoCache = { at: Date.now(), list };
  }
  res.json(demoCache.list);
});

/** Departments known to the system (from employees and manager accounts). */
r.get('/departments', requireAuth, (_req, res) => {
  const rows = all(`SELECT department AS d FROM employees UNION SELECT department FROM users WHERE department IS NOT NULL ORDER BY 1`);
  res.json(rows.map((x) => x.d).filter(Boolean));
});

export default r;
