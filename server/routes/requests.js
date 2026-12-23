// Đơn từ (module 'requests', HR): duyệt đơn nghỉ phép / làm thêm giờ của nhân viên, tổng hợp theo tháng.
import { Router } from 'express';
import { all, get, run, setSetting } from "../db.js";
import { bad, conflict, forbidden, notFound, str } from '../util.js';
import { listRequests, loadRequest, notifyEmployee, describe, balance, annualQuota } from '../leave.js';

const r = Router();

const isMgr = (req) => req.user.role === 'manager';
/** Trưởng phòng chỉ thấy và xử lý đơn của nhân viên cùng phòng; HR thấy tất cả. */
const scope = (req) => (isMgr(req) ? ['AND e.department = ?', req.user.department ?? ''] : ['']);
const hrOnly = (req, _res, next) => next(isMgr(req) ? forbidden('Chỉ HR được thực hiện thao tác này') : undefined);

r.get('/', (req, res) => {
  const status = str(req.query.status);
  const kind = str(req.query.kind);
  const where = [], p = [];
  const [sc, ...sp] = scope(req);
  if (sc) { where.push('e.department = ?'); p.push(...sp); }
  if (status) { where.push('r.status = ?'); p.push(status); }
  if (kind) { where.push('r.kind = ?'); p.push(kind); }
  res.json({
    annualQuota: annualQuota(),
    canQuota: !isMgr(req),
    pending: get(`SELECT COUNT(*) AS n FROM requests r JOIN employees e ON e.id = r.employee_id WHERE r.status = 'pending' ${sc}`, ...sp).n,
    rows: listRequests(where.length ? 'WHERE ' + where.join(' AND ') : '', ...p).slice(0, 300),
  });
});

/** Tổng hợp đơn đã duyệt theo tháng: ngày phép, giờ làm thêm của từng nhân viên (để đối chiếu khi chốt công). */
r.get('/summary', (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month ?? '') ? req.query.month : new Date().toLocaleDateString('sv-SE').slice(0, 7);
  const [sc, ...sp] = scope(req);
  const rows = all(`SELECT e.id, e.code, e.full_name AS fullName, e.department,
      COALESCE(SUM(CASE WHEN r.kind = 'leave' THEN r.amount END), 0) AS leaveDays,
      COALESCE(SUM(CASE WHEN r.kind = 'ot' THEN r.amount END), 0) AS otHours
    FROM requests r JOIN employees e ON e.id = r.employee_id
    WHERE r.status = 'approved' AND substr(r.start_date, 1, 7) = ? ${sc}
    GROUP BY e.id ORDER BY e.department, e.full_name`, month, ...sp);
  res.json({ month, rows });
});

r.put('/quota', hrOnly, (req, res) => {
  const n = Number(req.body?.annualDays);
  if (!Number.isFinite(n) || n < 0 || n > 40) throw bad('Số ngày phép năm từ 0 đến 40');
  setSetting('leave.annualDays', n);
  res.json({ annualQuota: n });
});

function decide(status) {
  return (req, res) => {
    const x = loadRequest(req.params.id);
    if (!x || (isMgr(req) && x.department !== req.user.department)) throw notFound('Không tìm thấy đơn');
    if (x.status !== 'pending') throw conflict('Đơn này đã được xử lý hoặc đã bị hủy');
    const note = str(req.body?.note, 500);
    if (status === 'rejected' && !note) throw bad('Ghi lý do từ chối để nhân viên biết');
    if (status === 'approved' && x.kind === 'leave' && x.leave_type === 'annual') {
      const bal = balance(x.employee_id, Number(x.start_date.slice(0, 4)));
      // Số dư đã trừ cả đơn chờ (kể cả đơn này), nên chỉ cần không âm.
      if (bal.remaining < 0) throw bad('Nhân viên không còn đủ phép năm');
    }
    run("UPDATE requests SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), review_note = ? WHERE id = ?", status, req.user.id, note, x.id);
    notifyEmployee(x.employee_id, status === 'approved' ? 'Đơn của bạn đã được duyệt' : 'Đơn của bạn bị từ chối',
      `${describe(x)}${note ? `\nGhi chú của HR: ${note}` : ''}`);
    res.json(listRequests('WHERE r.id = ?', x.id)[0]);
  };
}
r.post('/:id/approve', decide('approved'));
r.post('/:id/reject', decide('rejected'));

export default r;
