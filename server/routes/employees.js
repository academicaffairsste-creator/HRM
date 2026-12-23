// Hồ sơ nhân sự: employee records, contracts, scanned documents, payslip and training history.
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, tx, UPLOAD_DIR } from '../db.js';
import { checklistOf, startChecklist, KINDS } from '../checklists.js';
import { bad, conflict, notFound, num, str, required } from '../util.js';

const r = Router();

const ALLOWED = /\.(pdf|png|jpe?g|webp|docx?|xlsx?)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => cb(ALLOWED.test(file.originalname) ? null : bad('Chỉ nhận PDF, ảnh, Word hoặc Excel'), true),
});

const view = (e) => ({
  id: e.id, code: e.code, fullName: e.full_name, department: e.department, position: e.position, dob: e.dob,
  idNumber: e.id_number, joinDate: e.join_date, email: e.email, phone: e.phone, bankAccount: e.bank_account,
  status: e.status, leaveDate: e.leave_date, region: e.region, grade: e.grade, level: e.level,
  lcb: e.lcb, hscv: e.hscv, meal: e.meal, fuel: e.fuel, travel: e.travel, phoneAllowance: e.phone_allowance,
  housing: e.housing, otherAllowance: e.other_allowance, insuranceSalary: e.insurance_salary,
  insuranceStatus: e.insurance_status, taxMethod: e.tax_method, dependents: e.dependents, unionMember: !!e.union_member,
});

// Salary structure fields accepted on create/update (API key → column).
const MONEY = { lcb: 'lcb', hscv: 'hscv', meal: 'meal', fuel: 'fuel', travel: 'travel', phoneAllowance: 'phone_allowance',
  housing: 'housing', otherAllowance: 'other_allowance', insuranceSalary: 'insurance_salary', dependents: 'dependents' };
const ENUMS = {
  region: ['MNA', 'MBA'], insuranceStatus: ['Y', 'N', 'TS', 'KL', 'TN'], taxMethod: ['progressive', 'flat10'],
};
const ENUM_COL = { region: 'region', insuranceStatus: 'insurance_status', taxMethod: 'tax_method' };

const FIELDS = {
  code: 'code', fullName: 'full_name', department: 'department', position: 'position', dob: 'dob', idNumber: 'id_number',
  joinDate: 'join_date', email: 'email', phone: 'phone', bankAccount: 'bank_account', status: 'status',
  leaveDate: 'leave_date', grade: 'grade', level: 'level',
};

/** Collect salary/enum columns from a request body → [sets, vals]. */
function salarySets(b) {
  const sets = [], vals = [];
  for (const [k, col] of Object.entries(MONEY)) {
    if (b[k] === undefined || b[k] === '') continue;
    sets.push(`${col} = ?`); vals.push(Math.max(0, num(b[k])));
  }
  for (const [k, allowed] of Object.entries(ENUMS)) {
    if (b[k] === undefined) continue;
    if (!allowed.includes(b[k])) throw bad('Giá trị không hợp lệ: ' + k);
    sets.push(`${ENUM_COL[k]} = ?`); vals.push(b[k]);
  }
  if (b.unionMember !== undefined) { sets.push('union_member = ?'); vals.push(b.unionMember ? 1 : 0); }
  return [sets, vals];
}

