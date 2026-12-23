// Trang của nhân viên: chỉ dữ liệu của chính mình (server lấy theo tài khoản, không nhận mã từ client).
import { useState } from 'react';
import { api } from '../lib/api.js';
import { million, num, vnDate, vnPeriod } from '../lib/format.js';
import { Dialog, Loading, Modal, PageHead, Rise, Stagger, useLoad, useToast } from '../components/ui.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import Icon from '../components/Icon.jsx';
import { STATUS, describe } from './Requests.jsx';

export default function MyArea() {
  const { data, loading, error, reload } = useLoad(() => api.get('/me'), []);
  const [form, setForm] = useState(null); // 'leave' | 'ot'
  const [slip, setSlip] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const toast = useToast();

  if (loading && !data) return <><Loading h={90} /><Loading h={260} /></>;
  if (!data) return <ErrorState error={error} onRetry={reload} />;
  const { profile: p, leave, requests, payslips, attendance, contracts } = data;
  const open = async (period) => {
    try { setSlip({ period, ...(await api.get(`/me/payslip/${period}`)) }); } catch (e) { toast(e.message, 'err'); }
  };
  const cancel = async () => {
    try { await api.post(`/me/requests/${cancelling.id}/cancel`); setCancelling(null); toast('Đã hủy đơn'); reload(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <PageHead title={p.fullName} sub={`${p.position ?? 'Nhân viên'} · ${p.department} · Mã ${p.code}`}>
        <button className="btn" onClick={() => setForm('leave')}><Icon name="plus" size={16} inline />Xin nghỉ phép</button>
        <button className="bt2" onClick={() => setForm('ot')}>Đăng ký làm thêm</button>
      </PageHead>

      <Stagger className="grid3">
        <Rise className="card"><div className="lb">Phép năm còn lại {leave.year}</div><div className="num">{num(leave.remaining)} <span className="muted" style={{ fontSize: 14 }}>/ {num(leave.quota)} ngày</span></div>
          <div className="muted">Đã nghỉ {num(leave.used)} · chờ duyệt {num(leave.pending)}</div></Rise>
        <Rise className="card"><div className="lb">Ngày vào làm</div><div className="num">{vnDate(p.joinDate)}</div><div className="muted">{p.email ?? 'Chưa có email'}</div></Rise>
        <Rise className="card"><div className="lb">Đơn đang chờ duyệt</div><div className="num">{requests.filter((x) => x.status === 'pending').length}</div><div className="muted">HR sẽ báo kết quả qua chuông thông báo</div></Rise>
      </Stagger>

      <div className="card col" style={{ padding: '14px 16px' }}>
        <h3>Đơn của tôi</h3>
        {requests.length ? (
          <div className="tbl-wrap"><table>
            <thead><tr><th>Đơn</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>{requests.map((x) => (
              <tr key={x.id}>
                <td>{describe(x)}{x.reason && <div>{x.reason}</div>}<div className="muted">Gửi {vnDate(x.createdAt.slice(0, 10))}</div></td>
                <td><span className={`tg ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}</span>{x.reviewNote && <div className="muted">{x.reviewNote}</div>}</td>
                <td className="r">{x.status === 'pending' && <button className="bt2 sm" onClick={() => setCancelling(x)}>Hủy đơn</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState>Bạn chưa gửi đơn nào.</EmptyState>}
      </div>

      <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
        <div className="card col" style={{ padding: '14px 16px' }}>
          <h3>Phiếu lương</h3>
          {payslips.length ? (
            <table>
              <thead><tr><th>Tháng</th><th className="r">Thực lãnh</th><th /></tr></thead>
              <tbody>{payslips.map((s) => <tr key={s.period}><td>{vnPeriod(s.period)}</td><td className="r">{million(s.net)}</td><td className="r"><button className="bt2 sm" onClick={() => open(s.period)}>Xem</button></td></tr>)}</tbody>
            </table>
          ) : <EmptyState>Chưa có phiếu lương nào được gửi.</EmptyState>}
        </div>
        <div className="card col" style={{ padding: '14px 16px' }}>
          <h3>Công các tháng gần đây</h3>
          {attendance.length ? (
            <table>
              <thead><tr><th>Tháng</th><th className="r">Đi làm</th><th className="r">Phép</th><th className="r">Lễ</th><th className="r">OT (giờ)</th></tr></thead>
              <tbody>{attendance.map((a) => <tr key={a.period}><td>{vnPeriod(a.period)}</td><td className="r">{num(a.workDays)}</td><td className="r">{num(a.leaveDays)}</td><td className="r">{num(a.holidayDays)}</td><td className="r">{num(a.otHours)}</td></tr>)}</tbody>
            </table>
          ) : <EmptyState>Chưa có dữ liệu chấm công.</EmptyState>}
        </div>
      </div>

      {contracts.length > 0 && (
        <div className="card col" style={{ padding: '14px 16px' }}>
          <h3>Hợp đồng</h3>
          <table><tbody>{contracts.map((c, i) => <tr key={i}><td>{c.type}</td><td>{vnDate(c.startDate)}{c.endDate ? ` – ${vnDate(c.endDate)}` : ' – không thời hạn'}</td></tr>)}</tbody></table>
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} label="Gửi đơn">
        {form && <RequestForm kind={form} leave={leave} cap={data.otMonthCap} types={data.leaveTypes} onClose={() => setForm(null)}
          onSent={() => { setForm(null); toast('Đã gửi đơn, HR được thông báo'); reload(); }} />}
      </Modal>
      <Modal open={!!slip} onClose={() => setSlip(null)} wide label="Phiếu lương">
        {slip && (
          <>
            <div className="row between"><h2>Phiếu lương {vnPeriod(slip.period)}</h2><button className="x" onClick={() => setSlip(null)} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
            <iframe title="Phiếu lương" sandbox="" srcDoc={slip.html} style={{ width: '100%', height: '62vh', border: 0, background: '#fff', borderRadius: 12 }} />
          </>
        )}
      </Modal>
      <Dialog open={!!cancelling} icon="alert" title="Hủy đơn này?" onClose={() => setCancelling(null)} onConfirm={cancel} confirmLabel="Hủy đơn">{cancelling && describe(cancelling)}</Dialog>
    </>
  );
}

function RequestForm({ kind, leave, cap, types, onClose, onSent }) {
  const today = new Date().toLocaleDateString('sv-SE');
  const [f, setF] = useState({ leaveType: 'annual', startDate: today, endDate: today, halfDay: false, date: today, hours: '2', reason: '' });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/me/requests', { kind, ...f }); onSent(); }
    catch (err) { toast(err.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <form className="col" onSubmit={send}>
      <div className="row between"><h2>{kind === 'leave' ? 'Xin nghỉ phép' : 'Đăng ký làm thêm giờ'}</h2><button type="button" className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
      {kind === 'leave' ? (
        <>
          <label className="field"><div className="fl">Loại nghỉ</div>
            <select value={f.leaveType} onChange={set('leaveType')}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Từ ngày</div><input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate })} required /></label>
            <label className="field fx"><div className="fl">Đến ngày</div><input type="date" min={f.startDate} value={f.endDate} onChange={set('endDate')} required /></label>
          </div>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={f.halfDay} onChange={(e) => setF({ ...f, halfDay: e.target.checked, endDate: e.target.checked ? f.startDate : f.endDate })} />
            Nghỉ nửa ngày (chỉ khi nghỉ một ngày)
          </label>
          {f.leaveType === 'annual' && <div className="muted">Phép năm còn {num(leave.remaining)} ngày. Thứ 7, chủ nhật không tính.</div>}
        </>
      ) : (
        <>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Ngày làm thêm</div><input type="date" value={f.date} onChange={set('date')} required /></label>
            <label className="field fx"><div className="fl">Số giờ (0,5 – 12)</div><input type="number" min="0.5" max="12" step="0.5" value={f.hours} onChange={set('hours')} required /></label>
          </div>
          <div className="muted">Tối đa {cap} giờ làm thêm mỗi tháng.</div>
        </>
      )}
      <label className="field"><div className="fl">Lý do{kind === 'ot' ? ' *' : ''}</div><textarea rows={3} value={f.reason} onChange={set('reason')} required={kind === 'ot'} /></label>
      <div className="row end"><button type="button" className="bt2" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Gửi đơn</button></div>
    </form>
  );
}
