// Payroll engine, modelled on the columns of "Data SCA - Copy.xlsx" (see DESIGN.md / MEMORY.md).
// Pure functions: no DB access, so the smoke test can check the arithmetic directly.
//
// ⚠ Legal figures below (giảm trừ gia cảnh, biểu thuế, lương cơ sở, lương tối thiểu vùng)
// change over time. Each rule set has an `from` period; the newest one whose `from` ≤ period applies.
// Have the accountant confirm them before paying real salaries.

export const RULE_SETS = [
  {
    from: '2024-07',
    personalDeduction: 11_000_000,     // giảm trừ bản thân (NQ 954/2020)
    dependentDeduction: 4_400_000,     // giảm trừ người phụ thuộc
    // Biểu thuế lũy tiến từng phần 7 bậc (Luật thuế TNCN 2007, sửa 2012): [ngưỡng trên, thuế suất]
    brackets: [[5e6, 0.05], [10e6, 0.10], [18e6, 0.15], [32e6, 0.20], [52e6, 0.25], [80e6, 0.30], [Infinity, 0.35]],
    baseSalary: 2_340_000,             // lương cơ sở (NĐ 73/2024) → trần BHXH/BHYT = 20 × lương cơ sở
    regionMinWage: { MNA: 4_960_000, MBA: 4_960_000 }, // lương tối thiểu vùng I (NĐ 74/2024) → trần BHTN = 20 ×
  },
  {
    from: '2026-01',
    personalDeduction: 15_500_000,     // NQ 110/2025/UBTVQH15, áp dụng từ kỳ tính thuế 2026
    dependentDeduction: 6_200_000,
    // Biểu thuế 5 bậc theo Luật thuế TNCN (sửa đổi) 2025
    brackets: [[10e6, 0.05], [30e6, 0.10], [60e6, 0.20], [100e6, 0.30], [Infinity, 0.35]],
    baseSalary: 2_340_000,
    regionMinWage: { MNA: 5_310_000, MBA: 5_310_000 }, // vùng I (NĐ 293/2025)
  },
];

export const RATES = {
  employee: { bhxh: 0.08, bhyt: 0.015, bhtn: 0.01 },
  company: { bhxh: 0.175, bhyt: 0.03, bhtn: 0.01, kpcd: 0.02 },
  unionFee: 0.01,               // đoàn phí 1% lương đóng BH, tối đa 10% lương cơ sở
  flatTaxRate: 0.10,            // khấu trừ 10% (HĐ dưới 3 tháng / thử việc / cộng tác viên)
  flatTaxThreshold: 2_000_000,  // chỉ khấu trừ khi thu nhập từ 2 triệu
  mealTaxFree: 730_000,         // phụ cấp ăn bằng tiền: phần ≤ 730.000đ/tháng không tính thuế
  otPremium: 1.5,               // OT ngày thường 150%: 100% chịu thuế, 50% chênh lệch không chịu thuế
  hoursPerDay: 8,
  noInsuranceIfUnpaidDays: 14,  // nghỉ không lương ≥ 14 ngày làm việc trong tháng → không đóng BH
};

export const ALLOWANCES = [
  ['meal', 'Cơm'], ['fuel', 'Xăng xe'], ['travel', 'Đi lại / Gửi xe'],
  ['phone', 'Điện thoại'], ['housing', 'Nhà ở'], ['otherAllowance', 'PC khác'],
];
export const BONUSES = [
  ['bonusSales', 'Doanh số'], ['bonusExpansion', 'Mở rộng'], ['bonusSupport', 'Hỗ trợ'],
  ['bonusExcellent', 'NV Xuất sắc'], ['bonusPerformance', 'Thưởng Performance'], ['bonusOther', 'Thưởng khác'],
  ['bonus13th', 'Thưởng tháng 13'],
];

export function rulesFor(period) {
  return [...RULE_SETS].reverse().find((r) => r.from <= period) ?? RULE_SETS[0];
}

