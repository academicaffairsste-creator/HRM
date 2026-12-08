// Recruitment workflow, shared by HR (TA) and trưởng phòng (manager).
//
//   manager: draft ──submit──▶ submitted
//   HR:      submitted / jd_rejected ──save JD──▶ jd_draft ──send──▶ jd_pending
//   manager: jd_pending ──approve──▶ recruiting   |   ──reject(note)──▶ jd_rejected
//   HR:      recruiting ──close──▶ closed
//
// A manager only ever sees and acts on requests of their own department.
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, notify, UPLOAD_DIR } from '../db.js';
import { parseCv, pdfText } from '../cv-parser.js';
import { isHR } from '../auth.js';
import { bad, forbidden, notFound, conflict, str, num, required } from '../util.js';

const r = Router();

const view = (x) => ({
  id: x.id, position: x.position, quantity: x.quantity, department: x.department,
  salaryRange: x.salary_range, neededBy: x.needed_by, reason: x.reason, jobDescription: x.job_description,
  candidateProfile: x.candidate_profile, status: x.status,
  requesterId: x.requester_id, requesterName: x.requester_name, requesterEmail: x.requester_email,
  jdDescription: x.jd_description, jdRequirements: x.jd_requirements, jdBenefits: x.jd_benefits,
  candidateCount: x.candidate_count, jdAuthorName: x.jd_author_name, reviewNote: x.review_note, createdAt: x.created_at, updatedAt: x.updated_at,
});

const SELECT = `
  SELECT r.*, u.full_name AS requester_name, u.email AS requester_email, a.full_name AS jd_author_name,
    (SELECT COUNT(*) FROM dim_candidate c WHERE c.request_id = r.id) AS candidate_count
  FROM recruitment_requests r
  LEFT JOIN users u ON u.id = r.requester_id
  LEFT JOIN users a ON a.id = r.jd_author_id`;

function canSee(user, x) {
  return isHR(user) || x.department === user.department || x.requester_id === user.id;
}
function load(req) {
  const x = get(`${SELECT} WHERE r.id = ?`, Number(req.params.id));
  if (!x || !canSee(req.user, x)) throw notFound('Không tìm thấy yêu cầu tuyển dụng');
  return x;
}
function expect(x, ...statuses) {
  if (!statuses.includes(x.status)) throw conflict('Yêu cầu không ở trạng thái phù hợp cho thao tác này');
}
const touch = (id, sets, ...vals) => run(`UPDATE recruitment_requests SET ${sets}, updated_at = datetime('now') WHERE id = ?`, ...vals, id);
const reload = (id) => view(get(`${SELECT} WHERE r.id = ?`, id));

/** Notify every active HR account in-app and by email. */
function notifyHR(msg, by) {
  for (const u of all("SELECT id FROM users WHERE role IN ('admin','hr') AND active = 1")) {
    notify(u.id, { ...msg, email: true, by, kind: 'recruitment', link: '/tuyen-dung' });
  }
}

r.get('/', (req, res) => {
  const rows = isHR(req.user)
    ? all(`${SELECT} WHERE r.status != 'draft' OR r.requester_id = ? ORDER BY r.updated_at DESC`, req.user.id)
    : all(`${SELECT} WHERE r.department = ? OR r.requester_id = ? ORDER BY r.updated_at DESC`, req.user.department ?? '', req.user.id);
  // Thông tin ứng viên chỉ dành cho HR.
  res.json(rows.map(view).map((x) => (isHR(req.user) ? x : { ...x, candidateCount: undefined })));
});

function readRequestBody(b, user) {
  required(b, { position: 'vị trí' });
  const quantity = Math.trunc(num(b.quantity, 1));
  if (quantity < 1 || quantity > 999) throw bad('Số lượng không hợp lệ');
  // A manager always files for their own department.
  const department = user.role === 'manager' ? user.department : str(b.department);
  if (!department) throw bad('Vui lòng nhập phòng ban');
  if (b.submit && (!str(b.jobDescription) || !str(b.candidateProfile))) {
    throw bad('Vui lòng ghi mô tả công việc và yêu cầu ứng viên trước khi gửi cho TA');
  }
  return [str(b.position, 200), quantity, department, str(b.salaryRange, 100), str(b.neededBy, 20), str(b.reason, 4000),
    str(b.jobDescription, 8000), str(b.candidateProfile, 8000)];
}

r.post('/', (req, res) => {
  const fields = readRequestBody(req.body ?? {}, req.user);
  const status = req.body?.submit ? 'submitted' : 'draft';
  const { lastInsertRowid } = run(
    `INSERT INTO recruitment_requests(position, quantity, department, salary_range, needed_by, reason, job_description, candidate_profile, status, requester_id)
     VALUES (?,?,?,?,?,?,?,?,?,?)`, ...fields, status, req.user.id);
  if (status === 'submitted') notifySubmitted(reload(lastInsertRowid), req.user);
  res.status(201).json(reload(lastInsertRowid));
});

