import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { fileSize, million, vnDate, vnPeriod } from '../lib/format.js';
import { Dialog, EASE, FileDrop, Loading, Modal, Rise, Stagger, useLoad, useToast } from '../components/ui.jsx';
import { EmployeeForm } from './Profiles.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const TABS = ['Thông tin', 'Lương & phụ cấp', 'Hợp đồng', 'Tài liệu', 'Phiếu lương', 'Đào tạo', 'Vào / nghỉ việc'];
const mask = (s, keep = 3) => (s ? s.slice(0, 3) + '•••••' + s.slice(-keep) : '—');

export default function ProfileDetail() {
  const { id } = useParams();
  const [tab, setTab] = useState(0);
  const [edit, setEdit] = useState(false);
  const [reveal, setReveal] = useState(false);
  const { data: e, loading, reload } = useLoad(() => api.get(`/employees/${id}`), [id]);
  const depts = useLoad(() => api.get('/auth/departments'), []);

  if (loading && !e) return <><Loading h={140} /><Loading h={260} /></>;
  if (!e) return <EmptyState>Không tìm thấy nhân viên. <Link to="/ho-so"><Icon name="arrowLeft" size={14} inline />Danh sách</Link></EmptyState>;

  return (
    <>
      <Link to="/ho-so" className="muted" style={{ textDecoration: 'none' }}><Icon name="arrowLeft" size={14} inline />Danh sách nhân sự</Link>
      <div className="row" style={{ gap: 22 }}>
        <div className="ph arch" style={{ width: 120, height: 140, flex: 'none', font: '600 48px var(--serif)', color: 'var(--terra-ink)' }}>
          {e.fullName.split(' ').slice(-1)[0][0]}
        </div>
        <div className="fx">
          <h1>{e.fullName}</h1>
          <div className="sub" style={{ marginTop: 8 }}>{e.position ?? 'Nhân viên'} · {e.department} · {e.code}</div>
          {e.status !== 'active' && <span className="tg n" style={{ marginTop: 8 }}>Đã nghỉ việc</span>}
        </div>
        <button className="bt2" onClick={() => setEdit(true)}>Chỉnh sửa</button>
      </div>

      <div className="row wrap" style={{ gap: 8 }}>
        {TABS.map((t, i) => <button key={t} className={`chip ${tab === i ? 'on' : ''}`} onClick={() => setTab(i)}>{t}</button>)}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: EASE }}>
          {tab === 0 && (
            <Stagger className="grid3">
              <Info label="Ngày sinh" value={vnDate(e.dob)} />
              <Info label="CCCD" value={reveal ? e.idNumber ?? '—' : mask(e.idNumber)} />
              <Info label="Ngày vào làm" value={vnDate(e.joinDate)} />
              <Info label="Email" value={e.email ?? '—'} small />
              <Info label="Điện thoại" value={reveal ? e.phone ?? '—' : mask(e.phone)} />
              <Info label="Tài khoản ngân hàng" value={reveal ? e.bankAccount ?? '—' : (e.bankAccount ? e.bankAccount.slice(0, 4) + '••••' + e.bankAccount.slice(-4) : '—')} small />
              <Info label="Cấp bậc · Vị trí" value={`${e.grade ?? '—'} · ${e.level ?? '—'}`} small />
              <Rise className="card row" style={{ alignItems: 'center' }}>
                <button className="link" onClick={() => setReveal((r) => !r)}>{reveal ? 'Ẩn thông tin nhạy cảm' : 'Hiện đầy đủ CCCD, SĐT, STK'}</button>
              </Rise>
            </Stagger>
          )}
          {tab === 1 && (
            <Stagger className="grid3">
              <Info label="LCB" value={million(e.lcb)} />
              <Info label="HSCV" value={million(e.hscv)} />
              <Info label="Tổng thu nhập cố định" value={million(e.lcb + e.hscv)} />
              <Info label="Phụ cấp cơm · xăng xe" value={`${million(e.meal)} · ${million(e.fuel)}`} small />
              <Info label="Đi lại · điện thoại" value={`${million(e.travel)} · ${million(e.phoneAllowance)}`} small />
              <Info label="Nhà ở · PC khác" value={`${million(e.housing)} · ${million(e.otherAllowance)}`} small />
              <Info label="Lương đóng BH" value={e.insuranceStatus === 'Y' ? million(e.insuranceSalary || e.lcb) : `Không đóng (${e.insuranceStatus})`} small />
              <Info label="Thuế TNCN" value={e.taxMethod === 'flat10' ? 'Cố định 10%' : `Lũy tiến · ${e.dependents} NPT`} small />
              <Info label="Miền · Đoàn viên" value={`${e.region} · ${e.unionMember ? 'Có' : 'Không'}`} small />
            </Stagger>
          )}
          {tab === 2 && <Contracts e={e} reload={reload} />}
          {tab === 3 && <Documents e={e} reload={reload} />}
          {tab === 4 && (
            <div className="card" style={{ padding: '8px 16px' }}>
              <table>
                <thead><tr><th>Tháng</th><th className="r">Tổng thu nhập</th><th className="r">BH + thuế</th><th className="r">Thực lãnh</th><th>Phiếu</th></tr></thead>
                <tbody>{e.payslips.map((p) => <tr key={p.period}><td>{vnPeriod(p.period)}</td><td className="r">{million(p.gross)}</td><td className="r">{million(p.deduction)}</td><td className="r">{million(p.net)}</td><td><span className="tg g">Đã gửi mail · {vnDate(p.sentAt)}</span></td></tr>)}</tbody>
              </table>
              {e.payslips.length === 0 && <EmptyState>Chưa có phiếu lương nào được gửi.</EmptyState>}
            </div>
          )}
          {tab === 5 && (
            <div className="card" style={{ padding: '8px 16px' }}>
              <table>
                <thead><tr><th>Khóa học</th><th>Thời gian</th><th>Kết quả</th></tr></thead>
                <tbody>{e.trainings.map((t) => {
                  const now = new Date();
                  const past = t.year < now.getFullYear() || (t.year === now.getFullYear() && t.toMonth < now.getMonth() + 1);
                  return <tr key={t.id}><td>{t.course}</td><td>T{t.fromMonth}{t.toMonth !== t.fromMonth ? `–T${t.toMonth}` : ''}/{t.year}</td>
                    <td>{t.result === 'completed' || past ? <span className="tg g">Hoàn thành</span> : <span className="tg">Sắp tới</span>}</td></tr>;
                })}</tbody>
              </table>
              {e.trainings.length === 0 && <EmptyState>Chưa tham gia khóa đào tạo nào.</EmptyState>}
            </div>
          )}
          {tab === 6 && <Lifecycle e={e} reload={reload} />}
        </motion.div>
      </AnimatePresence>

      {edit && <EmployeeForm open={edit} employee={e} departments={depts.data ?? []} onClose={() => setEdit(false)} onSaved={reload} />}
    </>
  );
}

