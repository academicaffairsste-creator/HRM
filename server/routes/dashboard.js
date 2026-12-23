// Tổng quan: numbers, calendar markers and a to-do list derived from live data.
import { Router } from 'express';
import { all, get } from '../db.js';
import { currentPeriod, isoDate } from '../util.js';

const r = Router();

r.get('/', (_req, res) => {
  const now = new Date();
  const period = currentPeriod(now);
  const [y, m] = period.split('-').map(Number);
  const today = isoDate(now);
  const in30 = isoDate(new Date(now.getTime() + 30 * 86400000));
  const monthStart = `${period}-01`;

  const headcount = get("SELECT COUNT(*) AS n FROM employees WHERE status = 'active'").n;
  const joined = get("SELECT COUNT(*) AS n FROM employees WHERE status = 'active' AND join_date >= ?", monthStart).n;
  const open = get("SELECT COALESCE(SUM(quantity),0) AS n, COUNT(*) AS c FROM recruitment_requests WHERE status = 'recruiting'");
  const newReqs = get("SELECT COUNT(*) AS n FROM recruitment_requests WHERE status = 'submitted'").n;
  const pendingJd = all("SELECT position, department, updated_at FROM recruitment_requests WHERE status = 'jd_pending' ORDER BY updated_at");
  const courses = all(`SELECT t.id, t.course, t.from_month, (SELECT COUNT(*) FROM training_participants p WHERE p.program_id = t.id) AS n
                       FROM training_programs t WHERE t.year = ? AND ? BETWEEN t.from_month AND t.to_month`, y, m);
  const expiring = all(`SELECT c.end_date, e.full_name FROM contracts c JOIN employees e ON e.id = c.employee_id
                        WHERE e.status = 'active' AND c.end_date BETWEEN ? AND ? ORDER BY c.end_date`, today, in30);

  const att = get('SELECT COUNT(*) AS n, COALESCE(SUM(exceptions),0) AS ex, SUM(exceptions = 0) AS clean FROM attendance WHERE period = ?', period);
  const locked = !!get('SELECT locked FROM periods WHERE period = ?', period)?.locked;
  const sent = get('SELECT COUNT(*) AS n FROM payslips WHERE period = ?', period).n;

  // Calendar markers for the current month.
  const events = new Map();
  const mark = (date, label) => {
    if (!date?.startsWith(period)) return;
    const d = Number(date.slice(8, 10));
    events.set(d, [...(events.get(d) ?? []), label]);
  };
  mark(`${period}-05`, 'Hạn chốt bảng công');
  for (const c of courses) if (c.from_month === m) mark(monthStart, `Bắt đầu: ${c.course}`);
  for (const x of all("SELECT position, needed_by FROM recruitment_requests WHERE status NOT IN ('closed','draft')")) mark(x.needed_by, `Hạn tuyển: ${x.position}`);
  for (const c of expiring) mark(c.end_date, `Hết hạn HĐ: ${c.full_name}`);

  const todos = [];
  if (!locked) {
    todos.push({ title: `Chốt bảng công tháng ${m}`, note: att.n ? `Hạn 05/${String(m).padStart(2, '0')} · ${att.ex} ngoại lệ` : 'Chưa import dữ liệu chấm công', urgent: now.getDate() <= 5, to: '/cham-cong' });
  }
  for (const j of pendingJd) todos.push({ title: `JD ${j.position} chờ trưởng phòng duyệt`, note: j.department, to: '/tuyen-dung' });
  const pendingReq = get("SELECT COUNT(*) AS n FROM requests WHERE status = 'pending'").n;
  if (pendingReq) todos.push({ title: `${pendingReq} đơn nghỉ phép / làm thêm chờ duyệt`, note: 'Từ nhân viên', urgent: true, to: '/don-tu' });
  const onboarding = all(`SELECT e.id, e.full_name, SUM(c.done) AS done, COUNT(*) AS total FROM checklist_items c JOIN employees e ON e.id = c.employee_id
    WHERE c.kind = 'onboarding' AND e.status = 'active' GROUP BY e.id HAVING done < total ORDER BY e.id DESC LIMIT 3`);
  for (const o of onboarding) todos.push({ title: `Vào làm: ${o.full_name} (${o.done}/${o.total} việc)`, note: 'Danh sách việc vào làm', to: `/ho-so/${o.id}` });
  const offboarding = all(`SELECT e.id, e.full_name, SUM(c.done) AS done, COUNT(*) AS total FROM checklist_items c JOIN employees e ON e.id = c.employee_id
    WHERE c.kind = 'offboarding' AND e.status = 'active' GROUP BY e.id ORDER BY e.id DESC LIMIT 3`);
  for (const o of offboarding) todos.push({ title: `Nghỉ việc: ${o.full_name} (${o.done}/${o.total} việc)`, note: 'Danh sách việc nghỉ việc', to: `/ho-so/${o.id}` });
  if (newReqs) todos.push({ title: `${newReqs} yêu cầu tuyển dụng chờ soạn JD`, note: 'Từ trưởng phòng', urgent: true, to: '/tuyen-dung' });
  if (expiring.length) todos.push({ title: `${expiring.length} hợp đồng hết hạn trong 30 ngày`, note: expiring.slice(0, 3).map((c) => c.full_name).join(', '), to: '/ho-so' });
  if (locked && sent < headcount) todos.push({ title: `Gửi phiếu lương tháng ${m}`, note: `${sent}/${headcount} đã gửi`, to: '/luong' });

  res.json({
    period, today,
    payroll: { ready: att.clean ?? 0, total: headcount, locked, sent },
    stats: {
      headcount, joined,
      openPositions: open.n, newRequests: newReqs,
      coursesThisMonth: courses.length, enrolled: courses.reduce((s, c) => s + c.n, 0),
      expiringContracts: expiring.length,
    },
    calendar: { year: y, month: m, events: Object.fromEntries(events) },
    todos: todos.slice(0, 5),
  });
});

export default r;
