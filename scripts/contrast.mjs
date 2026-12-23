// Kiểm tra độ tương phản chữ/nền (WCAG AA: 4,5:1 chữ thường) của các cặp màu thật sự dùng trong styles.css, cả hai giao diện.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/src/styles.css'), 'utf8');
const block = (re) => Object.fromEntries([...(css.match(re)?.[1] ?? '').matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
const light = block(/:root\s*\{([^}]*)\}/);
const dark = { ...light, ...block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/) };

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [chữ, nền, ngưỡng]  (ngưỡng 4.5 chữ thường; 3 cho chữ lớn/đậm ≥ 18px)
const PAIRS = [
  ['ink', 'card', 4.5], ['ink', 'paper', 4.5], ['ink', 'page', 4.5], ['ink', 'hover', 4.5],
  ['muted', 'card', 4.5], ['muted', 'paper', 4.5], ['muted', 'hover', 4.5],
  ['muted-2', 'card', 4.5], ['muted-2', 'paper', 4.5],
  ['text-2', 'card', 4.5],
  ['accent', 'card', 4.5], ['terra-ink', 'terra-tint', 4.5], ['tag-ink', 'sage-tint', 4.5],
  ['danger', 'card', 4.5], ['terra-dark', 'card', 3], ['terra-dark', 'paper', 3],
  ['on-sage', 'sage', 4.5], ['on-sage-warm', 'sage', 3],
];
let bad = 0;
for (const [name, theme] of [['sáng', light], ['tối', dark]]) {
  for (const [fg, bg, min] of PAIRS) {
    if (!theme[fg] || !theme[bg]) continue;
    const r = ratio(theme[fg], theme[bg]);
    if (r < min) { bad++; console.log(`✗ [${name}] ${fg} ${theme[fg]} trên ${bg} ${theme[bg]}: ${r.toFixed(2)}:1 (cần ≥ ${min})`); }
  }
}
console.log(bad ? `\n${bad} cặp màu chưa đạt.` : 'Mọi cặp màu đạt độ tương phản.');
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) process.exitCode = bad ? 1 : 0;
