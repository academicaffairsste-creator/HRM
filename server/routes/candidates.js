// Ứng viên của một yêu cầu tuyển dụng.
//
//   new ──HR gửi CV──▶ sent ──trưởng phòng──▶ approved ──TA gọi xác nhận, gửi thư──▶ invited
//                                         └─▶ rejected
//   invited ──kết quả phỏng vấn──▶ passed | failed
//   passed ──gửi thư mời nhận việc──▶ offered ──phản hồi──▶ accepted | declined
//   accepted ──tiếp nhận──▶ hired (tạo hồ sơ nhân viên + danh sách việc vào làm)
//
// Trưởng phòng chỉ thấy CV của phòng mình và chỉ những CV HR đã gửi (stage != 'new').
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, tx, notify, sendMail, UPLOAD_DIR } from '../db.js';
import { parseCv, pdfSegments } from '../cv-parser.js';
import { screen, suggestKeywords, keywordList, minYears } from '../screening.js';
import { interviewEmail, interviewPage, interviewTime } from '../interview-letter.js';
import { isHR } from '../auth.js';
import { offerPage, vnDate } from '../offer-letter.js';
import { startChecklist } from '../checklists.js';
import { bad, forbidden, notFound, conflict, str, num } from '../util.js';

const FIELDS = {
  fullName: 'full_name', email: 'email', phone: 'phone', dob: 'dob', gender: 'gender', address: 'address', linkedin: 'linkedin',
  position: 'position', yearsExperience: 'years_experience', education: 'education', experience: 'experience', skills: 'skills',
  languages: 'languages', certificates: 'certificates',
};

const keywordsOf = (x) => x.screen_keywords ?? suggestKeywords(`${x.jd_requirements ?? ''}\n${x.candidate_profile ?? ''}`);
const yearsOf = (x) => minYears(`${x.jd_requirements ?? ''}\n${x.candidate_profile ?? ''}`);

function view(c, x, user) {
  return {
    id: c.id, requestId: c.request_id, fileName: c.file_name, parseNote: c.parse_note, createdAt: c.created_at,
    stage: c.stage, priority: c.priority, reviewNote: c.review_note, interviewAt: c.interview_at, interviewPlace: c.interview_place, invitedAt: c.invited_at,
    offerStart: c.offer_start, offeredAt: c.offered_at, hiredEmployeeId: c.hired_employee_id,
    ...(user && isHR(user) ? { offerSalary: c.offer_salary, interviewNote: c.interview_note } : {}),
    ...Object.fromEntries(Object.entries(FIELDS).map(([k, col]) => [k, c[col]])),
    ...screen(c, keywordList(keywordsOf(x)), yearsOf(x)),
  };
}

/** Danh sách đã xếp: nhóm ưu tiên, rồi điểm cao trước. */
function board(x, user) {
  const rows = all(`SELECT * FROM dim_candidate WHERE request_id = ? ${isHR(user) ? '' : "AND stage != 'new'"} ORDER BY id`, x.id)
    .map((c) => view(c, x, user))
    .sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9) || (b.score ?? -1) - (a.score ?? -1) || a.id - b.id);
  return { keywords: keywordsOf(x), minYears: yearsOf(x), candidates: rows };
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 10 } }).array('files');
const readUpload = (req, res, next) => upload(req, res, (err) => next(err
  ? bad(err.code === 'LIMIT_FILE_SIZE' ? 'Mỗi CV tối đa 10 MB' : 'Tải file thất bại (tối đa 10 CV mỗi lần)') : undefined));

