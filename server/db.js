// SQLite via the built-in node:sqlite module (Node >= 22.13), so no native build is needed.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'hrm.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Schema version. v2 (2026-12-03): payroll per "Data SCA" columns, monthly attendance, notifications.
// Older dev databases are dropped and re-seeded (they only ever held demo data).
const SCHEMA_VERSION = 2;
if (db.prepare('PRAGMA user_version').get().user_version < SCHEMA_VERSION) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  if (tables.length) console.warn(`Nâng cấp CSDL lên phiên bản ${SCHEMA_VERSION}: xóa dữ liệu cũ và tạo lại dữ liệu mẫu.`);
  db.exec('PRAGMA foreign_keys = OFF');
  for (const t of tables) db.exec(`DROP TABLE IF EXISTS "${t.name}"`);
  db.exec('PRAGMA foreign_keys = ON');
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin','hr','manager','employee')),
  department TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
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

CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'signed'
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS periods (
  period TEXT PRIMARY KEY,            -- 'YYYY-MM'
  locked INTEGER NOT NULL DEFAULT 0,
  locked_by INTEGER REFERENCES users(id),
  locked_at TEXT,
  records INTEGER NOT NULL DEFAULT 0  -- raw check-in rows read at last import
);

CREATE TABLE IF NOT EXISTS attendance (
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

CREATE TABLE IF NOT EXISTS recruitment_requests (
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

-- Khoản biến động theo tháng (thưởng, OT, điều chỉnh …): JSON of whitelisted keys, see routes/payroll.js
CREATE TABLE IF NOT EXISTS payroll_inputs (
  period TEXT NOT NULL,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (period, employee_id)
);

CREATE TABLE IF NOT EXISTS payslips (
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

CREATE TABLE IF NOT EXISTS training_programs (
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

CREATE TABLE IF NOT EXISTS training_participants (
  program_id INTEGER NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL,
  full_name TEXT,
  department TEXT,
  email TEXT,
  result TEXT NOT NULL DEFAULT 'registered',
  PRIMARY KEY (program_id, employee_code)
);

-- Simulated mailbox: every "email" the app sends is written here.
CREATE TABLE IF NOT EXISTS outbox (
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

-- In-app notifications (bell in the top bar).
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

// Thêm vai trò 'employee' (nhân viên tự xem): CSDL cũ có CHECK chưa cho phép nên phải dựng lại bảng users.
{
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()?.sql ?? '';
  if (!sql.includes("'employee'")) {
    const have = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    const cols = ['id', 'username', 'password_hash', 'full_name', 'email', 'role', 'department', 'active', 'created_at', 'must_change', 'last_login_at']
      .filter((c) => have.includes(c)).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT,
        role TEXT NOT NULL CHECK (role IN ('admin','hr','manager','employee')),
        department TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        must_change INTEGER NOT NULL DEFAULT 0,
        last_login_at TEXT
      );
      INSERT INTO users_new(${cols}) SELECT ${cols} FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;`);
    db.exec('PRAGMA foreign_keys = ON');
  }
}

// Cột bổ sung sau v2 (thêm tại chỗ, không xóa dữ liệu).
function addColumn(table, column, type) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
db.exec(`
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  detail TEXT,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log(at);

-- Đơn nghỉ phép / làm thêm giờ do nhân viên gửi, HR duyệt.
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('leave','ot')),
  leave_type TEXT,                       -- annual | sick | unpaid | other (chỉ với kind = leave)
  start_date TEXT NOT NULL,              -- ot: ngày làm thêm
  end_date TEXT NOT NULL,
  amount REAL NOT NULL,                  -- leave: số ngày; ot: số giờ
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS requests_emp ON requests(employee_id, kind, start_date);

-- Danh sách việc khi nhân viên mới vào / nghỉ việc.
CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('onboarding','offboarding')),
  label TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  done_by INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS checklist_emp ON checklist_items(employee_id, kind);
`);
addColumn('users', 'must_change', 'INTEGER NOT NULL DEFAULT 0');  // 1 = phải đổi mật khẩu ở lần đăng nhập tới
addColumn('users', 'last_login_at', 'TEXT');
addColumn('outbox', 'html', 'TEXT');
addColumn('outbox', 'attach_html', 'TEXT');   // trang dùng để tạo PDF đính kèm
addColumn('outbox', 'attach_name', 'TEXT');
addColumn('recruitment_requests', 'screen_keywords', 'TEXT');
addColumn('dim_candidate', 'cv_text', 'TEXT');
addColumn('dim_candidate', 'priority', 'INTEGER');               // 1/2/3 do HR đặt; NULL = tự động
addColumn('dim_candidate', 'stage', "TEXT NOT NULL DEFAULT 'new'"); // new | sent | approved | rejected | invited | passed | failed | offered | accepted | declined | hired
addColumn('dim_candidate', 'review_note', 'TEXT');
addColumn('dim_candidate', 'interview_at', 'TEXT');
addColumn('dim_candidate', 'interview_place', 'TEXT');
addColumn('dim_candidate', 'invited_at', 'TEXT');
addColumn('users', 'employee_id', 'INTEGER REFERENCES employees(id)');  // vai trò employee: hồ sơ của chính người đó
addColumn('dim_candidate', 'interview_note', 'TEXT');
addColumn('dim_candidate', 'offer_salary', 'REAL');
addColumn('dim_candidate', 'offer_start', 'TEXT');
addColumn('dim_candidate', 'offered_at', 'TEXT');
addColumn('dim_candidate', 'hired_employee_id', 'INTEGER');

db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);

export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function setting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', key);
  return row ? JSON.parse(row.value) : fallback;
}
export function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

/** Queue an email: stored in outbox, then delivered by mail.js (SMTP) if configured. */
let deliver = () => {};
export const setMailDeliverer = (fn) => { deliver = fn; };
export function sendMail({ kind, to, subject, body, html, attachHtml, attachName, by }) {
  const { lastInsertRowid } = run('INSERT INTO outbox(kind, to_email, subject, body, html, attach_html, attach_name, created_by) VALUES (?,?,?,?,?,?,?,?)',
    kind, to ?? null, subject, body ?? null, html ?? null, attachHtml ?? null, attachName ?? null, by ?? null);
  if (to) deliver(lastInsertRowid);
  else run("UPDATE outbox SET status = 'failed', error = 'Không có địa chỉ email' WHERE id = ?", lastInsertRowid);
}

/** In-app notification for one user (and optionally an email to them). */
export function notify(userId, { title, body, link, email, by, kind = 'notice' }) {
  if (!userId) return;
  run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', userId, title, body ?? null, link ?? null);
  if (email) {
    const u = get('SELECT email FROM users WHERE id = ?', userId);
    if (u?.email) sendMail({ kind, to: u.email, subject: title, body, by });
  }
}
