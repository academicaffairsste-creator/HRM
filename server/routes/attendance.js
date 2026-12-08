// Chấm công: import raw check-in/out logs, aggregate per employee, lock the period.
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { bad, conflict, currentPeriod, isPeriod, num, str } from '../util.js';

const r = Router();

const STANDARD_SPAN_MIN = 9 * 60;   // 8h work + 1h lunch; time past this counts as OT
const OT_STEP_MIN = 30;             // OT rounded down to half hours

function periodInfo(period) {
  return get('SELECT * FROM periods WHERE period = ?', period) ?? { period, locked: 0, records: 0 };
}

r.get('/', (req, res) => {
  const period = isPeriod(req.query.period) ? req.query.period : currentPeriod();
  const dept = str(req.query.department);
  const rows = all(`
    SELECT e.id, e.code, e.full_name, e.department, a.work_days, a.ot_hours, a.leave_days, a.holiday_days, a.unpaid_days, a.exceptions, a.source
    FROM attendance a JOIN employees e ON e.id = a.employee_id
    WHERE a.period = ? ${dept ? 'AND e.department = ?' : ''}
    ORDER BY a.exceptions DESC, e.full_name`, ...(dept ? [period, dept] : [period]));
  const p = periodInfo(period);
  res.json({
    period, locked: !!p.locked, lockedAt: p.locked_at ?? null, records: p.records,
    rows: rows.map((x) => ({ employeeId: x.id, code: x.code, name: x.full_name, department: x.department,
      workDays: x.work_days, otHours: x.ot_hours, leaveDays: x.leave_days, holidayDays: x.holiday_days,
      unpaidDays: x.unpaid_days, paidDays: x.work_days + x.leave_days + x.holiday_days, exceptions: x.exceptions, source: x.source })),
  });
});

r.get('/periods', (_req, res) => {
  res.json(all('SELECT period, locked FROM periods ORDER BY period DESC LIMIT 24'));
});

/**
 * Body: { period, rows: [{ code, date: 'YYYY-MM-DD', in: minutes|null, out: minutes|null, leave: bool }], dryRun }
 * The client maps the machine's columns and normalises dates/times before sending.
 */
r.post('/import', (req, res) => {
  const { period, rows, dryRun } = req.body ?? {};
  if (!isPeriod(period)) throw bad('Kỳ công không hợp lệ');
  if (!Array.isArray(rows) || rows.length === 0) throw bad('File không có dòng dữ liệu nào');
  if (rows.length > 200000) throw bad('File quá lớn (tối đa 200.000 dòng)');
  if (periodInfo(period).locked) throw conflict('Kỳ công đã khóa. Mở khóa trước khi import lại.');

  const employees = new Map(all('SELECT id, code FROM employees').map((e) => [String(e.code).toUpperCase(), e.id]));
  const perEmp = new Map(); // employeeId → Map(date → {in, out, leave})
  const unknown = new Set();
  let outOfPeriod = 0, invalid = 0;

  for (const row of rows) {
    const code = String(row?.code ?? '').trim().toUpperCase();
    const date = String(row?.date ?? '');
    if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { invalid++; continue; }
    if (!date.startsWith(period)) { outOfPeriod++; continue; }
    const id = employees.get(code);
    if (!id) { unknown.add(code); continue; }
    if (!perEmp.has(id)) perEmp.set(id, new Map());
    const days = perEmp.get(id);
    const d = days.get(date) ?? { in: null, out: null, leave: false };
    // Several punches a day: keep the earliest in and the latest out.
    if (Number.isFinite(row.in)) d.in = d.in === null ? row.in : Math.min(d.in, row.in);
    if (Number.isFinite(row.out)) d.out = d.out === null ? row.out : Math.max(d.out, row.out);
    if (row.leave) d.leave = true;
    days.set(date, d);
  }

  const summary = [];
  for (const [employeeId, days] of perEmp) {
    let work = 0, ot = 0, leave = 0, exceptions = 0;
    for (const d of days.values()) {
      if (d.leave) { leave++; continue; }
      if (d.in === null || d.out === null || d.out <= d.in) { exceptions++; continue; }
      work++;
      const extra = d.out - d.in - STANDARD_SPAN_MIN;
      if (extra >= OT_STEP_MIN) ot += Math.floor(extra / OT_STEP_MIN) * OT_STEP_MIN / 60;
    }
    summary.push({ employeeId, work, ot, leave, exceptions });
  }

  const result = {
    period, records: rows.length - invalid - outOfPeriod, employees: summary.length,
    exceptions: summary.reduce((s, x) => s + x.exceptions, 0),
    unknownCodes: [...unknown].slice(0, 50), unknownCount: unknown.size, outOfPeriod, invalid,
  };
  if (dryRun) return res.json({ ...result, saved: false });
  if (summary.length === 0) throw bad('Không có dòng nào khớp mã nhân viên trong kỳ này');

  tx(() => {
    run('DELETE FROM attendance WHERE period = ?', period);
    const ins = "INSERT INTO attendance(period, employee_id, work_days, ot_hours, leave_days, exceptions, source) VALUES (?,?,?,?,?,?,'machine')"
    for (const s of summary) run(ins, period, s.employeeId, s.work, s.ot, s.leave, s.exceptions);
    run(`INSERT INTO periods(period, records) VALUES (?, ?)
         ON CONFLICT(period) DO UPDATE SET records = excluded.records`, period, result.records);
  });
  res.json({ ...result, saved: true });
});

