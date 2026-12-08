// Bảng lương theo cấu trúc file "Data SCA": lương cố định (hồ sơ) + khoản biến động tháng (payroll_inputs)
// + công từ Chấm công → computePayslip() (payroll-rules.js).
import { Router } from 'express';
import { all, get, run, tx, sendMail } from '../db.js';
import { bad, notFound, currentPeriod, isPeriod, num, str } from '../util.js';
import { payslipHtml } from '../payslip-html.js';
import { computePayslip, rulesFor, standardDays, ALLOWANCES, BONUSES } from '../payroll-rules.js';

const r = Router();

/** Fixed salary fields (stored on employees): API key → column. */
export const FIXED = {
  lcb: 'lcb', hscv: 'hscv', meal: 'meal', fuel: 'fuel', travel: 'travel', phone: 'phone_allowance', housing: 'housing',
  otherAllowance: 'other_allowance', insuranceSalary: 'insurance_salary', dependents: 'dependents',
};
const FIXED_TEXT = {
  insuranceStatus: 'insurance_status', taxMethod: 'tax_method', region: 'region', grade: 'grade', level: 'level',
  joinDate: 'join_date', leaveDate: 'leave_date', unionMember: 'union_member',
};
/** Monthly variable inputs (stored as JSON in payroll_inputs). */
export const MONTHLY = [
  'workDaysOverride', ...BONUSES.map(([k]) => k),
  'otTaxableHours', 'otTaxable', 'lumpTaxable', 'otNonTaxHours', 'otNonTax',
  'severanceNonTax', 'paidOnBehalf', 'pretaxAdjust', 'insuranceAdjustEmployee', 'insuranceAdjustCompany',
  'otherAdd', 'otherAddNote', 'otherDeduct',
];

export function calcEmployee(e) {
  return {
    lcb: e.lcb, hscv: e.hscv, meal: e.meal, fuel: e.fuel, travel: e.travel, phone: e.phone_allowance, housing: e.housing,
    otherAllowance: e.other_allowance, insuranceSalary: e.insurance_salary, insuranceStatus: e.insurance_status,
    taxMethod: e.tax_method, dependents: e.dependents, unionMember: !!e.union_member, region: e.region,
  };
}

function periodBounds(period) {
  const [y, m] = period.split('-').map(Number);
  return [`${period}-01`, `${period}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`];
}

/** Employees on payroll in the period: joined by its end, not left before its start. */
function payrollEmployees(period, dept) {
  const [start, end] = periodBounds(period);
  return all(`SELECT * FROM employees
    WHERE (join_date IS NULL OR join_date <= ?) AND (leave_date IS NULL OR leave_date >= ?)
      AND (status = 'active' OR leave_date IS NOT NULL) ${dept ? 'AND department = ?' : ''}
    ORDER BY department, full_name`, ...(dept ? [end, start, dept] : [end, start]));
}

export function computePeriod(period, dept) {
  const att = new Map(all('SELECT * FROM attendance WHERE period = ?', period).map((a) => [a.employee_id, a]));
  const inputs = new Map(all('SELECT * FROM payroll_inputs WHERE period = ?', period).map((x) => [x.employee_id, JSON.parse(x.data)]));
  const sent = new Map(all('SELECT employee_id, sent_at FROM payslips WHERE period = ?', period).map((x) => [x.employee_id, x.sent_at]));
  return payrollEmployees(period, dept).map((e) => {
    const a = att.get(e.id);
    const inp = inputs.get(e.id) ?? {};
    const slip = computePayslip(period, calcEmployee(e),
      a ? { paidDays: a.work_days + a.leave_days + a.holiday_days, otHours: a.ot_hours } : null, inp);
    return {
      employeeId: e.id, code: e.code, name: e.full_name, department: e.department, email: e.email,
      position: e.position, bankAccount: e.bank_account,
      grade: e.grade, level: e.level, region: e.region, insuranceStatus: e.insurance_status, taxMethod: e.tax_method,
      dependents: e.dependents, inputs: inp, slip, sentAt: sent.get(e.id) ?? null,
    };
  });
}