function Info({ label, value, small }) {
  return <Rise className="card"><div className="lb">{label}</div><div className="num" style={small ? { fontSize: 20, wordBreak: 'break-all' } : undefined}>{value}</div></Rise>;
}

function Contracts({ e, reload }) {
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ type: 'HĐLĐ 12 tháng', startDate: '', endDate: '' });
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);

  const save = async () => {
    try { await api.post(`/employees/${e.id}/contracts`, f); setAdd(false); toast('Đã thêm hợp đồng'); reload(); }
    catch (err) { toast(err.message, 'err'); }
  };
  const status = (c) => {
    if (c.endDate && c.endDate < today) return <span className="tg n">Hết hạn</span>;
    if (c.endDate && (new Date(c.endDate) - new Date()) / 86400000 <= 30) return <span className="tg">Sắp hết hạn</span>;
    return <span className="tg g">Đã ký</span>;
  };

  return (
    <div className="card col" style={{ padding: '8px 16px' }}>
      <table>
        <thead><tr><th>Loại</th><th>Hiệu lực</th><th>Trạng thái</th></tr></thead>
        <tbody>{e.contracts.map((c) => <tr key={c.id}><td>{c.type}</td><td>{vnDate(c.startDate)}{c.endDate ? ` – ${vnDate(c.endDate)}` : ' – không thời hạn'}</td><td>{status(c)}</td></tr>)}</tbody>
      </table>
      <div className="row end" style={{ padding: 8 }}><button className="bt2" onClick={() => setAdd(true)}>+ Thêm hợp đồng</button></div>
      <Modal open={add} onClose={() => setAdd(false)} label="Thêm hợp đồng">
        <h2>Thêm hợp đồng</h2>
        <label className="field"><div className="fl">Loại hợp đồng</div>
          <select value={f.type} onChange={(x) => setF({ ...f, type: x.target.value })}>
            {['HĐ thử việc', 'HĐLĐ 12 tháng', 'HĐLĐ 24 tháng', 'HĐLĐ không xác định thời hạn', 'Phụ lục hợp đồng', 'Cam kết bảo mật'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="field fx"><div className="fl">Từ ngày</div><input type="date" value={f.startDate} onChange={(x) => setF({ ...f, startDate: x.target.value })} /></label>
          <label className="field fx"><div className="fl">Đến ngày</div><input type="date" value={f.endDate} onChange={(x) => setF({ ...f, endDate: x.target.value })} /></label>
        </div>
        <div className="row end"><button className="bt2" onClick={() => setAdd(false)}>Hủy</button><button className="btn" onClick={save} disabled={!f.startDate}>Lưu</button></div>
      </Modal>
    </div>
  );
}

function Documents({ e, reload }) {
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const toast = useToast();

  const upload = async (files) => {
    setBusy(true);
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    try { const r = await api.upload(`/employees/${e.id}/documents`, fd); toast(`Đã tải lên ${r.uploaded} tài liệu`); reload(); }
    catch (err) { toast(err.message, 'err'); } finally { setBusy(false); }
  };
  const remove = async () => {
    try { await api.del(`/employees/${e.id}/documents/${del.id}`); setDel(null); reload(); } catch (err) { toast(err.message, 'err'); }
  };

  return (
    <div className="row start stack-md">
      <FileDrop onFile={upload} multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" style={{ flex: 1, height: 150 }}>
        {busy ? 'Đang tải lên…' : <>Kéo thả bản scan hồ sơ đã ký<br />(CCCD, bằng cấp, sổ BHXH…)<br /><span className="muted">PDF, ảnh, Word, Excel · tối đa 15 MB</span></>}
      </FileDrop>
      <div className="col" style={{ width: 300 }}>
        {e.documents.map((d) => (
          <div key={d.id} className="card row" style={{ padding: 10, gap: 10 }}>
            <Icon name="file" size={16} inline /><a className="fx" href={`/api/employees/${e.id}/documents/${d.id}`} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</a>
            <span className="muted">{fileSize(d.size)}</span>
            <button className="x" style={{ fontSize: 14 }} onClick={() => setDel(d)} aria-label={`Xóa ${d.name}`}><Icon name="close" size={16} /></button>
          </div>
        ))}
        {e.documents.length === 0 && <div className="muted">Chưa có tài liệu.</div>}
      </div>
      <Dialog open={!!del} icon="trash" title="Xóa tài liệu?" onClose={() => setDel(null)} onConfirm={remove} confirmLabel="Xóa">{del?.name}</Dialog>
    </div>
  );
}

const KIND = {
  onboarding: { title: 'Việc khi vào làm', start: 'Tạo danh sách vào làm', empty: 'Chưa có danh sách. Tạo từ mẫu: ký HĐ, thu hồ sơ, cấp email/thiết bị/tài khoản…' },
  offboarding: { title: 'Việc khi nghỉ việc', start: 'Bắt đầu quy trình nghỉ việc', empty: 'Tạo danh sách khi nhân viên nộp đơn nghỉ: bàn giao, thu hồi tài sản, khóa tài khoản, chốt lương…' },
};

function Lifecycle({ e, reload }) {
  const [finish, setFinish] = useState(false);
  const [date, setDate] = useState(new Date().toLocaleDateString('sv-SE'));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const off = e.checklists.offboarding;
  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); if (msg) toast(msg); await reload(); } catch (err) { toast(err.message, 'err'); } finally { setBusy(false); }
  };
  const finishNow = () => act(async () => { await api.post(`/employees/${e.id}/offboard`, { leaveDate: date }); setFinish(false); }, 'Đã hoàn tất nghỉ việc, tài khoản đăng nhập (nếu có) đã bị khóa');

  return (
    <div className="col" style={{ gap: 14 }}>
      {['onboarding', 'offboarding'].map((kind) => (
        <Checklist key={kind} e={e} kind={kind} data={e.checklists[kind]} busy={busy} act={act} locked={kind === 'offboarding' && e.status !== 'active'} />
      ))}
      {e.status === 'active' && off.started && (
        <div className="row end">
          <button className="btn" disabled={busy || off.done < off.total} onClick={() => setFinish(true)}
            title={off.done < off.total ? 'Hoàn thành mọi việc trong danh sách nghỉ việc trước' : ''}>Hoàn tất nghỉ việc</button>
        </div>
      )}
      <Modal open={finish} onClose={() => setFinish(false)} label="Hoàn tất nghỉ việc">
        <h2>Hoàn tất nghỉ việc · {e.fullName}</h2>
        <label className="field"><div className="fl">Ngày nghỉ việc (ngày làm việc cuối)</div><input type="date" value={date} onChange={(x) => setDate(x.target.value)} /></label>
        <div className="note"><Icon name="alert" size={16} inline />Nhân viên chuyển sang “Đã nghỉ việc” và tài khoản đăng nhập của họ bị khóa. Hồ sơ vẫn được giữ.</div>
        <div className="row end"><button className="bt2" onClick={() => setFinish(false)}>Hủy</button><button className="btn" disabled={busy || !date} onClick={finishNow}>Xác nhận</button></div>
      </Modal>
    </div>
  );
}