/**
 * Mã chấm công trong file mẫu theo tháng (1 dòng / nhân viên, cột 1..31).
 * Trả về phần công cộng vào: work (đi làm), leave (phép có lương), holiday (lễ), unpaid (không lương / ốm / thai sản).
 */
export const DAY_CODES = {
  X: { work: 1 }, '+': { work: 1 }, CT: { work: 1 }, WFH: { work: 1 },
  'X/2': { work: 0.5 }, H: { work: 0.5 }, N: { work: 0.5 },
  P: { leave: 1 }, 'P/2': { leave: 0.5, work: 0.5 }, 'X/P': { leave: 0.5, work: 0.5 },
  L: { holiday: 1 }, T: { holiday: 1 }, LE: { holiday: 1 },
  KL: { unpaid: 1 }, O: { unpaid: 1 }, 'Ô': { unpaid: 1 }, TS: { unpaid: 1 }, V: { unpaid: 1 },
};
function parseDay(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v > 0 && v <= 1 ? { work: v } : v === 0 ? null : undefined;
  const s = String(v).trim().toUpperCase().replace(/\s+/g, '');
  if (!s || s === '-' || s === 'CN' || s === 'OFF') return null;
  if (DAY_CODES[s]) return DAY_CODES[s];
  const n = Number(s.replace(',', '.'));
  if (Number.isFinite(n) && n >= 0 && n <= 1) return n ? { work: n } : null;
  return undefined; // unknown code → exception
}

/**
 * Body: { sheets: [{ period, rows: [{ code, days: [v1..v31], ot }] }], dryRun }
 * One sheet = one month. Several files / several sheets arrive as several entries.
 */
r.post('/import-monthly', (req, res) => {
  const { sheets, dryRun } = req.body ?? {};
  if (!Array.isArray(sheets) || !sheets.length) throw bad('Không có sheet nào để import');
  const employees = new Map(all('SELECT id, code FROM employees').map((e) => [String(e.code).toUpperCase(), e.id]));
  const results = [];
  for (const sh of sheets) {
    if (!isPeriod(sh.period)) throw bad(`Sheet "${sh.name ?? ''}" chưa có tháng hợp lệ`);
    if (periodInfo(sh.period).locked) throw conflict(`Kỳ ${sh.period} đã khóa. Mở khóa trước khi import lại.`);
    const [y, m] = sh.period.split('-').map(Number);
    const monthDays = new Date(y, m, 0).getDate();
    const unknown = new Set();
    const badCodes = new Set();
    const summary = [];
    for (const row of sh.rows ?? []) {
      const code = String(row?.code ?? '').trim().toUpperCase();
      if (!code) continue;
      const id = employees.get(code);
      if (!id) { unknown.add(code); continue; }
      const t = { work: 0, leave: 0, holiday: 0, unpaid: 0, exceptions: 0 };
      (row.days ?? []).slice(0, monthDays).forEach((v) => {
        const d = parseDay(v);
        if (d === undefined) { t.exceptions++; badCodes.add(String(v)); return; }
        if (d) for (const k of Object.keys(d)) t[k] += d[k];
      });
      summary.push({ id, ...t, ot: Math.max(0, num(row.ot)) });
    }
    results.push({
      name: sh.name ?? null, period: sh.period, employees: summary.length,
      workDays: summary.reduce((s, x) => s + x.work, 0), exceptions: summary.reduce((s, x) => s + x.exceptions, 0),
      badCodes: [...badCodes].slice(0, 20), unknownCodes: [...unknown].slice(0, 30), unknownCount: unknown.size, summary,
    });
  }
  if (!dryRun) {
    tx(() => {
      for (const r2 of results) {
        if (!r2.employees) continue;
        run('DELETE FROM attendance WHERE period = ?', r2.period);
        for (const x of r2.summary) {
          run(`INSERT INTO attendance(period, employee_id, work_days, ot_hours, leave_days, holiday_days, unpaid_days, exceptions, source)
               VALUES (?,?,?,?,?,?,?,?, 'monthly')`, r2.period, x.id, x.work, x.ot, x.leave, x.holiday, x.unpaid, x.exceptions);
        }
        run(`INSERT INTO periods(period, records) VALUES (?, ?) ON CONFLICT(period) DO UPDATE SET records = excluded.records`,
          r2.period, r2.summary.length);
      }
    });
  }
  res.json({ saved: !dryRun, sheets: results.map(({ summary, ...x }) => x) });
});

r.post('/lock', (req, res) => {
  const { period, locked } = req.body ?? {};
  if (!isPeriod(period)) throw bad('Kỳ công không hợp lệ');
  run(`INSERT INTO periods(period, locked, locked_by, locked_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(period) DO UPDATE SET locked = excluded.locked, locked_by = excluded.locked_by, locked_at = excluded.locked_at`,
    period, locked ? 1 : 0, req.user.id);
  res.json({ period, locked: !!locked });
});

export default r;
