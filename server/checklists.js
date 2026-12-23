// Danh sách việc khi nhân viên vào / nghỉ việc. Mẫu mặc định; HR thêm bớt từng nhân viên.
import { all, get, run } from './db.js';

export const TEMPLATES = {
  onboarding: [
    'Ký hợp đồng lao động', 'Thu hồ sơ cá nhân (CCCD, bằng cấp, sổ BHXH)', 'Thông tin ngân hàng nhận lương',
    'Cấp email công ty', 'Cấp thiết bị và tài sản làm việc', 'Cấp tài khoản hệ thống HRM',
    'Phổ biến nội quy và quy trình công ty', 'Đăng ký / điều chỉnh BHXH', 'Giới thiệu với phòng ban và người hướng dẫn',
  ],
  offboarding: [
    'Nhận đơn / quyết định nghỉ việc', 'Bàn giao công việc', 'Thu hồi thiết bị và tài sản', 'Khóa email và tài khoản hệ thống',
    'Chốt công và lương tháng cuối', 'Chốt BHXH, trợ cấp (nếu có)', 'Phỏng vấn nghỉ việc', 'Cập nhật hồ sơ nhân viên',
  ],
};

export const KINDS = Object.keys(TEMPLATES);

export function startChecklist(employeeId, kind) {
  if (get('SELECT 1 FROM checklist_items WHERE employee_id = ? AND kind = ?', employeeId, kind)) return false;
  TEMPLATES[kind].forEach((label, i) => run('INSERT INTO checklist_items(employee_id, kind, label, sort) VALUES (?,?,?,?)', employeeId, kind, label, i));
  return true;
}

export const checklistOf = (employeeId) => {
  const rows = all(`SELECT c.id, c.kind, c.label, c.done, c.done_at AS doneAt, u.full_name AS doneBy
    FROM checklist_items c LEFT JOIN users u ON u.id = c.done_by WHERE c.employee_id = ? ORDER BY c.kind, c.sort, c.id`, employeeId)
    .map((x) => ({ ...x, done: !!x.done }));
  return Object.fromEntries(KINDS.map((k) => {
    const items = rows.filter((x) => x.kind === k);
    return [k, { started: items.length > 0, items, done: items.filter((x) => x.done).length, total: items.length }];
  }));
};
