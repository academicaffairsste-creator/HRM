import { useState } from 'react';
import { api, qs } from '../lib/api.js';
import { num, vnDate } from '../lib/format.js';
import { Loading, Modal, PageHead, Rise, Stagger, useLoad, useToast } from '../components/ui.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import Icon from '../components/Icon.jsx';

export const STATUS = { pending: ['Chờ duyệt', ''], approved: ['Đã duyệt', 'g'], rejected: ['Từ chối', 'n'], cancelled: ['Đã hủy', 'n'] };
export const describe = (x) => (x.kind === 'leave'
  ? `${x.leaveTypeLabel} · ${num(x.amount)} ngày · ${vnDate(x.startDate)}${x.endDate !== x.startDate ? ` – ${vnDate(x.endDate)}` : ''}`
  : `Làm thêm ${num(x.amount)} giờ · ${vnDate(x.startDate)}`);

const thisMonth = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);

export default function Requests() {
  const [tab, setTab] = useState('pending');
  const [kind, setKind] = useState('');
  const [deciding, setDeciding] = useState(null); // { req, approve }
  const [month, setMonth] = useState(thisMonth());
  const toast = useToast();
  const list = useLoad(() => (tab === 'summary' ? Promise.resolve(null) : api.get('/requests' + qs({ status: tab === 'pending' ? 'pending' : '', kind }))), [tab, kind]);
  const sum = useLoad(() => (tab === 'summary' ? api.get('/requests/summary' + qs({ month })) : Promise.resolve(null)), [tab, month]);
  const quota = list.data?.annualQuota;

  const saveQuota = async (e) => {
    e.preventDefault();
    try { await api.put('/requests/quota', { annualDays: new FormData(e.target).get('days') }); toast('Đã đổi số ngày phép năm'); list.reload(); }
    catch (err) { toast(err.message, 'err'); }
  };

  return (
    <>
      <PageHead title="Đơn từ" sub="Đơn nghỉ phép và làm thêm giờ của nhân viên">
        {quota !== undefined && list.data?.canQuota && tab !== 'summary' && (
          <form className="row" style={{ gap: 6 }} onSubmit={saveQuota} key={quota}>
            <span className="muted">Phép năm</span>
            <input name="days" type="number" min="0" max="40" step="0.5" defaultValue={quota} style={{ width: 70 }} aria-label="Số ngày phép năm" />
            <button className="bt2 sm">Lưu</button>
          </form>
        )}
      </PageHead>

      <div className="row wrap" style={{ gap: 8 }}>
        <button className={`chip ${tab === 'pending' ? 'on' : ''}`} onClick={() => setTab('pending')}>Chờ duyệt{list.data && tab === 'pending' ? ` (${list.data.pending})` : ''}</button>
        <button className={`chip ${tab === 'all' ? 'on' : ''}`} onClick={() => setTab('all')}>Tất cả</button>
        <button className={`chip ${tab === 'summary' ? 'on' : ''}`} onClick={() => setTab('summary')}>Tổng hợp tháng</button>
        {tab !== 'summary' && (
          <select style={{ width: 150 }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại đơn">
            <option value="">Mọi loại đơn</option><option value="leave">Nghỉ phép</option><option value="ot">Làm thêm giờ</option>
          </select>
        )}
      </div>

      {tab !== 'summary' && (list.loading && !list.data ? <Loading h={200} /> : !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : (
        <div className="card" style={{ padding: '8px 16px' }}>
          {list.data.rows.length ? (
            <div className="tbl-wrap">
              <table>
                <thead><tr><th>Nhân viên</th><th>Đơn</th><th>Lý do</th><th>Trạng thái</th><th /></tr></thead>
                <tbody>
                  {list.data.rows.map((x) => (
                    <tr key={x.id}>
                      <td><b>{x.employeeName}</b><div className="muted">{x.employeeCode} · {x.department}</div></td>
                      <td>{describe(x)}<div className="muted">Gửi {vnDate(x.createdAt.slice(0, 10))}</div></td>
                      <td style={{ maxWidth: 260 }}>{x.reason ?? '—'}</td>
                      <td><span className={`tg ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}</span>
                        {x.reviewNote && <div className="muted">{x.reviewerName}: {x.reviewNote}</div>}</td>
                      <td className="r">
                        {x.status === 'pending' && (
                          <div className="row end" style={{ gap: 6 }}>
                            <button className="btn" onClick={() => setDeciding({ req: x, approve: true })}><Icon name="check" size={16} inline />Duyệt</button>
                            <button className="bt2 sm" onClick={() => setDeciding({ req: x, approve: false })}>Từ chối</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>{tab === 'pending' ? 'Không có đơn nào chờ duyệt.' : 'Chưa có đơn nào.'}</EmptyState>}
        </div>
      ))}

      {tab === 'summary' && (
        <Rise className="card col">
          <div className="row between wrap">
            <h3>Đơn đã duyệt trong tháng</h3>
            <label className="row" style={{ gap: 8 }}><span className="muted">Tháng</span><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} /></label>
          </div>
          <div className="muted">Dùng để đối chiếu khi chốt công. Số liệu này không tự ghi vào bảng công hay bảng lương.</div>
          {sum.loading && !sum.data ? <Loading h={120} /> : sum.data?.rows.length ? (
            <div className="tbl-wrap"><table>
              <thead><tr><th>Mã</th><th>Nhân viên</th><th>Phòng ban</th><th className="r">Ngày nghỉ</th><th className="r">Giờ làm thêm</th></tr></thead>
              <tbody>{sum.data.rows.map((x) => <tr key={x.id}><td>{x.code}</td><td>{x.fullName}</td><td>{x.department}</td><td className="r">{num(x.leaveDays)}</td><td className="r">{num(x.otHours)}</td></tr>)}</tbody>
            </table></div>
          ) : <EmptyState>Tháng này chưa có đơn nào được duyệt.</EmptyState>}
        </Rise>
      )}

      <Modal open={!!deciding} onClose={() => setDeciding(null)} label="Xử lý đơn">
        {deciding && <Decide key={deciding.req.id} {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); list.reload(); }} />}
      </Modal>
    </>
  );
}

function Decide({ req, approve, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const go = async () => {
    setBusy(true);
    try { await api.post(`/requests/${req.id}/${approve ? 'approve' : 'reject'}`, { note }); toast(approve ? 'Đã duyệt đơn, nhân viên được thông báo' : 'Đã từ chối đơn'); onDone(); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <h2>{approve ? 'Duyệt đơn' : 'Từ chối đơn'} · {req.employeeName}</h2>
      <div>{describe(req)}</div>
      {req.reason && <div className="muted">Lý do: {req.reason}</div>}
      <label className="field"><div className="fl">{approve ? 'Ghi chú (không bắt buộc)' : 'Lý do từ chối *'}</div><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="row end"><button className="bt2" onClick={onClose}>Hủy</button><button className="btn" onClick={go} disabled={busy || (!approve && !note.trim())}>{approve ? 'Duyệt' : 'Từ chối'}</button></div>
    </>
  );
}
