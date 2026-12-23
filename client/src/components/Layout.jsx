import NavIcon from './NavIcon.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { useAuth } from '../lib/auth.jsx';
import { allowedModules, ROLE_LABEL } from '../lib/modules.js';
import { longDate, initials } from '../lib/format.js';
import { EASE } from './ui.jsx';
import ChangePassword from './ChangePassword.jsx';
import Bell from './Bell.jsx';
import { BrandMark, Wordmark } from './Brand.jsx';

/**
 * While a page is animating out, keep rendering its last outlet instead of
 * the new route's, so the leaving page doesn't flash the next page's content.
 */
function FrozenOutlet() {
  const outlet = useOutlet();
  const present = useIsPresent();
  const last = useRef(outlet);
  if (present) last.current = outlet;
  return last.current;
}

const pageMotion = {
  initial: { opacity: 0, y: 18, filter: 'blur(4px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.42, ease: EASE } },
  exit: { opacity: 0, y: -10, filter: 'blur(2px)', transition: { duration: 0.2, ease: 'easeIn' } },
};

export default function Layout() {
  const { user, logout, adopt } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const mods = allowedModules(user);
  const main = useRef(null);
  const section = location.pathname; // each path (incl. /ho-so/:id) animates in

  // Điện thoại: thanh đáy chỉ đủ 5 chỗ, các mục còn lại nằm trong nút "Thêm"
  const overflow = mods.length > 5;
  const [more, setMore] = useState(false);

  useEffect(() => { main.current?.scrollTo({ top: 0 }); setMore(false); }, [section]);

  // Bị buộc đổi mật khẩu: chỉ hiện hộp thoại đổi mật khẩu, chưa tải trang nào.
  if (user.mustChangePassword) {
    return (
      <div className="app" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <ChangePassword open forced onDone={adopt} onLogout={async () => { await logout(); navigate('/dang-nhap'); }} />
      </div>
    );
  }

  return (
    <div className="app">
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Bỏ qua điều hướng</a>
      <aside className="sd">
        <div className="lg"><span className="brand-mark"><BrandMark size={42} /></span><Wordmark /></div>
        <nav className="nav" aria-label="Điều hướng chính">
          {mods.map((m, i) => (
            <NavLink key={m.key} to={m.path} className={({ isActive }) => `ni ${isActive ? 'on' : ''} ${overflow && i >= 4 ? 'extra' : ''}`}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.div layoutId="nav-pill" className="pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                  <NavIcon name={m.key} /><span>{m.label}</span>
                </>
              )}
            </NavLink>
          ))}
          {overflow && (
            <button type="button" className={`ni more only-phone ${mods.slice(4).some((m) => section.startsWith(m.path)) ? 'on' : ''}`}
              onClick={() => setMore((o) => !o)} aria-expanded={more}>
              <NavIcon name="more" /><span>Thêm</span>
            </button>
          )}
        </nav>
        {more && (
          <div className="more-sheet">
            {mods.slice(4).map((m) => (
              <NavLink key={m.key} to={m.path} onClick={() => setMore(false)} className={({ isActive }) => `ni ${isActive ? 'on' : ''}`}>
                <NavIcon name={m.key} /><span>{m.label}</span>
              </NavLink>
            ))}
          </div>
        )}
        <ThemeToggle />
      </aside>

      <main className="mn" id="main" ref={main} tabIndex={-1}>
        <div className="top">
          <span className="brand">Nhân sự · Renova</span>
          <div className="row" style={{ gap: 14 }}>
            <ThemeToggle className="only-phone" />
            <span className="date">{longDate()}</span>
            <Bell />
            <UserMenu user={user} onLogout={async () => { await logout(); navigate('/dang-nhap'); }} />
          </div>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={section} className="page" {...pageMotion}>
            <FrozenOutlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {mods.length > 1 && (
        <nav className="rt" aria-label="Chuyển nhanh">
          {mods.map((m, i) => (
            <NavLink key={m.key} to={m.path} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.div layoutId="tab-pill" className="pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                  <span>0{i + 1}<small>{m.label}</small></span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

function UserMenu({ user, onLogout }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, []);
  return (
    <div className="me" ref={ref}>
      <button className="me-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="avatar">{initials(user.fullName)}</span><span className="me-name">{user.fullName}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <div className="who"><b>{user.fullName}</b>{ROLE_LABEL[user.role]}{user.department ? ` · ${user.department}` : ''}</div>
            <button onClick={() => { setOpen(false); navigate('/huong-dan'); }}>Hướng dẫn sử dụng</button>
            <button onClick={() => { setOpen(false); setPw(true); }}>Đổi mật khẩu</button>
            <button onClick={onLogout}>Đăng xuất</button>
          </motion.div>
        )}
      </AnimatePresence>
      <ChangePassword open={pw} onClose={() => setPw(false)} />
    </div>
  );
}
