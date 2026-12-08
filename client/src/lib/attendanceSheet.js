// "File mẫu chấm công theo tháng": one row per employee, columns Mã NV, Họ tên, (Phòng), 1..31, (OT).
// One sheet = one month. A workbook may hold several months; several files may be dropped at once.
import { detectPeriod, downloadWorkbook, normHeader, readWorkbook } from './sheet.js';

export const CODE_LEGEND = [
  ['X', 'Đi làm cả ngày'], ['X/2', 'Nửa ngày'], ['P', 'Phép năm (có lương)'], ['P/2', 'Nửa ngày phép'],
  ['L', 'Lễ, Tết (có lương)'], ['CT', 'Công tác'], ['KL', 'Nghỉ không lương'], ['O', 'Ốm (hưởng BHXH)'], ['TS', 'Thai sản'],
];
const LEGEND_TEXT = 'Ký hiệu: ' + CODE_LEGEND.map(([c, t]) => `${c} = ${t}`).join(' · ') + ' · số 0,5 / 1 = số công · để trống = không làm';

/** Parse one sheet's rows. Returns null when the sheet has no "Mã NV" header (e.g. a notes sheet). */
export function parseMonthlySheet(data) {
  const headerIdx = data.slice(0, 12).findIndex((r) => r.some((c) => ['manv', 'manhanvien', 'msnv', 'employeeid'].includes(normHeader(c))));
  if (headerIdx < 0) return null;
  const header = data[headerIdx];
  const col = (...names) => header.findIndex((c) => names.includes(normHeader(c)));
  const codeCol = col('manv', 'manhanvien', 'msnv', 'employeeid');
  const nameCol = col('hoten', 'tennhanvien', 'tennv', 'hovaten', 'name');
  const otCol = header.findIndex((c) => /^(ot|tangca|otgio|sogioot|ngoaigio)/.test(normHeader(c)));
  const dayCols = {};
  header.forEach((c, i) => {
    const m = String(c ?? '').trim().match(/^(?:ng[aà]y\s*)?0?(\d{1,2})$/i);
    const d = typeof c === 'number' ? c : m ? Number(m[1]) : NaN;
    if (Number.isInteger(d) && d >= 1 && d <= 31 && dayCols[d] === undefined) dayCols[d] = i;
  });
  if (Object.keys(dayCols).length < 28) throw new Error('Không tìm thấy đủ cột ngày 1–31 trong dòng tiêu đề');
  const rows = [];
  for (const r of data.slice(headerIdx + 1)) {
    const code = String(r[codeCol] ?? '').trim();
    if (!code) continue;
    rows.push({
      code, name: nameCol >= 0 ? r[nameCol] : null,
      days: Array.from({ length: 31 }, (_, i) => (dayCols[i + 1] !== undefined ? r[dayCols[i + 1]] ?? null : null)),
      ot: otCol >= 0 ? Number(String(r[otCol] ?? '0').replace(',', '.')) || 0 : 0,
    });
  }
  const title = data.slice(0, headerIdx).flat().filter(Boolean).join(' ');
  return { rows, title };
}

/** Files → [{ key, file, sheet, period (guess), rows, error }] for review before saving. */
export async function readMonthlyFiles(files) {
  const out = [];
  for (const file of files) {
    let sheets;
    try { sheets = await readWorkbook(file); } catch (e) { out.push({ key: file.name, file: file.name, error: e.message, rows: [] }); continue; }
    for (const { sheet, data } of sheets) {
      const key = `${file.name}::${sheet}`;
      try {
        const parsed = parseMonthlySheet(data.filter((r) => r.some((c) => c !== null && c !== '')));
        if (!parsed) continue;
        // Month from the sheet name first, then the title rows, then the file name.
        const period = detectPeriod(sheet, parsed.title, file.name.replace(/\.(xlsx|csv)$/i, ''));
        out.push({ key, file: file.name, sheet, period, rows: parsed.rows });
      } catch (e) {
        out.push({ key, file: file.name, sheet, error: e.message, rows: [] });
      }
    }
  }
  return out;
}

/** Download the monthly template for one or more periods (one sheet each), pre-filled with employees. */
export async function downloadMonthlyTemplate(periods, employees) {
  const sheets = periods.map((p) => {
    const [y, m] = p.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    const wd = (d) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(y, m - 1, d).getDay()];
    return {
      sheet: `T${String(m).padStart(2, '0')}-${y}`,
      data: [
        [`BẢNG CHẤM CÔNG THÁNG ${String(m).padStart(2, '0')}/${y}`],
        [LEGEND_TEXT],
        ['', '', '', ...Array.from({ length: 31 }, (_, i) => (i < last ? wd(i + 1) : '—')), ''],
        ['Mã NV', 'Họ tên', 'Phòng', ...Array.from({ length: 31 }, (_, i) => i + 1), 'OT (giờ)'],
        ...employees.map((e) => [e.code, e.fullName, e.department, ...Array(31).fill(null), null]),
      ],
    };
  });
  const name = periods.length === 1 ? `cham_cong_${sheets[0].sheet}.xlsx` : 'cham_cong_nhieu_thang.xlsx';
  await downloadWorkbook(name, sheets);
}
