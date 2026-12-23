// Navigation metadata. Which modules a user may open comes from the server
// (user.modules from /api/auth/me); this file only describes how to show them.
export const MODULES = [
  { key: 'dashboard', path: '/tong-quan', label: 'Dashboard' },
  { key: 'attendance', path: '/cham-cong', label: 'Chấm công' },
  { key: 'recruitment', path: '/tuyen-dung', label: 'Tuyển dụng' },
  { key: 'payroll', path: '/luong', label: 'Lương' },
  { key: 'training', path: '/dao-tao', label: 'Đào tạo' },
  { key: 'profiles', path: '/ho-so', label: 'Hồ sơ' },
  { key: 'requests', path: '/don-tu', label: 'Đơn từ' },
  { key: 'reports', path: '/bao-cao', label: 'Báo cáo' },
  { key: 'accounts', path: '/tai-khoan', label: 'Tài khoản' },
  { key: 'me', path: '/ca-nhan', label: 'Cá nhân' },
];

export const allowedModules = (user) => MODULES.filter((m) => user?.modules?.includes(m.key));
export const homePath = (user) => allowedModules(user)[0]?.path ?? '/dang-nhap';

export const ROLE_LABEL = { admin: 'Quản trị HR', hr: 'Nhân sự (HR)', manager: 'Trưởng phòng', employee: 'Nhân viên' };
