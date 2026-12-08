// Excel/CSV reading and template downloads, all in the browser.
// The xlsx libraries are imported lazily so they stay out of the main bundle.

/** Read the first sheet of an .xlsx/.xls/.csv file → { headers, rows } (rows are arrays). */
export async function readTable(file) {
  let data;
  if (/\.csv$/i.test(file.name)) {
    data = parseCsv(await file.text());
  } else if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    data = await readSheet(file);
  } else {
    throw new Error('Chỉ hỗ trợ file .xlsx hoặc .csv');
  }
  data = data.filter((r) => r.some((c) => c !== null && c !== ''));
  if (data.length < 2) throw new Error('File không có dòng dữ liệu nào');
  const headers = data[0].map((h, i) => String(h ?? `Cột ${i + 1}`).trim());
  return { headers, rows: data.slice(1) };
}

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim()));
}

/** Header text → accent/case/punctuation-free key, e.g. 'Đi lại / Gửi xe' → 'dilaiguixe'. */
export const normHeader = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Every sheet of an .xlsx (or the single table of a .csv) → [{ sheet, data }]. */
export async function readWorkbook(file) {
  if (/\.csv$/i.test(file.name)) return [{ sheet: file.name.replace(/\.csv$/i, ''), data: parseCsv(await file.text()) }];
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`${file.name}: chỉ hỗ trợ file .xlsx hoặc .csv`);
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  return readXlsxFile(file);
}

/** 'YYYY-MM' found in free text such as "T12-2026", "Tháng 12/2026", "2026.12", "12_2026"; else null. */
export function detectPeriod(...texts) {
  const z = (m) => String(m).padStart(2, '0');
  const ok = (y, m) => (m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? `${y}-${z(m)}` : null);
  for (const t of texts) {
    const s = String(t ?? '');
    let m = s.match(/(?:th[aá]ng|thg|t)\s*[-_.]?\s*(\d{1,2})\s*[\/\-_. ]\s*(\d{4})/i);
    if (m && ok(+m[2], +m[1])) return ok(+m[2], +m[1]);
    m = s.match(/(\d{4})\s*[\/\-_.]\s*(\d{1,2})(?!\d)/);
    if (m && ok(+m[1], +m[2])) return ok(+m[1], +m[2]);
    m = s.match(/(?<!\d)(\d{1,2})\s*[\/\-_.]\s*(\d{4})/);
    if (m && ok(+m[2], +m[1])) return ok(+m[2], +m[1]);
  }
  return null;
}

/** Find the column whose header matches any of the hints (accent/case-insensitive). */
export function guessColumn(headers, hints) {
  const norm = normHeader;
  const hs = headers.map(norm);
  for (const h of hints.map(norm)) {
    const i = hs.findIndex((x) => x === h);
    if (i >= 0) return i;
  }
  for (const h of hints.map(norm)) {
    const i = hs.findIndex((x) => x.includes(h));
    if (i >= 0) return i;
  }
  return -1;
}

/** Cell → 'YYYY-MM-DD' (accepts Date, Excel serial, dd/mm/yyyy, yyyy-mm-dd). */
export function toIsoDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const z = (n) => String(n).padStart(2, '0');
  if (v instanceof Date && !isNaN(v)) return `${v.getUTCFullYear()}-${z(v.getUTCMonth() + 1)}-${z(v.getUTCDate())}`;
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${z(m[2])}-${z(m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${z(m[2])}-${z(m[1])}`;
  return null;
}

/** Cell → minutes since midnight (accepts Date, Excel day fraction, 'HH:MM[:SS]'). */
export function toMinutes(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return v.getUTCHours() * 60 + v.getUTCMinutes();
  if (typeof v === 'number') return Math.round((v % 1) * 1440);
  const m = String(v).match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const toNumber = (v) => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Download an .xlsx template with a header row and example rows. */
export async function downloadTemplate(fileName, rows) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(rows).toFile(fileName);
}

/** Several sheets: [{ sheet: 'name', data: rows }]. */
export async function downloadWorkbook(fileName, sheets) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(sheets).toFile(fileName);
}

export const TEMPLATES = {
  attendance: () => downloadTemplate('mau_cham_cong_tu_may.xlsx', [
    ['Mã NV', 'Ngày', 'Giờ vào', 'Giờ ra', 'Nghỉ phép'],
    ['11001', '02/12/2026', '08:02', '17:35', ''],
    ['11001', '03/12/2026', '', '', 'P'],
    ['11002', '02/12/2026', '07:55', '19:10', ''],
  ]),
  participants: () => downloadTemplate('mau_hoc_vien.xlsx', [
    ['Mã NV', 'Họ tên', 'Phòng', 'Email'],
    ['11001', 'Nguyễn Văn An', 'Kế toán', 'an.nguyen@northwind.vn'],
  ]),
  vendor: () => downloadTemplate('mau_vendor.xlsx', [
    ['Tên đơn vị', 'Đầu mối liên hệ', 'Điện thoại', 'Báo giá'],
    ['FPT Academy', 'Phạm Vy', '0903 000 000', '25.000.000'],
  ]),
  trainer: () => downloadTemplate('mau_giang_vien.xlsx', [
    ['Họ tên', 'Chuyên môn', 'Liên hệ', 'Thù lao'],
    ['Nguyễn Hải', 'Kỹ năng lãnh đạo', 'hai@example.com', '8.000.000'],
  ]),
};
