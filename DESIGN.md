# DESIGN.md — Hệ thống giao diện HRM

Nguồn: wireframe `design/HRM App Standalone.html`. Phong cách: ấm, nhẹ, "editorial": nền giấy kem, xanh rêu (sage) làm màu chính, đất nung (terracotta) làm màu nhấn, tiêu đề serif lớn, nhãn chữ hoa giãn cách rộng. Mọi token nằm trong `:root` của `client/src/styles.css`.

## Màu

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--sage` | `#4a5a45` | Màu chính: nút chính, logo, mục đang chọn, ngày hôm nay, thẻ nổi bật (`.gc`) |
| `--sage-dark` | `#3b4837` | Hover nút chính, chữ trên tag xanh |
| `--sage-mid` / `--sage-soft` | `#6b7a64` / `#7a8a6c` | Thanh tiến độ, thanh lịch đào tạo |
| `--sage-tint` | `#d6d8c8` | Nền icon tròn, tag trạng thái tốt (`.tg.g`) |
| `--terra` | `#b9886a` | Màu nhấn: nút phụ quan trọng (`.btn.tc`), nhãn `.sub`, chấm sự kiện lịch, viền placeholder |
| `--terra-tint` / `--terra-ink` | `#ecd9c8` / `#7a5238` | Tag cảnh báo/đang xử lý (`.tg`) |
| `--page` | `#e9e3da` | Nền ngoài khung app |
| `--paper` | `#f7f3ec` | Nền khung app, modal |
| `--rail` | `#f1ece2` | Sidebar trái, cột tab phải |
| `--card` | `#fbf8f3` | Thẻ (`.card`) |
| `--line` … `--line-3` | `#e7dfd1` `#e0d6c5` `#eee6d8` | Viền thẻ, kẻ bảng |
| `--ink` / `--ink-strong` | `#2b2b26` / `#1d1d1a` | Chữ thường / tiêu đề |
| `--muted` / `--muted-2` | `#6b6a5f` / `#8a8576` | Nhãn, chú thích |
| `--danger` | `#a44a3f` | Lỗi, toast lỗi (bổ sung, wireframe không có) |

Quy ước tag: `.tg.g` (xanh) = xong/tốt ("Đã ký", "Đang tuyển", "Đã gửi"); `.tg` (đất nung) = cần chú ý ("Gấp", "Chờ duyệt", "n lỗi"); `.tg.n` (xám) = trung tính ("Nháp", "Đã đóng", "Chưa gửi").

## Chữ

- **Toàn bộ app dùng Arial** (dự phòng Helvetica, sans-serif), theo yêu cầu ngày 2026-12-03. Không tải web font: Arial có sẵn trên máy và hiển thị đủ tiếng Việt. Wireframe gốc dùng Cormorant Garamond (tiêu đề) và Jost (nội dung).
- **Tiêu đề, số liệu**: Arial đậm 700. `h1` 42px/1.1 (letter-spacing −0.5px), `h2` 24px, `h3` 18px, `.num` 28px.
- **Nội dung**: Arial 400, cỡ cơ sở 14px.
- **Nhãn** (`.lb`, `.fl`, `th`): 11px, chữ hoa, `letter-spacing` 1.5–2px, màu muted.
- **Phụ đề trang** (`.sub`): 11px, chữ hoa, `letter-spacing: 5px`, màu terracotta, dạng "Import · Kiểm tra · Khóa kỳ".

## Bố cục

- App phủ toàn trang (100% rộng × 100dvh), không còn khung bo góc như wireframe; chỉ vùng chính cuộn. *Khác wireframe theo yêu cầu, 2026-12-03.*
- **Sidebar trái** 104px: khối logo "HR" xanh bo góc dưới phải; mục điều hướng 80px gồm icon và nhãn chữ hoa 10px.
- **Vùng chính**: padding 26×32, các khối cách nhau 20px. Mỗi trang mở đầu bằng `PageHead`: `h1` + `.sub` bên trái, thao tác bên phải.
- **Cột tab phải** 70px: số thứ tự "01–07" serif kèm nhãn nhỏ. Ẩn dưới 1200px; ẩn với trưởng phòng vì chỉ có một mục.
- Thẻ bo 20px, nút và chip bo tròn hẳn (999px), input bo 12px, modal bo 24px.
- Placeholder ảnh (`.ph`) dùng sọc chéo và viền nét đứt terracotta; hình vòm (`.arch`) là motif trang trí.
- Responsive: ≤1000px các hàng `.stack-md` xếp dọc, grid 4 cột còn 2; ≤720px sidebar thành thanh điều hướng dưới đáy và màn đăng nhập ẩn phần hình.

## Thành phần (client/src/components/ui.jsx)

`Bell` (chuông thông báo trên thanh trên cùng, huy hiệu số chưa đọc màu terracotta bật lên bằng spring, mục chưa đọc in đậm trên nền `--hover`), `Modal` / `Dialog` (xác nhận có icon tròn), `Stepper` (các bước 1-2-3, bước xong hiện ✓), `FileDrop` (vùng kéo thả, đổi màu khi kéo file vào), `Collapse`, `Stagger`/`Rise` (cho các phần tử hiện lần lượt), `PageHead`, `Loading` (skeleton shimmer), toast góc phải dưới.

