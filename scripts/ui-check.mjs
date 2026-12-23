// Kiểm tra giao diện trên trình duyệt thật (Edge hoặc Chrome, chạy ẩn) với máy chủ và dữ liệu tạm: `npm run check:ui`.
// Mỗi vai trò × mỗi trang × (máy tính, iPhone): không lỗi script, có tiêu đề, không tràn ngang,
// nút và ô nhập đều có tên cho người dùng đọc màn hình. Thêm: thao tác bàn phím với hộp thoại. Cuối cùng chạy kiểm tra độ tương phản màu.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BROWSERS = [process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const browser = BROWSERS.find((p) => p && fs.existsSync(p));
if (!browser) { console.error('Không tìm thấy Edge/Chrome. Đặt biến BROWSER trỏ tới trình duyệt.'); process.exit(2); }
if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) { console.error('Chưa có dist/. Chạy npm run build trước.'); process.exit(2); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hrm-ui-'));
const PORT = 3997, DBG = 9334, base = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: ROOT, env: { ...process.env, DATA_DIR: dir, PORT: String(PORT), SMTP_HOST: '', NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('đang chạy') && ok()));
const proc = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(dir, 'profile')}`, 'about:blank'], { stdio: 'ignore' });

const failures = [];
let checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { failures.push(msg); console.log('  ✗', msg); } };

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    target = await fetch(`http://127.0.0.1:${DBG}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error('Không mở được trình duyệt');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const waiting = new Map(); let errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)?.(d);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`${d.params.entry.text} ${d.params.entry.url ?? ''}`);
  };
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value;
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Log.enable');
  const view = (w, h, mobile) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  const go = async (p) => {
    await cdp('Page.navigate', { url: base + p });
    for (let i = 0; i < 40; i++) { await sleep(150); if (await js(`!!document.querySelector('h1') && !document.querySelector('.skeleton')`)) break; }
    await sleep(500); // chờ hiệu ứng chuyển trang
  };
  await cdp('Page.navigate', { url: base + '/dang-nhap' }); await sleep(1500); // fetch đăng nhập phải cùng nguồn gốc để nhận cookie
  const login = (u, p) => js(`fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:${JSON.stringify(u)},password:${JSON.stringify(p)}})}).then(r=>r.status)`);
  const logout = () => js(`fetch('/api/auth/logout',{method:'POST'}).then(r=>r.status)`);

  // Trong trang: trả về danh sách lỗi dễ đọc.
  const AUDIT = `(() => {
    const out = [];
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    if (!document.querySelector('h1')) out.push('thiếu tiêu đề h1');
    const main = document.querySelector('.mn');
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('trang tràn ngang ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
    if (main && main.scrollWidth > main.clientWidth + 1) out.push('vùng nội dung tràn ngang ' + main.scrollWidth + ' > ' + main.clientWidth);
    for (const b of document.querySelectorAll('button, a[href], [role=button]')) {
      if (!vis(b)) continue;
      if (!(b.textContent.trim() || b.getAttribute('aria-label') || b.getAttribute('title') || b.querySelector('img[alt]'))) out.push('nút/liên kết không có tên: ' + b.outerHTML.slice(0, 90));
    }
    for (const f of document.querySelectorAll('input, select, textarea')) {
      if (!vis(f) || f.type === 'hidden') continue;
      const named = f.getAttribute('aria-label') || f.getAttribute('aria-labelledby') || f.closest('label') || (f.id && document.querySelector('label[for="' + f.id + '"]'));
      if (!named) out.push('ô nhập không có nhãn: ' + f.outerHTML.slice(0, 90));
    }
    return out;
  })()`;

  const PAGES = {
    admin: ['/tong-quan', '/cham-cong', '/tuyen-dung', '/luong', '/dao-tao', '/ho-so', '/don-tu', '/bao-cao', '/tai-khoan', '/huong-dan'],
    'tp.minh': ['/tuyen-dung', '/don-tu', '/huong-dan'],
    'nv.demo': ['/ca-nhan', '/huong-dan'],
  };
  const PASS = { admin: 'Admin@123', 'tp.minh': 'Tp@12345', 'nv.demo': 'Nv@12345' };

  for (const [user, pages] of Object.entries(PAGES)) {
    ok((await login(user, PASS[user])) === 200, `${user} đăng nhập được`);
    for (const [label, w, h, mobile] of [['máy tính', 1440, 900, false], ['iPhone', 390, 844, true]]) {
      await view(w, h, mobile);
      for (const p of pages) {
        errors = [];
        await go(p);
        const problems = await js(AUDIT);
        ok(problems.length === 0 && errors.length === 0, `${user} ${p} (${label})`);
        for (const x of [...problems, ...errors]) console.log('      ·', String(x).slice(0, 200));
      }
    }
    await logout();
  }

  // Bàn phím và hộp thoại (admin, máy tính).
  await login('admin', PASS.admin);
  await view(1440, 900, false);
  await go('/ho-so');
  const key = async (k, code, vk, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); await sleep(60); };
  await js(`document.body.focus(); document.activeElement.blur()`);
  await key('Tab', 'Tab', 9);
  ok(await js(`document.activeElement?.classList.contains('skip')`), 'Tab đầu tiên rơi vào liên kết "Bỏ qua điều hướng"');
  await js(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Thêm nhân viên'))?.focus()`);
  await key('Enter', 'Enter', 13);
  await sleep(700);
  ok(await js(`!!document.querySelector('.md')`), 'Enter mở hộp thoại "Thêm nhân viên"');
  ok(await js(`document.querySelector('.md')?.contains(document.activeElement)`), 'tiêu điểm chuyển vào hộp thoại');
  let escaped = false;
  for (let i = 0; i < 40; i++) { await key('Tab', 'Tab', 9); if (!(await js(`document.querySelector('.md')?.contains(document.activeElement)`))) escaped = true; }
  ok(!escaped, 'Tab không thoát khỏi hộp thoại (40 lần)');
  for (let i = 0; i < 40; i++) { await key('Tab', 'Tab', 9, 8); if (!(await js(`document.querySelector('.md')?.contains(document.activeElement)`))) escaped = true; }
  ok(!escaped, 'Shift+Tab cũng không thoát khỏi hộp thoại');
  await key('Escape', 'Escape', 27);
  await sleep(600);
  ok(await js(`!document.querySelector('.md')`), 'Esc đóng hộp thoại');
  ok(await js(`document.activeElement?.textContent?.includes('Thêm nhân viên')`), 'tiêu điểm quay về nút đã mở hộp thoại');
  await js(`document.querySelector('tbody tr.click')?.focus()`);
  await key('Enter', 'Enter', 13);
  await sleep(900);
  ok(await js(`location.pathname.startsWith('/ho-so/')`), 'Enter trên dòng bảng mở hồ sơ');

  // Giao diện tối: không lỗi và không tràn.
  await js(`localStorage.setItem('hrm-theme', 'dark')`);
  for (const p of ['/tong-quan', '/luong']) {
    errors = [];
    await go(p);
    ok((await js(`document.documentElement.dataset.theme`)) === 'dark' && (await js(AUDIT)).length === 0 && errors.length === 0, `giao diện tối ${p}`);
  }
  ws.close();
} catch (e) {
  failures.push('Lỗi chạy kiểm tra: ' + e.message);
  console.error(e);
} finally {
  proc.kill(); srv.kill();
  setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500);
}

const contrast = spawnSync(process.execPath, [path.join(ROOT, 'scripts/contrast.mjs')], { encoding: 'utf8' });
console.log(contrast.stdout.trim());
if (contrast.status) failures.push('độ tương phản màu');
console.log(failures.length ? `\n✗ ${failures.length} lỗi / ${checks} kiểm tra giao diện` : `\n${checks} kiểm tra giao diện đều đạt.`);
process.exitCode = failures.length ? 1 : 0;
