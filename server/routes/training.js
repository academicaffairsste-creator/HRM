// Kế hoạch đào tạo: programs on a 12-month timeline, participants, reminder emails.
import { Router } from 'express';
import { all, get, run, tx, setting, setSetting, sendMail } from '../db.js';
import { bad, notFound, num, str, required } from '../util.js';

const r = Router();
const COLORS = ['#4a5a45', '#b9886a', '#7a8a6c', '#9a6f55'];

const view = (x) => ({
  id: x.id, course: x.course, goal: x.goal, audience: x.audience, format: x.format, location: x.location,
  vendor: x.vendor, trainer: x.trainer, cost: x.cost, year: x.year, fromMonth: x.from_month, toMonth: x.to_month,
  color: x.color, participants: x.participants ?? 0,
});

const SELECT = `SELECT t.*, (SELECT COUNT(*) FROM training_participants p WHERE p.program_id = t.id) AS participants
                FROM training_programs t`;

function months(b, fallback = {}) {
  const from = Math.trunc(num(b.fromMonth, fallback.from_month ?? 1));
  const to = Math.trunc(num(b.toMonth, fallback.to_month ?? from));
  if (from < 1 || from > 12 || to < 1 || to > 12) throw bad('Tháng không hợp lệ');
  return [from, Math.max(from, to)];
}

r.get('/', (req, res) => {
  const year = Math.trunc(num(req.query.year, new Date().getFullYear()));
  res.json({ year, remind: setting('training.remind', true), programs: all(`${SELECT} WHERE t.year = ? ORDER BY t.from_month, t.id`, year).map(view) });
});

r.put('/settings', (req, res) => {
  setSetting('training.remind', !!req.body?.remind);
  res.json({ remind: !!req.body?.remind });
});

r.post('/', (req, res) => {
  const b = req.body ?? {};
  required(b, { course: 'tên chương trình' });
  const [from, to] = months(b);
  const year = Math.trunc(num(b.year, new Date().getFullYear()));
  const count = get('SELECT COUNT(*) AS n FROM training_programs WHERE year = ?', year).n;
  const id = tx(() => {
    const { lastInsertRowid } = run(
      `INSERT INTO training_programs(course, goal, audience, format, location, vendor, trainer, cost, year, from_month, to_month, color)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      str(b.course, 200), str(b.goal, 2000), str(b.audience, 500), str(b.format, 30) ?? 'Offline', str(b.location, 500),
      str(b.vendor, 200), str(b.trainer, 200), str(b.cost, 100), year, from, to, COLORS[count % COLORS.length]);
    if (Array.isArray(b.participants)) saveParticipants(lastInsertRowid, b.participants);
    return lastInsertRowid;
  });
  res.status(201).json(view(get(`${SELECT} WHERE t.id = ?`, id)));
});

r.patch('/:id', (req, res) => {
  const x = get('SELECT * FROM training_programs WHERE id = ?', Number(req.params.id));
  if (!x) throw notFound('Không tìm thấy chương trình');
  const b = req.body ?? {};
  const [from, to] = months(b, x);
  const keep = (k, col, max = 500) => (b[k] !== undefined ? str(b[k], max) : x[col]);
  run(`UPDATE training_programs SET course = ?, goal = ?, audience = ?, format = ?, location = ?, vendor = ?, trainer = ?,
       cost = ?, from_month = ?, to_month = ? WHERE id = ?`,
    keep('course', 'course', 200) ?? x.course, keep('goal', 'goal', 2000), keep('audience', 'audience'), keep('format', 'format', 30) ?? x.format,
    keep('location', 'location'), keep('vendor', 'vendor', 200), keep('trainer', 'trainer', 200), keep('cost', 'cost', 100), from, to, x.id);
  // Moving a program re-arms its reminder.
  if (from !== x.from_month) run('DELETE FROM settings WHERE key = ?', `training.reminded.${x.id}`);
  res.json(view(get(`${SELECT} WHERE t.id = ?`, x.id)));
});

r.delete('/:id', (req, res) => {
  run('DELETE FROM training_programs WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
});

r.get('/:id/participants', (req, res) => {
  res.json(all('SELECT * FROM training_participants WHERE program_id = ? ORDER BY full_name', Number(req.params.id)));
});

function saveParticipants(programId, rows) {
  const emp = new Map(all('SELECT code, full_name, department, email FROM employees').map((e) => [e.code.toUpperCase(), e]));
  for (const row of rows.slice(0, 5000)) {
    const code = String(row?.code ?? '').trim().toUpperCase();
    if (!code) continue;
    const e = emp.get(code);
    run(`INSERT INTO training_participants(program_id, employee_code, full_name, department, email) VALUES (?,?,?,?,?)
         ON CONFLICT(program_id, employee_code) DO UPDATE SET full_name = excluded.full_name, department = excluded.department, email = excluded.email`,
      programId, code, str(row.name) ?? e?.full_name ?? null, str(row.department) ?? e?.department ?? null, str(row.email) ?? e?.email ?? null);
  }
}

r.post('/:id/participants', (req, res) => {
  const x = get('SELECT id FROM training_programs WHERE id = ?', Number(req.params.id));
  if (!x) throw notFound('Không tìm thấy chương trình');
  if (!Array.isArray(req.body?.rows)) throw bad('Danh sách học viên không hợp lệ');
  tx(() => saveParticipants(x.id, req.body.rows));
  res.json({ participants: get('SELECT COUNT(*) AS n FROM training_participants WHERE program_id = ?', x.id).n });
});

/**
 * Reminder job: two days before a program's start (the 1st of its first month),
 * email every participant once. Runs at startup and hourly.
 */
export function runTrainingReminders(now = new Date()) {
  if (!setting('training.remind', true)) return 0;
  let sent = 0;
  for (const p of all('SELECT * FROM training_programs WHERE year >= ?', now.getFullYear() - 1)) {
    const key = `training.reminded.${p.id}`;
    if (setting(key)) continue;
    const start = new Date(p.year, p.from_month - 1, 1);
    const days = (start - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000;
    if (days < 0 || days > 2) continue;
    for (const s of all('SELECT * FROM training_participants WHERE program_id = ? AND email IS NOT NULL', p.id)) {
      sendMail({ kind: 'training', to: s.email, subject: `Nhắc lịch học: ${p.course}`,
        body: `Chương trình "${p.course}" bắt đầu ngày ${start.toLocaleDateString('vi-VN')}. Địa điểm: ${p.location ?? '—'}.` });
      sent++;
    }
    setSetting(key, true);
  }
  return sent;
}

export default r;
