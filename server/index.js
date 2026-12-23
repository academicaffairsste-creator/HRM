import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get } from './db.js';
import { requireAuth, requireModule } from './auth.js';
import { seedIfEmpty } from './seed.js';
import { mailConfigured } from './mail.js';
import notificationRoutes from './routes/notifications.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import dashboardRoutes from './routes/dashboard.js';
import attendanceRoutes from './routes/attendance.js';
import recruitmentRoutes from './routes/recruitment.js';
import payrollRoutes from './routes/payroll.js';
import trainingRoutes, { runTrainingReminders } from './routes/training.js';
import employeeRoutes from './routes/employees.js';
import reportRoutes from './routes/reports.js';
import meRoutes from './routes/me.js';
import requestRoutes from './routes/requests.js';
import { auditMutations, pruneAudit } from './audit.js';
import { startAutoBackup } from './backup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 3001);

seedIfEmpty();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback'); // đặt TRUST_PROXY=1 khi đứng sau reverse proxy (Caddy, Nginx…)
app.use(express.json({ limit: '25mb' }));   // attendance logs arrive as JSON rows
app.use(cookieParser());
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false') res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});

const api = express.Router();
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }); // dữ liệu nhân sự không được lưu cache
api.use('/auth', authRoutes);
api.use(requireAuth);
// Tài khoản bị buộc đổi mật khẩu chỉ được gọi /auth/* cho tới khi đổi xong.
api.use((req, res, next) => (req.user.must_change ? res.status(403).json({ error: 'Vui lòng đổi mật khẩu trước khi tiếp tục', code: 'must_change' }) : next()));
api.use(auditMutations);
api.use('/notifications', notificationRoutes); // every role
// Every module is gated by role on the server; see MODULES in auth.js.
api.use('/users', requireModule('accounts'), userRoutes);
api.use('/dashboard', requireModule('dashboard'), dashboardRoutes);
api.use('/attendance', requireModule('attendance'), attendanceRoutes);
api.use('/recruitment', requireModule('recruitment'), recruitmentRoutes);
api.use('/payroll', requireModule('payroll'), payrollRoutes);
api.use('/training', requireModule('training'), trainingRoutes);
api.use('/employees', requireModule('profiles'), employeeRoutes);
api.use('/reports', requireModule('reports'), reportRoutes);
api.use('/requests', requireModule('requests'), requestRoutes);
api.use('/me', requireModule('me'), meRoutes);
api.get('/health', (_req, res) => res.json({ ok: true, users: get('SELECT COUNT(*) AS n FROM users').n }));
api.use((_req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));
app.use('/api', api);

// Production: serve the built client and fall back to index.html for client routes.
const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  const status = err.status ?? (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Lỗi máy chủ, vui lòng thử lại' : err.message });
});

runTrainingReminders();
pruneAudit();
startAutoBackup();
setInterval(runTrainingReminders, 60 * 60 * 1000).unref();

app.listen(PORT, () => {
  console.log(`HRM API đang chạy tại http://localhost:${PORT}`);
  console.log(mailConfigured ? 'Email: gửi qua SMTP ' + process.env.SMTP_HOST : 'Email: chưa cấu hình SMTP_HOST, thư chỉ được ghi vào Nhật ký email');
});
