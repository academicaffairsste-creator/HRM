import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { ROLE_LABEL } from '../lib/modules.js';
import { Loading, Modal, PageHead, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const ROLE_NOTE = {
  admin: 'Toàn quyền, kể cả quản lý tài khoản',
  hr: 'Tất cả mục HR, trừ quản lý tài khoản',
  manager: 'Chỉ mục Tuyển dụng của phòng mình',
};

export default function Accounts() {
  const { user: me } = useAuth();
  const [editing, setEditing] = useState(null); // user object or 'new'
  const [tab, setTab] = useState('users');
  const toast = useToast();
  const { data, loading, reload } = useLoad(() => api.get('/users'), []);
  const outbox = useLoad(() => (tab === 'mail' ? api.get('/users/outbox') : Promise.resolve(null)), [tab]);

  const toggleActive = async (u) => {
    try { await api.patch(`/users/${u.id}`, { active: !u.active }); toast(u.active ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản'); reload(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <PageHead title="Tài khoản" sub="Cấp quyền · Phân vai trò">
        <button className="btn tc" onClick={() => setEditing('new')}>+ Cấp tài khoản</button>
      </PageHead>
      <div className="row" style={{ gap: 8 }}>
        <button className={`chip ${tab === 'users' ? 'on' : ''}`} onClick={() => setTab('users')}>Người dùng</button>
        <button className={`chip ${tab === 'mail' ? 'on' : ''}`} onClick={() => setTab('mail')}>Nhật ký email</button>
      </div>

      {tab === 'users' && (
        <>
          <div className="grid3">
            {Object.entries(ROLE_NOTE).map(([r, n]) => (
              <div key={r} className="card"><div className="lb">{ROLE_LABEL[r]}</div><div style={{ marginTop: 6 }}>{n}</div></div>
            ))}
          </div>
          <div className="card" style={{ padding: '8px 16px' }}>
            {loading && !data ? <Loading h={240} /> : (
              <div className="tbl-wrap"><table>
                <thead><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th>Phòng ban</th><th>Email</th><th>Trạng thái</th><th /></tr></thead>
                <tbody>{data?.map((u) => (
                  <tr key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                    <td><b>{u.username}</b></td><td>{u.fullName}</td>
                    <td><span className={`tg ${u.role === 'manager' ? '' : 'g'}`}>{ROLE_LABEL[u.role]}</span></td>
                    <td>{u.department ?? '—'}</td><td className="muted">{u.email ?? '—'}</td>
                    <td>{u.active ? 'Hoạt động' : 'Đã khóa'}</td>
                    <td className="r">
                      <div className="row end" style={{ gap: 6 }}>
                        <button className="bt2 sm" onClick={() => setEditing(u)}>Sửa</button>
                        {u.id !== me.id && <button className="bt2 sm" onClick={() => toggleActive(u)}>{u.active ? 'Khóa' : 'Mở khóa'}</button>}
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        </>
      )}

      {tab === 'mail' && (
        <div className="card" style={{ padding: '8px 16px' }}>
          <div className="muted" style={{ padding: 8 }}>Email hệ thống gửi đi (phiếu lương, thông báo tuyển dụng, nhắc lịch học). Khi server có cấu hình SMTP (SMTP_HOST…), thư được gửi thật; nếu chưa, thư chỉ được ghi lại ở đây với trạng thái “Chỉ ghi nhật ký”.</div>
          {!outbox.data ? <Loading h={200} /> : (
            <div className="tbl-wrap"><table>
              <thead><tr><th>Thời gian</th><th>Loại</th><th>Người nhận</th><th>Tiêu đề</th><th>Trạng thái</th></tr></thead>
              <tbody>{outbox.data.map((m) => (
                <tr key={m.id} title={m.body ?? ''}><td className="muted">{m.created_at}</td><td><span className="tg n">{m.kind}</span></td><td>{m.to_email}</td><td>{m.subject}</td><td>{{ sent: <span className="tg g">Đã gửi</span>, failed: <span className="tg" title={m.error ?? ''}>Lỗi</span>, logged: <span className="tg n">Chỉ ghi nhật ký</span> }[m.status] ?? <span className="tg n">Đang chờ</span>}</td></tr>
              ))}</tbody>
            </table>{outbox.data.length === 0 && <EmptyState>Chưa có email nào.</EmptyState>}</div>
          )}
        </div>
      )}

      {editing && <UserForm user={editing === 'new' ? null : editing} self={editing?.id === me.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function UserForm({ user, self, onClose, onSaved }) {
  const [f, setF] = useState({ username: user?.username ?? '', fullName: user?.fullName ?? '', email: user?.email ?? '', role: user?.role ?? 'manager', department: user?.department ?? '', password: '' });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f };
      if (user && !body.password) delete body.password;
      if (user) await api.patch(`/users/${user.id}`, body); else await api.post('/users', body);
      toast(user ? 'Đã cập nhật tài khoản' : 'Đã cấp tài khoản');
      onSaved();
    } catch (e2) { toast(e2.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} label="Tài khoản">
      <form className="col" onSubmit={save}>
        <div className="row between"><h2>{user ? 'Sửa tài khoản' : 'Cấp tài khoản mới'}</h2><button type="button" className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
        <label className="field"><div className="fl">Tên đăng nhập</div><input value={f.username} onChange={set('username')} disabled={!!user} required autoComplete="off" /></label>
        <label className="field"><div className="fl">Họ tên</div><input value={f.fullName} onChange={set('fullName')} required /></label>
        <label className="field"><div className="fl">Email (nhận thông báo)</div><input type="email" value={f.email} onChange={set('email')} /></label>
        <div className="row">
          <label className="field fx"><div className="fl">Vai trò</div>
            <select value={f.role} onChange={set('role')} disabled={self}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field fx"><div className="fl">Phòng ban{f.role === 'manager' ? ' *' : ''}</div><input value={f.department} onChange={set('department')} required={f.role === 'manager'} /></label>
        </div>
        <div className="muted">{ROLE_NOTE[f.role]}</div>
        <label className="field"><div className="fl">{user ? 'Đặt lại mật khẩu (để trống nếu giữ nguyên)' : 'Mật khẩu ban đầu (ít nhất 8 ký tự)'}</div>
          <input type="password" value={f.password} onChange={set('password')} required={!user} minLength={8} autoComplete="new-password" />
        </label>
        <div className="row end"><button type="button" className="bt2" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}
