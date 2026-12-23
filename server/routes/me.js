// Nhân viên tự xem dữ liệu của chính mình (module 'me'): hồ sơ, phiếu lương đã gửi, công, đơn nghỉ phép / làm thêm giờ.
import { Router } from 'express';
import { all, get, run } from '../db.js';
import { bad, conflict, notFound } from '../util.js';
import { payslipHtml } from '../payslip-html.js';
import { computePeriod } from './payroll.js';
import { balance, checkRequest, insertRequest, listRequests, notifyHR, describe, loadRequest, LEAVE_TYPES, OT_MONTH_CAP } from '../leave.js';

const r = Router();

/** Hồ sơ gắn với tài khoản; mọi truy vấn bên dưới chỉ dùng id này, không nhận id từ client. */
r.use((req, _res, next) => {
  const e = req.user.employee_id && get('SELECT * FROM employees WHERE id = ?', req.user.employee_id);
  if (!e) return next(bad('Tài khoản chưa được gắn với hồ sơ nhân viên. Liên hệ HR.'));
  req.emp = e;
  next();
});

r.get('/', (req, res) => {
  const e = req.emp;
  const year = new Date().getFullYear();
  res.json({
    profile: { code: e.code, fullName: e.full_name, department: e.department, position: e.position, joinDate: e.join_date, email: e.email, phone: e.phone, status: e.status },
    leave: balance(e.id, year),
    leaveTypes: LEAVE_TYPES, otMonthCap: OT_MONTH_CAP,
    contracts: all('SELECT type, start_date AS startDate, end_date AS endDate, status FROM contracts WHERE employee_id = ? ORDER BY start_date DESC', e.id),
    payslips: all('SELECT period, gross, deduction, net, sent_at AS sentAt FROM payslips WHERE employee_id = ? ORDER BY period DESC', e.id),
    attendance: all('SELECT period, work_days AS workDays, ot_hours AS otHours, leave_days AS leaveDays, holiday_days AS holidayDays, unpaid_days AS unpaidDays FROM attendance WHERE employee_id = ? ORDER BY period DESC LIMIT 12', e.id),
    requests: listRequests('WHERE r.employee_id = ?', e.id),
  });
});

/** Chỉ phiếu lương đã được HR gửi mới xem được. */
r.get('/payslip/:period', (req, res) => {
  const period = String(req.params.period);
  if (!get('SELECT 1 FROM payslips WHERE employee_id = ? AND period = ?', req.emp.id, period)) throw notFound('Chưa có phiếu lương kỳ này');
  const row = computePeriod(period).find((x) => x.employeeId === req.emp.id);
  if (!row) throw notFound('Không có dữ liệu lương kỳ này');
  res.json({ html: payslipHtml(row) });
});

r.post('/requests', (req, res) => {
  const kind = req.body?.kind;
  if (kind !== 'leave' && kind !== 'ot') throw bad('Loại đơn không hợp lệ');
  const row = checkRequest(req.emp.id, kind, req.body);
  const id = insertRequest(req.emp.id, row);
  const x = loadRequest(id);
  notifyHR(`Đơn mới: ${req.emp.full_name}`, `${describe(x)}${x.reason ? `\nLý do: ${x.reason}` : ''}`, req.emp.department);
  res.status(201).json(listRequests('WHERE r.id = ?', id)[0]);
});

r.post('/requests/:id/cancel', (req, res) => {
  const x = loadRequest(req.params.id);
  if (!x || x.employee_id !== req.emp.id) throw notFound('Không tìm thấy đơn');
  if (x.status !== 'pending') throw conflict('Chỉ hủy được đơn đang chờ duyệt');
  run("UPDATE requests SET status = 'cancelled' WHERE id = ?", x.id);
  res.json({ ok: true });
});

export default r;
