// HTML → PDF bằng Edge/Chrome có sẵn trên máy (không cần thêm thư viện).
// Đặt PDF_BROWSER nếu trình duyệt nằm ở đường dẫn khác.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const browser = [
  process.env.PDF_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));

export async function htmlToPdf(html) {
  if (!browser) throw new Error('Không tìm thấy Edge/Chrome để tạo PDF (đặt biến PDF_BROWSER)');
  const dir = await mkdtemp(path.join(tmpdir(), 'hrm-pdf-'));
  try {
    const src = path.join(dir, 'in.html');
    const out = path.join(dir, 'out.pdf');
    await writeFile(src, html, 'utf8');
    await exec(browser, ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(dir, 'profile')}`,
      '--no-pdf-header-footer', `--print-to-pdf=${out}`, pathToFileURL(src).href], { timeout: 30_000 });
    return await readFile(out);
  } finally {
    // Trình duyệt có thể còn giữ file hồ sơ tạm trong giây lát; không để việc dọn dẹp làm hỏng thư.
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