r.get('/', (req, res) => {
  const period = isPeriod(req.query.period) ? req.query.period : currentPeriod();
  const rows = computePeriod(period, str(req.query.department));
  const rules = rulesFor(period);
  res.json({
    period, standardDays: standardDays(period),
    attendanceLocked: !!get('SELECT locked FROM periods WHERE period = ?', period)?.locked,
    rules: { personalDeduction: rules.personalDeduction, dependentDeduction: rules.dependentDeduction, from: rules.from },
    rows,
  });
});

/** Xem trước phiếu lương (cùng mẫu với email). */
r.get('/slip/:employeeId', (req, res) => {
  const period = isPeriod(req.query.period) ? req.query.period : currentPeriod();
  const row = computePeriod(period).find((x) => x.employeeId === Number(req.params.employeeId));
  if (!row) throw notFound('Nhân viên không có trong bảng lương kỳ này');
  res.json({ html: payslipHtml(row) });
});

const cleanMonthly = (data) => {
  const out = {};
  for (const k of MONTHLY) {
    if (data?.[k] === undefined || data[k] === null || data[k] === '') continue;
    out[k] = k === 'otherAddNote' ? str(data[k], 500) : num(data[k]);
  }
  return out;
};

const TEXT_VALUES = {
  insuranceStatus: (v) => (['Y', 'N', 'TS', 'KL', 'TN'].includes(String(v).toUpperCase()) ? String(v).toUpperCase() : null),
  taxMethod: (v) => (/10|cố định|co dinh|flat/i.test(String(v)) ? 'flat10' : /lũy|luy|progress/i.test(String(v)) ? 'progressive' : null),
  region: (v) => (['MNA', 'MBA'].includes(String(v).toUpperCase()) ? String(v).toUpperCase() : null),
  unionMember: (v) => (/^(1|y|có|co|x|true)$/i.test(String(v).trim()) ? 1 : /^(0|n|không|khong|false)$/i.test(String(v).trim()) ? 0 : null),
};

/**
 * Import the payroll workbook (same headers as "Data SCA").
 * Body: { period, rows: [{ code, fixed: {...}, monthly: {...} }] }
 * fixed → updates the employee's salary structure; monthly → merged into this period's inputs.
 */
r.post('/import', (req, res) => {
  const { period, rows } = req.body ?? {};
  if (!isPeriod(period)) throw bad('Kỳ lương không hợp lệ');
  if (!Array.isArray(rows) || !rows.length) throw bad('File không có dòng dữ liệu nào');
  const ids = new Map(all('SELECT id, code FROM employees').map((e) => [String(e.code).toUpperCase(), e.id]));
  const unknown = [];
  let fixedRows = 0, monthlyRows = 0;
  tx(() => {
    for (const row of rows) {
      const code = String(row?.code ?? '').trim().toUpperCase();
      const id = ids.get(code);
      if (!id) { if (code) unknown.push(code); continue; }
      const sets = [], vals = [];
      for (const [k, col] of Object.entries(FIXED)) {
        const v = row.fixed?.[k];
        if (v === undefined || v === null || v === '') continue;
        sets.push(`${col} = ?`); vals.push(Math.max(0, num(v)));
      }
      for (const [k, col] of Object.entries(FIXED_TEXT)) {
        const v = row.fixed?.[k];
        if (v === undefined || v === null || v === '') continue;
        const value = TEXT_VALUES[k] ? TEXT_VALUES[k](v) : str(v, 50);
        if (value === null) continue;
        sets.push(`${col} = ?`); vals.push(value);
      }
      if (sets.length) { run(`UPDATE employees SET ${sets.join(', ')} WHERE id = ?`, ...vals, id); fixedRows++; }
      const monthly = cleanMonthly(row.monthly);
      if (Object.keys(monthly).length) {
        const cur = get('SELECT data FROM payroll_inputs WHERE period = ? AND employee_id = ?', period, id);
        const data = { ...(cur ? JSON.parse(cur.data) : {}), ...monthly };
        run(`INSERT INTO payroll_inputs(period, employee_id, data) VALUES (?,?,?)
             ON CONFLICT(period, employee_id) DO UPDATE SET data = excluded.data`, period, id, JSON.stringify(data));
        monthlyRows++;
      }
    }
  });
  res.json({ fixedRows, monthlyRows, unknown: [...new Set(unknown)].slice(0, 50), unknownCount: new Set(unknown).size });
});

