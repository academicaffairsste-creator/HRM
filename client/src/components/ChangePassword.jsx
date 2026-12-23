import { useState } from 'react';
import { api } from '../lib/api.js';
import { Modal, useToast } from './ui.jsx';
import Icon from './Icon.jsx';

/** forced: bắt buộc đổi (tài khoản mới cấp / vừa được cấp lại mật khẩu) — không đóng được cho tới khi đổi xong. */
export default function ChangePassword({ open, onClose, forced = false, onDone, onLogout }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return setErr('Mật khẩu nhập lại không khớp');
    setBusy(true); setErr('');
    try {
      const d = await api.post('/auth/change-password', { current: f.current, next: f.next });
      toast('Đã đổi mật khẩu');
      setF({ current: '', next: '', again: '' });
      onDone?.(d.user);
      onClose?.();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const field = (k, label) => (
    <label className="field"><div className="fl">{label}</div>
      <input type="password" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} autoComplete={k === 'current' ? 'current-password' : 'new-password'} required />
    </label>
  );

  return (
    <Modal open={open} onClose={forced ? undefined : onClose} label="Đổi mật khẩu">
      <form className="col" onSubmit={submit}>
        <div className="row between"><h2>{forced ? 'Đặt mật khẩu mới' : 'Đổi mật khẩu'}</h2>{!forced && <button type="button" className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button>}</div>
        {forced && <div className="note">Tài khoản của bạn vừa được cấp hoặc cấp lại mật khẩu. Vui lòng đặt mật khẩu riêng trước khi tiếp tục.</div>}
        {field('current', 'Mật khẩu hiện tại')}
        {field('next', 'Mật khẩu mới (ít nhất 8 ký tự)')}
        {field('again', 'Nhập lại mật khẩu mới')}
        {err && <div className="err-text">{err}</div>}
        <div className="row end">{forced ? <button type="button" className="bt2" onClick={onLogout}>Đăng xuất</button> : <button type="button" className="bt2" onClick={onClose}>Hủy</button>}<button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}
