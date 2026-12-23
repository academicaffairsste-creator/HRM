# MEMORY.md — Quyết định & lịch sử dự án

Ghi lại *vì sao* dự án được làm như hiện tại, để người (hoặc Claude) sửa sau không phải đoán. Thêm mục mới ở đầu mỗi phần, ghi ngày.

## Bối cảnh

- Mục tiêu: gói các tác vụ HR vào một web app gọn, nhiều người cùng dùng bằng tài khoản được cấp.
- Phân quyền theo yêu cầu: **trưởng phòng chỉ vào được phần Tuyển dụng**, các phần khác chỉ đội HR được vào.
- Thiết kế gốc: `design/HRM App Standalone.html`. Đây là prototype bundle (React + template "x-dc", dữ liệu giả). File này được giữ nguyên để đối chiếu; muốn xem mã nguồn thì giải nén manifest base64/gzip bên trong.

## Quyết định (2026-12-03)

- **Stack: React 19 + Vite, Express 5, SQLite qua `node:sqlite`.** Không cần build native trên Windows (better-sqlite3 hay lỗi build) và không cần dịch vụ ngoài. Một lệnh `npm start` chạy cả API lẫn client. Muốn chuyển sang Postgres thì chỉ cần thay `db.js` (helper `all/get/run/tx`).
- **Xác thực: JWT trong cookie httpOnly, hạn 12h.** Không cho tự đăng ký: chỉ `admin` tạo tài khoản ở mục Tài khoản. Sai mật khẩu 5 lần thì khóa 5 phút theo cặp user+IP (giữ trong bộ nhớ, reset khi khởi động lại server).
- **Ba vai trò:** `admin` (HR + quản lý tài khoản), `hr`, `manager`. Quyền kiểm tra ở server (`requireModule`); client chỉ ẩn menu.
- **Trưởng phòng gắn với một phòng ban.** Trưởng phòng chỉ thấy và duyệt yêu cầu của phòng mình (ngoài ra thấy những yêu cầu tự tạo). Lý do: wireframe cho thấy trưởng phòng ghi yêu cầu và duyệt JD do TA soạn.
- **Luồng tuyển dụng hai chiều:** trưởng phòng gửi yêu cầu, TA soạn JD và gửi duyệt, trưởng phòng duyệt hoặc trả lại kèm ghi chú, HR đóng tuyển. Wireframe chỉ có nút chuyển vai trò để demo; app thật xác định vai trò theo tài khoản.
- **Chấm công:** import log thô (mã NV, ngày, giờ vào, giờ ra, tùy chọn nghỉ phép). Có bước ghép cột để dùng được với file của nhiều loại máy (ZKTeco, Ronald Jack…). Quy tắc tính hiện tại: ngày có cả giờ vào và giờ ra thì tính 1 công; thiếu một trong hai thì là ngoại lệ; thời gian ngoài 9h (8h làm + 1h nghỉ trưa) tính OT, làm tròn xuống 30 phút. Ngày có nhiều lần quẹt thẻ thì lấy lần vào sớm nhất và lần ra muộn nhất. Bước "Kiểm tra" chạy thử (`dryRun`) rồi mới lưu. Kỳ đã khóa thì không import được.
- ~~Lương: khấu trừ cố định 10%~~ → thay bằng bộ tính lương theo file "Data SCA" (2026-12-03, xem bên dưới).
- **Email giả lập:** ghi vào bảng `outbox`, chưa có SMTP. Nhắc lịch học chạy lúc khởi động và mỗi giờ: 2 ngày trước ngày 1 của tháng bắt đầu khóa học, mỗi chương trình nhắc một lần; dời lịch thì nhắc lại.
- **Đào tạo theo tháng** (giống timeline 12 tháng của wireframe), chưa có ngày cụ thể cho từng buổi.
- **Font: Arial cho toàn app** (theo yêu cầu, thay cho Cormorant Garamond / Be Vietnam Pro). Không tải Google Fonts nữa.
- **Excel xử lý ở trình duyệt** bằng `read-excel-file` và `write-excel-file`, import động. Không dùng SheetJS bản npm vì có lỗ hổng chưa vá.