/** Replace one employee's monthly inputs (edit form in the payslip panel). */
r.put('/inputs/:employeeId', (req, res) => {
  const { period, data } = req.body ?? {};
  if (!isPeriod(period)) throw bad('Kỳ lương không hợp lệ');
  const e = get('SELECT id FROM employees WHERE id = ?', Number(req.params.employeeId));
  if (!e) throw notFound('Không tìm thấy nhân viên');
  run(`INSERT INTO payroll_inputs(period, employee_id, data) VALUES (?,?,?)
       ON CONFLICT(period, employee_id) DO UPDATE SET data = excluded.data`, period, e.id, JSON.stringify(cleanMonthly(data)));
  res.json(computePeriod(period).find((x) => x.employeeId === e.id));
});

const fmt = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ';
export function payslipText(row) {
  const s = row.slip;
  const [y, m] = s.period.split('-');
  const line = (label, v) => `${label.padEnd(32, ' ')}${fmt(v)}`;
  return [
    `PHIẾU LƯƠNG THÁNG ${m}/${y}`,
    `${row.name} · Mã NV ${row.code} · ${row.department}`,
    `Công tính lương: ${s.paidDays}/${s.standardDays}`,
    '',
    line('Lương cơ bản theo công', s.lcbByDays),
    line('Hiệu suất công việc theo công', s.hscvByDays),
    ...ALLOWANCES.filter(([k]) => s.allowances[k]).map(([k, l]) => line(`Phụ cấp ${l.toLowerCase()}`, s.allowances[k])),
    ...BONUSES.filter(([k]) => s.bonuses[k]).map(([k, l]) => line(l, s.bonuses[k])),
    s.totalOvertime ? line(`Ngoài giờ (${s.otHours} giờ)`, s.totalOvertime) : null,
    s.severanceNonTax ? line('Trợ cấp / TN không thuế', s.severanceNonTax) : null,
    s.paidOnBehalf ? line('Chi hộ', s.paidOnBehalf) : null,
    s.pretaxAdjust ? line('Điều chỉnh trước thuế', s.pretaxAdjust) : null,
    line('TỔNG THU NHẬP', s.grossIncome),
    '',
    line('BHXH 8%', -s.employee.bhxh), line('BHYT 1,5%', -s.employee.bhyt), line('BHTN 1%', -s.employee.bhtn),
    s.employee.adjust ? line('Điều chỉnh BHXH', -s.employee.adjust) : null,
    s.unionFee ? line('Đoàn phí', -s.unionFee) : null,
    line('Thuế TNCN', -s.tax),
    s.otherAdd ? line(`Cộng khác${s.otherAddNote ? ` (${s.otherAddNote})` : ''}`, s.otherAdd) : null,
    s.otherDeduct ? line('Trừ khác', -s.otherDeduct) : null,
    '',
    line('THỰC LÃNH', s.takeHome),
  ].filter((x) => x !== null).join('\n');
}

r.post('/send', (req, res) => {
  const period = req.body?.period;
  if (!isPeriod(period)) throw bad('Kỳ lương không hợp lệ');
  // employeeIds: chỉ gửi cho những người được chọn; không truyền thì gửi cả phòng / cả công ty.
  const ids = Array.isArray(req.body?.employeeIds) ? new Set(req.body.employeeIds.map(Number)) : null;
  const list = computePeriod(period, str(req.body?.department)).filter((x) => !ids || ids.has(x.employeeId));
  if (!list.length) throw bad('Không có nhân viên nào để gửi');
  const [y, m] = period.split('-');
  let noEmail = 0;
  tx(() => {
    for (const x of list) {
      run(`INSERT INTO payslips(period, employee_id, gross, deduction, net, detail, sent_by) VALUES (?,?,?,?,?,?,?)
           ON CONFLICT(period, employee_id) DO UPDATE SET gross = excluded.gross, deduction = excluded.deduction, net = excluded.net,
             detail = excluded.detail, sent_at = datetime('now'), sent_by = excluded.sent_by`,
        period, x.employeeId, x.slip.grossIncome, x.slip.totalDeduction, x.slip.takeHome, JSON.stringify(x.slip), req.user.id);
      if (!x.email) { noEmail++; continue; }
      sendMail({ kind: 'payslip', to: x.email, by: req.user.id, subject: `Phiếu lương tháng ${m}/${y}`, body: payslipText(x), html: payslipHtml(x) });
    }
  });
  res.json({ sent: list.length - noEmail, noEmail });
});

export default r;
