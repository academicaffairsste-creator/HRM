-- HRM Web App · Schema SQLite hiện hành (phiên bản 2, PRAGMA user_version = 2)
-- Trích nguyên văn từ data/hrm.db ngày 2026-12-03. Nguồn gốc định nghĩa: server/db.js
-- Tiền: VND (REAL, giá trị nguyên). Ngày: 'YYYY-MM-DD'. Kỳ: 'YYYY-MM'. Thời điểm: datetime('now') UTC.

CREATE TABLE attendance (
  id INTEGER PRIMARY KEY,
  period TEXT NOT NULL,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_days REAL NOT NULL DEFAULT 0,     -- ngày đi làm (X)
  ot_hours REAL NOT NULL DEFAULT 0,
  leave_days REAL NOT NULL DEFAULT 0,    -- phép năm có lương (P)
  holiday_days REAL NOT NULL DEFAULT 0,  -- lễ, tết có lương (L)
  unpaid_days REAL NOT NULL DEFAULT 0,   -- không lương / ốm hưởng BHXH (KL, O, TS)
  exceptions INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'machine', -- machine | monthly
  UNIQUE (period, employee_id)
);

CREATE TABLE contracts (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'signed'
);

CREATE TABLE documents (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL,
  position TEXT,
  dob TEXT,
  id_number TEXT,
  join_date TEXT,
  email TEXT,
  phone TEXT,
  bank_account TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  leave_date TEXT,
  region TEXT NOT NULL DEFAULT 'MNA',          -- Miền: MNA (Nam) / MBA (Bắc)
  grade TEXT,                                   -- Cấp bậc (L1.1, T3 …)
  level TEXT,                                   -- Vị trí công việc (Staff, Mgr, PG/PB …)
  -- Lương cố định / tháng (VND)
  lcb REAL NOT NULL DEFAULT 0,                  -- Lương cơ bản
  hscv REAL NOT NULL DEFAULT 0,                 -- Hiệu suất công việc
  meal REAL NOT NULL DEFAULT 0,
  fuel REAL NOT NULL DEFAULT 0,
  travel REAL NOT NULL DEFAULT 0,
  phone_allowance REAL NOT NULL DEFAULT 0,
  housing REAL NOT NULL DEFAULT 0,
  other_allowance REAL NOT NULL DEFAULT 0,
  insurance_salary REAL NOT NULL DEFAULT 0,     -- Lương đóng BH (0 = dùng LCB)
  insurance_status TEXT NOT NULL DEFAULT 'Y',   -- Y / N / TS (thai sản) / KL (không lương)
  tax_method TEXT NOT NULL DEFAULT 'progressive' CHECK (tax_method IN ('progressive','flat10')),
  dependents INTEGER NOT NULL DEFAULT 0,
  union_member INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE outbox (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  to_email TEXT,
  subject TEXT NOT NULL,
  body TEXT,
  status TEXT NOT NULL DEFAULT 'queued',  -- queued | sent | failed | logged (no SMTP configured)
  error TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE payroll_inputs (
  period TEXT NOT NULL,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (period, employee_id)
);

CREATE TABLE payslips (
  id INTEGER PRIMARY KEY,
  period TEXT NOT NULL,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  gross REAL NOT NULL,
  deduction REAL NOT NULL,
  net REAL NOT NULL,
  detail TEXT NOT NULL,                 -- full computePayslip() result as JSON
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_by INTEGER REFERENCES users(id),
  UNIQUE (period, employee_id)
);

CREATE TABLE periods (
  period TEXT PRIMARY KEY,            -- 'YYYY-MM'
  locked INTEGER NOT NULL DEFAULT 0,
  locked_by INTEGER REFERENCES users(id),
  locked_at TEXT,
  records INTEGER NOT NULL DEFAULT 0  -- raw check-in rows read at last import
);

CREATE TABLE recruitment_requests (
  id INTEGER PRIMARY KEY,
  position TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  department TEXT NOT NULL,
  salary_range TEXT,
  needed_by TEXT,
  reason TEXT,
  job_description TEXT,     -- trưởng phòng mô tả công việc
  candidate_profile TEXT,   -- trưởng phòng mô tả yêu cầu ứng viên
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('draft','submitted','jd_draft','jd_pending','jd_rejected','recruiting','closed')),
  requester_id INTEGER REFERENCES users(id),
  jd_description TEXT,
  jd_requirements TEXT,
  jd_benefits TEXT,
  jd_author_id INTEGER REFERENCES users(id),
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE training_participants (
  program_id INTEGER NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL,
  full_name TEXT,
  department TEXT,
  email TEXT,
  result TEXT NOT NULL DEFAULT 'registered',
  PRIMARY KEY (program_id, employee_code)
);

CREATE TABLE training_programs (
  id INTEGER PRIMARY KEY,
  course TEXT NOT NULL,
  goal TEXT,
  audience TEXT,
  format TEXT NOT NULL DEFAULT 'Offline',
  location TEXT,
  vendor TEXT,
  trainer TEXT,
  cost TEXT,
  year INTEGER NOT NULL,
  from_month INTEGER NOT NULL CHECK (from_month BETWEEN 1 AND 12),
  to_month INTEGER NOT NULL CHECK (to_month BETWEEN 1 AND 12),
  color TEXT NOT NULL DEFAULT '#4a5a45',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin','hr','manager')),
  department TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX notifications_user ON notifications(user_id, read_at);


-- Ứng viên đọc từ CV PDF (server/cv-parser.js). Trường không có trong CV để NULL.
CREATE TABLE IF NOT EXISTS dim_candidate (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES recruitment_requests(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  dob TEXT,
  gender TEXT,
  address TEXT,
  linkedin TEXT,
  position TEXT,
  years_experience REAL,
  education TEXT,
  experience TEXT,
  skills TEXT,
  languages TEXT,
  certificates TEXT,
  file_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  parse_note TEXT,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (request_id, file_hash)
);

-- Cột bổ sung sau v2
ALTER TABLE outbox ADD COLUMN html TEXT;
