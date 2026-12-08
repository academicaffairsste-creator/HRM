# Data Model · HRM Web App

Tài liệu mô hình dữ liệu của app, gồm 3 file:

| File | Nội dung |
|---|---|
| `README.md` | Mô tả từng thực thể, quan hệ, giá trị hợp lệ, quy tắc nghiệp vụ và đề xuất cho bản chính thức |
| `erd.mmd` | Sơ đồ quan hệ (ERD) dạng Mermaid |
| `schema.sql` | DDL SQLite hiện hành, trích nguyên văn từ `data/hrm.db` (schema v2) |

Nguồn gốc định nghĩa là `server/db.js`; sửa schema thì sửa ở đó rồi cập nhật lại 3 file này.

> ⚠ Thư mục `data/` đang nằm trong `.gitignore` (vì chứa database và file upload). Muốn đưa tài liệu này vào git thì chuyển `data/model/` sang chỗ khác (ví dụ `docs/data-model/`) hoặc thêm dòng `!data/model/` vào `.gitignore`.

## 1. Tổng quan

```
                     ┌──────────┐
          ┌──────────│  USERS   │──────────┐   tài khoản đăng nhập (admin / hr / manager)
          │          └──────────┘          │
   tạo / soạn JD          │ nhận           │ khóa kỳ, gửi phiếu
          ▼               ▼                ▼
 RECRUITMENT_REQUESTS  NOTIFICATIONS    PERIODS ─────────────┐
                       OUTBOX (email)      │ YYYY-MM         │
                                           ▼                 ▼
 ┌───────────┐   1─n   ATTENDANCE   PAYROLL_INPUTS   PAYSLIPS
 │ EMPLOYEES │───────► (công/kỳ)    (biến động/kỳ)   (kết quả/kỳ)
 └───────────┘───► CONTRACTS, DOCUMENTS
       ┊ employee_code
 TRAINING_PROGRAMS 1─n TRAINING_PARTICIPANTS
```

Hai nhóm dữ liệu tách bạch:

- **Người dùng hệ thống (`users`)**: ai được đăng nhập và với quyền gì.
- **Nhân sự (`employees`)**: hồ sơ, lương, chấm công. Hai bảng **không có khóa ngoại** với nhau. Một trưởng phòng vừa có tài khoản `users` vừa có hồ sơ `employees`, nối với nhau qua email nếu cần. Lý do: không phải nhân viên nào cũng có tài khoản, và tài khoản quản trị có thể không phải nhân viên.

Quy ước chung:

| Kiểu | Định dạng |
|---|---|
| Tiền | VND, số nguyên (cột `REAL`) |
| Ngày | `'YYYY-MM-DD'` (TEXT) |
| Kỳ công/lương | `'YYYY-MM'` (TEXT) |
| Thời điểm | `datetime('now')`: UTC, `'YYYY-MM-DD HH:MM:SS'` |
| Boolean | `INTEGER` 0/1 |

## 2. Thực thể

### 2.1 `users`: tài khoản

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | INTEGER PK | |
| `username` | TEXT UNIQUE NOCASE | 3–40 ký tự `[a-zA-Z0-9._-]` |
| `password_hash` | TEXT | bcrypt, cost 10 |
| `full_name`, `email` | TEXT | email dùng nhận thông báo |
| `role` | TEXT | `admin` · `hr` · `manager` |
| `department` | TEXT | **bắt buộc** khi `role = manager`, dùng để giới hạn dữ liệu tuyển dụng |
| `active` | INTEGER | 0 thì không đăng nhập được |

**Quyền theo vai trò** (`MODULES` trong `server/auth.js`):

| Vai trò | Module |
|---|---|
| `admin` | dashboard, attendance, recruitment, payroll, training, profiles, accounts |
| `hr` | như admin, trừ accounts |
| `manager` | chỉ recruitment, và chỉ các yêu cầu có `department` = phòng của mình (hoặc do mình tạo) |

### 2.2 `employees`: hồ sơ nhân viên và lương cố định

Một dòng là một nhân viên, gồm cả người đã nghỉ (`status = 'left'`). Nhóm cột lương ánh xạ với file **"Data SCA"**:

| Cột | Cột trong file SCA | Ghi chú |
|---|---|---|
| `code` UNIQUE | Mã NV | dạng số `11001…` |
| `region` | Miền | `MNA` (Nam) · `MBA` (Bắc), quyết định lương tối thiểu vùng (trần BHTN) |
| `grade` | Cấp bậc | L1.1, L2.1, T6… |
| `level` | Vị trí công việc | Staff, PG/PB, Sup, TL, ASM, Mgr, Exec, Intern, CTV |
| `join_date` / `leave_date` | Ngày bắt đầu / Ngày nghỉ việc | quyết định nhân viên có trong bảng lương kỳ nào |
| `lcb`, `hscv` | LCB, HSCV | Tổng TN = lcb + hscv |
| `meal`, `fuel`, `travel`, `phone_allowance`, `housing`, `other_allowance` | Cơm, Xăng xe, Đi lại / Gửi xe, Điện thoại, Nhà ở, PC khác | mức cố định/tháng, chia theo công khi tính |
| `insurance_salary` | (Lương đóng BH) | 0 = dùng `lcb` |
| `insurance_status` | BHXH | `Y` có đóng · `N` không · `TS` thai sản · `KL` không lương · `TN` |
| `tax_method` | Mức thuế suất | `progressive` (Lũy Tiến) · `flat10` (Cố định 10% / TS 10%) |
| `dependents` | (Số người phụ thuộc) | giảm trừ gia cảnh |
| `union_member` | (Đoàn viên) | 1 thì trừ đoàn phí 1% |

Thông tin cá nhân: `full_name, department, position, dob, id_number (CCCD), email, phone, bank_account`. Giao diện che CCCD, SĐT và số tài khoản cho đến khi bấm hiện.

### 2.3 `contracts`, `documents`

- `contracts`: nhiều hợp đồng cho mỗi nhân viên (thử việc, 12/24 tháng, không thời hạn, cam kết bảo mật). `end_date = NULL` là không thời hạn. Dashboard đếm hợp đồng có `end_date` trong 30 ngày tới.
- `documents`: bản scan đã ký. File nằm ở `data/uploads/<stored_name>` (tên UUID); `name` là tên gốc. Tối đa 15 MB/file; định dạng PDF, ảnh, Word, Excel.

### 2.4 `periods`: kỳ công / lương

Khóa chính `period = 'YYYY-MM'`. `locked = 1` thì không import chấm công được nữa; bảng lương hiện cảnh báo khi kỳ chưa khóa. `records` = số dòng đọc được ở lần import gần nhất.

### 2.5 `attendance`: tổng hợp công theo kỳ

Một dòng cho mỗi `(period, employee_id)` (UNIQUE). Mỗi lần import, toàn bộ dữ liệu của kỳ đó được **thay thế**.

| Cột | Ý nghĩa | Ký hiệu trong file mẫu tháng |
|---|---|---|
| `work_days` | ngày đi làm | `X`=1, `X/2`=0,5, `CT`=1, số 0,5/1 |
| `leave_days` | phép năm có lương | `P`=1, `P/2`=0,5 |
| `holiday_days` | lễ, Tết có lương | `L` |
| `unpaid_days` | không lương / ốm hưởng BHXH / thai sản | `KL`, `O`, `TS` |
| `ot_hours` | giờ làm thêm | cột "OT (giờ)" |
| `exceptions` | ô không hợp lệ hoặc thiếu giờ vào/ra | |
| `source` | `monthly` (file mẫu tháng) · `machine` (log máy chấm công) | |

**Công tính lương = work_days + leave_days + holiday_days.**

Với log máy: ngày có cả giờ vào và giờ ra thì tính 1 công; thiếu một trong hai thì là ngoại lệ. OT = thời gian vượt 9 giờ (8 giờ làm + 1 giờ nghỉ), làm tròn xuống 30 phút.

### 2.6 `payroll_inputs`: khoản biến động theo tháng

Khóa `(period, employee_id)`; cột `data` là JSON. Chỉ nhận các key trong danh sách cho phép (`MONTHLY` trong `server/routes/payroll.js`):

| Key | Cột trong file SCA |
|---|---|
| `workDaysOverride` | Công tính lương (ghi đè chấm công) |
| `bonusSales`, `bonusExpansion`, `bonusSupport`, `bonusExcellent`, `bonusPerformance`, `bonusOther`, `bonus13th` | Doanh số, Mở rộng, Hỗ trợ, NV Xuất sắc, Thưởng Performance, Thưởng khác, Thưởng tháng 13 |
| `otTaxableHours`, `otTaxable`, `lumpTaxable` | Số giờ OT_thuế, OT_thuế, Khoán _thuế |
| `otNonTaxHours`, `otNonTax` | Số giờ OT_không thuế, OT_không thuế |
| `severanceNonTax`, `paidOnBehalf`, `pretaxAdjust` | Trợ cấp thôi việc/TN không thuế khác, Chi hộ, ĐC TN trước thuế |
| `insuranceAdjustEmployee`, `insuranceAdjustCompany` | Điều chỉnh BHXH_NLĐ, Điều chỉnh BHXH_CTY |
| `otherAdd`, `otherAddNote`, `otherDeduct` | Các khoản cộng khác, Diễn giải, Các khoản trừ khác (sau thuế) |

