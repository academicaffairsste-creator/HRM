// Demo company "Renova" (103 people incl. leavers, 8 departments), shaped like "Data SCA":
// Miền MNA/MBA, cấp bậc, vị trí (PG/PB, Staff, Sup, Mgr …), LCB + HSCV + 6 khoản phụ cấp, BHXH, thuế.
// Runs automatically when the database has no users. `npm run seed` wipes and re-seeds.
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { DATA_DIR, db, get, run, tx } from './db.js';
import { currentPeriod, isoDate } from './util.js';
import { computePeriod } from './routes/payroll.js';

export const DEMO_ACCOUNTS = [
  { username: 'admin', password: 'Admin@123', fullName: 'Quản trị HR', email: 'admin@renova.vn', role: 'admin', department: 'Nhân sự' },
  { username: 'hr.lan', password: 'Hr@12345', fullName: 'Lê Thu Lan', email: 'lan.le@renova.vn', role: 'hr', department: 'Nhân sự' },
  { username: 'tp.minh', password: 'Tp@12345', fullName: 'Trần Minh', email: 'minh.tran@renova.vn', role: 'manager', department: 'Kỹ thuật' },
  { username: 'tp.nam', password: 'Tp@12345', fullName: 'Võ Nam', email: 'nam.vo@renova.vn', role: 'manager', department: 'Kinh doanh' },
  { username: 'tp.hoa', password: 'Tp@12345', fullName: 'Lê Hoa', email: 'hoa.le@renova.vn', role: 'manager', department: 'Kế toán' },
  { username: 'tp.khoa', password: 'Tp@12345', fullName: 'Đặng Khoa', email: 'khoa.dang@renova.vn', role: 'manager', department: 'Kho vận' },
  { username: 'tp.vy', password: 'Tp@12345', fullName: 'Phạm Vy', email: 'vy.pham@renova.vn', role: 'manager', department: 'Marketing' },
  { username: 'tp.son', password: 'Tp@12345', fullName: 'Bùi Sơn', email: 'son.bui@renova.vn', role: 'manager', department: 'Chăm sóc khách hàng' },
  // Nhân viên tự xem: gắn với một nhân viên Kỹ thuật khi tạo dữ liệu mẫu.
  { username: 'nv.demo', password: 'Nv@12345', fullName: 'Nhân viên mẫu', email: null, role: 'employee', department: 'Kỹ thuật' },
];

// [department, [[level, count, title], …]]
const ORG = [
  ['Ban Giám đốc', [['Exec', 3, 'Giám đốc']]],
  ['Kinh doanh', [['Mgr', 1, 'Trưởng phòng Kinh doanh'], ['ASM', 2, 'Quản lý khu vực'], ['Sup', 4, 'Giám sát bán hàng'], ['Staff', 10, 'Sales Executive'], ['PG/PB', 18, 'PG/PB']]],
  ['Marketing', [['Mgr', 1, 'Trưởng phòng Marketing'], ['TL', 1, 'Trưởng nhóm Content'], ['Staff', 6, 'Chuyên viên Marketing'], ['Intern', 2, 'Thực tập sinh']]],
  ['Kế toán', [['Mgr', 1, 'Kế toán trưởng'], ['Staff', 5, 'Kế toán viên']]],
  ['Nhân sự', [['Mgr', 1, 'Trưởng phòng Nhân sự'], ['Staff', 4, 'Chuyên viên C&B / TA']]],
  ['Kỹ thuật', [['Mgr', 1, 'Trưởng phòng Kỹ thuật'], ['TL', 2, 'Tech Lead'], ['Staff', 8, 'Kỹ sư phần mềm'], ['Intern', 1, 'Thực tập sinh']]],
  ['Kho vận', [['Mgr', 1, 'Trưởng kho'], ['Sup', 2, 'Giám sát kho'], ['Staff', 14, 'Nhân viên kho vận'], ['CTV', 3, 'Cộng tác viên']]],
  ['Chăm sóc khách hàng', [['Mgr', 1, 'Trưởng phòng CSKH'], ['TL', 1, 'Trưởng ca'], ['Staff', 10, 'Nhân viên CSKH']]],
];

