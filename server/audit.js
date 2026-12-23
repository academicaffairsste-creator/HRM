// Nhật ký thao tác: ai làm gì, lúc nào. Mọi yêu cầu ghi dữ liệu thành công (POST/PUT/PATCH/DELETE)
// được ghi tự động bởi auditMutations; đăng nhập/đổi mật khẩu ghi thủ công trong routes/auth.js.
import { all, run } from './db.js';

const SECRET_KEYS = new Set(['password', 'current', 'next', 'again']);

// [phương thức, mẫu đường dẫn (sau /api), nhãn tiếng Việt, loại đối tượng]
const LABELS = [
  ['POST', /^\/attendance\/import-monthly/, 'Import chấm công theo tháng', 'attendance'],
  ['POST', /^\/attendance\/import/, 'Import chấm công', 'attendance'],
  ['POST', /^\/attendance\/lock/, 'Khóa / mở khóa kỳ công', 'attendance'],
  ['POST', /^\/payroll\/import/, 'Import bảng lương', 'payroll'],
  ['PUT', /^\/payroll\/inputs\//, 'Sửa khoản biến động tháng', 'payroll'],
  ['POST', /^\/payroll\/send/, 'Gửi phiếu lương', 'payroll'],
  ['POST', /^\/employees\/\d+\/contracts/, 'Thêm hợp đồng', 'employee'],
  ['DELETE', /^\/employees\/\d+\/contracts/, 'Xóa hợp đồng', 'employee'],
  ['POST', /^\/employees\/\d+\/documents/, 'Tải tài liệu hồ sơ', 'employee'],
  ['DELETE', /^\/employees\/\d+\/documents/, 'Xóa tài liệu hồ sơ', 'employee'],
  ['POST', /^\/employees$/, 'Thêm nhân viên', 'employee'],
  ['PATCH', /^\/employees\/\d+$/, 'Sửa hồ sơ nhân viên', 'employee'],
  ['POST', /^\/recruitment\/candidates\/\d+\/invite/, 'Gửi thư mời phỏng vấn', 'candidate'],
  ['PATCH', /^\/recruitment\/candidates\//, 'Sửa thông tin ứng viên', 'candidate'],
  ['DELETE', /^\/recruitment\/candidates\//, 'Xóa ứng viên', 'candidate'],
  ['POST', /^\/recruitment\/\d+\/candidates\/send/, 'Gửi CV cho trưởng phòng', 'recruitment'],
  ['POST', /^\/recruitment\/\d+\/candidates\/review/, 'Duyệt / loại CV', 'recruitment'],
  ['POST', /^\/recruitment\/\d+\/candidates/, 'Tải CV ứng viên', 'recruitment'],
  ['PUT', /^\/recruitment\/\d+\/keywords/, 'Đặt từ khóa sàng lọc', 'recruitment'],
  ['PUT', /^\/recruitment\/\d+\/jd/, 'Soạn / gửi JD', 'recruitment'],
  ['POST', /^\/recruitment\/\d+\/approve/, 'Duyệt JD', 'recruitment'],
  ['POST', /^\/recruitment\/\d+\/reject/, 'Yêu cầu sửa JD', 'recruitment'],
  ['POST', /^\/recruitment\/\d+\/close/, 'Đóng vị trí tuyển dụng', 'recruitment'],
  ['POST', /^\/recruitment$/, 'Tạo yêu cầu tuyển dụng', 'recruitment'],
  ['PATCH', /^\/recruitment\/\d+/, 'Sửa yêu cầu tuyển dụng', 'recruitment'],
  ['DELETE', /^\/recruitment\/\d+/, 'Xóa yêu cầu tuyển dụng', 'recruitment'],
  ['POST', /^\/training\/\d+\/participants/, 'Thêm học viên', 'training'],
  ['PUT', /^\/training\/settings/, 'Đổi cài đặt đào tạo', 'training'],
  ['POST', /^\/training$/, 'Thêm chương trình đào tạo', 'training'],
  ['PATCH', /^\/training\/\d+/, 'Sửa chương trình đào tạo', 'training'],
  ['DELETE', /^\/training\/\d+/, 'Xóa chương trình đào tạo', 'training'],
  ['POST', /^\/me\/requests\/\d+\/cancel/, 'Hủy đơn của mình', 'request'],
  ['POST', /^\/me\/requests/, 'Gửi đơn nghỉ phép / làm thêm giờ', 'request'],
  ['POST', /^\/requests\/\d+\/approve/, 'Duyệt đơn', 'request'],
  ['POST', /^\/requests\/\d+\/reject/, 'Từ chối đơn', 'request'],
  ['PUT', /^\/requests\/quota/, 'Đổi số ngày phép năm', 'request'],
  ['POST', /^\/employees\/\d+\/checklist/, 'Cập nhật danh sách việc nhân viên', 'employee'],
  ['PATCH', /^\/employees\/\d+\/checklist/, 'Cập nhật danh sách việc nhân viên', 'employee'],
  ['DELETE', /^\/employees\/\d+\/checklist/, 'Xóa việc trong danh sách', 'employee'],
  ['POST', /^\/employees\/\d+\/offboard/, 'Hoàn tất nghỉ việc', 'employee'],
  ['POST', /^\/recruitment\/candidates\/\d+\/result/, 'Ghi kết quả phỏng vấn', 'candidate'],
  ['POST', /^\/recruitment\/candidates\/\d+\/offer-response/, 'Ghi phản hồi offer', 'candidate'],
  ['POST', /^\/recruitment\/candidates\/\d+\/offer/, 'Gửi thư mời nhận việc', 'candidate'],
  ['POST', /^\/recruitment\/candidates\/\d+\/hire/, 'Tiếp nhận ứng viên thành nhân viên', 'candidate'],
  ['POST', /^\/users\/backups/, 'Sao lưu dữ liệu', 'system'],
  ['POST', /^\/users$/, 'Cấp tài khoản', 'user'],
  ['PATCH', /^\/users\/\d+/, 'Sửa tài khoản', 'user'],
];
const SKIP = [/^\/notifications/, /letter-preview$/];

/** Tóm tắt nội dung gửi lên: chỉ tên trường (không bao giờ ghi mật khẩu) và số dòng của mảng. */
function summarize(body) {
  if (!body || typeof body !== 'object') return null;
  const parts = Object.entries(body).filter(([k]) => !SECRET_KEYS.has(k)).map(([k, v]) => {
    if (Array.isArray(v)) return `${k}: ${v.length} dòng`;
    if (v && typeof v === 'object') return k;
    return typeof v === 'string' && v.length <= 40 && !/pass/i.test(k) ? `${k}=${v}` : k;
  });
  return parts.join(', ').slice(0, 300) || null;
}

export function logAudit({ user = null, username = null, action, entity = null, entityId = null, detail = null, ip = null }) {
  try {
    run('INSERT INTO audit_log(user_id, username, action, entity, entity_id, detail, ip) VALUES (?,?,?,?,?,?,?)',
      user?.id ?? null, username ?? user?.username ?? null, action, entity, entityId, detail, ip);
  } catch (e) { console.error('Không ghi được nhật ký thao tác:', e.message); }
}

export function auditMutations(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const p = req.originalUrl.split('?')[0].replace(/^\/api/, '');
    if (SKIP.some((re) => re.test(p))) return;
    const hit = LABELS.find(([m, re]) => m === req.method && re.test(p));
    const ids = p.match(/\/(\d+)(?=\/|$)/);
    logAudit({
      user: req.user, action: hit?.[2] ?? `${req.method} ${p}`, entity: hit?.[3] ?? null,
      entityId: ids ? ids[1] : null, detail: summarize(req.body), ip: req.ip,
    });
  });
  next();
}

export function listAudit({ q = '', limit = 500 } = {}) {
  const like = `%${q}%`;
  return all(`SELECT id, at, username, action, entity, entity_id AS entityId, detail, ip FROM audit_log
              WHERE ? = '' OR username LIKE ? OR action LIKE ? OR detail LIKE ?
              ORDER BY id DESC LIMIT ?`, q, like, like, like, Math.min(Number(limit) || 500, 1000));
}

/** Giữ nhật ký 1 năm. */
export function pruneAudit() {
  run("DELETE FROM audit_log WHERE at < datetime('now', '-365 days')");
}