Import Excel **gộp** key mới vào JSON đang có (ô trống không ghi đè); màn hình "Sửa khoản tháng" **thay** toàn bộ JSON.

### 2.7 `payslips`: phiếu lương đã gửi

Ảnh chụp kết quả tính tại thời điểm gửi: `gross`, `deduction` (BH + đoàn phí + thuế), `net` (thực lãnh) và `detail` (JSON đầy đủ của `computePayslip()`). Một dòng cho mỗi `(period, employee_id)`; gửi lại thì ghi đè. Bảng lương trên màn hình luôn **tính lại trực tiếp** từ `employees` + `attendance` + `payroll_inputs`. `payslips` chỉ là lịch sử đã gửi.

### 2.8 `recruitment_requests`: yêu cầu tuyển dụng và JD

Vòng đời (CHECK constraint):

```
draft ──(TP gửi)──► submitted ──(TA lưu JD)──► jd_draft ──(TA gửi JD)──► jd_pending
                        ▲                                                  │
                        └───────────── jd_rejected ◄──(TP trả lại + ghi chú)┤
                                                                           ▼
                                                    closed ◄──(HR đóng)── recruiting ◄──(TP duyệt)
```

| Nhóm cột | Người ghi |
|---|---|
| `position, quantity, department, salary_range, needed_by, reason` | Trưởng phòng (department bị ép = phòng của TP) |
| `job_description`, `candidate_profile` | Trưởng phòng, **bắt buộc** khi gửi |
| `jd_description, jd_requirements, jd_benefits, jd_author_id` | TA (HR) |
| `review_note` | Trưởng phòng khi trả lại / duyệt |

Mỗi lần đổi trạng thái đều tạo `notifications` (và email qua `outbox`): gửi yêu cầu thì báo cho HR; gửi JD thì báo cho trưởng phòng; duyệt hoặc trả lại thì báo cho HR.

### 2.8b `dim_candidate`: ứng viên đọc từ CV

Mỗi dòng là một CV PDF của một vị trí đang tuyển (`request_id` → `recruitment_requests`, xóa yêu cầu thì xóa theo). Cột thông tin: `full_name, email, phone, dob, gender, address, linkedin, position, years_experience, education, experience, skills, languages, certificates` (đều cho phép NULL). Cột file: `file_name, stored_name, file_hash` (duy nhất theo yêu cầu, chặn CV trùng), `parse_note, uploaded_by, created_at`. HR quản lý; trưởng phòng chỉ thấy CV đã được gửi cho phòng mình.

Cột quy trình: `stage` (`new → sent → approved | rejected → invited`), `priority` (1–3, NULL = tự động), `review_note, interview_at, interview_place, invited_at, cv_text`. Từ khóa sàng lọc nằm ở `recruitment_requests.screen_keywords`.

### 2.9 `training_programs`, `training_participants`

- Chương trình xếp theo tháng (`year`, `from_month`–`to_month`), không theo ngày.
- Học viên nối với nhân viên qua `employee_code`, **không có khóa ngoại**, vì danh sách import từ Excel có thể chứa mã chưa có trong hồ sơ.
- Nhắc lịch: 2 ngày trước ngày 1 của `from_month`, mỗi chương trình nhắc một lần. Cờ đã nhắc lưu ở `settings['training.reminded.<id>']`; dời lịch thì cờ bị xóa.

### 2.10 `notifications`, `outbox`, `settings`

- `notifications`: thông báo trong app (chuông). `read_at = NULL` là chưa đọc; index `(user_id, read_at)`.
- `outbox`: mọi email. `status`: `queued`, rồi `sent` / `failed` (có `error`), hoặc `logged` khi server chưa cấu hình SMTP.
- `settings`: key/value JSON: `training.remind` (bật/tắt nhắc lịch), `training.reminded.<id>`.

## 3. Tính lương: dữ liệu vào và ra