// level → [grade, lcb range (tr), hscv range (tr), allowances (tr) {meal, fuel, travel, phone, housing}]
const PAY = {
  Exec: ['T12', [60, 90], [10, 20], { meal: 0.73, fuel: 3, phone: 2, housing: 5 }],
  Mgr: ['T6', [25, 40], [5, 10], { meal: 0.73, fuel: 1.5, phone: 1, housing: 2 }],
  ASM: ['T4', [20, 26], [4, 6], { meal: 0.73, fuel: 2, phone: 0.8 }],
  Sup: ['L4.1', [14, 18], [3, 5], { meal: 0.73, fuel: 1, phone: 0.5 }],
  TL: ['L3.1', [18, 24], [3, 5], { meal: 0.73, fuel: 0.8, phone: 0.5 }],
  Staff: ['L2.1', [9, 15], [1, 4], { meal: 0.73, fuel: 0.5, phone: 0.3 }],
  'PG/PB': ['L1.1', [5.3, 6.5], [1, 2], { meal: 0.73, travel: 0.3, phone: 0.2 }],
  Intern: ['L0', [4, 5], [0, 0], { meal: 0.73 }],
  CTV: ['L0', [5, 6], [0, 0], { meal: 0.73 }],
};

const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const MID_M = ['Văn', 'Minh', 'Quốc', 'Hoàng', 'Gia', 'Đức', 'Thanh', 'Hữu'];
const MID_F = ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Hoài', 'Mỹ', 'Kim', 'Bảo'];
const FIRST_M = ['An', 'Bình', 'Dũng', 'Khoa', 'Nam', 'Phúc', 'Quân', 'Sơn', 'Hải', 'Tâm', 'Long', 'Huy', 'Tuấn', 'Đạt', 'Khang', 'Phong'];
const FIRST_F = ['Chi', 'Hà', 'Linh', 'Mai', 'Trang', 'Uyên', 'Vy', 'Yến', 'Ngân', 'Thảo', 'Hương', 'Nhi', 'Quyên', 'Hạnh', 'Lan', 'Như'];

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Dữ liệu cá nhân (email, người thật) để ở data/seed.local.json, không đưa lên git. */
function localSeed() {
  const file = path.join(DATA_DIR, 'seed.local.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export function seed() {
  const local = localSeed();
  const rand = rng(2026);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const between = ([lo, hi], step = 0.5) => Math.round((lo + rand() * (hi - lo)) / step) * step;
  const now = new Date();
  const period = currentPeriod(now);
  const [Y, M] = period.split('-').map(Number);
  const periods = [-2, -1, 0].map((d) => currentPeriod(new Date(Y, M - 1 + d, 1)));

  tx(() => {
    for (const a of DEMO_ACCOUNTS.filter((x) => x.role !== 'employee')) {
      run('INSERT INTO users(username, password_hash, full_name, email, role, department) VALUES (?,?,?,?,?,?)',
        a.username, bcrypt.hashSync(a.password, 10), a.fullName, a.email, a.role, a.department);
    }

    // ── Employees ──
    const emps = [];
    let seq = 11001;
    const managersByDept = Object.fromEntries(DEMO_ACCOUNTS.filter((a) => a.role === 'manager').map((a) => [a.department, a]));
    for (const [dept, groups] of ORG) {
      for (const [level, count, title] of groups) {
        for (let i = 0; i < count; i++) {
          const female = level === 'PG/PB' ? rand() < 0.8 : rand() < 0.5;
          let name = `${pick(LAST)} ${pick(female ? MID_F : MID_M)} ${pick(female ? FIRST_F : FIRST_M)}`;
          let email;
          // Department managers are the same people as the manager accounts.
          const mgrAcc = level === 'Mgr' && managersByDept[dept];
          if (mgrAcc) { name = mgrAcc.fullName; email = mgrAcc.email; }
          if (level === 'Mgr' && dept === 'Nhân sự') { name = 'Lê Thu Lan'; email = 'lan.le@renova.vn'; }
          const code = String(seq++);
          email ??= `${strip(name.split(' ').slice(-1)[0])}.${strip(name.split(' ')[0])}${code.slice(-3)}@renova.vn`;
          if (dept === 'Nhân sự' && local.hrEmail) email = local.hrEmail;
          const [grade, lcbR, hscvR, al] = PAY[level];
          const years = level === 'Intern' || level === 'CTV' ? 0 : Math.floor(rand() * (level === 'PG/PB' ? 3 : 9));
          const join = new Date(Y - years, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27));
          if (join > now) join.setFullYear(Y - 1);
          if (level === 'Intern' || level === 'CTV') join.setFullYear(Y, Math.max(0, M - 4), 1 + Math.floor(rand() * 20));
          const lcb = between(lcbR) * 1e6;
          const flat = level === 'Intern' || level === 'CTV';
          const { lastInsertRowid } = run(
            `INSERT INTO employees(code, full_name, department, position, dob, id_number, join_date, email, phone, bank_account,
               region, grade, level, lcb, hscv, meal, fuel, travel, phone_allowance, housing, other_allowance, insurance_salary,
               insurance_status, tax_method, dependents, union_member)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            code, name, dept, title,
            isoDate(new Date(1975 + Math.floor(rand() * 28), Math.floor(rand() * 12), 1 + Math.floor(rand() * 27))),
            `0${String(79 + Math.floor(rand() * 10))}${String(Math.floor(rand() * 1e9)).padStart(9, '0')}`, isoDate(join), email,
            `09${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`, `${pick(['VCB', 'TCB', 'ACB', 'BIDV'])} ${String(Math.floor(rand() * 1e10)).padStart(10, '0')}`,
            dept === 'Kinh doanh' && rand() < 0.35 ? 'MBA' : rand() < 0.15 ? 'MBA' : 'MNA',
            grade.startsWith('L') && grade !== 'L0' && rand() < 0.4 ? grade.replace('.1', '.2') : grade, level,
            lcb, between(hscvR) * 1e6, (al.meal ?? 0) * 1e6, (al.fuel ?? 0) * 1e6, (al.travel ?? 0) * 1e6, (al.phone ?? 0) * 1e6,
            (al.housing ?? 0) * 1e6, rand() < 0.1 ? 500_000 : 0, flat ? 0 : lcb,
            flat ? 'N' : 'Y', flat ? 'flat10' : 'progressive', flat ? 0 : Math.floor(rand() * 3), flat ? 0 : rand() < 0.7 ? 1 : 0);
          emps.push({ id: lastInsertRowid, code, name, dept, level, email, join });
        }
      }
    }

    // A few people on maternity leave / who left this year (with leave_date).
    const maternity = emps.find((e) => e.level === 'PG/PB');
    run("UPDATE employees SET insurance_status = 'TS' WHERE id = ?", maternity.id);
    const leaving = emps.filter((e) => ['Staff', 'PG/PB'].includes(e.level)).slice(3, 11);
    leaving.forEach((e, i) => {
      const lastDay = i === 0 ? new Date(Y, M - 1, 15) : new Date(Y, Math.max(0, M - 2 - (i % 6)), 28);
      run(`UPDATE employees SET status = ?, leave_date = ? WHERE id = ?`, i === 0 ? 'active' : 'left', isoDate(lastDay), e.id);
      e.leave = lastDay;
    });

    // ── Contracts ──
    const add = (d, months) => new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
    emps.forEach((e, i) => {
      const j = e.join;
      if (e.level === 'Intern' || e.level === 'CTV') {
        run('INSERT INTO contracts(employee_id, type, start_date, end_date) VALUES (?,?,?,?)', e.id,
          e.level === 'Intern' ? 'Thỏa thuận thực tập' : 'HĐ cộng tác viên', isoDate(j), isoDate(add(j, 6)));
        return;
      }
      run('INSERT INTO contracts(employee_id, type, start_date, end_date) VALUES (?,?,?,?)', e.id, 'HĐ thử việc', isoDate(j), isoDate(add(j, 2)));
      if (add(j, 2) < now) {
        const expiringSoon = i % 13 === 0;
        const end = expiringSoon ? new Date(now.getTime() + (6 + (i % 20)) * 86400000) : add(j, 14);
        run('INSERT INTO contracts(employee_id, type, start_date, end_date) VALUES (?,?,?,?)', e.id, 'HĐLĐ 12 tháng', isoDate(add(j, 2)), isoDate(end));
        if (add(j, 14) < now && !expiringSoon) {
          run('INSERT INTO contracts(employee_id, type, start_date, end_date) VALUES (?,?,?,?)', e.id, 'HĐLĐ không xác định thời hạn', isoDate(add(j, 14)), null);
        }
      }
      run('INSERT INTO contracts(employee_id, type, start_date, end_date) VALUES (?,?,?,?)', e.id, 'Cam kết bảo mật', isoDate(j), null);
    });

    // ── Attendance (monthly sheet style) + monthly payroll inputs for the last 3 months ──
    for (const p of periods) {
      const [py, pm] = p.split('-').map(Number);
      const last = new Date(py, pm, 0).getDate();
      emps.forEach((e, i) => {
        if (e.join > new Date(py, pm, 0) || (e.leave && e.leave < new Date(py, pm - 1, 1))) return;
        const t = { work: 0, leave: 0, holiday: 0, unpaid: 0, ex: 0 };
        for (let d = 1; d <= last; d++) {
          const date = new Date(py, pm - 1, d);
          const wd = date.getDay();
          if (wd === 0 || wd === 6) continue;
          if (date < e.join || (e.leave && date > e.leave)) continue;
          if (pm === 1 && d === 1) { t.holiday++; continue; }
          if (e.id === maternity.id) { t.unpaid++; continue; }
          const x = rand();
          if (x < 0.03) t.leave++;
          else if (x < 0.035) t.unpaid++;
          else if (p === period && x < 0.05) t.ex++;
          else t.work++;
        }
        const ot = ['Kho vận', 'Kỹ thuật', 'Chăm sóc khách hàng'].includes(e.dept) && e.level === 'Staff' ? Math.floor(rand() * 8) * 2 : 0;
        run(`INSERT INTO attendance(period, employee_id, work_days, ot_hours, leave_days, holiday_days, unpaid_days, exceptions, source)
             VALUES (?,?,?,?,?,?,?,?, 'monthly')`, p, e.id, t.work, ot, t.leave, t.holiday, t.unpaid, t.ex);

        const inp = {};
        if (e.dept === 'Kinh doanh' && ['Staff', 'PG/PB', 'Sup', 'ASM'].includes(e.level)) inp.bonusSales = Math.round(rand() * 16) * 500_000;
        if (e.dept === 'Kinh doanh' && e.level === 'ASM' && rand() < 0.5) inp.bonusExpansion = 3_000_000;
        if (i % 29 === 0) inp.bonusExcellent = 2_000_000;
        if (e.level === 'Mgr' && pm % 3 === 0) inp.bonusPerformance = 10_000_000;
        if (i % 41 === 0) { inp.otherDeduct = 500_000; }
        if (Object.keys(inp).length) {
          run('INSERT INTO payroll_inputs(period, employee_id, data) VALUES (?,?,?)', p, e.id, JSON.stringify(inp));
        }
      });
      const locked = p !== period;
      run('INSERT INTO periods(period, locked, records) VALUES (?,?,?)', p, locked ? 1 : 0, emps.length);
    }

    // Nhân viên bổ sung riêng của máy này (không tạo chấm công: tính đủ công chuẩn).
    for (const x of local.extraEmployees ?? []) {
      run(`INSERT INTO employees(code, full_name, department, position, join_date, email, level, lcb, insurance_salary)
           VALUES (?,?,?,?,?,?, 'Staff', ?,?)`, String(seq++), x.name, x.department, x.position, `${period}-01`, x.email, x.salary, x.salary);
    }

    // ── Recruitment ──
    const uid = (u) => get('SELECT id FROM users WHERE username = ?', u).id;
    const next = (months, day) => isoDate(new Date(Y, M - 1 + months, day));
    const req = (o) => run(
      `INSERT INTO recruitment_requests(position, quantity, department, salary_range, needed_by, reason, job_description, candidate_profile,
         status, requester_id, jd_description, jd_requirements, jd_benefits, jd_author_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      o.position, o.qty, o.dept, o.salary, o.need, o.reason, o.jobDesc, o.profile, o.status, uid(o.by),
      o.jd?.[0] ?? null, o.jd?.[1] ?? null, o.jd?.[2] ?? null, o.jd ? uid('hr.lan') : null);
    req({ position: 'Dev Backend', qty: 2, dept: 'Kỹ thuật', salary: '25 – 35 triệu', need: next(1, 31), status: 'submitted', by: 'tp.minh',
      reason: 'Mở rộng đội thanh toán cho dự án ví điện tử.',
      jobDesc: '- Phát triển API thanh toán bằng Node.js/Go\n- Thiết kế cơ sở dữ liệu PostgreSQL\n- Review code, viết test tự động\n- Phối hợp DevOps triển khai',
      profile: '- 3+ năm backend\n- Hiểu microservice, message queue\n- Ưu tiên từng làm fintech\n- Đọc hiểu tài liệu tiếng Anh' });
    req({ position: 'Nhân viên kho', qty: 4, dept: 'Kho vận', salary: '9 – 11 triệu', need: next(0, 20), status: 'submitted', by: 'tp.khoa',
      reason: 'Chuẩn bị mùa cao điểm Tết.',
      jobDesc: '- Nhập, xuất, kiểm đếm hàng hóa\n- Sắp xếp kho theo khu vực\n- Cập nhật phần mềm quản lý kho',
      profile: '- Tốt nghiệp THPT trở lên\n- Sức khỏe tốt, chịu được ca đêm\n- Biết dùng máy quét mã vạch là lợi thế' });
    req({ position: 'Kế toán tổng hợp', qty: 1, dept: 'Kế toán', salary: '18 – 22 triệu', need: next(0, 25), status: 'jd_pending', by: 'tp.hoa',
      reason: 'Thay thế nhân sự nghỉ việc.',
      jobDesc: '- Tổng hợp sổ sách, lập BCTC tháng/quý\n- Quyết toán thuế TNDN, TNCN\n- Làm việc với kiểm toán',
      profile: '- 3+ năm kế toán tổng hợp\n- Thành thạo MISA, Excel\n- Có chứng chỉ kế toán trưởng là lợi thế',
      jd: ['Tổng hợp sổ sách, lập báo cáo tài chính tháng/quý; quyết toán thuế TNDN, TNCN; làm việc với kiểm toán độc lập.',
        'Tối thiểu 3 năm kinh nghiệm kế toán tổng hợp; thành thạo MISA và Excel; cẩn thận, trung thực.',
        'Lương 18–22 triệu, thưởng tháng 13, bảo hiểm sức khỏe, 12 ngày phép/năm.'] });
    req({ position: 'Sales Executive', qty: 3, dept: 'Kinh doanh', salary: '12 – 15 triệu + hoa hồng', need: next(1, 15), status: 'recruiting', by: 'tp.nam',
      reason: 'Mở thị trường miền Trung.', jobDesc: '- Tìm kiếm khách hàng đại lý\n- Đàm phán, chốt đơn', profile: '- 1+ năm sales B2B\n- Sẵn sàng đi công tác',
      jd: ['Phát triển hệ thống đại lý khu vực miền Trung; đàm phán và chăm sóc khách hàng.', '1+ năm sales B2B; giao tiếp tốt; sẵn sàng đi công tác.', 'Lương cứng + hoa hồng không giới hạn, phụ cấp xăng xe, điện thoại.'] });
    req({ position: 'Content Creator', qty: 1, dept: 'Marketing', salary: '12 – 16 triệu', need: next(1, 10), status: 'draft', by: 'tp.vy',
      reason: 'Tăng nội dung video ngắn.', jobDesc: '- Lên ý tưởng, quay dựng video TikTok/Reels', profile: '- Có portfolio video' });

    // ── Training ──
    const prog = (course, vendor, trainer, from, to, color, goal, audience, people) => {
      const { lastInsertRowid } = run(
        `INSERT INTO training_programs(course, goal, audience, format, location, vendor, trainer, cost, year, from_month, to_month, color)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, course, goal, audience, 'Offline', 'Phòng họp tầng 5', vendor, trainer, '—', Y, from, to, color);
      for (const e of people) {
        run('INSERT INTO training_participants(program_id, employee_code, full_name, department, email, result) VALUES (?,?,?,?,?,?)',
          lastInsertRowid, e.code, e.name, e.dept, e.email, to < M ? 'completed' : 'registered');
      }
    };
    prog('Onboarding nhân viên mới', 'Nội bộ', 'Lê Thu Lan', 1, 2, '#4a5a45', 'Hội nhập văn hóa và quy trình', 'Nhân viên mới', emps.filter((e) => e.join.getFullYear() === Y).slice(0, 25));
    prog('Lãnh đạo cấp trung', 'Dale Carnegie', 'Ng. Hải', 3, 4, '#b9886a', 'Kỹ năng quản lý đội nhóm', 'Trưởng nhóm, giám sát', emps.filter((e) => ['Sup', 'TL', 'ASM'].includes(e.level)));
    prog('Kỹ năng bán hàng', 'FPT Academy', 'Phạm Vy', 5, 6, '#7a8a6c', 'Tăng tỉ lệ chốt đơn', 'Kinh doanh', emps.filter((e) => e.dept === 'Kinh doanh').slice(0, 30));
    prog('An toàn lao động & PCCC', 'Nội bộ', 'Đặng Khoa', M, M, '#9a6f55', 'Tuân thủ quy định PCCC', 'Kho vận', emps.filter((e) => e.dept === 'Kho vận'));
  });

  // Payslips for the two closed months, computed by the real payroll engine.
  tx(() => {
    for (const p of periods.slice(0, 2)) {
      const [py, pm] = p.split('-').map(Number);
      for (const x of computePeriod(p)) {
        run(`INSERT INTO payslips(period, employee_id, gross, deduction, net, detail, sent_at) VALUES (?,?,?,?,?,?,?)`,
          p, x.employeeId, x.slip.grossIncome, x.slip.totalDeduction, x.slip.takeHome, JSON.stringify(x.slip),
          `${isoDate(new Date(py, pm, 5))} 09:00:00`);
      }
    }
    // Tài khoản nhân viên mẫu + vài đơn để xem thử luồng duyệt.
    const nv = get("SELECT * FROM employees WHERE department = 'Kỹ thuật' AND level = 'Staff' AND status = 'active' ORDER BY id LIMIT 1");
    const demo = DEMO_ACCOUNTS.find((x) => x.role === 'employee');
    run('INSERT INTO users(username, password_hash, full_name, email, role, department, employee_id) VALUES (?,?,?,?,?,?,?)',
      demo.username, bcrypt.hashSync(demo.password, 10), nv.full_name, nv.email, 'employee', nv.department, nv.id);
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return isoDate(d); };
    run("INSERT INTO requests(employee_id, kind, leave_type, start_date, end_date, amount, reason) VALUES (?, 'leave', 'annual', ?, ?, 1, 'Việc gia đình')", nv.id, day(5), day(5));
    run("INSERT INTO requests(employee_id, kind, start_date, end_date, amount, reason, status, reviewed_at, review_note) VALUES (?, 'ot', ?, ?, 3, 'Hỗ trợ release', 'approved', datetime('now'), 'OK')", nv.id, day(-3), day(-3));
    // Notifications matching the seeded recruitment state.
    const uid = (u) => get('SELECT id FROM users WHERE username = ?', u).id;
    for (const u of ['admin', 'hr.lan']) {
      run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', uid(u), 'Yêu cầu tuyển dụng mới: Dev Backend × 2', 'Trần Minh (Kỹ thuật) vừa gửi yêu cầu.', '/tuyen-dung');
      run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', uid(u), 'Yêu cầu tuyển dụng mới: Nhân viên kho × 4', 'Đặng Khoa (Kho vận) vừa gửi yêu cầu.', '/tuyen-dung');
    }
    run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', uid('tp.hoa'), 'JD chờ duyệt: Kế toán tổng hợp', 'Lê Thu Lan đã soạn JD. Vui lòng duyệt.', '/tuyen-dung');
  });
}

export function seedIfEmpty() {
  if (!get('SELECT 1 FROM users LIMIT 1')) {
    seed();
    console.log('Đã tạo dữ liệu mẫu (công ty ~100 nhân sự). Tài khoản demo xem trong CLAUDE.md.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes('--reset')) {
  const tables = ['notifications', 'training_participants', 'training_programs', 'payslips', 'payroll_inputs', 'recruitment_requests',
    'attendance', 'periods', 'requests', 'checklist_items', 'documents', 'contracts', 'employees', 'outbox', 'settings', 'users'];
  tx(() => { for (const t of tables) db.exec(`DELETE FROM ${t}`); });
  seed();
  console.log('Đã xóa và tạo lại dữ liệu mẫu.');
}
