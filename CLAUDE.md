# CLAUDE.md — HRM Web App

Web app gom các tác vụ HR (chấm công, tuyển dụng, lương, đào tạo, hồ sơ) vào một nơi, cho nhiều người dùng với tài khoản do quản trị HR cấp. Giao diện dựng từ wireframe `design/HRM App Standalone.html`. Xem thêm [DESIGN.md](DESIGN.md) (giao diện) và [MEMORY.md](MEMORY.md) (quyết định & lịch sử).

## Chạy dự án

Yêu cầu: Node.js ≥ 22.13 (dùng `node:sqlite` có sẵn, không cần build native).

```bash
npm install
npm run dev      # API :3001 + Vite :5173 (proxy /api) → mở http://localhost:5173
npm run build    # build client vào dist/
npm start        # 1 tiến trình phục vụ cả API lẫn dist/ tại http://localhost:3001
npm run check    # smoke test end-to-end trên DB tạm (80 kiểm tra, gồm phân quyền, bảo mật, sao lưu)
npm run seed     # XÓA toàn bộ dữ liệu và tạo lại dữ liệu mẫu
```

Lần chạy đầu tự tạo `data/hrm.db` và dữ liệu mẫu: công ty Renova 103 người (96 đang làm), 8 phòng ban, 3 tháng chấm công và lương. Tài khoản demo:

| Tài khoản | Mật khẩu | Vai trò |
|---|---|---|
| `admin` | `Admin@123` | Quản trị HR (mọi mục + Báo cáo + Tài khoản) |
| `hr.lan` | `Hr@12345` | HR (mọi mục + Báo cáo, trừ Tài khoản) |
| `tp.minh` / `tp.nam` / `tp.hoa` / `tp.khoa` / `tp.vy` / `tp.son` | `Tp@12345` | Trưởng phòng Kỹ thuật / Kinh doanh / Kế toán / Kho vận / Marketing / CSKH (chỉ Tuyển dụng) |

Đổi các mật khẩu này trước khi cho người thật dùng.

Email thật: đặt `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (`true` nếu cổng 465), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. Không đặt `SMTP_HOST` thì thư chỉ ghi vào bảng `outbox` (xem ở Tài khoản → Nhật ký email).

Biến môi trường khác: `DEMO_ACCOUNTS=1` (hiện tài khoản chạy thử ở trang đăng nhập; `start.bat` đang bật sẵn, xóa dòng đó khi dùng thật), `TRUST_PROXY` (đặt `1` khi đứng sau reverse proxy), `PORT` (3001), `DATA_DIR` (./data), `JWT_SECRET` (nếu thiếu, tự sinh và lưu ở `data/.jwt-secret`), `NODE_ENV=production` (bật cookie `Secure`; đặt `COOKIE_SECURE=false` nếu chạy production không có HTTPS).

## Cấu trúc

```
server/
  index.js          Express app, gắn route + requireModule cho từng module, phục vụ dist/
  db.js             schema SQLite, helper all/get/run/tx, settings, sendMail (outbox)
  auth.js           JWT cookie, MODULES (vai trò → module), requireAuth/requireModule, chống dò mật khẩu
  util.js           HttpError, currentPeriod, validate helpers
  payroll-rules.js  bộ tính lương (hàm thuần): theo công, phụ cấp, BH, thuế TNCN; các mốc luật theo kỳ
  mail.js           gửi email qua SMTP (nodemailer) từ outbox
  seed.js           dữ liệu mẫu + tài khoản demo
  smoke-test.js     test end-to-end (npm run check)
  routes/           auth, users, notifications, dashboard, attendance, recruitment, payroll, training, employees, reports
client/src/
  App.jsx           routes + Guard theo module
  components/       Layout (sidebar, tab phải, chuyển trang), ui.jsx (Modal, Dialog, Stepper, FileDrop, Stagger…),
                    Icon.jsx (bộ icon SVG), Brand.jsx (logo renova), States.jsx (EmptyState/ErrorState),
                    DataTable.jsx (sắp xếp + phân trang), charts.jsx (biểu đồ SVG), MoneyInput.jsx (ô nhập tiền)
  lib/              api.js, auth.jsx, modules.js, format.js, sheet.js (đọc/ghi Excel chung),
                    attendanceSheet.js (file chấm công theo tháng), payrollSheet.js (cột file lương "Data SCA")
  pages/            Dashboard, Attendance, Recruitment, Payroll, Training, Profiles, ProfileDetail, Reports, Accounts, Login