r.patch('/:id', (req, res) => {
  const x = load(req);
  if (x.requester_id !== req.user.id && !isHR(req.user)) throw forbidden();
  expect(x, 'draft', 'submitted');
  touch(x.id, 'position = ?, quantity = ?, department = ?, salary_range = ?, needed_by = ?, reason = ?, job_description = ?, candidate_profile = ?',
    ...readRequestBody(req.body ?? {}, req.user));
  if (req.body?.submit && x.status === 'draft') {
    touch(x.id, "status = 'submitted'");
    notifySubmitted(reload(x.id), req.user);
  }
  res.json(reload(x.id));
});

r.delete('/:id', (req, res) => {
  const x = load(req);
  if (x.requester_id !== req.user.id && !isHR(req.user)) throw forbidden();
  expect(x, 'draft', 'submitted');
  run('DELETE FROM recruitment_requests WHERE id = ?', x.id);
  res.json({ ok: true });
});

function notifySubmitted(x, by) {
  notifyHR({ title: `Yêu cầu tuyển dụng mới: ${x.position} × ${x.quantity}`,
    body: `${by.full_name} (${x.department}) vừa gửi yêu cầu tuyển ${x.position} × ${x.quantity}. Cần trước: ${x.neededBy ?? '—'}. Vào mục Tuyển dụng để soạn JD.` }, by.id);
}

// ── HR (TA): soạn JD ─────────────────────────────────────────────
r.put('/:id/jd', (req, res) => {
  if (!isHR(req.user)) throw forbidden('Chỉ đội ngũ HR được soạn JD');
  const x = load(req);
  expect(x, 'submitted', 'jd_draft', 'jd_rejected');
  const b = req.body ?? {};
  if (b.send && (!str(b.description) || !str(b.requirements))) {
    throw bad('JD cần có mô tả công việc và yêu cầu trước khi gửi duyệt');
  }
  touch(x.id, 'jd_description = ?, jd_requirements = ?, jd_benefits = ?, jd_author_id = ?, status = ?',
    str(b.description, 8000), str(b.requirements, 8000), str(b.benefits, 8000), req.user.id, 'jd_draft');
  if (b.send) {
    touch(x.id, "status = 'jd_pending', review_note = NULL");
    // Trưởng phòng nhận thông báo trong app và email.
    notify(x.requester_id, { title: `JD chờ duyệt: ${x.position}`, email: true, by: req.user.id, kind: 'recruitment', link: '/tuyen-dung',
      body: `${req.user.full_name} đã soạn JD cho vị trí ${x.position} (${x.department}). Vui lòng đăng nhập HRM, mục Tuyển dụng, để duyệt hoặc yêu cầu chỉnh sửa.

— MÔ TẢ CÔNG VIỆC —
${b.description}

— YÊU CẦU —
${b.requirements}

— QUYỀN LỢI —
${b.benefits ?? ''}` });
  }
  res.json(reload(x.id));
});

// ── Trưởng phòng: duyệt / trả lại JD ─────────────────────────────
function assertReviewer(user, x) {
  if (user.role === 'admin') return;
  if (user.role === 'manager' && user.department === x.department) return;
  throw forbidden('Chỉ trưởng phòng của phòng ban này được duyệt JD');
}

r.post('/:id/approve', (req, res) => {
  const x = load(req);
  assertReviewer(req.user, x);
  expect(x, 'jd_pending');
  touch(x.id, "status = 'recruiting', review_note = ?", str(req.body?.note, 2000));
  notifyHR({ title: `JD đã được duyệt: ${x.position}`, body: `${req.user.full_name} đã duyệt JD ${x.position}. Có thể bắt đầu đăng tuyển.` }, req.user.id);
  res.json(reload(x.id));
});

r.post('/:id/reject', (req, res) => {
  const x = load(req);
  assertReviewer(req.user, x);
  expect(x, 'jd_pending');
  const note = str(req.body?.note, 2000);
  if (!note) throw bad('Vui lòng ghi lý do để TA chỉnh sửa JD');
  touch(x.id, "status = 'jd_rejected', review_note = ?", note);
  notifyHR({ title: `JD cần chỉnh sửa: ${x.position}`, body: `${req.user.full_name}: ${note}` }, req.user.id);
  res.json(reload(x.id));
});

r.post('/:id/close', (req, res) => {
  if (!isHR(req.user)) throw forbidden();
  const x = load(req);
  expect(x, 'recruiting');
  touch(x.id, "status = 'closed'");
  res.json(reload(x.id));
});