r.get('/', (req, res) => {
  const q = str(req.query.q);
  const dept = str(req.query.department);
  const where = [];
  const p = [];
  if (q) { where.push('(full_name LIKE ? OR code LIKE ? OR email LIKE ?)'); p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (dept) { where.push('department = ?'); p.push(dept); }
  const rows = all(`SELECT * FROM employees ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY status, department, full_name`, ...p);
  res.json(rows.map(view));
});

function load(id) {
  const e = get('SELECT * FROM employees WHERE id = ?', Number(id));
  if (!e) throw notFound('Không tìm thấy nhân viên');
  return e;
}

r.get('/:id', (req, res) => {
  const e = load(req.params.id);
  res.json({
    ...view(e),
    contracts: all('SELECT id, type, start_date AS startDate, end_date AS endDate, status FROM contracts WHERE employee_id = ? ORDER BY start_date', e.id),
    documents: all('SELECT id, name, size, uploaded_at AS uploadedAt FROM documents WHERE employee_id = ? ORDER BY id DESC', e.id),
    checklists: checklistOf(e.id),
    payslips: all('SELECT period, gross, deduction, net, sent_at AS sentAt FROM payslips WHERE employee_id = ? ORDER BY period DESC', e.id),
    trainings: all(`SELECT t.id, t.course, t.year, t.from_month AS fromMonth, t.to_month AS toMonth, p.result
                    FROM training_participants p JOIN training_programs t ON t.id = p.program_id
                    WHERE p.employee_code = ? ORDER BY t.year DESC, t.from_month DESC`, e.code),
  });
});

r.post('/', (req, res) => {
  const b = req.body ?? {};
  required(b, { code: 'mã nhân viên', fullName: 'họ tên', department: 'phòng ban' });
  if (get('SELECT 1 FROM employees WHERE code = ?', str(b.code))) throw conflict('Mã nhân viên đã tồn tại');
  const cols = Object.values(FIELDS);
  const vals = Object.keys(FIELDS).map((k) => (k === 'status' ? str(b.status) ?? 'active' : str(b[k])));
  const { lastInsertRowid } = run(`INSERT INTO employees(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...vals);
  const [sets, svals] = salarySets(b);
  if (sets.length) run(`UPDATE employees SET ${sets.join(', ')} WHERE id = ?`, ...svals, lastInsertRowid);
  res.status(201).json(view(load(lastInsertRowid)));
});

r.patch('/:id', (req, res) => {
  const e = load(req.params.id);
  const b = req.body ?? {};
  const sets = [];
  const vals = [];
  for (const [k, col] of Object.entries(FIELDS)) {
    if (b[k] === undefined) continue;
    if (['code', 'fullName', 'department'].includes(k) && !str(b[k])) throw bad('Mã, họ tên và phòng ban không được để trống');
    sets.push(`${col} = ?`); vals.push(str(b[k]));
  }
  const [ss, sv] = salarySets(b);
  sets.push(...ss); vals.push(...sv);
  if (b.code && str(b.code) !== e.code && get('SELECT 1 FROM employees WHERE code = ?', str(b.code))) throw conflict('Mã nhân viên đã tồn tại');
  if (sets.length) run(`UPDATE employees SET ${sets.join(', ')} WHERE id = ?`, ...vals, e.id);
  res.json(view(load(e.id)));
});

// ── Vào / nghỉ việc ──────────────────────────────────────────────
r.post('/:id/checklist/:kind', (req, res) => {
  const e = load(req.params.id);
  if (!KINDS.includes(req.params.kind)) throw notFound();
  if (req.params.kind === 'offboarding' && e.status !== 'active') throw conflict('Nhân viên đã nghỉ việc');
  const label = str(req.body?.label, 200);
  if (label) {
    const n = get('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM checklist_items WHERE employee_id = ? AND kind = ?', e.id, req.params.kind).n;
    run('INSERT INTO checklist_items(employee_id, kind, label, sort) VALUES (?,?,?,?)', e.id, req.params.kind, label, n);
  } else if (!startChecklist(e.id, req.params.kind)) throw conflict('Danh sách này đã được tạo');
  res.status(201).json(checklistOf(e.id));
});

r.patch('/:id/checklist/items/:iid', (req, res) => {
  const e = load(req.params.id);
  const it = get('SELECT * FROM checklist_items WHERE id = ? AND employee_id = ?', Number(req.params.iid), e.id);
  if (!it) throw notFound('Không tìm thấy việc');
  const done = req.body?.done === true;
  run('UPDATE checklist_items SET done = ?, done_at = ?, done_by = ? WHERE id = ?', done ? 1 : 0, done ? new Date().toLocaleString('sv-SE') : null, done ? req.user.id : null, it.id);
  res.json(checklistOf(e.id));
});

r.delete('/:id/checklist/items/:iid', (req, res) => {
  const e = load(req.params.id);
  run('DELETE FROM checklist_items WHERE id = ? AND employee_id = ?', Number(req.params.iid), e.id);
  res.json(checklistOf(e.id));
});

/** Hoàn tất nghỉ việc: cần xong hết danh sách; chuyển trạng thái, ghi ngày nghỉ và khóa tài khoản đăng nhập. */
r.post('/:id/offboard', (req, res) => {
  const e = load(req.params.id);
  if (e.status !== 'active') throw conflict('Nhân viên đã nghỉ việc');
  const list = checklistOf(e.id).offboarding;
  if (!list.started) throw bad('Hãy tạo danh sách việc nghỉ việc trước');
  if (list.done < list.total) throw bad(`Còn ${list.total - list.done} việc chưa xong trong danh sách nghỉ việc`);
  const date = str(req.body?.leaveDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw bad('Chọn ngày nghỉ việc');
  tx(() => {
    run("UPDATE employees SET status = 'left', leave_date = ? WHERE id = ?", date, e.id);
    run('UPDATE users SET active = 0 WHERE employee_id = ?', e.id);
  });
  res.json(view(load(e.id)));
});

// ── Contracts ────────────────────────────────────────────────────
r.post('/:id/contracts', (req, res) => {
  const e = load(req.params.id);
  required(req.body, { type: 'loại hợp đồng', startDate: 'ngày hiệu lực' });
  const b = req.body;
  run('INSERT INTO contracts(employee_id, type, start_date, end_date, status) VALUES (?,?,?,?,?)',
    e.id, str(b.type, 100), str(b.startDate, 10), str(b.endDate, 10), str(b.status, 20) ?? 'signed');
  res.status(201).json({ ok: true });
});

r.delete('/:id/contracts/:cid', (req, res) => {
  run('DELETE FROM contracts WHERE id = ? AND employee_id = ?', Number(req.params.cid), Number(req.params.id));
  res.json({ ok: true });
});

// ── Documents ────────────────────────────────────────────────────
r.post('/:id/documents', (req, res, next) => {
  const e = load(req.params.id);
  upload.array('files')(req, res, (err) => {
    if (err) return next(err.status ? err : bad(err.code === 'LIMIT_FILE_SIZE' ? 'File vượt quá 15 MB' : 'Tải file thất bại'));
    for (const f of req.files ?? []) {
      // multer gives latin1 file names; restore UTF-8 so Vietnamese names survive.
      const name = Buffer.from(f.originalname, 'latin1').toString('utf8');
      run('INSERT INTO documents(employee_id, name, stored_name, size, uploaded_by) VALUES (?,?,?,?,?)', e.id, name, f.filename, f.size, req.user.id);
    }
    res.status(201).json({ uploaded: req.files?.length ?? 0 });
  });
});

r.get('/:id/documents/:did', (req, res) => {
  const d = get('SELECT * FROM documents WHERE id = ? AND employee_id = ?', Number(req.params.did), Number(req.params.id));
  if (!d) throw notFound('Không tìm thấy tài liệu');
  res.download(path.join(UPLOAD_DIR, d.stored_name), d.name);
});

r.delete('/:id/documents/:did', (req, res) => {
  const d = get('SELECT * FROM documents WHERE id = ? AND employee_id = ?', Number(req.params.did), Number(req.params.id));
  if (!d) throw notFound('Không tìm thấy tài liệu');
  run('DELETE FROM documents WHERE id = ?', d.id);
  fs.rm(path.join(UPLOAD_DIR, d.stored_name), { force: true }, () => {});
  res.json({ ok: true });
});

export default r;
