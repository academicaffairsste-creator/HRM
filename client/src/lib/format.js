export const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const z = (n) => String(n).padStart(2, '0');

export function longDate(d = new Date()) {
  return `${WEEKDAYS[d.getDay()]}, ${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' */
export function vnDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return d ? `${d}/${m}/${y}` : iso;
}

/** 'YYYY-MM' → 'MM/YYYY' */
export const vnPeriod = (p) => (p ? `${p.slice(5, 7)}/${p.slice(0, 4)}` : '—');

export function periodRange(p) {
  const [y, m] = p.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `01–${last}/${z(m)}/${y}`;
}

export function shiftPeriod(p, delta) {
  const [y, m] = p.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}`;
}

/** VND → '14,5 tr' like the wireframe. */
export function million(vnd) {
  if (!vnd) return '—';
  return (vnd / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr';
}
/** Số tiền rút gọn cho trục biểu đồ: 1,2 tỷ / 850 tr / 0. */
export function compactVnd(v) {
  if (!v) return '0';
  if (Math.abs(v) >= 1e9) return (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ';
  return (v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + ' tr';
}

export const vnd = (n) => (n ?? 0).toLocaleString('vi-VN') + ' đ';
export const num = (n, digits = 1) => (n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: digits });

export function fileSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export const initials = (name = '') => name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() ?? '?';
