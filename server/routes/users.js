// Account management: admin only (mounted behind requireModule('accounts')).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { all, get, run } from '../db.js';
import { bad, conflict, notFound, str, required } from '../util.js';
import { listAudit } from '../audit.js';
import { backupNow, listBackups, BACKUP_DIR, BACKUP_NAME } from '../backup.js';
import path from 'node:path';

const r = Router();
const ROLES = ['admin', 'hr', 'manager'];

const view = (u) => ({
  id: u.id, username: u.username, fullName: u.full_name, email: u.email,
  role: u.role, department: u.department, active: !!u.active, createdAt: u.created_at,
  mustChange: !!u.must_change, lastLoginAt: u.last_login_at,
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
    'INSERT INTO users(username, password_hash, full_name, email, role, department, must_change) VALUES (?,?,?,?,?,?,1)',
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
    // Mật khẩu do admin cấp lại: người dùng phải đổi ngay ở lần đăng nhập tới (trừ khi admin tự đổi cho mình).
    run('UPDATE users SET password_hash = ?, must_change = ? WHERE id = ?', bcrypt.hashSync(String(b.password), 10), self ? 0 : 1, u.id);
  }
  res.json(view(get('SELECT * FROM users WHERE id = ?', u.id)));
});

/** Nhật ký thao tác (admin). */
r.get('/audit', (req, res) => {
  res.json(listAudit({ q: String(req.query.q ?? '').trim(), limit: req.query.limit }));
});

/** Sao lưu CSDL. */
r.get('/backups', (_req, res) => res.json(listBackups()));
r.post('/backups', (_req, res) => res.status(201).json(backupNow('manual')));
r.get('/backups/:name', (req, res) => {
  if (!BACKUP_NAME.test(req.params.name)) throw notFound('Không tìm thấy bản sao lưu');
  res.download(path.join(BACKUP_DIR, req.params.name), (err) => { if (err && !res.headersSent) res.status(404).json({ error: 'Không tìm thấy bản sao lưu' }); });
});

/** Simulated mailbox, newest first. */
r.get('/outbox', (_req, res) => {
  res.json(all('SELECT * FROM outbox ORDER BY id DESC LIMIT 100'));
});

export default r;