function Checklist({ e, kind, data, busy, act, locked }) {
  const [label, setLabel] = useState('');
  const k = KIND[kind];
  const pct = data.total ? Math.round((data.done / data.total) * 100) : 0;
  return (
    <div className="card col">
      <div className="row between wrap">
        <h3>{k.title}</h3>
        {data.started && <span className="muted">{data.done}/{data.total} việc xong</span>}
      </div>
      {!data.started ? (
        <>
          <div className="muted">{locked ? 'Nhân viên đã nghỉ việc.' : k.empty}</div>
          {!locked && <div><button className="bt2" disabled={busy} onClick={() => act(() => api.post(`/employees/${e.id}/checklist/${kind}`), 'Đã tạo danh sách')}>{k.start}</button></div>}
        </>
      ) : (
        <>
          <div className="progress"><div style={{ width: `${pct}%`, background: 'var(--sage)' }} /></div>
          {data.items.map((it) => (
            <div key={it.id} className="row" style={{ gap: 10, alignItems: 'center' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={it.done} disabled={busy || locked} aria-label={it.label}
                onChange={(ev) => act(() => api.patch(`/employees/${e.id}/checklist/items/${it.id}`, { done: ev.target.checked }))} />
              <span className="fx" style={it.done ? { color: 'var(--muted)', textDecoration: 'line-through' } : undefined}>{it.label}</span>
              {it.done && <span className="muted">{it.doneBy} · {vnDate(it.doneAt?.slice(0, 10))}</span>}
              {!locked && <button className="x" style={{ fontSize: 14 }} aria-label={`Xóa việc ${it.label}`} disabled={busy}
                onClick={() => act(() => api.del(`/employees/${e.id}/checklist/items/${it.id}`))}><Icon name="close" size={14} /></button>}
            </div>
          ))}
          {!locked && (
            <form className="row" onSubmit={(ev) => { ev.preventDefault(); if (label.trim()) act(async () => { await api.post(`/employees/${e.id}/checklist/${kind}`, { label }); setLabel(''); }); }}>
              <input className="fx" placeholder="Thêm việc khác…" value={label} onChange={(ev) => setLabel(ev.target.value)} maxLength={200} />
              <button className="bt2" disabled={busy || !label.trim()}>Thêm</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
