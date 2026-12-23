import { useLayoutEffect, useRef } from 'react';

// Ô nhập số tiền: tự thêm dấu chấm ngăn cách hàng nghìn khi gõ (1.500.000).
// `value`/`onChange` luôn là chuỗi số thuần ("1500000", hoặc "-250000" nếu allowNegative).
const group = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function formatMoney(value, allowNegative) {
  const s = String(value ?? '');
  const neg = allowNegative && s.trim().startsWith('-');
  const digits = s.split(/[.,]/)[0].replace(/\D/g, '');
  if (!digits) return neg ? '-' : '';
  return (neg ? '-' : '') + group(digits.replace(/^0+(?=\d)/, ''));
}

export default function MoneyInput({ value, onChange, allowNegative = false, ...props }) {
  const ref = useRef(null);
  const caret = useRef(null); // số chữ số nằm bên trái con trỏ trước khi định dạng lại
  const shown = formatMoney(value, allowNegative);

  useLayoutEffect(() => {
    const el = ref.current;
    if (caret.current == null || !el || document.activeElement !== el) return;
    let seen = 0, pos = 0;
    while (pos < shown.length && seen < caret.current) { if (/\d/.test(shown[pos])) seen++; pos++; }
    el.setSelectionRange(pos, pos);
    caret.current = null;
  });

  const handle = (e) => {
    const text = e.target.value;
    caret.current = text.slice(0, e.target.selectionStart ?? text.length).replace(/\D/g, '').length;
    const neg = allowNegative && text.trim().startsWith('-');
    const digits = text.replace(/\D/g, '');
    onChange(digits || neg ? (neg ? '-' : '') + digits : '');
  };

  return <input ref={ref} value={shown} onChange={handle} inputMode={allowNegative ? 'text' : 'numeric'} autoComplete="off" {...props} />;
}