## Quyết định (2026-12-03, đợt 2: theo file "Data SCA - Copy.xlsx")

- **File SCA chỉ còn tiêu đề và cột phân loại**, các cột tiền đều trống (đã xóa trước khi gửi). Vì vậy công thức lương được dựng theo tên cột và luật VN chứ không đối chiếu được với số thật. Cần kế toán đối chiếu một tháng thật trước khi dùng.
- **Cấu trúc lương theo file:** LCB + HSCV (= Tổng TN), 6 phụ cấp (Cơm, Xăng xe, Đi lại/Gửi xe, Điện thoại, Nhà ở, PC khác). Tất cả chia theo công: × công tính lương / công chuẩn (thứ 2–thứ 6 trong tháng). 7 loại thưởng; OT chia phần chịu thuế và không chịu thuế; trợ cấp không thuế, chi hộ, điều chỉnh trước thuế; cộng/trừ khác sau thuế.
- **Các giả định tính lương** (sửa trong `payroll-rules.js` nếu công ty làm khác):
  - Công chuẩn = số ngày thứ 2–thứ 6. Nếu công ty tính 26 công thì đổi `standardDays`.
  - BH NLĐ 8 / 1,5 / 1%, công ty 17,5 / 3 / 1% + KPCĐ 2%, trên "lương đóng BH" (mặc định = LCB). Trần BHXH/BHYT = 20 × lương cơ sở, trần BHTN = 20 × lương tối thiểu vùng. Nghỉ không lương ≥ 14 ngày trong tháng thì không đóng. Trạng thái N/TS/KL thì không đóng.
  - OT: giờ mặc định lấy từ chấm công, đơn giá = (LCB + HSCV) / công chuẩn / 8; 100% chịu thuế, 50% chênh lệch (ca 150%) không chịu thuế. Nếu file import có số giờ hoặc số tiền OT thì dùng số trong file (kể cả 0).
  - Thuế: lũy tiến sau giảm trừ bản thân, người phụ thuộc và BH; "Cố định 10%" khấu trừ 10% khi thu nhập chịu thuế ≥ 2 triệu; phụ cấp cơm ≤ 730.000đ/tháng không tính thuế.
  - Mốc luật: trước 2026 dùng 11tr / 4,4tr và biểu 7 bậc; từ kỳ 2026-01 dùng 15,5tr / 6,2tr và biểu 5 bậc (NQ 110/2025, Luật TNCN sửa đổi 2025). Lương tối thiểu vùng I 2026 = 5,31tr. **Các con số này lấy theo hiểu biết của Claude, cần kế toán xác nhận.**
- **Import lương:** một file có cột như SCA. Cột cố định (LCB, phụ cấp, BHXH, Mức thuế suất, Miền, Cấp bậc…) cập nhật vào hồ sơ. Cột biến động (thưởng, OT, điều chỉnh…) lưu cho kỳ đang chọn. Nếu file có cột "Tháng" (dạng 2026.04) thì chỉ lấy dòng của kỳ đó, nên import thẳng được file tổng hợp nhiều tháng. Ô trống không ghi đè.
- **Chấm công 2 loại file:** (1) log xuất từ máy, có bước ghép cột; (2) file mẫu theo tháng: Mã NV, Họ tên, Phòng, cột 1–31, OT. Một file có thể nhiều sheet (mỗi sheet một tháng, tháng nhận từ tên sheet, dòng tiêu đề hoặc tên file), hoặc kéo nhiều file cùng lúc. Ký hiệu ô: X, X/2, P, P/2, L, CT, KL, O, TS, hoặc số 0,5/1.
- **Tuyển dụng:** trưởng phòng bắt buộc ghi "Mô tả công việc" và "Yêu cầu ứng viên" mới gửi được cho TA. TA bấm "✦ Gợi ý tạo JD" để dựng JD từ nội dung đó theo mẫu, chưa dùng AI. TA sửa rồi bấm "Gửi JD", trưởng phòng nhận thông báo (chuông trong app) và email kèm nội dung JD.
- **Công ty giả lập:** 103 người (96 đang làm, 7 đã nghỉ, 1 thai sản, 1 nghỉ giữa tháng 12), 8 phòng ban, mã NV dạng số 11001… giống SCA. Có 3 tháng chấm công, 2 tháng đã gửi phiếu lương, 5 yêu cầu tuyển dụng ở các trạng thái khác nhau.
- **Schema v2:** DB cũ (v1) bị xóa và tạo lại dữ liệu mẫu khi khởi động (`PRAGMA user_version`). Sau này đổi schema thì viết migration thật, vì DB đã có dữ liệu thật.