design/             wireframe gốc (bundle HTML, không sửa)
data/File/          "Data SCA - Copy.xlsx": file lương mẫu của người dùng, dùng làm chuẩn cột cho lương
data/               DB + file upload (gitignored)
```

## Quy tắc khi sửa code

- **Phân quyền nằm ở server.** `MODULES` trong `server/auth.js` là nguồn duy nhất. Mọi router mới phải gắn sau `requireModule('<module>')` trong `server/index.js`. Client chỉ ẩn/hiện theo `user.modules` từ `/api/auth/me`, không tự quyết định quyền.
- **Trưởng phòng (`manager`) chỉ vào Tuyển dụng, và chỉ thấy phòng của mình.** Trong `routes/recruitment.js`, mọi truy vấn phải lọc theo `department`/`requester_id` cho manager, và manager luôn tạo yêu cầu cho chính phòng mình (server ép giá trị này). Thêm tính năng cho manager thì thêm kiểm tra vào `npm run check`.
- Luồng tuyển dụng có trạng thái cố định: `draft → submitted → jd_draft → jd_pending → recruiting → closed` (+ `jd_rejected`). Sơ đồ ở đầu `routes/recruitment.js`; đổi luồng thì sửa cả CHECK constraint trong `db.js`.
- **Ứng viên** (`server/routes/candidates.js`): HR quản lý; trưởng phòng chỉ xem/duyệt CV của phòng mình đã được HR gửi. Giai đoạn `new → sent → approved|rejected → invited`. Sàng lọc ở `server/screening.js`, thư mời ở `server/interview-letter.js`. CV PDF được đọc ở server (`server/cv-parser.js`) và lưu vào bảng `dim_candidate`; thiếu thông tin thì để NULL, không suy đoán. PDF scan chưa đọc được (không có OCR).
- **Phiếu lương**: mẫu HTML ở `server/payslip-html.js`, PDF đính kèm tạo bằng Edge/Chrome (`server/pdf.js`). Địa chỉ mẫu `@renova.vn` không bao giờ gửi thật.
- Lỗi trả về cho người dùng: `throw bad('…')` / `forbidden()` / `notFound()` / `conflict()` từ `util.js`, thông điệp tiếng Việt.
- Tiền lưu bằng VND (số nguyên) trong DB; client hiển thị "14,5 tr" bằng `million()`.
- **Lương** = lương cố định trong hồ sơ (LCB, HSCV, 6 phụ cấp, lương đóng BH, BHXH Y/N/TS, thuế lũy tiến/10%, NPT) × công/công chuẩn + khoản biến động tháng (`payroll_inputs`: thưởng, OT, điều chỉnh…). Mọi phép tính nằm trong `server/payroll-rules.js`; tên cột Excel ↔ trường nằm ở `client/src/lib/payrollSheet.js` (`COLUMNS`). Mốc luật (giảm trừ, biểu thuế, lương cơ sở, lương tối thiểu vùng) nằm trong `RULE_SETS` theo kỳ: thêm mốc mới chứ không sửa mốc cũ.
- **Chấm công** có 2 nguồn: log máy (`/attendance/import`) và file mẫu theo tháng (`/attendance/import-monthly`, ký hiệu ở `DAY_CODES`). Công tính lương = đi làm + phép + lễ.
- **Thông báo**: `notify(userId, {title, body, link, email})` trong `db.js` ghi thông báo trong app (chuông) và tùy chọn gửi email.
- **Bảo mật & vận hành** (xem [DEPLOY.md](DEPLOY.md)): tài khoản mới cấp / được cấp lại mật khẩu có `must_change=1` → server chặn mọi API trừ `/auth/*` tới khi đổi mật khẩu. Token JWT mang dấu vân tay mật khẩu nên đổi mật khẩu là mọi phiên cũ hết hiệu lực. `audit.js` tự ghi mọi yêu cầu ghi dữ liệu thành công vào `audit_log` (thêm route mới thì thêm nhãn vào `LABELS`, không ghi mật khẩu); `backup.js` sao lưu `hrm.db` mỗi ngày vào `data/backups`.
- Kỳ công/lương dạng `'YYYY-MM'`. Ngày dạng `'YYYY-MM-DD'`.
- Email: `sendMail()` ghi vào `outbox`, rồi `mail.js` gửi qua SMTP nếu có cấu hình (trạng thái sent/failed/logged).
- Excel đọc/ghi ở trình duyệt (`client/src/lib/sheet.js`, import động để giảm bundle); server chỉ nhận JSON đã chuẩn hóa.
- Giao diện: dùng token và class trong `client/src/styles.css`, không hard-code màu mới (xem DESIGN.md). Animation dùng `framer-motion` với `EASE` từ `ui.jsx`; tôn trọng `prefers-reduced-motion` (đã bật `MotionConfig reducedMotion="user"`).
- Sau khi sửa server, chạy `npm run check`; sau khi sửa client, chạy `npm run build`.
