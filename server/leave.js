// Đơn nghỉ phép / làm thêm giờ: quy tắc tính ngày, số dư phép, kiểm tra hợp lệ. Dùng chung cho nhân viên (me.js) và HR (requests.js).
import { all, get, run, notify, setting } from './db.js';
import { bad, conflict, num, str } from './util.js';

export const LEAVE_TYPES = { annual: 'Phép năm', sick: 'Nghỉ ốm', unpaid: 'Nghỉ không lương', other: 'Việc riêng khác' };
export const OT_MONTH_CAP = 40; // giờ làm thêm tối đa mỗi tháng (Bộ luật Lao động)
export const annualQuota = () => Number(setting('leave.annualDays', 12));

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s));
const todayIso = () => new Date().toLocaleDateString('sv-SE');

/** Số ngày làm việc (thứ 2–6) trong khoảng, trừ nửa ngày nếu chọn. */
export function workingDays(start, end, half = false) {
  if (half) return 0.5;
  let n = 0;
  for (let d = new Date(start + 'T00:00:00'); d <= new Date(end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0 && d.getDay() !== 6) n += 1;
  }
  return n;
}

export const balance = (employeeId, year = new Date().getFullYear()) => {
  const used = (status) => get(
    `SELECT COALESCE(SUM(amount),0) AS n FROM requests WHERE employee_id = ? AND kind = 'leave' AND leave_type = 'annual' AND status = ? AND substr(start_date,1,4) = ?`,
    employeeId, status, String(year)).n;
  const quota = annualQuota();
  return { year, quota, used: used('approved'), pending: used('pending'), remaining: quota - used('approved') - used('pending') };
};

/** Kiểm tra nội dung đơn và trả về dòng sẵn sàng ghi. Ném lỗi tiếng Việt nếu không hợp lệ. */
export function checkRequest(employeeId, kind, b) {
  const reason = str(b.reason, 500);
  if (kind === 'leave') {
    const type = b.leaveType ?? 'annual';
    if (!(type in LEAVE_TYPES)) throw bad('Loại nghỉ không hợp lệ');
    if (!isDate(b.startDate) || !isDate(b.endDate)) throw bad('Chọn ngày bắt đầu và kết thúc');
    if (b.endDate < b.startDate) throw bad('Ngày kết thúc phải sau ngày bắt đầu');
    if (b.startDate < new Date(Date.now() - 30 * 864e5).toLocaleDateString('sv-SE')) throw bad('Không tạo đơn nghỉ cho ngày đã qua quá 30 ngày');
    const half = b.halfDay === true;
    if (half && b.startDate !== b.endDate) throw bad('Nghỉ nửa ngày chỉ áp dụng cho một ngày');
    const days = workingDays(b.startDate, b.endDate, half);
    if (days <= 0) throw bad('Khoảng này không có ngày làm việc (chỉ gồm thứ 7, chủ nhật)');
    if (get(`SELECT 1 FROM requests WHERE employee_id = ? AND kind = 'leave' AND status IN ('pending','approved') AND start_date <= ? AND end_date >= ?`, employeeId, b.endDate, b.startDate)) {
      throw conflict('Đã có đơn nghỉ khác trùng các ngày này');
    }
    if (type === 'annual') {
      const bal = balance(employeeId, Number(b.startDate.slice(0, 4)));
      if (days > bal.remaining) throw bad(`Phép năm còn ${bal.remaining} ngày, không đủ cho đơn ${days} ngày`);
    }
    return { kind, leaveType: type, startDate: b.startDate, endDate: b.endDate, amount: days, reason };
  }
  // ot
  if (!isDate(b.date)) throw bad('Chọn ngày làm thêm');
  const hours = num(b.hours);
  if (!(hours >= 0.5 && hours <= 12) || (hours * 2) % 1 !== 0) throw bad('Số giờ làm thêm từ 0,5 đến 12 giờ, bước 0,5');
  if (b.date < new Date(Date.now() - 60 * 864e5).toLocaleDateString('sv-SE')) throw bad('Không tạo đơn làm thêm cho ngày đã qua quá 60 ngày');
  if (b.date > new Date(Date.now() + 14 * 864e5).toLocaleDateString('sv-SE')) throw bad('Chỉ đăng ký làm thêm trước tối đa 14 ngày');
  const month = b.date.slice(0, 7);
  const used = get(`SELECT COALESCE(SUM(amount),0) AS n FROM requests WHERE employee_id = ? AND kind = 'ot' AND status IN ('pending','approved') AND substr(start_date,1,7) = ?`, employeeId, month).n;
  if (used + hours > OT_MONTH_CAP) throw bad(`Vượt ${OT_MONTH_CAP} giờ làm thêm/tháng (đã đăng ký ${used} giờ)`);
  if (!reason) throw bad('Ghi lý do làm thêm');
  return { kind, leaveType: null, startDate: b.date, endDate: b.date, amount: hours, reason };
}

export function insertRequest(employeeId, row) {
  const { lastInsertRowid } = run(
    'INSERT INTO requests(employee_id, kind, leave_type, start_date, end_date, amount, reason) VALUES (?,?,?,?,?,?,?)',
    employeeId, row.kind, row.leaveType, row.startDate, row.endDate, row.amount, row.reason);
  return Number(lastInsertRowid);
}

export const requestView = (x) => ({
  id: x.id, employeeId: x.employee_id, employeeCode: x.code, employeeName: x.full_name, department: x.department,
  kind: x.kind, leaveType: x.leave_type, leaveTypeLabel: LEAVE_TYPES[x.leave_type] ?? null,
  startDate: x.start_date, endDate: x.end_date, amount: x.amount, reason: x.reason, status: x.status,
  reviewedAt: x.reviewed_at, reviewNote: x.review_note, createdAt: x.created_at, reviewerName: x.reviewer_name ?? null,
});

const SELECT = `SELECT r.*, e.code, e.full_name, e.department, u.full_name AS reviewer_name
  FROM requests r JOIN employees e ON e.id = r.employee_id LEFT JOIN users u ON u.id = r.reviewed_by`;
export const loadRequest = (id) => get(`${SELECT} WHERE r.id = ?`, Number(id));
export const listRequests = (where = '', ...p) => all(`${SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC`, ...p).map(requestView);

/** Báo cho HR và trưởng phòng của phòng người gửi đơn. */
export function notifyHR(title, body, department = null) {
  for (const u of all("SELECT id FROM users WHERE active = 1 AND (role IN ('admin','hr') OR (role = 'manager' AND department = ?))", department ?? '')) {
    notify(u.id, { title, body, link: '/don-tu' });
  }
}
export function notifyEmployee(employeeId, title, body) {
  for (const u of all('SELECT id FROM users WHERE active = 1 AND employee_id = ?', employeeId)) notify(u.id, { title, body, link: '/ca-nhan' });
}
export const describe = (x) => (x.kind === 'leave'
  ? `${LEAVE_TYPES[x.leave_type]} ${x.amount} ngày (${x.start_date}${x.end_date !== x.start_date ? ' → ' + x.end_date : ''})`
  : `Làm thêm ${x.amount} giờ ngày ${x.start_date}`);
