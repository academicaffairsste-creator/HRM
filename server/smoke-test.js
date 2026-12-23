// End-to-end smoke test against a throwaway database: `npm run check`.
// Verifies login, role gating (manager → recruitment only) and the main flows.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hrm-test-'));
const PORT = 3999;
const base = `http://localhost:${PORT}/api`;
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  env: { ...process.env, DATA_DIR: dir, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('đang chạy') && ok()));

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}

/** One-page PDF with a text layer, enough for the CV reader. */
function tinyPdf(lines) {
  const content = `BT /F1 12 Tf 50 750 Td 18 TL ${lines.map((l) => `(${l}) Tj T*`).join(' ')} ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  return pdf + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
}

let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); passed++; console.log('  ✓', name); };

try {
  const anon = client();
  ok((await anon('GET', '/dashboard')).status === 401, 'chưa đăng nhập → 401');
  ok((await anon('POST', '/auth/login', { username: 'admin', password: 'sai' })).status === 401, 'sai mật khẩu → 401');

  const hr = client();
  const login = await hr('POST', '/auth/login', { username: 'hr.lan', password: 'Hr@12345' });
  ok(login.status === 200 && login.body.user.modules.includes('payroll'), 'HR đăng nhập, có module lương');
  const hc = (await hr('GET', '/dashboard')).body.stats.headcount;
  ok(hc >= 70 && hc <= 150, `công ty giả lập ${hc} nhân sự (70–150)`);
  ok((await hr('GET', '/users')).status === 403, 'HR thường không vào được quản lý tài khoản');

  const admin0 = client();
  await admin0('POST', '/auth/login', { username: 'admin', password: 'Admin@123' });
  const tp = client();
  const tpLogin = await tp('POST', '/auth/login', { username: 'tp.minh', password: 'Tp@12345' });
  ok(JSON.stringify(tpLogin.body.user.modules) === '["recruitment","requests"]', 'trưởng phòng có module tuyển dụng và đơn từ');
  for (const url of ['/dashboard', '/attendance', '/payroll', '/training', '/employees', '/users', '/reports']) {
    ok((await tp('GET', url)).status === 403, `trưởng phòng bị chặn ${url}`);
  }
  const mine = (await tp('GET', '/recruitment')).body;
  ok(mine.length > 0 && mine.every((x) => x.department === 'Kỹ thuật'), 'trưởng phòng chỉ thấy yêu cầu phòng mình');

  // Full recruitment loop: manager files → HR writes JD → manager approves.
  ok((await tp('POST', '/recruitment', { position: 'Data Engineer', submit: true })).status === 400, 'gửi yêu cầu thiếu mô tả công việc → 400');
  const created = await tp('POST', '/recruitment', { position: 'Data Engineer', quantity: 1, department: 'Kinh doanh', submit: true,
    jobDescription: 'Xây pipeline dữ liệu', candidateProfile: '2+ năm Python, SQL' });
  ok(created.status === 201 && created.body.department === 'Kỹ thuật' && created.body.status === 'submitted', 'trưởng phòng gửi yêu cầu (ép về phòng mình)');
  ok((await tp('PUT', `/recruitment/${created.body.id}/jd`, { description: 'x' })).status === 403, 'trưởng phòng không soạn được JD');
  const jd = await hr('PUT', `/recruitment/${created.body.id}/jd`, { description: 'Xây pipeline dữ liệu', requirements: '2+ năm', send: true });
  ok(jd.body.status === 'jd_pending', 'HR gửi JD → chờ duyệt');
  const bell = (await tp('GET', '/notifications')).body;
  ok(bell.unread > 0 && bell.items[0].title.includes('Data Engineer'), 'trưởng phòng nhận thông báo JD trong app');
  await new Promise((r) => setTimeout(r, 200));
  const mails = (await admin0('GET', '/users/outbox')).body;
  ok(mails.some((m) => m.to_email === 'minh.tran@renova.vn' && m.subject.includes('Data Engineer')), 'và nhận email JD chờ duyệt');
  const other = client();
  await other('POST', '/auth/login', { username: 'tp.nam', password: 'Tp@12345' });
  ok((await other('POST', `/recruitment/${created.body.id}/approve`)).status === 404, 'trưởng phòng khác không thấy/duyệt được');
  ok((await tp('POST', `/recruitment/${created.body.id}/approve`)).body.status === 'recruiting', 'trưởng phòng duyệt JD → đang tuyển');

  // Candidates: HR uploads a PDF CV.
  const cvForm = () => {
    const f = new FormData();
    f.append('files', new Blob([tinyPdf(['Tran Van Binh', 'Email: binh.tran@example.com', 'Phone: 0912 345 678', 'SKILLS', 'Python, SQL'])]), 'cv.pdf');
    return f;
  };
  const session = async (username, password) => (await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }),
  })).headers.get('set-cookie').split(';')[0];
  const cvUrl = `${base}/recruitment/${created.body.id}/candidates`;
  const send = async (cookie) => { const res = await fetch(cvUrl, { method: 'POST', headers: { cookie }, body: cvForm() }); return { status: res.status, body: await res.json() }; };
  const hrCookie = await session('hr.lan', 'Hr@12345');
  const cv = (await send(hrCookie)).body;
  const c = cv.candidates?.[0];
  ok(cv.added === 1 && c.fullName === 'Tran Van Binh' && c.email === 'binh.tran@example.com' && c.phone === '0912345678' && c.skills === 'Python, SQL', 'HR tải CV PDF, đọc được thông tin ứng viên');
  ok(c.dob === null && c.address === null, 'thông tin CV không có thì để trống');
  ok((await send(hrCookie)).body.skipped === 1, 'CV trùng bị bỏ qua');

  // Screening → send to manager → approve → interview letter.
  const url = `/recruitment/${created.body.id}`;
  const screened = (await hr('PUT', `${url}/keywords`, { keywords: 'Python, SQL, Docker' })).body.candidates[0];
  ok(screened.score === 67 && screened.tier === 2 && screened.missing.includes('Docker'), 'sàng lọc theo từ khóa: 2/3, ưu tiên 2');
  ok((await send(await session('tp.minh', 'Tp@12345'))).status === 403, 'trưởng phòng không tải CV lên được');
  ok((await tp('GET', `${url}/candidates`)).body.candidates.length === 0, 'trưởng phòng chưa thấy CV khi TA chưa gửi');
  ok((await tp('GET', `/recruitment/candidates/${c.id}/file`)).status === 404, 'và chưa tải được file CV');
  const when = { time: '2099-01-05T09:00', place: 'Phòng họp 1', confirmed: true };
  ok((await hr('POST', `/recruitment/candidates/${c.id}/invite`, when)).status === 409, 'chưa duyệt thì không gửi được thư mời');
  ok((await hr('POST', `${url}/candidates/send`, { ids: [c.id] })).body.candidates[0].stage === 'sent', 'TA gửi CV cho trưởng phòng');
  ok((await tp('GET', '/notifications')).body.items[0].title.includes('CV chờ duyệt'), 'trưởng phòng nhận thông báo CV');
  ok((await other('GET', `${url}/candidates`)).status === 404 && (await other('POST', `${url}/candidates/review`, { ids: [c.id], approve: true })).status === 404, 'trưởng phòng khác không xem/duyệt được CV');
  ok((await tp('POST', `${url}/candidates/review`, { ids: [c.id], approve: true })).body.candidates[0].stage === 'approved', 'trưởng phòng duyệt CV');
  ok((await hr('GET', '/notifications')).body.items[0].title.includes('đã duyệt 1 CV'), 'TA nhận thông báo CV được duyệt');
  ok((await tp('POST', `/recruitment/candidates/${c.id}/invite`, when)).status === 403, 'trưởng phòng không gửi được thư mời');
  const noTime = await hr('POST', `/recruitment/candidates/${c.id}/invite`, { ...when, time: '' });
  ok(noTime.status === 400 && noTime.body.error.includes('thời gian'), 'chưa điền thời gian phỏng vấn → cảnh báo');
  ok((await hr('POST', `/recruitment/candidates/${c.id}/invite`, { ...when, confirmed: false })).status === 400, 'chưa xác nhận đã gọi thì không gửi');
  ok((await hr('POST', `/recruitment/candidates/${c.id}/invite`, when)).body.candidates[0].stage === 'invited', 'gửi thư mời phỏng vấn');
  await new Promise((r) => setTimeout(r, 200));
  ok((await admin0('GET', '/users/outbox')).body.some((m) => m.kind === 'interview' && m.to_email === 'binh.tran@example.com'), 'thư mời vào hàng đợi email');

  // Attendance import + lock.
  const period = (await hr('GET', '/attendance')).body.period;
  const rows = [
    { code: '11001', date: `${period}-02`, in: 8 * 60, out: 19 * 60 },
    { code: '11001', date: `${period}-03`, in: 8 * 60, out: null },
    { code: 'NV-9999', date: `${period}-02`, in: 480, out: 1020 },
  ];
  const dry = (await hr('POST', '/attendance/import', { period, rows, dryRun: true })).body;
  ok(dry.saved === false && dry.exceptions === 1 && dry.unknownCount === 1, 'kiểm tra import: 1 ngoại lệ, 1 mã lạ');
  await hr('POST', '/attendance/import', { period, rows });
  const att = (await hr('GET', '/attendance')).body.rows.find((r) => r.code === '11001');
  ok(att.workDays === 1 && att.otHours === 2 && att.exceptions === 1, 'tổng hợp công: 1 ngày, OT 2h');
  // Monthly template: 2 sheets = 2 months in one request.
  const prev = (await hr('GET', '/attendance/periods')).body.map((p) => p.period).find((p) => p < period);
  const unlockPrev = await hr('POST', '/attendance/lock', { period: prev, locked: false });
  const days = Array.from({ length: 31 }, (_, i) => (i < 20 ? 'X' : i < 22 ? 'P' : i === 22 ? 'X/2' : i === 23 ? 'ZZ' : ''));
  const monthly = await hr('POST', '/attendance/import-monthly', { sheets: [
    { name: 'T-prev', period: prev, rows: [{ code: '11002', days, ot: 4 }] },
    { name: 'T-cur', period, rows: [{ code: '11002', days }, { code: '99999', days }] },
  ] });
  const sh = monthly.body.sheets;
  ok(unlockPrev.status === 200 && sh.length === 2 && sh[1].unknownCount === 1 && sh[0].exceptions === 1, 'import file mẫu tháng: 2 sheet, mã lạ và ký hiệu lạ được báo');
  const a2 = (await hr('GET', `/attendance?period=${prev}`)).body.rows.find((r) => r.code === '11002');
  ok(a2.workDays === 20.5 && a2.leaveDays === 2 && a2.paidDays === 22.5 && a2.otHours === 4, 'tính công: 20,5 công + 2 phép, OT 4h');
  await hr('POST', '/attendance/lock', { period, locked: true });
  ok((await hr('POST', '/attendance/import', { period, rows })).status === 409, 'kỳ đã khóa → không import được');

  // Payroll: import fixed structure + monthly bonus with "Data SCA" columns, then check the numbers.
  const imp = await hr('POST', '/payroll/import', { period, rows: [{ code: '11003',
    fixed: { lcb: 20_000_000, hscv: 5_000_000, meal: 730_000, fuel: 1_000_000, travel: 0, phone: 500_000, housing: 0, otherAllowance: 0,
      insuranceSalary: 20_000_000, insuranceStatus: 'Y', taxMethod: 'Lũy Tiến', dependents: 1, unionMember: 0 },
    monthly: { workDaysOverride: 20, bonusSales: 3_000_000, otTaxableHours: 0, otNonTaxHours: 0 } }] });
  ok(imp.body.fixedRows === 1 && imp.body.monthlyRows === 1, 'import file lương: cập nhật lương cố định + khoản tháng');
  const pay = (await hr('GET', '/payroll')).body;
  const s = pay.rows.find((r) => r.code === '11003').slip;
  const std = pay.standardDays, k = 20 / std;
  const gross = Math.round(20e6 * k) + Math.round(5e6 * k) + Math.round(730e3 * k) + Math.round(1e6 * k) + Math.round(500e3 * k) + 3e6;
  ok(s.grossIncome === gross, `tổng thu nhập theo công 20/${std} đúng (${gross})`);
  ok(s.employeeInsurance === 2_100_000 && s.company.kpcd === 400_000, 'BH NLĐ 10,5% và KPCĐ 2% trên 20tr');
  ok((await hr('POST', '/payroll/send', { period, department: 'Kế toán' })).body.sent > 0, 'gửi phiếu lương theo phòng ban');
  const two = (await hr('GET', `/payroll?period=${period}`)).body.rows.slice(0, 2).map((r) => r.employeeId);
  ok((await hr('POST', '/payroll/send', { period, employeeIds: two })).body.sent === 2, 'gửi phiếu lương cho đúng người được chọn');
  ok((await hr('POST', '/payroll/send', { period, employeeIds: [] })).status === 400, 'không chọn ai thì không gửi');
  ok((await hr('GET', `/payroll/slip/${two[0]}?period=${period}`)).body.html.includes('PHIẾU LƯƠNG'), 'xem trước phiếu lương');

  // Báo cáo.
  const rep = (await hr('GET', '/reports')).body;
  ok(rep.months.length === 6 && rep.byDepartment.length > 0 && rep.kpi.headcount > 0, 'báo cáo trả đủ 6 tháng, phòng ban và chỉ số');
  ok(rep.byDepartment.reduce((s, d) => s + d.n, 0) === (await hr('GET', '/employees')).body.filter((e) => e.status === 'active').length, 'tổng nhân sự theo phòng khớp danh sách');
  ok(rep.payroll.length > 0 && rep.payroll.every((p) => p.companyCost >= p.takeHome), 'chi phí công ty không thấp hơn thực lãnh');
  ok((await admin0('GET', '/reports')).status === 200, 'admin xem được báo cáo');

  // Training.
  const prog = await hr('POST', '/training', { course: 'Excel nâng cao', fromMonth: 3, toMonth: 4, participants: [{ code: 'NV-0002' }] });
  ok(prog.status === 201 && prog.body.participants === 1, 'thêm chương trình đào tạo kèm học viên');
  ok((await hr('PATCH', `/training/${prog.body.id}`, { fromMonth: 6, toMonth: 7 })).body.fromMonth === 6, 'dời lịch đào tạo');

  // Admin accounts.
  const admin = client();
  await admin('POST', '/auth/login', { username: 'admin', password: 'Admin@123' });
  const u = await admin('POST', '/users', { username: 'tp.mai', fullName: 'Mai', role: 'manager', department: 'Marketing', password: 'Matkhau@1' });
  ok(u.status === 201, 'admin tạo tài khoản trưởng phòng');
  ok((await admin('PATCH', `/users/${u.body.id}`, { active: false })).body.active === false, 'admin khóa tài khoản');
  const locked = client();
  ok((await locked('POST', '/auth/login', { username: 'tp.mai', password: 'Matkhau@1' })).status === 401, 'tài khoản bị khóa không đăng nhập được');

  // Bảo mật & vận hành: đổi mật khẩu bắt buộc, phiên theo mật khẩu, nhật ký thao tác, sao lưu.
  ok(JSON.stringify((await client()('GET', '/auth/demo')).body) === '[]', 'tài khoản chạy thử mặc định không hiện ở trang đăng nhập');
  const nu = await admin('POST', '/users', { username: 'tp.moi', fullName: 'Mới', role: 'manager', department: 'Kho vận', password: 'Tam@12345' });
  const me = client();
  const first = await me('POST', '/auth/login', { username: 'tp.moi', password: 'Tam@12345' });
  ok(nu.body.mustChange === true && first.body.user.mustChangePassword === true, 'tài khoản mới cấp bị buộc đổi mật khẩu');
  const blocked = await me('GET', '/recruitment');
  ok(blocked.status === 403 && blocked.body.code === 'must_change', 'chưa đổi mật khẩu thì chưa dùng được chức năng nào');
  ok((await me('POST', '/auth/change-password', { current: 'Tam@12345', next: 'Tam@12345' })).status === 400, 'mật khẩu mới phải khác mật khẩu cũ');
  const changed = await me('POST', '/auth/change-password', { current: 'Tam@12345', next: 'Rieng@12345' });
  ok(changed.status === 200 && changed.body.user.mustChangePassword === false, 'đổi mật khẩu xong thì hết bị buộc');
  ok((await me('GET', '/recruitment')).status === 200, 'sau khi đổi mật khẩu dùng bình thường (phiên được cấp lại)');
  ok((await client()('POST', '/auth/login', { username: 'tp.moi', password: 'Tam@12345' })).status === 401, 'mật khẩu cũ không còn đăng nhập được');
  await admin('PATCH', `/users/${nu.body.id}`, { password: 'Admin.cap.lai1' });
  ok((await me('GET', '/recruitment')).status === 401, 'admin cấp lại mật khẩu thì phiên đang mở bị đăng xuất');

  const audit = (await admin('GET', '/users/audit')).body;
  ok(audit.some((x) => x.action === 'Đăng nhập' && x.username === 'tp.moi'), 'nhật ký ghi lần đăng nhập');
  ok(audit.some((x) => x.action === 'Gửi phiếu lương'), 'nhật ký ghi việc gửi phiếu lương');
  ok(audit.some((x) => x.action === 'Cấp tài khoản'), 'nhật ký ghi việc cấp tài khoản');
  ok(!JSON.stringify(audit).match(/Matkhau@1|Tam@12345|Rieng@12345|Admin\.cap\.lai1/), 'nhật ký không chứa mật khẩu');
  ok((await hr('GET', '/users/audit')).status === 403, 'HR thường không xem được nhật ký thao tác');
  ok((await client()('POST', '/auth/login', { username: 'tp.moi', password: 'sai-mat-khau' })).status === 401
    && (await admin('GET', '/users/audit?q=thất bại')).body.some((x) => x.action === 'Đăng nhập thất bại'), 'nhật ký ghi lần đăng nhập sai');

  const bk = await admin('POST', '/users/backups');
  ok(bk.status === 201 && /^hrm-\d{8}-\d{6}-manual\.db$/.test(bk.body.name) && bk.body.size > 10_000, 'admin tạo được bản sao lưu');
  const list = (await admin('GET', '/users/backups')).body;
  ok(list.some((x) => x.name === bk.body.name) && list.some((x) => x.kind === 'auto'), 'danh sách có bản thủ công và bản tự động');
  ok((await admin('GET', `/users/backups/${bk.body.name}`)).status === 200, 'tải được bản sao lưu');
  ok((await admin('GET', '/users/backups/..%2Fhrm.db')).status === 404, 'tên file sao lưu lạ bị từ chối');
  ok((await hr('POST', '/users/backups')).status === 403, 'HR thường không tạo được sao lưu');

  // ── Nhóm 4: nhân viên tự xem, đơn từ, vào/nghỉ việc, tuyển dụng → nhân viên ──
  const nv = client();
  const nvLogin = await nv('POST', '/auth/login', { username: 'nv.demo', password: 'Nv@12345' });
  ok(nvLogin.status === 200 && nvLogin.body.user.role === 'employee' && nvLogin.body.user.modules.join() === 'me', 'nhân viên chỉ có module cá nhân');
  for (const url2 of ['/employees', '/payroll', '/recruitment', '/attendance', '/requests', '/reports', '/users', '/dashboard']) {
    ok((await nv('GET', url2)).status === 403, `nhân viên bị chặn ${url2}`);
  }
  const nvMe = (await nv('GET', '/me')).body;
  ok(nvMe.profile.department === 'Kỹ thuật' && nvMe.leave.quota === 12 && nvMe.requests.length === 2, 'nhân viên xem hồ sơ, số dư phép và đơn của mình');
  ok(nvMe.payslips.length >= 1 && nvMe.attendance.length >= 1, 'thấy phiếu lương đã gửi và bảng công của mình');
  ok((await nv('GET', `/me/payslip/${nvMe.payslips[0].period}`)).body.html.includes('<'), 'xem được phiếu lương đã gửi');
  ok((await nv('GET', '/me/payslip/2019-01')).status === 404, 'kỳ chưa gửi phiếu thì không xem được');
  ok((await tp('GET', '/me')).status === 403, 'trưởng phòng không vào được /me');

  const weekday = (n) => { const d = new Date(); d.setDate(d.getDate() + n); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE'); };
  const sat = (() => { const d = new Date(); d.setDate(d.getDate() + 20); while (d.getDay() !== 6) d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE'); })();
  const d1 = weekday(40);
  ok((await nv('POST', '/me/requests', { kind: 'leave', leaveType: 'annual', startDate: sat, endDate: sat })).status === 400, 'đơn nghỉ chỉ gồm cuối tuần bị từ chối');
  ok((await nv('POST', '/me/requests', { kind: 'leave', leaveType: 'annual', startDate: d1, endDate: weekday(41) })).status === 201, 'gửi đơn nghỉ phép');
  ok((await nv('POST', '/me/requests', { kind: 'leave', leaveType: 'annual', startDate: d1, endDate: d1 })).status === 409, 'đơn nghỉ trùng ngày bị từ chối');
  ok((await nv('POST', '/me/requests', { kind: 'leave', leaveType: 'annual', startDate: weekday(60), endDate: weekday(90) })).status === 400, 'xin phép năm vượt số dư bị từ chối');
  ok((await nv('POST', '/me/requests', { kind: 'ot', date: weekday(0), hours: 13, reason: 'x' })).status === 400, 'làm thêm quá 12 giờ/ngày bị từ chối');
  ok((await nv('POST', '/me/requests', { kind: 'ot', date: weekday(0), hours: 2 })).status === 400, 'đơn làm thêm thiếu lý do bị từ chối');
  const ot = await nv('POST', '/me/requests', { kind: 'ot', date: weekday(1), hours: 2, reason: 'Chạy báo cáo' });
  ok(ot.status === 201 && ot.body.status === 'pending', 'gửi đơn làm thêm giờ');
  ok((await hr('GET', '/notifications')).body.items.some((x) => x.title.startsWith('Đơn mới')), 'HR nhận thông báo có đơn mới');
  ok((await nv('POST', `/me/requests/${ot.body.id}/cancel`)).status === 200 && (await nv('POST', `/me/requests/${ot.body.id}/cancel`)).status === 409, 'hủy đơn chờ duyệt, không hủy lại được');

  const q = (await hr('GET', '/requests?status=pending')).body;
  ok(q.pending >= 1 && q.rows.every((x) => x.status === 'pending'), 'HR xem danh sách đơn chờ duyệt');
  const target = q.rows.find((x) => x.kind === 'leave');
  const tpList = (await tp('GET', '/requests')).body;
  ok(tpList.rows.length > 0 && tpList.rows.every((x) => x.department === 'Kỹ thuật'), 'trưởng phòng chỉ thấy đơn phòng mình');
  ok((await tp('PUT', '/requests/quota', { annualDays: 30 })).status === 403, 'trưởng phòng không đổi được số ngày phép năm');
  ok((await other('GET', '/requests')).body.rows.every((x) => x.department !== 'Kỹ thuật'), 'trưởng phòng khác không thấy đơn phòng Kỹ thuật');
  ok((await other('POST', `/requests/${target.id}/approve`)).status === 404, 'trưởng phòng khác không duyệt được đơn phòng khác');
  ok((await tp('GET', '/notifications')).body.items.some((x) => x.title.startsWith('Đơn mới')), 'trưởng phòng nhận thông báo đơn mới của phòng mình');
  ok((await hr('POST', `/requests/${target.id}/reject`, {})).status === 400, 'từ chối phải ghi lý do');
  ok((await tp('POST', `/requests/${target.id}/approve`, { note: 'OK' })).body.status === 'approved', 'trưởng phòng duyệt đơn của phòng mình');
  ok((await hr('POST', `/requests/${target.id}/approve`)).status === 409, 'đơn đã xử lý không duyệt lại được');
  ok((await nv('GET', '/notifications')).body.items.some((x) => x.title.includes('đã được duyệt')), 'nhân viên nhận thông báo kết quả');
  ok((await nv('POST', `/me/requests/${target.id}/cancel`)).status === 409, 'đơn đã duyệt thì không tự hủy được');
  ok((await hr('GET', '/requests/summary')).body.rows.length >= 0, 'tổng hợp đơn đã duyệt theo tháng');

  // Cấp tài khoản nhân viên theo mã, rồi cho nghỉ việc → tài khoản bị khóa.
  const emps = (await hr('GET', '/employees')).body.filter((e) => e.status === 'active');
  const target2 = emps[5];
  ok((await admin('POST', '/users', { username: 'nv.moi', fullName: 'NV Mới', role: 'employee', password: 'Tam@12345' })).status === 400, 'tài khoản nhân viên thiếu mã nhân viên');
  const acc = await admin('POST', '/users', { username: 'nv.moi', fullName: target2.fullName, role: 'employee', employeeCode: target2.code, password: 'Tam@12345' });
  ok(acc.status === 201 && acc.body.employeeCode === target2.code, 'cấp tài khoản nhân viên gắn với hồ sơ');
  ok((await admin('POST', '/users', { username: 'nv.trung', fullName: 'Trùng', role: 'employee', employeeCode: target2.code, password: 'Tam@12345' })).status === 409, 'một hồ sơ chỉ có một tài khoản');
  ok((await hr('GET', `/employees/${target2.id}`)).body.checklists.offboarding.started === false, 'hồ sơ chưa có danh sách nghỉ việc');
  const cl = await hr('POST', `/employees/${target2.id}/checklist/offboarding`);
  ok(cl.status === 201 && cl.body.offboarding.total === 8 && cl.body.offboarding.done === 0, 'tạo danh sách việc nghỉ việc từ mẫu');
  ok((await hr('POST', `/employees/${target2.id}/checklist/offboarding`)).status === 409, 'không tạo trùng danh sách');
  ok((await hr('POST', `/employees/${target2.id}/offboard`, { leaveDate: '2026-12-31' })).status === 400, 'chưa xong việc thì chưa cho nghỉ việc');
  let state = cl.body;
  for (const it of state.offboarding.items) state = (await hr('PATCH', `/employees/${target2.id}/checklist/items/${it.id}`, { done: true })).body;
  ok(state.offboarding.done === 8, 'đánh dấu xong từng việc');
  const off = await hr('POST', `/employees/${target2.id}/offboard`, { leaveDate: '2026-12-31' });
  ok(off.status === 200 && off.body.status === 'left' && off.body.leaveDate === '2026-12-31', 'hoàn tất nghỉ việc: đổi trạng thái, ghi ngày nghỉ');
  ok((await client()('POST', '/auth/login', { username: 'nv.moi', password: 'Tam@12345' })).status === 401, 'tài khoản của người nghỉ việc bị khóa');

  // Tuyển dụng: phỏng vấn → offer → nhận việc → tạo nhân viên.
  const cid = c.id;
  ok((await tp('POST', `/recruitment/candidates/${cid}/result`, { pass: true })).status === 403, 'trưởng phòng không ghi kết quả phỏng vấn');
  ok((await hr('POST', `/recruitment/candidates/${cid}/offer`, { salary: 20000000, startDate: '2099-02-01' })).status === 409, 'chưa đạt phỏng vấn thì chưa gửi offer');
  ok((await hr('POST', `/recruitment/candidates/${cid}/result`, {})).status === 400, 'kết quả phỏng vấn phải chọn đạt/không đạt');
  ok((await hr('POST', `/recruitment/candidates/${cid}/result`, { pass: true, note: 'Tốt' })).body.candidates[0].stage === 'passed', 'ghi kết quả: đạt');
  ok((await hr('POST', `/recruitment/candidates/${cid}/offer`, { salary: 500, startDate: '2099-02-01' })).status === 400, 'mức lương vô lý bị từ chối');
  ok((await hr('POST', `/recruitment/candidates/${cid}/hire`, {})).status === 409, 'chưa nhận việc thì chưa tiếp nhận');
  const offered = (await hr('POST', `/recruitment/candidates/${cid}/offer`, { salary: 20000000, startDate: '2099-02-01' })).body.candidates[0];
  ok(offered.stage === 'offered' && offered.offerSalary === 20000000, 'gửi thư mời nhận việc');
  await new Promise((r2) => setTimeout(r2, 200));
  ok((await admin0('GET', '/users/outbox')).body.some((m) => m.kind === 'offer' && m.to_email === 'binh.tran@example.com'), 'offer vào hàng đợi email');
  ok((await tp('GET', `${url}/candidates`)).body.candidates.every((x) => x.offerSalary === undefined), 'trưởng phòng không thấy mức lương offer');
  ok((await hr('POST', `/recruitment/candidates/${cid}/offer-response`, { accepted: true })).body.candidates[0].stage === 'accepted', 'ứng viên đồng ý');
  const hired = await hr('POST', `/recruitment/candidates/${cid}/hire`, {});
  ok(hired.status === 201 && hired.body.employeeId > 0, 'tiếp nhận ứng viên thành nhân viên');
  const newEmp = (await hr('GET', `/employees/${hired.body.employeeId}`)).body;
  ok(newEmp.fullName === 'Tran Van Binh' && newEmp.department === 'Kỹ thuật' && newEmp.lcb === 20000000 && newEmp.joinDate === '2099-02-01', 'hồ sơ nhân viên lấy dữ liệu từ ứng viên và offer');
  ok(newEmp.checklists.onboarding.total === 9, 'tự tạo danh sách việc vào làm');
  ok((await hr('POST', `/recruitment/candidates/${cid}/hire`, {})).status === 409, 'không tiếp nhận hai lần');
  ok((await admin('GET', '/users/audit')).body.some((x) => x.action === 'Tiếp nhận ứng viên thành nhân viên'), 'nhật ký ghi việc tiếp nhận');

  console.log(`\n${passed} kiểm tra đều đạt.`);
} catch (e) {
  console.error('\n✗ THẤT BẠI:', e.message);
  process.exitCode = 1;
} finally {
  srv.kill();
  setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 300);
}