## Chuyển động

Mọi animation dùng `framer-motion`, đường cong chung `EASE = [0.22, 1, 0.36, 1]` (ease-out mềm).

| Nơi | Hiệu ứng |
|---|---|
| Chuyển trang (`Layout.jsx`) | Trang cũ mờ và trượt lên 10px (0.2s), sau đó trang mới hiện từ dưới 18px, bỏ blur 4px (0.42s). `AnimatePresence mode="wait"`; outlet được "đóng băng" khi trang cũ đang thoát |
| Đăng nhập ↔ app | Fade + thu nhỏ nhẹ 0.985; thẻ đăng nhập trượt lên; ô nhập hiện lần lượt; báo lỗi rung ngang |
| Mục điều hướng đang chọn | Nền "pill" trượt sang mục mới (`layoutId`, spring 420/36), cả sidebar và tab phải |
| Thẻ số liệu, việc cần làm, ô thông tin hồ sơ | Hiện lần lượt cách nhau 50ms, trượt lên 14px |
| Thanh tiến độ kỳ lương | Chạy từ 0 đến giá trị thật trong 1.1s |
| Wizard (chấm công, đào tạo) | Bước mới trượt ngang vào, bước cũ trượt ra |
| Phiếu lương bên phải | Lật nhẹ (rotateY) khi đổi nhân viên |
| Thanh lịch đào tạo | Kéo thả; khi thả, thanh trượt về vị trí mới (`layout` spring) |
| Modal, menu, toast | Fade kèm scale/trượt ngắn |
| Hover | Thẻ số liệu và lối tắt nhấc lên 2–3px; dòng bảng, việc cần làm đổi nền |

Người dùng bật "giảm chuyển động" ở hệ điều hành thì `MotionConfig reducedMotion="user"` và media query `prefers-reduced-motion` tắt các chuyển động.

## Nội dung

- Toàn bộ giao diện bằng tiếng Việt. Ngày dạng `DD/MM/YYYY`, kỳ dạng `01–31/12/2026`, tiền dạng "14,5 tr" (bảng) hoặc "14.500.000 đ" (phiếu).
- Thông tin nhạy cảm (CCCD, SĐT, STK) mặc định che `•••`, bấm mới hiện.
- Nút "✦ Gợi ý từ AI" trong wireframe được làm thành "✦ Gợi ý nội dung": điền JD theo mẫu từ thông tin yêu cầu. Hiện chưa gọi AI thật, nên nhãn không ghi "AI".

## Giao diện tối

- Bật/tắt bằng nút ở góc dưới bên trái (`components/ThemeToggle.jsx`); lựa chọn lưu ở `localStorage` (`hrm-theme`), chưa chọn thì theo cài đặt của máy.
- Chỉ đổi token trong `:root[data-theme="dark"]` của `styles.css`. Chữ/viền màu sage dùng `--accent`, chữ trên nền sage dùng `--on-sage`; `--sage` chỉ dùng làm nền.

## Điện thoại (iPhone X trở lên)

- Áp dụng khi rộng ≤ 720px, hoặc màn hình cảm ứng cao ≤ 500px (xoay ngang). Toàn bộ nằm ở khối "Điện thoại" cuối `styles.css`.
- Thanh điều hướng ở đáy: 4 mục đầu + nút "Thêm"; nút sáng/tối chuyển lên góc trên bên trái.
- Chừa safe-area (`viewport-fit=cover` + `env(safe-area-inset-*)`); ô nhập chữ 16px để iOS không tự phóng to; hộp thoại trượt từ đáy.
- `Modal` render vào `document.body` (trang có hiệu ứng filter làm lệch `position: fixed`).

## Ô nhập tiền

- Dùng `components/MoneyInput.jsx` cho mọi ô nhập số tiền VND: tự thêm dấu chấm hàng nghìn khi gõ, giá trị lưu/gửi lên server vẫn là chuỗi số thuần. Hiển thị dùng `vnd()` / `million()` / `num()` trong `lib/format.js` (định dạng `vi-VN`).

## Icon, thương hiệu, biểu đồ

- Biểu tượng dùng `components/Icon.jsx` (không dùng ký tự ✕ ⚠ ✉ hay emoji). Thêm icon mới vào bảng `P` trong file đó.
- Logo: `Brand.jsx` (`BrandMark`, `Wordmark`); favicon là SVG nhúng trong `index.html`.
- Trạng thái trống/lỗi dùng `EmptyState`/`ErrorState`; bảng dài dùng `useSortPage` + `SortTh` + `Pager`.
- Biểu đồ ở `charts.jsx` là SVG thuần, chỉ dùng token màu (tự đổi theo sáng/tối). Số liệu lấy từ `/api/reports` (module `reports`, chỉ HR/admin).