/** Working days Mon–Fri in a 'YYYY-MM' month (công chuẩn). */
export function standardDays(period) {
  const [y, m] = period.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= last; d++) {
    const wd = new Date(y, m - 1, d).getDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

export function progressiveTax(taxable, brackets) {
  let tax = 0, lower = 0;
  for (const [upper, rate] of brackets) {
    if (taxable <= lower) break;
    tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

const r = Math.round;
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * emp: { lcb, hscv, meal, fuel, travel, phone, housing, otherAllowance, insuranceSalary,
 *        insuranceStatus ('Y'|'N'|'TS'|'KL'|'TN'), taxMethod ('progressive'|'flat10'),
 *        dependents, unionMember, region ('MNA'|'MBA') }
 * att:  { paidDays } or null (no attendance yet → full month assumed)
 * inp:  monthly inputs (bonuses, OT, adjustments …), all optional
 */
export function computePayslip(period, emp, att, inp = {}) {
  const rules = rulesFor(period);
  const std = standardDays(period);
  const days = inp.workDaysOverride ?? att?.paidDays ?? std;
  const ratio = std ? Math.min(days, std) / std : 0;

  // ── Thu nhập theo công ──
  const lcb = n(emp.lcb), hscv = n(emp.hscv);
  const lcbByDays = r(lcb * ratio);
  const hscvByDays = r(hscv * ratio);
  const incomeByDays = lcbByDays + hscvByDays;

  // ── Phụ cấp theo công ──
  const allowances = Object.fromEntries(ALLOWANCES.map(([k]) => [k, r(n(emp[k]) * ratio)]));
  const totalAllowance = Object.values(allowances).reduce((s, v) => s + v, 0);

  // ── Thưởng ──
  const bonuses = Object.fromEntries(BONUSES.map(([k]) => [k, n(inp[k])]));
  const totalBonus = Object.values(bonuses).reduce((s, v) => s + v, 0);

  // ── Ngoài giờ ── hours from attendance unless the import gives them; amounts computed unless given.
  const hourly = std ? (lcb + hscv) / std / RATES.hoursPerDay : 0;
  const otHours = inp.otTaxableHours ?? att?.otHours ?? 0;
  const otNonTaxHours = inp.otNonTaxHours ?? otHours;
  const otTaxable = inp.otTaxable ?? r(otHours * hourly);
  const otNonTax = inp.otNonTax ?? r(otNonTaxHours * hourly * (RATES.otPremium - 1));
  const lumpTaxable = n(inp.lumpTaxable);
  const totalOvertime = otTaxable + otNonTax + lumpTaxable;

  const severanceNonTax = n(inp.severanceNonTax);
  const paidOnBehalf = n(inp.paidOnBehalf);
  const pretaxAdjust = n(inp.pretaxAdjust);

  const grossIncome = incomeByDays + totalAllowance + totalBonus + totalOvertime + severanceNonTax + paidOnBehalf + pretaxAdjust;

  // ── Bảo hiểm ──
  const unpaidDays = Math.max(0, std - days);
  const insured = emp.insuranceStatus === 'Y' && unpaidDays < RATES.noInsuranceIfUnpaidDays;
  const insBase = insured ? n(emp.insuranceSalary || lcb) : 0;
  const capSocial = 20 * rules.baseSalary;
  const capUnemp = 20 * (rules.regionMinWage[emp.region] ?? rules.regionMinWage.MNA);
  const baseSocial = Math.min(insBase, capSocial);
  const baseUnemp = Math.min(insBase, capUnemp);
  const ee = {
    bhxh: r(baseSocial * RATES.employee.bhxh),
    bhyt: r(baseSocial * RATES.employee.bhyt),
    bhtn: r(baseUnemp * RATES.employee.bhtn),
    adjust: n(inp.insuranceAdjustEmployee),
  };
  const unionFee = insured && emp.unionMember ? r(Math.min(insBase * RATES.unionFee, rules.baseSalary * 0.1)) : 0;
  const employeeInsurance = ee.bhxh + ee.bhyt + ee.bhtn + ee.adjust;
  const co = {
    bhxh: r(baseSocial * RATES.company.bhxh),
    bhyt: r(baseSocial * RATES.company.bhyt),
    bhtn: r(baseUnemp * RATES.company.bhtn),
    adjust: n(inp.insuranceAdjustCompany),
    kpcd: r(insBase * RATES.company.kpcd),
  };
  const companyInsurance = co.bhxh + co.bhyt + co.bhtn + co.adjust + co.kpcd;

  // ── Thuế TNCN ──
  const mealExempt = Math.min(allowances.meal, RATES.mealTaxFree);
  const taxableIncome = Math.max(0, grossIncome - otNonTax - severanceNonTax - paidOnBehalf - mealExempt);
  let assessable = 0, tax = 0;
  if (emp.taxMethod === 'flat10') {
    assessable = taxableIncome;
    tax = taxableIncome >= RATES.flatTaxThreshold ? r(taxableIncome * RATES.flatTaxRate) : 0;
  } else {
    assessable = Math.max(0, taxableIncome - rules.personalDeduction - n(emp.dependents) * rules.dependentDeduction - employeeInsurance);
    tax = r(progressiveTax(assessable, rules.brackets));
  }

  const totalDeduction = employeeInsurance + unionFee + tax;
  const netIncome = grossIncome - totalDeduction;
  const otherAdd = n(inp.otherAdd);
  const otherDeduct = n(inp.otherDeduct);
  const takeHome = netIncome + otherAdd - otherDeduct;

  return {
    period, standardDays: std, paidDays: days, hasAttendance: !!att || inp.workDaysOverride != null,
    lcb, hscv, totalFixed: lcb + hscv, lcbByDays, hscvByDays, incomeByDays,
    fixedAllowances: Object.fromEntries(ALLOWANCES.map(([k]) => [k, n(emp[k])])),
    allowances, totalAllowance, bonuses, totalBonus,
    otHours, otTaxable, lumpTaxable, otNonTaxHours, otNonTax, totalOvertime,
    severanceNonTax, paidOnBehalf, pretaxAdjust, grossIncome,
    taxableIncome, assessable, taxMethod: emp.taxMethod, tax,
    insured, insuranceBase: insBase, employee: ee, employeeInsurance, unionFee, totalDeduction,
    company: co, companyInsurance, companyCost: grossIncome + companyInsurance,
    netIncome, otherAdd, otherAddNote: inp.otherAddNote ?? null, otherDeduct, takeHome,
  };
}
