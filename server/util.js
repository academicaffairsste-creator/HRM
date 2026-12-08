// Shared helpers for route handlers.

/** Current payroll/attendance period as 'YYYY-MM' (local time). */
export function currentPeriod(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function isPeriod(p) {
  return typeof p === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

export function isoDate(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

/** Throw inside a handler to answer with a status + Vietnamese message. */
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = (msg) => new HttpError(400, msg);
export const notFound = (msg = 'Không tìm thấy') => new HttpError(404, msg);
export const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này') => new HttpError(403, msg);
export const conflict = (msg) => new HttpError(409, msg);

export function str(v, max = 500) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}
export function num(v, fallback = 0) {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}
export function required(body, fields) {
  for (const [key, label] of Object.entries(fields)) {
    if (!str(body?.[key])) throw bad(`Vui lòng nhập ${label}`);
  }
}

/** Payroll deduction rate (BHXH + thuế TNCN, simplified flat rate). See DESIGN.md. */
export const DEDUCTION_RATE = 0.1;
