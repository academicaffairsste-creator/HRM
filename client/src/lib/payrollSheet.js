// Payroll workbook import/export using the column names of "Data SCA - Copy.xlsx".
import { downloadWorkbook, normHeader, readWorkbook, toIsoDate, toNumber } from './sheet.js';

/** Header in the SCA file → [kind, key]. kind 'fixed' updates the employee, 'monthly' this period only. */
const COLUMNS = [
  ['Miền', 'fixed', 'region', 'text'], ['Cấp bậc', 'fixed', 'grade', 'text'], ['Vị trí công việc', 'fixed', 'level', 'text'],
  ['Ngày bắt đầu', 'fixed', 'joinDate', 'date'], ['Ngày nghỉ việc', 'fixed', 'leaveDate', 'date'],
  ['LCB', 'fixed', 'lcb'], ['HSCV', 'fixed', 'hscv'],
  ['Cơm', 'fixed', 'meal'], ['Xăng xe', 'fixed', 'fuel'], ['Đi lại / Gửi xe', 'fixed', 'travel'], ['Điện thoại', 'fixed', 'phone'],
  ['Nhà ở', 'fixed', 'housing'], ['PC khác', 'fixed', 'otherAllowance'],
  ['Lương đóng BH', 'fixed', 'insuranceSalary'], ['Số người phụ thuộc', 'fixed', 'dependents'],
  ['BHXH', 'fixed', 'insuranceStatus', 'text'], ['Mức thuế suất', 'fixed', 'taxMethod', 'text'], ['Đoàn viên', 'fixed', 'unionMember', 'text'],
  ['Công tính lương', 'monthly', 'workDaysOverride'],
  ['Doanh số', 'monthly', 'bonusSales'], ['Mở rộng', 'monthly', 'bonusExpansion'], ['Hỗ trợ', 'monthly', 'bonusSupport'],
  ['NV Xuất sắc', 'monthly', 'bonusExcellent'], ['Thưởng Performanace', 'monthly', 'bonusPerformance'],
  ['Thưởng Performance', 'monthly', 'bonusPerformance'], ['Thưởng khác', 'monthly', 'bonusOther'], ['Thưởng tháng 13', 'monthly', 'bonus13th'],
  ['Số giờ OT_thuế', 'monthly', 'otTaxableHours'], ['OT_thuế', 'monthly', 'otTaxable'], ['Khoán _thuế', 'monthly', 'lumpTaxable'],
  ['Số giờ OT_không thuế', 'monthly', 'otNonTaxHours'], ['OT_không thuế', 'monthly', 'otNonTax'],
  ['Trợ cấp thôi việc/TN không thuế khác', 'monthly', 'severanceNonTax'], ['Chi hộ', 'monthly', 'paidOnBehalf'],
  ['ĐC TN trước thuế', 'monthly', 'pretaxAdjust'], ['Điều chỉnh BHXH_NLĐ', 'monthly', 'insuranceAdjustEmployee'],
  ['Điều chỉnh BHXH_CTY', 'monthly', 'insuranceAdjustCompany'], ['Các khoản cộng khác', 'monthly', 'otherAdd'],
  ['Diễn giải', 'monthly', 'otherAddNote', 'text'], ['Các khoản trừ khác', 'monthly', 'otherDeduct'],
];
const BY_NORM = new Map(COLUMNS.map((c) => [normHeader(c[0]), c]));

/**
 * Read a payroll workbook for one period.
 * If the sheet has a "Tháng" column (SCA format 'YYYY.MM'), only rows of `period` are used.
 * → { rows: [{ code, fixed, monthly }], columns: [...recognised headers], months: [...months found], skipped }
 */
export async function readPayrollFile(file, period) {
  return parsePayrollSheets(await readWorkbook(file), period);
}

