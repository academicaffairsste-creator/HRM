# Triển khai & vận hành

Dành cho người đưa HRM vào dùng thật. Trong quá trình chạy thử trên máy cá nhân thì chỉ cần `start.bat`.

## 1. Trước khi cho người thật dùng

- [ ] Xóa dòng `set "DEMO_ACCOUNTS=1"` trong `start.bat` (danh sách tài khoản chạy thử ở trang đăng nhập sẽ biến mất). Danh sách này vốn chỉ hiện những tài khoản chưa đổi mật khẩu mẫu.
- [ ] Đăng nhập `admin`, đổi mật khẩu; đổi hoặc khóa các tài khoản mẫu (`hr.lan`, `tp.*`) ở **Tài khoản**.
- [ ] Cấp tài khoản thật. Người dùng sẽ bị buộc đặt mật khẩu riêng ở lần đăng nhập đầu. Admin cấp lại mật khẩu cũng như vậy, và các phiên đang mở của người đó bị đăng xuất.
- [ ] Xóa `tai-khoan.txt` (nếu có), kiểm tra `smtp.local.bat` không bị đưa lên Git (đã nằm trong `.gitignore`).
- [ ] Đặt biến môi trường `JWT_SECRET` (chuỗi ngẫu nhiên dài). Nếu không đặt, server tự sinh và lưu ở `data/.jwt-secret`: cần chép cùng `data/` khi chuyển máy.
- [ ] Chạy sau HTTPS (mục 2).

## 2. HTTPS

Server chỉ nói HTTP. Khi mở ra ngoài máy cá nhân, đặt một reverse proxy có chứng chỉ ở phía trước. Ví dụ với Caddy (tự xin chứng chỉ Let's Encrypt), file `Caddyfile`:

```
hrm.congty.vn {
    reverse_proxy localhost:3001
}
```

Chạy app với:

```
NODE_ENV=production      # cookie đăng nhập chỉ đi qua HTTPS (Secure) + gửi HSTS
TRUST_PROXY=1            # để nhật ký ghi đúng IP người dùng và chống dò mật khẩu theo IP
PORT=3001
```

Nếu chạy production mà chưa có HTTPS (ví dụ thử trong mạng nội bộ) thì đặt `COOKIE_SECURE=false`, nếu không trình duyệt sẽ không lưu cookie đăng nhập.

Nên chỉ mở cổng của proxy (443) ra ngoài; không mở trực tiếp cổng 3001.

## 3. Dữ liệu và sao lưu

Toàn bộ dữ liệu nằm trong thư mục `data/` (đặt chỗ khác bằng `DATA_DIR`):

| Đường dẫn | Nội dung |
|---|---|
| `data/hrm.db` | Cơ sở dữ liệu SQLite (nhân sự, lương, chấm công, tài khoản, nhật ký) |
| `data/uploads/` | File tải lên: CV ứng viên, tài liệu hồ sơ |
| `data/backups/` | Bản sao lưu `hrm.db` |
| `data/.jwt-secret` | Khóa ký phiên đăng nhập (nếu không đặt `JWT_SECRET`) |

- **Tự động:** server sao lưu `hrm.db` mỗi ngày vào `data/backups/` (giữ 14 bản gần nhất).
- **Thủ công:** Tài khoản → **Sao lưu** → *Sao lưu ngay* (giữ 10 bản), và có nút tải về.
- Bản sao nằm cùng ổ đĩa với dữ liệu nên **chưa đủ** khi hỏng ổ. Định kỳ chép thư mục `data/` (hoặc ít nhất `backups/` và `uploads/`) sang ổ khác hoặc dịch vụ lưu trữ.
- `data/` chứa dữ liệu lương và cá nhân: giới hạn quyền truy cập thư mục, mã hóa ổ đĩa nếu có thể. Bản sao lưu tải về cũng nhạy cảm như dữ liệu gốc.

### Khôi phục

1. Tắt server (đóng cửa sổ `start.bat` hoặc dừng tiến trình).
2. Chép `data/hrm.db` hiện tại đi chỗ khác để giữ lại.
3. Xóa `data/hrm.db-wal` và `data/hrm.db-shm` nếu có.
4. Chép bản sao muốn khôi phục (`data/backups/hrm-AAAAMMDD-HHMMSS-*.db`) thành `data/hrm.db`.
5. Chạy lại server. Nếu cần, chép lại `data/uploads/` tương ứng.

## 4. Nhật ký thao tác

Tài khoản → **Nhật ký thao tác** (chỉ admin): ghi ai, lúc nào, làm gì (đăng nhập đúng/sai, đổi mật khẩu, import chấm công và lương, sửa khoản lương, gửi phiếu lương, sửa hồ sơ, duyệt CV, gửi thư mời, cấp tài khoản…). Không ghi mật khẩu và không ghi nội dung dữ liệu, chỉ tên các trường được gửi. Giữ 1 năm.

## 5. Cập nhật phiên bản

```
git pull
npm install
npm run check    # nên chạy trước khi khởi động lại
npm run build
```

Sau đó khởi động lại server. Cột và bảng mới được thêm tại chỗ, không xóa dữ liệu (xem `addColumn` trong `server/db.js`). **Sao lưu trước khi cập nhật.**