export default function candidateRoutes(r, { load, expect, notifyHR, assertReviewer }) {
  const hrOnly = (req, _res, next) => next(isHR(req.user) ? undefined : forbidden('Chỉ đội ngũ HR được thực hiện thao tác này'));

  function loadCandidate(req) {
    const c = get('SELECT * FROM dim_candidate WHERE id = ?', Number(req.params.candidateId));
    const x = c && get('SELECT * FROM recruitment_requests WHERE id = ?', c.request_id);
    const visible = x && (isHR(req.user) || (x.department === req.user.department && c.stage !== 'new'));
    if (!visible) throw notFound('Không tìm thấy ứng viên');
    return { c, x };
  }
  const idsIn = (x, list) => (Array.isArray(list) ? list : []).map(Number)
    .map((id) => get('SELECT * FROM dim_candidate WHERE id = ? AND request_id = ?', id, x.id)).filter(Boolean);
  const label = (c) => c.full_name ?? c.file_name;

  r.get('/:id/candidates', (req, res) => res.json(board(load(req), req.user)));

  r.put('/:id/keywords', hrOnly, (req, res) => {
    const x = load(req);
    run('UPDATE recruitment_requests SET screen_keywords = ? WHERE id = ?', keywordList(req.body?.keywords).join(', '), x.id);
    res.json(board(load(req), req.user));
  });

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
      let data = {}, note = null, text = null;
      try {
        const segments = await pdfSegments(f.buffer);
        text = segments.map((s) => s.text).join('\n').slice(0, 20000);
        if (text.replace(/\s/g, '').length < 20) note = 'PDF dạng ảnh, không đọc được chữ';
        else data = parseCv(segments);
      } catch { note = 'Không đọc được file PDF'; }
      const stored = crypto.randomUUID() + '.pdf';
      fs.writeFileSync(path.join(UPLOAD_DIR, stored), f.buffer);
      const cols = Object.values(FIELDS);
      run(`INSERT INTO dim_candidate(request_id, ${cols.join(', ')}, file_name, stored_name, file_hash, parse_note, uploaded_by, cv_text)
           VALUES (${Array(cols.length + 7).fill('?').join(',')})`,
        x.id, ...cols.map((c) => data[c] ?? null), nameOf(f), stored, hash, note, req.user.id, text);
      added++;
    }
    res.status(201).json({ added, skipped, ...board(x, req.user) });
  });

  // HR gửi các CV đã chọn cho trưởng phòng.
  r.post('/:id/candidates/send', hrOnly, (req, res) => {
    const x = load(req);
    expect(x, 'recruiting');
    const list = idsIn(x, req.body?.ids).filter((c) => ['new', 'rejected'].includes(c.stage));
    if (!list.length) throw bad('Chọn ít nhất một CV chưa gửi');
    let managers = all("SELECT id FROM users WHERE role = 'manager' AND active = 1 AND department = ?", x.department);
    if (!managers.length) managers = all('SELECT id FROM users WHERE id = ? AND active = 1', x.requester_id);
    if (!managers.length) throw conflict(`Phòng ${x.department} chưa có tài khoản trưởng phòng`);
    tx(() => list.forEach((c) => run("UPDATE dim_candidate SET stage = 'sent', review_note = NULL WHERE id = ?", c.id)));
    for (const m of managers) {
      notify(m.id, { title: `${list.length} CV chờ duyệt: ${x.position}`, email: true, by: req.user.id, kind: 'recruitment', link: '/tuyen-dung',
        body: `${req.user.full_name} đã gửi ${list.length} CV cho vị trí ${x.position}: ${list.map(label).join(', ')}.\nVui lòng đăng nhập HRM, mục Tuyển dụng → Đang tuyển, để chọn CV phù hợp.` });
    }
    res.json(board(x, req.user));
  });

  // Trưởng phòng duyệt / loại các CV đã nhận.
  r.post('/:id/candidates/review', (req, res) => {
    const x = load(req);
    assertReviewer(req.user, x);
    expect(x, 'recruiting');
    const approve = req.body?.approve === true;
    const note = str(req.body?.note, 1000);
    const list = idsIn(x, req.body?.ids).filter((c) => ['sent', 'approved', 'rejected'].includes(c.stage));
    if (!list.length) throw bad('Chọn ít nhất một CV để duyệt');
    tx(() => list.forEach((c) => run('UPDATE dim_candidate SET stage = ?, review_note = ? WHERE id = ?', approve ? 'approved' : 'rejected', note, c.id)));
    notifyHR({ title: approve ? `Trưởng phòng đã duyệt ${list.length} CV: ${x.position}` : `${list.length} CV không phù hợp: ${x.position}`,
      body: `${req.user.full_name} (${x.department}) ${approve ? 'duyệt' : 'không chọn'}: ${list.map(label).join(', ')}.${note ? `\nGhi chú: ${note}` : ''}${approve ? '\nTA gọi xác nhận lịch với ứng viên rồi gửi thư mời phỏng vấn.' : ''}` }, req.user.id);
    res.json(board(x, req.user));
  });

  /** Kiểm tra và dựng dữ liệu thư; dùng chung cho xem trước và gửi. */
  function letter(req) {
    const { c, x } = loadCandidate(req);
    if (!['approved', 'invited'].includes(c.stage)) throw conflict('CV chưa được trưởng phòng duyệt');
    const b = req.body ?? {};
    const time = str(b.time, 20);
    if (!time || Number.isNaN(Date.parse(time))) throw bad('Chưa điền thời gian phỏng vấn');
    if (new Date(time) < new Date()) throw bad('Thời gian phỏng vấn đã qua');
    const place = str(b.place, 300);
    if (!place) throw bad('Chưa điền địa điểm hoặc link phỏng vấn');
    return { c, x, time, place, data: { name: c.full_name, position: x.position, department: x.department, time, place,
      note: str(b.note, 500), sender: req.user.full_name, contact: str(b.contact, 100) } };
  }

  r.post('/candidates/:candidateId/letter-preview', hrOnly, (req, res) => res.json({ html: interviewPage(letter(req).data) }));

  r.post('/candidates/:candidateId/invite', hrOnly, (req, res) => {
    const { c, x, time, place, data } = letter(req);
    if (x.status !== 'recruiting') throw conflict('Vị trí đã đóng tuyển');
    if (req.body?.confirmed !== true) throw bad('Hãy gọi ứng viên xác nhận lịch trước khi gửi thư');
    if (!c.email) throw bad('Ứng viên chưa có email. Bấm “Sửa” để bổ sung');
    tx(() => {
      run("UPDATE dim_candidate SET stage = 'invited', interview_at = ?, interview_place = ?, invited_at = datetime('now') WHERE id = ?", time, place, c.id);
      sendMail({ kind: 'interview', to: c.email, by: req.user.id, subject: `Thư mời phỏng vấn vị trí ${x.position} – Renova Company`,
        body: `Thân gửi ${c.full_name ?? 'Anh/Chị'},\n\nRenova trân trọng mời Anh/Chị phỏng vấn vị trí ${x.position}.\nThời gian: ${interviewTime(time)}\nĐịa điểm / Link: ${place}\n\nTrân trọng,\n${data.sender}`,
        html: interviewEmail(data), attachHtml: interviewPage(data), attachName: 'thu-moi-phong-van.pdf' });
    });
    res.json(board(x, req.user));
  });

  // ── Sau phỏng vấn: kết quả → offer → nhận việc ──────────────────────
  const money = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < 1_000_000 || n > 1_000_000_000) throw bad('Mức lương không hợp lệ (từ 1 triệu đến 1 tỷ đồng)'); return Math.round(n); };

  r.post('/candidates/:candidateId/result', hrOnly, (req, res) => {
    const { c, x } = loadCandidate(req);
    if (!['invited', 'passed', 'failed'].includes(c.stage)) throw conflict('Ứng viên chưa được mời phỏng vấn');
    if (typeof req.body?.pass !== 'boolean') throw bad('Chọn đạt hoặc không đạt');
    run('UPDATE dim_candidate SET stage = ?, interview_note = ? WHERE id = ?', req.body.pass ? 'passed' : 'failed', str(req.body?.note, 1000), c.id);
    res.json(board(x, req.user));
  });

  function offerData(req) {
    const { c, x } = loadCandidate(req);
    if (!['passed', 'offered'].includes(c.stage)) throw conflict('Chỉ gửi thư mời nhận việc cho ứng viên đã đạt phỏng vấn');
    const b = req.body ?? {};
    const salary = money(b.salary);
    const startDate = str(b.startDate, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate ?? '') || Number.isNaN(Date.parse(startDate))) throw bad('Chọn ngày bắt đầu làm việc');
    if (startDate < new Date().toLocaleDateString('sv-SE')) throw bad('Ngày bắt đầu đã qua');
    return { c, x, salary, startDate, data: { name: c.full_name, position: x.position, department: x.department, salary, startDate,
      note: str(b.note, 500), sender: req.user.full_name, contact: str(b.contact, 100), deadline: str(b.deadline, 10) } };
  }

  r.post('/candidates/:candidateId/offer-preview', hrOnly, (req, res) => res.json({ html: offerPage(offerData(req).data) }));

  r.post('/candidates/:candidateId/offer', hrOnly, (req, res) => {
    const { c, x, salary, startDate, data } = offerData(req);
    if (!c.email) throw bad('Ứng viên chưa có email. Bấm “Sửa” để bổ sung');
    tx(() => {
      run("UPDATE dim_candidate SET stage = 'offered', offer_salary = ?, offer_start = ?, offered_at = datetime('now') WHERE id = ?", salary, startDate, c.id);
      sendMail({ kind: 'offer', to: c.email, by: req.user.id, subject: `Thư mời nhận việc vị trí ${x.position} – Renova Company`,
        body: `Thân gửi ${c.full_name ?? 'Anh/Chị'},\n\nRenova trân trọng mời Anh/Chị nhận việc vị trí ${x.position}, ngày bắt đầu ${vnDate(startDate)}. Chi tiết trong thư đính kèm.\n\nTrân trọng,\n${req.user.full_name}`,
        html: offerPage(data), attachHtml: offerPage(data), attachName: 'thu-moi-nhan-viec.pdf' });
    });
    res.json(board(x, req.user));
  });

  r.post('/candidates/:candidateId/offer-response', hrOnly, (req, res) => {
    const { c, x } = loadCandidate(req);
    if (c.stage !== 'offered') throw conflict('Ứng viên chưa được gửi thư mời nhận việc');
    if (typeof req.body?.accepted !== 'boolean') throw bad('Chọn đồng ý hoặc từ chối');
    run('UPDATE dim_candidate SET stage = ? WHERE id = ?', req.body.accepted ? 'accepted' : 'declined', c.id);
    res.json(board(x, req.user));
  });

  /** Tiếp nhận: tạo hồ sơ nhân viên từ dữ liệu ứng viên + offer, và danh sách việc vào làm. */
  r.post('/candidates/:candidateId/hire', hrOnly, (req, res) => {
    const { c, x } = loadCandidate(req);
    if (c.stage !== 'accepted') throw conflict('Ứng viên chưa đồng ý nhận việc');
    if (c.hired_employee_id) throw conflict('Ứng viên đã được tiếp nhận');
    let code = str(req.body?.code, 20);
    if (!code) {
      const max = all('SELECT code FROM employees').map((e) => Number(e.code)).filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0);
      code = String(max + 1);
    }
    if (get('SELECT 1 FROM employees WHERE code = ?', code)) throw conflict('Mã nhân viên đã tồn tại');
    const id = tx(() => {
      const { lastInsertRowid } = run(
        `INSERT INTO employees(code, full_name, department, position, dob, join_date, email, phone, lcb, insurance_salary, status)
         VALUES (?,?,?,?,?,?,?,?,?,?, 'active')`,
        code, c.full_name ?? c.file_name, x.department, x.position, c.dob, c.offer_start, c.email, c.phone, c.offer_salary ?? 0, c.offer_salary ?? 0);
      run("UPDATE dim_candidate SET stage = 'hired', hired_employee_id = ? WHERE id = ?", lastInsertRowid, c.id);
      startChecklist(Number(lastInsertRowid), 'onboarding');
      return Number(lastInsertRowid);
    });
    notifyHR({ title: `Đã tiếp nhận ${label(c)}`, body: `${x.position} · ${x.department}. Hồ sơ mã ${code} và danh sách việc vào làm đã được tạo.`, link: `/ho-so/${id}` }, req.user.id);
    res.status(201).json({ employeeId: id, code, ...board(x, req.user) });
  });

  r.patch('/candidates/:candidateId', hrOnly, (req, res) => {
    const { c, x } = loadCandidate(req);
    const b = req.body ?? {};
    const sets = [], vals = [];
    for (const [k, col] of Object.entries(FIELDS)) {
      if (b[k] === undefined) continue;
      sets.push(`${col} = ?`);
      vals.push(b[k] === '' || b[k] === null ? null : k === 'yearsExperience' ? num(b[k]) : str(b[k], 4000));
    }
    if (b.priority !== undefined) { sets.push('priority = ?'); vals.push([1, 2, 3].includes(Number(b.priority)) ? Number(b.priority) : null); }
    if (sets.length) run(`UPDATE dim_candidate SET ${sets.join(', ')} WHERE id = ?`, ...vals, c.id);
    res.json(view(get('SELECT * FROM dim_candidate WHERE id = ?', c.id), x, req.user));
  });

  r.get('/candidates/:candidateId/file', (req, res) => {
    const { c } = loadCandidate(req);
    res.download(path.join(UPLOAD_DIR, c.stored_name), c.file_name);
  });

  r.delete('/candidates/:candidateId', hrOnly, (req, res) => {
    const { c } = loadCandidate(req);
    run('DELETE FROM dim_candidate WHERE id = ?', c.id);
    fs.rm(path.join(UPLOAD_DIR, c.stored_name), { force: true }, () => {});
    res.json({ ok: true });
  });
}