## Việc còn mở / ý tưởng

- Kế toán đối chiếu `payroll-rules.js` với một tháng lương thật (nhất là công chuẩn, OT, mốc luật 2026).
- Màn hình chỉnh mốc luật (giảm trừ, biểu thuế) thay vì sửa code.
- Xem và sửa từng ngoại lệ chấm công (hiện chỉ có tổng số).
- Gợi ý JD bằng AI thật (Claude API) thay cho mẫu cố định.
- Lịch buổi học theo ngày; danh sách ứng viên và lịch phỏng vấn (wireframe có nhắc "Phỏng vấn 3 ứng viên").

## Lịch sử

- 2026-12-23: Theo yêu cầu, trưởng phòng được duyệt đơn nghỉ phép / làm thêm giờ của nhân viên phòng mình (module `requests`, lọc theo phòng ở server); HR vẫn duyệt được tất cả. Quy tắc "manager chỉ vào Tuyển dụng" đã đổi thành "Tuyển dụng + Đơn từ". Smoke test 140 kiểm tra.
- 2026-12-23: Nhóm 5 (chất lượng): `npm run check:ui` (trình duyệt thật: lỗi script, tràn ngang, tên cho nút/ô nhập, bàn phím với hộp thoại, giao diện tối, độ tương phản), sửa màu muted-2/danger chưa đạt, skip link, bẫy Tab trong hộp thoại, dòng bảng bấm bằng Enter, trang Hướng dẫn sử dụng theo vai trò, README.md. Chưa làm được: thử trên iPhone thật.
- 2026-12-23: Nhóm 4 (nghiệp vụ còn thiếu): vai trò Nhân viên tự xem (/ca-nhan), đơn nghỉ phép / làm thêm giờ do HR duyệt (/don-tu), danh sách việc vào/nghỉ việc trong hồ sơ, tuyển dụng nối tiếp tới kết quả phỏng vấn → offer → tiếp nhận thành nhân viên. users được dựng lại để thêm vai trò `employee` (migration trong db.js). Smoke test 136 kiểm tra. Chưa làm: trưởng phòng duyệt đơn (đụng quy tắc manager chỉ vào Tuyển dụng), quên mật khẩu qua email.
- 2026-12-03 (đợt 2): Bộ tính lương theo file "Data SCA"; import/xuất Excel cùng cột; chấm công theo file mẫu tháng (nhiều sheet, nhiều file); tuyển dụng thêm mô tả công việc và yêu cầu ứng viên, "Gợi ý tạo JD", thông báo trong app + email (SMTP); công ty giả lập 103 người; smoke test 35 kiểm tra.
- 2026-12-03: Đổi toàn bộ font sang Arial; tiêu đề và số liệu in đậm để giữ thứ bậc chữ.
- 2026-12-03: Theo yêu cầu, app phủ toàn trang thay vì nằm trong khung bo góc giữa màn hình như wireframe.
- 2026-12-03: Dựng toàn bộ app từ wireframe gồm 6 module + Tài khoản, phân quyền 3 vai trò, animation chuyển trang, smoke test 28 kiểm tra (đạt).
