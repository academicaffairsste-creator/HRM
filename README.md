# Renova HRM

Web app gom các việc HR vào một nơi: chấm công, tuyển dụng, lương, đào tạo, hồ sơ nhân sự, đơn từ, báo cáo. Tài khoản do quản trị HR cấp, có vai trò Quản trị HR, HR, Trưởng phòng và Nhân viên.

## Cài đặt nhanh

Yêu cầu: **Node.js 22.13 trở lên** (không cần cài thêm cơ sở dữ liệu).

```bash
npm install
npm run build    # dựng giao diện vào dist/
npm start        # mở http://localhost:3001
```

Lần chạy đầu tự tạo dữ liệu mẫu (công ty 103 người). Trên Windows có thể bấm đúp `start.bat`.
Tài khoản chạy thử xem ở [CLAUDE.md](CLAUDE.md); **đổi hết mật khẩu mẫu trước khi cho người thật dùng.**

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy để phát triển (API :3001, giao diện :5173) |
| `npm run check` | Kiểm tra tự động phía máy chủ (phân quyền, lương, đơn từ, tuyển dụng, bảo mật, sao lưu) |
| `npm run check:ui` | Kiểm tra giao diện trên trình duyệt thật (Edge/Chrome), kèm độ tương phản màu |
| `npm run seed` | Xóa toàn bộ dữ liệu và tạo lại dữ liệu mẫu |

## Cấu hình

Biến môi trường (email SMTP, cổng, HTTPS, sao lưu…) và cách đưa lên mạng: xem [DEPLOY.md](DEPLOY.md).

## Tài liệu

- [CLAUDE.md](CLAUDE.md): cấu trúc mã, quy tắc phân quyền và nghiệp vụ.
- [DESIGN.md](DESIGN.md): giao diện, màu, biểu tượng, điện thoại.
- [MEMORY.md](MEMORY.md): các quyết định và lịch sử.
- Trong app: menu tên người dùng → **Hướng dẫn sử dụng** (nội dung theo vai trò).