/** Same as readPayrollFile, on already-read sheets ([{ sheet, data }]). */
export function parsePayrollSheets(sheets, period) {
  for (const { data } of sheets) {
    const hIdx = data.slice(0, 10).findIndex((r) => r.some((c) => ['manv', 'manhanvien', 'msnv'].includes(normHeader(c))));
    if (hIdx < 0) continue;
    const header = data[hIdx].map(normHeader);
    const codeCol = header.findIndex((h) => ['manv', 'manhanvien', 'msnv'].includes(h));
    const monthCol = header.indexOf('thang');
    const mapped = header.map((h) => BY_NORM.get(h) ?? null);
    const months = new Set();
    const rows = [];
    let skipped = 0;
    for (const r of data.slice(hIdx + 1)) {
      const code = String(r[codeCol] ?? '').trim();
      if (!code) continue;
      if (monthCol >= 0) {
        const m = String(r[monthCol] ?? '').trim().replace(/^(\d{4})[./](\d{1,2})$/, (_, y, mm) => `${y}-${mm.padStart(2, '0')}`);
        months.add(m);
        if (m !== period) { skipped++; continue; }
      }
      const out = { code, fixed: {}, monthly: {} };
      mapped.forEach((c, i) => {
        if (!c) return;
        const v = r[i];
        if (v === null || v === undefined || v === '') return;
        const [, kind, key, type] = c;
        out[kind][key] = type === 'date' ? toIsoDate(v) : type === 'text' ? String(v).trim() : toNumber(v);
      });
      rows.push(out);
    }
    return { rows, columns: mapped.filter(Boolean).map((c) => c[0]), months: [...months].sort(), skipped };
  }
  throw new Error('Không tìm thấy sheet nào có cột "Mã NV"');
}

/** Template: SCA columns, pre-filled with each employee's current fixed salary. */
export async function downloadPayrollTemplate(period, rows) {
  const p = period.replace('-', '.');
  const head = ['Tháng', 'Mã NV', 'Họ tên', 'Miền', 'Cấp bậc', 'Vị trí công việc', 'LCB', 'HSCV', 'Cơm', 'Xăng xe', 'Đi lại / Gửi xe',
    'Điện thoại', 'Nhà ở', 'PC khác', 'Lương đóng BH', 'Số người phụ thuộc', 'BHXH', 'Mức thuế suất',
    'Doanh số', 'Mở rộng', 'Hỗ trợ', 'NV Xuất sắc', 'Thưởng Performance', 'Thưởng khác', 'Thưởng tháng 13',
    'Số giờ OT_thuế', 'Số giờ OT_không thuế', 'Khoán _thuế', 'Trợ cấp thôi việc/TN không thuế khác', 'Chi hộ', 'ĐC TN trước thuế',
    'Các khoản cộng khác', 'Diễn giải', 'Các khoản trừ khác'];
  const data = [head, ...rows.map((x) => {
    const s = x.slip, f = s.fixedAllowances, i = x.inputs;
    return [p, x.code, x.name, x.region, x.grade, x.level, s.lcb, s.hscv, f.meal, f.fuel, f.travel, f.phone, f.housing, f.otherAllowance,
      s.insuranceBase || null, x.dependents, x.insuranceStatus, x.taxMethod === 'flat10' ? 'Cố định 10%' : 'Lũy Tiến',
      i.bonusSales ?? null, i.bonusExpansion ?? null, i.bonusSupport ?? null, i.bonusExcellent ?? null, i.bonusPerformance ?? null,
      i.bonusOther ?? null, i.bonus13th ?? null, i.otTaxableHours ?? null, i.otNonTaxHours ?? null, i.lumpTaxable ?? null,
      i.severanceNonTax ?? null, i.paidOnBehalf ?? null, i.pretaxAdjust ?? null, i.otherAdd ?? null, i.otherAddNote ?? null, i.otherDeduct ?? null];
  })];
  await downloadWorkbook(`mau_luong_phu_cap_${p}.xlsx`, [{ sheet: `Lương ${p}`, data }]);
}

