// Small shared UI pieces: toasts, modal, stepper, file drop, stagger animation.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Icon, { hasIcon } from './Icon.jsx';

export const EASE = [0.22, 1, 0.36, 1];

// ── Toasts ──────────────────────────────────────────────────────
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setItems((xs) => [...xs, { id, text, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} className={`toast ${t.kind === 'err' ? 'err' : ''}`} layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.3, ease: EASE }}>
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

// ── Modal ───────────────────────────────────────────────────────
export function Modal({ open, onClose, children, wide, label }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  // Gắn thẳng vào body: trang có hiệu ứng filter nên position:fixed bên trong nó sẽ lệch khỏi màn hình
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="mo" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <motion.div className={`md ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label}
            initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }} transition={{ duration: 0.32, ease: EASE }}>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Confirmation / info dialog in the wireframe's style. */
export function Dialog({ open, title, children, onClose, onConfirm, confirmLabel = 'Xác nhận', busy, icon = 'mail' }) {
  return (
    <Modal open={open} onClose={onClose} label={title}>
      <div className="ic bg-sage">{hasIcon(icon) ? <Icon name={icon} /> : icon}</div>
      <h2>{title}</h2>
      <div style={{ lineHeight: 1.6, color: 'var(--text-2)' }}>{children}</div>
      <div className="row end">
        {onConfirm ? (
          <>
            <button className="bt2" onClick={onClose}>Hủy</button>
            <button className="btn" onClick={onConfirm} disabled={busy}>{busy ? 'Đang xử lý…' : confirmLabel}</button>
          </>
        ) : <button className="btn" onClick={onClose}>Đóng</button>}
      </div>
    </Modal>
  );
}

// ── Stepper ─────────────────────────────────────────────────────
export function Stepper({ steps, current }) {
  return (
    <div className="st">
      {steps.map((s, i) => (
        <Fragmentish key={s} last={i === steps.length - 1}>
          <span className={current >= i ? 'on' : ''}>{current > i ? <Icon name="check" size={13} /> : i + 1}</span>{s}
        </Fragmentish>
      ))}
    </div>
  );
}
function Fragmentish({ children, last }) {
  return <>{children}{!last && <u />}</>;
}

// ── File drop zone ──────────────────────────────────────────────
export function FileDrop({ onFile, accept = '.xlsx,.csv', children, style, multiple }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const take = (files) => { if (files?.length) onFile(multiple ? [...files] : files[0]); };
  return (
    <div className={`ph drop ${over ? 'over' : ''}`} style={style} role="button" tabIndex={0}
      onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      {children}
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden
        onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

// ── Staggered entrance for lists of cards ───────────────────────
export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.06 } },
};
export const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

export function Stagger({ as = 'div', children, ...rest }) {
  const C = motion[as];
  return <C variants={stagger} initial="hidden" animate="show" {...rest}>{children}</C>;
}
export function Rise({ as = 'div', children, ...rest }) {
  const C = motion[as];
  return <C variants={rise} {...rest}>{children}</C>;
}

/** Height-animated show/hide for inline panels. */
export function Collapse({ open, children }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} style={{ overflow: 'hidden' }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}

export function Loading({ h = 200 }) {
  return <div className="skeleton" style={{ height: h }} />;
}

/** Load data from the API with loading/error state and a reload function. */
export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const toast = useToast();
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fn();
      if (n === seq.current) setState({ data, error: null, loading: false });
    } catch (e) {
      if (n === seq.current) { setState({ data: null, error: e, loading: false }); toast(e.message, 'err'); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) };
}