```
employees (cố định) ─┐
attendance (công)   ─┼─► computePayslip(period, …)  ──► bảng lương / xuất Excel / payslips.detail
payroll_inputs (tháng)┘        server/payroll-rules.js
                               RULE_SETS theo kỳ (giảm trừ, biểu thuế, lương cơ sở, lương tối thiểu vùng)
```

Kết quả (`payslips.detail`): `paidDays, standardDays, lcbByDays, hscvByDays, incomeByDays, fixedAllowances{}, allowances{}, totalAllowance, bonuses{}, totalBonus, otHours, otTaxable, otNonTax, lumpTaxable, totalOvertime, grossIncome, taxableIncome, assessable, tax, employee{bhxh,bhyt,bhtn,adjust}, employeeInsurance, unionFee, company{bhxh,bhyt,bhtn,adjust,kpcd}, companyInsurance, companyCost, netIncome, otherAdd, otherDeduct, takeHome`.

## 4. Ràng buộc và bất biến

1. `users.role = 'manager'` thì `department` NOT NULL (kiểm tra ở API).
2. `attendance (period, employee_id)`, `payroll_inputs (period, employee_id)` và `payslips (period, employee_id)` đều duy nhất.
3. Không import chấm công vào kỳ có `periods.locked = 1`.
4. Nhân viên có trong bảng lương kỳ P khi `join_date ≤ cuối P`, `leave_date` NULL hoặc `≥ đầu P`, và đang làm hoặc có `leave_date`.
5. Xóa `employees` thì xóa luôn contracts, documents, attendance, payroll_inputs, payslips (ON DELETE CASCADE). Thực tế app không xóa nhân viên mà chỉ đổi `status = 'left'`.
6. Mỗi thay đổi schema phải tăng `SCHEMA_VERSION` trong `db.js`.

## 5. Đề xuất cho bản chính thức (chưa làm)

Schema hiện tại đủ cho bản demo. Trước khi dùng với dữ liệu thật, nên bổ sung:

| # | Đề xuất | Lý do |
|---|---|---|
| 1 | **`salary_history`** (employee_id, effective_from, lcb, hscv, các phụ cấp, insurance_salary…) thay cho cột lương trên `employees` | Hiện sửa lương là ghi đè. Tính lại tháng cũ sẽ ra số mới, và không biết lương tăng từ khi nào. File SCA có cột "LCB cũ / Công cũ", tức là có nhu cầu này. |
| 2 | **`departments`** (id, name, manager_user_id) và đổi các cột `department` TEXT thành khóa ngoại | Tránh lệch tên phòng giữa `users` và `employees`; trưởng phòng gắn chặt với phòng ban. |
| 3 | `users.employee_id` FK (NULL được) | Nối tài khoản với hồ sơ nhân viên mà không phải dựa vào email. |
| 4 | **`dependents`** (employee_id, họ tên, quan hệ, MST, từ tháng, đến tháng) | Người phụ thuộc thay đổi theo thời gian; quyết toán thuế cần chi tiết. |
| 5 | **`attendance_days`** (period, employee_id, day, code, in, out) | Hiện chỉ lưu tổng; không xem hoặc sửa được từng ngày ngoại lệ. |
| 6 | `payslips.status` (draft / approved / sent) + `approved_by` | Có bước duyệt bảng lương trước khi gửi. |
| 7 | **`audit_log`** (user_id, action, entity, entity_id, before, after, at) | Lương và hồ sơ là dữ liệu nhạy cảm; cần biết ai sửa gì, khi nào. |
| 8 | **`payroll_rules`** (from_period, JSON tham số) thay cho `RULE_SETS` trong code | HR hoặc kế toán tự cập nhật mốc luật mà không cần sửa code. |
| 9 | `candidates`, `interviews` (gắn với `recruitment_requests`) | Wireframe có "Phỏng vấn 3 ứng viên" nhưng chưa có dữ liệu ứng viên. |
| 10 | `training_sessions` (program_id, ngày, giờ, địa điểm) | Nhắc lịch theo buổi học thật thay vì ngày 1 của tháng. |
| 11 | Mã hóa `id_number`, `bank_account` ở mức cột; chuyển sang PostgreSQL khi nhiều người dùng đồng thời | Bảo vệ dữ liệu cá nhân (NĐ 13/2023); SQLite chỉ cho một tiến trình ghi tại một thời điểm. |

Muốn triển khai đề xuất nào thì bắt đầu từ #1 và #2. Hai mục này ảnh hưởng trực tiếp đến độ chính xác của lương.
