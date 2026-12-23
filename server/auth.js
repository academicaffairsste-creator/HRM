import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { DATA_DIR, get } from './db.js';

export const COOKIE = 'hrm_token';
const TTL_HOURS = 12;

// JWT_SECRET from env; otherwise a random secret persisted next to the database.
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.jwt-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}
const SECRET = loadSecret();

/**
 * Role → modules. This is the single source of truth for access;
 * the client gets it from /api/auth/me and never decides on its own.
 * manager (trưởng phòng) may only use recruitment.
 */
export const MODULES = {
  admin: ['dashboard', 'attendance', 'recruitment', 'payroll', 'training', 'profiles', 'requests', 'reports', 'accounts'],
  hr: ['dashboard', 'attendance', 'recruitment', 'payroll', 'training', 'profiles', 'requests', 'reports'],
  manager: ['recruitment', 'requests'],   // tuyển dụng + duyệt đơn, đều chỉ trong phòng của mình
  employee: ['me'],   // nhân viên: chỉ xem dữ liệu của chính mình
};

export function publicUser(u) {
  return {
    id: u.id, username: u.username, fullName: u.full_name, email: u.email,
    role: u.role, department: u.department, employeeId: u.employee_id ?? null, modules: MODULES[u.role] ?? [], mustChangePassword: !!u.must_change,
  };
}

/** Phần dấu vân tay của mật khẩu: đổi/cấp lại mật khẩu thì mọi phiên đăng nhập cũ hết hiệu lực. */
const tokenVersion = (user) => crypto.createHash('sha256').update(user.password_hash).digest('hex').slice(0, 12);

export function issueToken(res, user) {
  const token = jwt.sign({ sub: user.id, v: tokenVersion(user) }, SECRET, { expiresIn: `${TTL_HOURS}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    maxAge: TTL_HOURS * 3600 * 1000,
  });
}

export function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Chưa đăng nhập' });
  try {
    const { sub, v } = jwt.verify(token, SECRET);
    const user = get('SELECT * FROM users WHERE id = ? AND active = 1', sub);
    if (!user) return res.status(401).json({ error: 'Tài khoản không còn hiệu lực' });
    if (v !== tokenVersion(user)) return res.status(401).json({ error: 'Mật khẩu đã thay đổi, vui lòng đăng nhập lại' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn' });
  }
}

/** Allow the request only if the user's role grants the module. */
export const requireModule = (module) => (req, res, next) => {
  if (!(MODULES[req.user.role] ?? []).includes(module)) {
    return res.status(403).json({ error: 'Bạn không có quyền truy cập mục này' });
  }
  next();
};

export const isHR = (user) => user.role === 'admin' || user.role === 'hr';

// Basic brute-force protection: 5 failed logins per username+IP → 5 minute lock.
const failures = new Map();
export function loginGuard(key) {
  const f = failures.get(key);
  if (f && f.count >= 5 && Date.now() - f.at < 5 * 60 * 1000) return false;
  return true;
}
export function loginFailed(key) {
  const f = failures.get(key);
  const fresh = !f || Date.now() - f.at > 5 * 60 * 1000;
  failures.set(key, { count: fresh ? 1 : f.count + 1, at: Date.now() });
}
export function loginOk(key) { failures.delete(key); }