/** Full payroll export in the SCA column layout (computed values filled in). */
export async function exportPayroll(period, rows) {
  const p = period.replace('-', '.');
  const head = ['Tháng', 'Miền', 'Mã NV', 'Họ tên', 'Phòng', 'Cấp bậc', 'LCB', 'HSCV', 'Tổng TN', 'Cơm', 'Xăng xe', 'Đi lại / Gửi xe',
    'Điện thoại', 'Nhà ở', 'PC khác', 'Công tính lương', 'Công chuẩn', 'LCB theo công', 'HSCV theo công', 'Tổng TN theo công',
    'Xăng xe theo công', 'Đi lại / Gửi xe theo công', 'Nhà ở theo công', 'PC khác theo công', 'Cơm theo công', 'Điện thoại theo công',
    'Tổng phụ cấp', 'Doanh số', 'Mở rộng', 'Hỗ trợ', 'NV Xuất sắc', 'Thưởng Performance', 'Thưởng khác', 'Thưởng tháng 13', 'Tổng thưởng',
    'Số giờ OT_thuế', 'OT_thuế', 'Khoán _thuế', 'Số giờ OT_không thuế', 'OT_không thuế', 'Tổng ngoài giờ',
    'Trợ cấp thôi việc/TN không thuế khác', 'Chi hộ', 'ĐC TN trước thuế', 'Tổng thu nhập tháng', 'Thu nhập chịu thuế',
    'Thu nhập tính thuế', 'Mức thuế suất', 'BHXH', 'Thuế TNCN', 'BHXH_8', 'BHYT_1.5', 'BHTN_1', 'Điều chỉnh BHXH_NLĐ', 'Đoàn phí',
    'Tổng cộng', 'BHXH_17.5', 'BHYT_3', 'BHTN_1 (Cty)', 'Điều chỉnh BHXH_CTY', 'KPCĐ_2%', 'Tổng cộng Cty', 'Tổng CP Cty',
    'Thu nhập Net', 'Các khoản cộng khác', 'Diễn giải', 'Các khoản trừ khác', 'Thực lãnh', 'Vị trí công việc'];
  const data = [head, ...rows.map((x) => {
    const s = x.slip, f = s.fixedAllowances, a = s.allowances, b = s.bonuses;
    return [p, x.region, x.code, x.name, x.department, x.grade, s.lcb, s.hscv, s.totalFixed, f.meal, f.fuel, f.travel, f.phone, f.housing,
      f.otherAllowance, s.paidDays, s.standardDays, s.lcbByDays, s.hscvByDays, s.incomeByDays,
      a.fuel, a.travel, a.housing, a.otherAllowance, a.meal, a.phone, s.totalAllowance,
      b.bonusSales, b.bonusExpansion, b.bonusSupport, b.bonusExcellent, b.bonusPerformance, b.bonusOther, b.bonus13th, s.totalBonus,
      s.otHours, s.otTaxable, s.lumpTaxable, s.otNonTaxHours, s.otNonTax, s.totalOvertime,
      s.severanceNonTax, s.paidOnBehalf, s.pretaxAdjust, s.grossIncome, s.taxableIncome, s.assessable,
      s.taxMethod === 'flat10' ? 'Cố định 10%' : 'Lũy Tiến', x.insuranceStatus, s.tax,
      s.employee.bhxh, s.employee.bhyt, s.employee.bhtn, s.employee.adjust, s.unionFee, s.employeeInsurance + s.unionFee,
      s.company.bhxh, s.company.bhyt, s.company.bhtn, s.company.adjust, s.company.kpcd, s.companyInsurance, s.companyCost,
      s.netIncome, s.otherAdd, s.otherAddNote, s.otherDeduct, s.takeHome, x.level];
  })];
  await downloadWorkbook(`bang_luong_${p}.xlsx`, [{ sheet: `Bảng lương ${p}`, data }]);
}
