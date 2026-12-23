// Bộ biểu tượng của thanh điều hướng: cùng lưới 24px, nét 1.7, một mảng tô nhạt (class "tint").
const ICONS = {
  // Thêm: ba chấm (thanh đáy trên điện thoại)
  more: <>
    <circle className="tint" cx="5" cy="12" r="1.8" />
    <circle className="tint" cx="12" cy="12" r="1.8" />
    <circle className="tint" cx="19" cy="12" r="1.8" />
  </>,
  // Dashboard: các ô tổng quan
  dashboard: <>
    <rect className="tint" x="3.5" y="3.5" width="7.5" height="9.5" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="5.5" rx="2" />
    <rect className="tint" x="13.5" y="11.5" width="7" height="9" rx="2" />
    <rect x="3.5" y="15.5" width="7.5" height="5" rx="2" />
  </>,
  // Chấm công: lịch có dấu tích
  attendance: <>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path className="tint" d="M3.5 10V8a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v2z" />
    <path d="M8 3v4M16 3v4M8.5 15l2.4 2.3 4.6-4.5" />
  </>,
  // Tuyển dụng: thêm người
  recruitment: <>
    <circle className="tint" cx="10" cy="8" r="4" />
    <path d="M3 20c.6-3.8 3.4-6 7-6 1.7 0 3.200.5 4.400 1.400" />
    <path d="M18 13.500v7M14.500 17h7" />
  </>,
  // Lương: ví tiền
  payroll: <>
    <path d="M17 7V5.500a2 2 0 0 0-2.500-1.900L5 6.100" />
    <rect x="3.500" y="7" width="17" height="13.500" rx="3" />
    <path className="tint" d="M20.500 11.500H16a2.500 2.500 0 0 0 0 5h4.500z" />
  </>,
  // Đào tạo: mũ tốt nghiệp
  training: <>
    <path className="tint" d="M12 4.500 2.500 9 12 13.500 21.500 9z" />
    <path d="M6.500 11.200V16c0 1.600 2.500 3 5.500 3s5.500-1.400 5.500-3v-4.800M21.500 9v5.500" />
  </>,
  // Hồ sơ: thẻ nhân viên
  profiles: <>
    <rect x="3" y="5" width="18" height="14.500" rx="3" />
    <circle className="tint" cx="8.800" cy="10.500" r="2.200" />
    <path d="M5.800 16c.4-1.700 1.600-2.500 3-2.500s2.600.8 3 2.500M14.500 10h3.500M14.500 14h3.500" />
  </>,
  // Báo cáo: biểu đồ cột
  reports: <>
    <rect className="tint" x="3.5" y="11" width="4.5" height="9.5" rx="1.6" />
    <rect x="9.8" y="4" width="4.5" height="16.5" rx="1.6" />
    <rect className="tint" x="16.1" y="8" width="4.5" height="12.5" rx="1.6" />
  </>,
  // Đơn từ: tờ đơn có dấu tích
  requests: <>
    <path className="tint" d="M6 3.500h8.500L19 8v11.500a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 19.500v-14A2 2 0 0 1 6 3.500z" />
    <path d="M14.500 3.500V8H19M8.800 15l2.200 2.200 4-4.200" />
  </>,
  // Cá nhân: người trong vòng tròn
  me: <>
    <circle className="tint" cx="12" cy="12" r="9" />
    <circle cx="12" cy="9.800" r="3" />
    <path d="M6.500 18.200c.9-2.300 2.900-3.500 5.500-3.500s4.600 1.200 5.500 3.500" />
  </>,
  // Tài khoản: khiên có ổ khóa
  accounts: <>
    <path className="tint" d="M12 3 4.500 6v5.500c0 4.600 3.100 8 7.500 9.500 4.400-1.500 7.500-4.900 7.500-9.500V6z" />
    <circle cx="12" cy="10.500" r="2" />
    <path d="M12 12.500V16" />
  </>,
};

export default function NavIcon({ name }) {
  return (
    <svg className="ni-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
