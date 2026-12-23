import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../lib/auth.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { homePath } from '../lib/modules.js';
import { EASE, Rise, Stagger } from '../components/ui.jsx';
import { BrandMark, Wordmark } from '../components/Brand.jsx';

// Tài khoản mẫu để chạy thử. XÓA danh sách này trước khi cho người thật dùng.
const DEMO = [
  ['admin', 'Admin@123', 'Quản trị HR'],
  ['hr.lan', 'Hr@12345', 'Nhân sự'],
  ['tp.minh', 'Tp@12345', 'TP Kỹ thuật'],
  ['tp.nam', 'Tp@12345', 'TP Kinh doanh'],
  ['tp.hoa', 'Tp@12345', 'TP Kế toán'],
  ['tp.khoa', 'Tp@12345', 'TP Kho vận'],
  ['tp.vy', 'Tp@12345', 'TP Marketing'],
  ['tp.son', 'Tp@12345', 'TP CSKH'],
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const user = await login(f.username.trim(), f.password);
      const from = location.state?.from;
      navigate(from && from !== '/dang-nhap' ? from : homePath(user), { replace: true });
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <ThemeToggle className="floating" />
      <motion.div className="login-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: EASE }}>
        <div className="login-art">
          <div className="arch-deco" />
          <div className="sub" style={{ color: '#e9e3cf', position: 'relative' }}>Quản lý nhân sự</div>
          <div style={{ position: 'relative' }}>
            <span className="brand-mark"><BrandMark size={64} /></span><Wordmark />
            <div style={{ marginTop: 12, lineHeight: 1.6, color: '#d6dccb' }}>Một nơi cho mọi tác vụ HR,<br />từ tuyển người đến trả lương.</div>
          </div>
        </div>
        <Stagger as="form" className="login-form" onSubmit={submit}>
          <Rise><h1>Đăng nhập</h1><div className="sub" style={{ marginTop: 8 }}>Chấm công · Tuyển dụng · Lương</div></Rise>
          <Rise as="label" className="field"><div className="fl">Tên đăng nhập</div>
            <input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="username" autoFocus required />
          </Rise>
          <Rise as="label" className="field"><div className="fl">Mật khẩu</div>
            <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" required />
          </Rise>
          {err && <motion.div className="err-text" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} transition={{ duration: 0.4 }}>{err}</motion.div>}
          <Rise><button className="btn" style={{ width: '100%', padding: 13 }} disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button></Rise>
          <Rise className="muted">Tài khoản do quản trị HR cấp. Quên mật khẩu? Liên hệ phòng Nhân sự.</Rise>
          <Rise className="demo">
            <div className="fl">Tài khoản chạy thử · bấm để điền</div>
            <div className="demo-list">
              {DEMO.map(([username, password, role]) => (
                <button key={username} type="button" onClick={() => { setF({ username, password }); setErr(''); }}>
                  <span><b>{username}</b> / {password}</span><small>{role}</small>
                </button>
              ))}
            </div>
          </Rise>
        </Stagger>
      </motion.div>
    </div>
  );
}
