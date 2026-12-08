// Navigation metadata. Which modules a user may open comes from the server
// (user.modules from /api/auth/me); this file only describes how to show them.
export const MODULES = [
  { key: 'dashboard', path: '/tong-quan', label: 'Dashboard', icon: '⌂' },
  { key: 'attendance', path: '/cham-cong', label: 'Chấm công', icon: '◷' },
  { key: 'recruitment', path: '/tuyen-dung', label: 'Tuyển dụng', icon: '☺' },
  { key: 'payroll', path: '/luong', label: 'Lương', icon: '◈' },
  { key: 'training', path: '/dao-tao', label: 'Đào tạo', icon: '✎' },
  { key: 'profiles', path: '/ho-so', label: 'Hồ sơ', icon: '▤' },
  { key: 'accounts', path: '/tai-khoan', label: 'Tài khoản', icon: '⚿' },
];

export const allowedModules = (user) => MODULES.filter((m) => user?.modules?.includes(m.key));
export const homePath = (user) => allowedModules(user)[0]?.path ?? '/dang-nhap';

export const ROLE_LABEL = { admin: 'Quản trị HR', hr: 'Nhân sự (HR)', manager: 'Trưởng phòng' };
