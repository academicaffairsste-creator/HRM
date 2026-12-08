// Account management: admin only (mounted behind requireModule('accounts')).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { all, get, run } from '../db.js';
import { bad, conflict, notFound, str, required } from '../util.js';

const r = Router();
const ROLES = ['admin', 'hr', 'manager'];

const view = (u) => ({
  id: u.id, username: u.username, fullName: u.full_name, email: u.email,
  role: u.role, department: u.department, active: !!u.active, createdAt: u.created_at,
});

r.get('/', (_req, res) => {
  res.json(all('SELECT * FROM users ORDER BY active DESC, role, full_name').map(view));
});

r.post('/', (req, res) => {
  const b = req.body ?? {};
  required(b, { username: 'tên đăng nhập', fullName: 'họ tên', password: 'mật khẩu' });
  if (!ROLES.includes(b.role)) throw bad('Vai trò không hợp lệ');
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(b.username)) throw bad('Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch (3–40 ký tự)');
  if (String(b.password).length < 8) throw bad('Mật khẩu cần ít nhất 8 ký tự');
  if (b.role === 'manager' && !str(b.department)) throw bad('Trưởng phòng cần có phòng ban');
  if (get('SELECT 1 FROM users WHERE username = ?', b.username)) throw conflict('Tên đăng nhập đã tồn tại');
  const { lastInsertRowid } = run(
    'INSERT INTO users(username, password_hash, full_name, email, role, department) VALUES (?,?,?,?,?,?)',
    b.username, bcrypt.hashSync(String(b.password), 10), str(b.fullName), str(b.email), b.role, str(b.department),
  );
  res.status(201).json(view(get('SELECT * FROM users WHERE id = ?', lastInsertRowid)));
});

r.patch('/:id', (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', Number(req.params.id));
  if (!u) throw notFound('Không tìm thấy tài khoản');
  const b = req.body ?? {};
  const self = u.id === req.user.id;
  if (self && (b.active === false || (b.role && b.role !== 'admin'))) {
    throw bad('Không thể tự khóa hoặc tự hạ quyền tài khoản đang dùng');
  }
  const role = b.role ?? u.role;
  if (!ROLES.includes(role)) throw bad('Vai trò không hợp lệ');
  const department = b.department !== undefined ? str(b.department) : u.department;
  if (role === 'manager' && !department) throw bad('Trưởng phòng cần có phòng ban');
  run('UPDATE users SET full_name = ?, email = ?, role = ?, department = ?, active = ? WHERE id = ?',
    str(b.fullName) ?? u.full_name, b.email !== undefined ? str(b.email) : u.email, role, department,
    b.active === undefined ? u.active : (b.active ? 1 : 0), u.id);
  if (b.password) {
    if (String(b.password).length < 8) throw bad('Mật khẩu cần ít nhất 8 ký tự');
    run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(b.password), 10), u.id);
  }
  res.json(view(get('SELECT * FROM users WHERE id = ?', u.id)));
});

/** Simulated mailbox, newest first. */
r.get('/outbox', (_req, res) => {
  res.json(all('SELECT * FROM outbox ORDER BY id DESC LIMIT 100'));
});

export default r;