// ── Ứng viên (chỉ HR) ────────────────────────────────────────────
const CANDIDATE = {
  fullName: 'full_name', email: 'email', phone: 'phone', dob: 'dob', gender: 'gender', address: 'address', linkedin: 'linkedin',
  position: 'position', yearsExperience: 'years_experience', education: 'education', experience: 'experience', skills: 'skills',
  languages: 'languages', certificates: 'certificates',
};
const candidateView = (c) => ({
  id: c.id, requestId: c.request_id, fileName: c.file_name, parseNote: c.parse_note, createdAt: c.created_at,
  ...Object.fromEntries(Object.entries(CANDIDATE).map(([k, col]) => [k, c[col]])),
});
const candidatesOf = (id) => all('SELECT * FROM dim_candidate WHERE request_id = ? ORDER BY id DESC', id).map(candidateView);
const hrOnly = (req, _res, next) => next(isHR(req.user) ? undefined : forbidden('Chỉ đội ngũ HR được xem và quản lý ứng viên'));
function loadCandidate(req) {
  const c = get('SELECT * FROM dim_candidate WHERE id = ?', Number(req.params.candidateId));
  if (!c) throw notFound('Không tìm thấy ứng viên');
  return c;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 30 } }).array('files');
const readUpload = (req, res, next) => upload(req, res, (err) => next(err
  ? bad(err.code === 'LIMIT_FILE_SIZE' ? 'Mỗi CV tối đa 10 MB' : 'Tải file thất bại (tối đa 30 file mỗi lần)') : undefined));

r.get('/:id/candidates', hrOnly, (req, res) => res.json(candidatesOf(load(req).id)));

r.post('/:id/candidates', hrOnly, (req, _res, next) => { expect(load(req), 'recruiting'); next(); }, readUpload, async (req, res) => {
  const x = load(req);
  const files = req.files ?? [];
  if (!files.length) throw bad('Chưa chọn file CV');
  // multer gives latin1 file names; restore UTF-8 so Vietnamese names survive.
  const nameOf = (f) => Buffer.from(f.originalname, 'latin1').toString('utf8');
  const notPdf = files.find((f) => f.buffer.subarray(0, 5).toString() !== '%PDF-');
  if (notPdf) throw bad(`"${nameOf(notPdf)}" không phải file PDF`);
  let added = 0, skipped = 0;
  for (const f of files) {
    const hash = crypto.createHash('sha256').update(f.buffer).digest('hex');
    if (get('SELECT 1 FROM dim_candidate WHERE request_id = ? AND file_hash = ?', x.id, hash)) { skipped++; continue; }
    let data = {}, note = null;
    try {
      const text = await pdfText(f.buffer);
      if (text.trim().length < 20) note = 'PDF dạng ảnh, không đọc được chữ';
      else data = parseCv(text);
    } catch { note = 'Không đọc được file PDF'; }
    const stored = crypto.randomUUID() + '.pdf';
    fs.writeFileSync(path.join(UPLOAD_DIR, stored), f.buffer);
    const cols = Object.values(CANDIDATE);
    run(`INSERT INTO dim_candidate(request_id, ${cols.join(', ')}, file_name, stored_name, file_hash, parse_note, uploaded_by)
         VALUES (${Array(cols.length + 6).fill('?').join(',')})`,
      x.id, ...cols.map((c) => data[c] ?? null), nameOf(f), stored, hash, note, req.user.id);
    added++;
  }
  res.status(201).json({ added, skipped, candidates: candidatesOf(x.id) });
});

r.patch('/candidates/:candidateId', hrOnly, (req, res) => {
  const c = loadCandidate(req);
  const entries = Object.entries(CANDIDATE).filter(([k]) => req.body?.[k] !== undefined);
  if (entries.length) {
    run(`UPDATE dim_candidate SET ${entries.map(([, col]) => `${col} = ?`).join(', ')} WHERE id = ?`,
      ...entries.map(([k]) => {
        const v = req.body[k];
        if (v === '' || v === null) return null;
        return k === 'yearsExperience' ? num(v) : str(v, 4000);
      }), c.id);
  }
  res.json(candidateView(get('SELECT * FROM dim_candidate WHERE id = ?', c.id)));
});

r.get('/candidates/:candidateId/file', hrOnly, (req, res) => {
  const c = loadCandidate(req);
  res.download(path.join(UPLOAD_DIR, c.stored_name), c.file_name);
});

r.delete('/candidates/:candidateId', hrOnly, (req, res) => {
  const c = loadCandidate(req);
  run('DELETE FROM dim_candidate WHERE id = ?', c.id);
  fs.rm(path.join(UPLOAD_DIR, c.stored_name), { force: true }, () => {});
  res.json({ ok: true });
});

export default r;
