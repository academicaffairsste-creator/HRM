// Sao lưu CSDL SQLite: tự động mỗi ngày (giữ 14 bản) và theo yêu cầu (giữ 10 bản).
// Dùng VACUUM INTO nên bản sao nhất quán ngay cả khi server đang ghi. File tải lên (data/uploads) chưa nằm trong bản sao này.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, db } from './db.js';

export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const BACKUP_NAME = /^hrm-\d{8}-\d{6}-(auto|manual)\.db$/;
const KEEP = { auto: 14, manual: 10 };

const two = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR).filter((n) => BACKUP_NAME.test(n)).map((name) => {
    const st = fs.statSync(path.join(BACKUP_DIR, name));
    return { name, kind: name.endsWith('-auto.db') ? 'auto' : 'manual', size: st.size, createdAt: st.mtime.toISOString() };
  }).sort((a, b) => b.name.localeCompare(a.name));
}

export function backupNow(kind = 'manual') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  let name = `hrm-${stamp()}-${kind}.db`;
  let file = path.join(BACKUP_DIR, name);
  for (let i = 1; fs.existsSync(file); i++) { // hai lần bấm trong cùng một giây
    name = `hrm-${stamp(new Date(Date.now() + i * 1000))}-${kind}.db`; file = path.join(BACKUP_DIR, name);
  }
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  for (const old of listBackups().filter((b) => b.kind === kind).slice(KEEP[kind])) fs.rmSync(path.join(BACKUP_DIR, old.name), { force: true });
  return listBackups().find((b) => b.name === name);
}

/** Sao lưu tự động nếu bản gần nhất đã quá 20 giờ; kiểm tra lại mỗi 3 giờ. */
export function startAutoBackup() {
  const tick = () => {
    try {
      const last = listBackups().find((b) => b.kind === 'auto');
      if (!last || Date.now() - new Date(last.createdAt) > 20 * 3600 * 1000) backupNow('auto');
    } catch (e) { console.error('Sao lưu tự động lỗi:', e.message); }
  };
  tick();
  setInterval(tick, 3 * 3600 * 1000).unref();
}
