import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api.js';
import Icon from './Icon.jsx';

const ago = (t) => {
  const s = (Date.now() - new Date(t.replace(' ', 'T') + 'Z').getTime()) / 1000;
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
};

/** Notification bell: polls every 30 s, shows unread count, opens a list. */
export default function Bell() {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(() => api.get('/notifications').then(setData).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [load]);
  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const openItem = async (n) => {
    setOpen(false);
    if (!n.readAt) { await api.post('/notifications/read', { id: n.id }).catch(() => {}); load(); }
    if (n.link) navigate(n.link);
  };
  const readAll = async () => { await api.post('/notifications/read').catch(() => {}); load(); };

  return (
    <div className="me" ref={ref}>
      <button className="me-btn bell" onClick={() => { setOpen((o) => !o); if (!open) load(); }} aria-label={`Thông báo, ${data.unread} chưa đọc`} aria-expanded={open}>
        <Icon name="bell" size={18} />
        <AnimatePresence>
          {data.unread > 0 && (
            <motion.span key={data.unread} className="badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 20 }}>{data.unread > 9 ? '9+' : data.unread}</motion.span>
          )}
        </AnimatePresence>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu notif" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <div className="who row between"><b style={{ display: 'inline' }}>Thông báo</b>{data.unread > 0 && <button className="link" style={{ width: 'auto', padding: 0 }} onClick={readAll}>Đánh dấu đã đọc</button>}</div>
            {data.items.length === 0 && <div className="muted" style={{ padding: 12 }}>Chưa có thông báo.</div>}
            {data.items.map((n) => (
              <button key={n.id} className={n.readAt ? '' : 'unread'} onClick={() => openItem(n)}>
                <div>{n.title}</div>
                {n.body && <div className="muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.body.split('\n')[0]}</div>}
                <div className="muted" style={{ fontSize: 11 }}>{ago(n.createdAt)}</div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
