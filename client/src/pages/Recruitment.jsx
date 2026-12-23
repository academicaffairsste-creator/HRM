import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { vnDate } from '../lib/format.js';
import Candidates from '../components/Candidates.jsx';
import { Dialog, EASE, Loading, Modal, PageHead, Rise, Stagger, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export const STATUS = {
  draft: ['Nháp', 'n'],
  submitted: ['Chờ soạn JD', ''],
  jd_draft: ['Đang soạn JD', ''],
  jd_pending: ['Chờ duyệt JD', ''],
  jd_rejected: ['JD cần sửa', ''],
  recruiting: ['Đang tuyển', 'g'],
  closed: ['Đã đóng', 'n'],
};
/** Ba phần của trang: đang yêu cầu (HR soạn JD, trưởng phòng duyệt) → đang tuyển → đã đóng. */
const TABS = [['request', 'Đang yêu cầu'], ['hiring', 'Đang tuyển'], ['closed', 'Đã đóng']];
const tabOf = (status) => (status === 'recruiting' ? 'hiring' : status === 'closed' ? 'closed' : 'request');
const WAITING = { draft: 'Chờ gửi yêu cầu', submitted: 'Việc của HR', jd_draft: 'Việc của HR', jd_rejected: 'Việc của HR', jd_pending: 'Việc của trưởng phòng' };
const panel = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.28, ease: EASE } };

export default function Recruitment() {
  const { user } = useAuth();
  const isHR = user.role !== 'manager';
  const { data: list, loading, reload, setData } = useLoad(() => api.get('/recruitment'), []);
  const [selId, setSelId] = useState(null);
  const [tab, setTab] = useState('request');
  const [done, setDone] = useState(null); // confirmation dialog {title, body}

  useEffect(() => {
    if (!list || selId !== null) return;
    const inTab = list.filter((x) => tabOf(x.status) === tab);
    const mine = isHR ? ['submitted', 'jd_rejected', 'jd_draft'] : ['jd_pending'];
    setSelId((inTab.find((x) => mine.includes(x.status)) ?? inTab[0])?.id ?? (tab === 'request' ? 'new' : 'none'));
  }, [list, selId, isHR, tab]);

  const sel = list?.find((x) => x.id === selId);
  const shown = (list ?? []).filter((x) => tabOf(x.status) === tab);

  const updated = (x, msg) => {
    setData(list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [x, ...list]);
    setSelId(x.id);
    setTab(tabOf(x.status));
    if (msg) setDone(msg);
  };

  return (
    <>
      <PageHead title="Tuyển dụng" sub="Yêu cầu · JD · Duyệt · Phỏng vấn">
        <button className="btn tc" onClick={() => { setTab('request'); setSelId('new'); }}>+ Yêu cầu mới</button>
      </PageHead>

      <div className="row wrap" style={{ gap: 8 }}>
        {TABS.map(([k, label]) => (
          <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); setSelId(null); }}>
            {label} ({(list ?? []).filter((x) => tabOf(x.status) === k).length})
          </button>
        ))}
      </div>

      <div className="row stretch stack-md" style={{ gap: 18 }}>
        <div className="card col" style={{ width: 300, flex: 'none' }}>
          <div className="lb" style={{ color: 'var(--ink)' }}>{tab === 'request' ? 'Yêu cầu chờ duyệt JD' : tab === 'hiring' ? 'Vị trí đang tuyển' : 'Vị trí đã đóng'}</div>
          {loading && !list ? <Loading h={200} /> : (
            <Stagger className="col" style={{ gap: 8 }} key={tab}>
              {shown.map((r) => (
                <Rise key={r.id} as="button" className={`req-item ${r.id === selId ? 'on' : ''}`} onClick={() => setSelId(r.id)}>
                  <b>{r.position}{r.quantity > 1 ? ` × ${r.quantity}` : ''}</b>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.department} · {r.requesterName ?? '—'}</div>
                  <span className={`tg ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                  <div className="muted">{WAITING[r.status] ?? (isHR ? `${r.candidateCount} ứng viên` : `${r.candidateCount} CV được gửi`)}</div>
                </Rise>
              ))}
              {shown.length === 0 && <div className="muted">Chưa có mục nào.</div>}
            </Stagger>
          )}
        </div>

        <div className="fx" style={{ minWidth: 0 }}>
          <AnimatePresence mode="wait">
            <motion.div key={`${selId}-${sel?.status ?? ''}`} {...panel}>
              {sel && isHR && tab !== 'request'
                ? <HiringDetail req={sel} user={user} onSaved={updated} onCount={(n) => setData(list.map((y) => (y.id === sel.id ? { ...y, candidateCount: n } : y)))} />
                : sel
                  ? <RequestDetail req={sel} user={user} isHR={isHR} onSaved={updated} onDeleted={() => { setSelId(null); reload(); }} />
                  : tab === 'request'
                    ? <RequestForm user={user} onSaved={updated} />
                    : <div className="card empty">Chưa có vị trí nào ở mục này.</div>}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <Dialog open={!!done} title={done?.title} onClose={() => setDone(null)}>{done?.body}</Dialog>
    </>
  );
}

// ── HR: vị trí đang tuyển / đã đóng, kèm ứng viên ───────────────
function HiringDetail({ req, user, onSaved, onCount }) {
  const [showJd, setShowJd] = useState(false);
  return (
    <div className="col">
      <div className="card row between wrap">
        <div>
          <h2>{req.position} × {req.quantity}</h2>
          <div className="muted">{req.department} · {req.requesterName ?? '—'} · Lương {req.salaryRange ?? '—'} · Cần trước {vnDate(req.neededBy)}</div>
        </div>
        <button className="bt2" onClick={() => setShowJd(true)}>{req.status === 'recruiting' ? 'Xem JD / Đóng tuyển' : 'Xem JD'}</button>
      </div>
      <Candidates requestId={req.id} closed={req.status === 'closed'} isHR onCount={onCount} />
      <Modal open={showJd} onClose={() => setShowJd(false)} wide label="JD">
        <JdView req={req} user={user} isHR onSaved={(x, m) => { setShowJd(false); onSaved(x, m); }} />
      </Modal>
    </div>
  );
}

// ── Trưởng phòng (or HR) files a request ─────────────────────────
function RequestForm({ user, req, onSaved, onCancel }) {
  const [f, setF] = useState({
    position: req?.position ?? '', quantity: req?.quantity ?? 1, department: req?.department ?? user.department ?? '',
    salaryRange: req?.salaryRange ?? '', neededBy: req?.neededBy ?? '', reason: req?.reason ?? '',
    jobDescription: req?.jobDescription ?? '', candidateProfile: req?.candidateProfile ?? '',
  });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (submit) => {
    if (!f.position.trim()) return toast('Vui lòng nhập vị trí cần tuyển', 'err');
    if (submit && (!f.jobDescription.trim() || !f.candidateProfile.trim())) {
      return toast('Vui lòng ghi mô tả công việc và yêu cầu ứng viên trước khi gửi cho TA', 'err');
    }
    setBusy(true);
    try {
      const body = { ...f, submit };
      const x = req ? await api.patch(`/recruitment/${req.id}`, body) : await api.post('/recruitment', body);
      onSaved(x, submit
        ? { title: 'Đã gửi yêu cầu', body: `Yêu cầu tuyển ${x.position} × ${x.quantity} đã được chuyển cho team TA và gửi email thông báo.` }
        : null);
      if (!submit) toast('Đã lưu nháp');
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div className="card col">
      <h2>{req ? 'Sửa yêu cầu tuyển dụng' : 'Ghi yêu cầu tuyển dụng'}</h2>
      <div className="muted">Trưởng phòng mô tả công việc và người cần tuyển. TA nhận thông báo (trong app và email) để soạn JD.</div>
      <div className="row">
        <label className="field fx"><div className="fl">Vị trí *</div><input value={f.position} onChange={set('position')} placeholder="VD: Dev Backend" /></label>
        <label className="field" style={{ width: 120 }}><div className="fl">Số lượng</div><input type="number" min="1" value={f.quantity} onChange={set('quantity')} /></label>
      </div>
      <div className="row stack-md">
        <label className="field fx"><div className="fl">Phòng ban</div>
          <input value={f.department} onChange={set('department')} disabled={user.role === 'manager'} />
        </label>
        <label className="field fx"><div className="fl">Khung lương (triệu)</div><input value={f.salaryRange} onChange={set('salaryRange')} placeholder="25 – 35" /></label>
        <label className="field fx"><div className="fl">Cần trước ngày</div><input type="date" value={f.neededBy} onChange={set('neededBy')} /></label>
      </div>
      <label className="field"><div className="fl">Lý do tuyển</div><input value={f.reason} onChange={set('reason')} placeholder="VD: Mở rộng đội thanh toán, thay thế nhân sự nghỉ việc…" /></label>
      <label className="field"><div className="fl">Mô tả công việc *</div>
        <textarea rows={5} value={f.jobDescription} onChange={set('jobDescription')} placeholder={'Mỗi dòng một đầu việc, VD:\n- Phát triển API thanh toán\n- Review code, viết test'} />
      </label>
      <label className="field"><div className="fl">Yêu cầu ứng viên *</div>
        <textarea rows={4} value={f.candidateProfile} onChange={set('candidateProfile')} placeholder={'VD:\n- 3+ năm kinh nghiệm backend\n- Hiểu microservice'} />
      </label>
      <div className="row end">
        {onCancel && <button className="bt2" onClick={onCancel}>Hủy</button>}
        <button className="bt2" onClick={() => save(false)} disabled={busy}>Lưu nháp</button>
        <button className="btn" onClick={() => save(true)} disabled={busy}>Gửi cho TA</button>
      </div>
    </div>
  );
}

function Summary({ req }) {
  return (
    <div className="card col" style={{ width: 240, flex: 'none' }}>
      <div className="lb">Yêu cầu từ trưởng phòng</div>
      <b style={{ fontSize: 16 }}>{req.position} × {req.quantity}</b>
      <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text-2)' }}>
        Phòng: {req.department}<br />Người yêu cầu: {req.requesterName ?? '—'}<br />
        Lương: {req.salaryRange ?? '—'}<br />Cần trước: {vnDate(req.neededBy)}
      </div>
      {req.reason && <div className="note">“{req.reason}”</div>}
      {req.jobDescription && <div><div className="fl">Mô tả công việc</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{req.jobDescription}</div></div>}
      {req.candidateProfile && <div><div className="fl">Yêu cầu ứng viên</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{req.candidateProfile}</div></div>}
      <span className={`tg ${STATUS[req.status][1]}`} style={{ alignSelf: 'flex-start' }}>{STATUS[req.status][0]}</span>
    </div>
  );
}

function RequestDetail({ req, user, isHR, onSaved, onDeleted }) {
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const toast = useToast();
  const mine = req.requesterId === user.id;

  if (editing) return <RequestForm user={user} req={req} onSaved={(x, m) => { setEditing(false); onSaved(x, m); }} onCancel={() => setEditing(false)} />;

  const del = async () => {
    try { await api.del(`/recruitment/${req.id}`); toast('Đã xóa yêu cầu'); onDeleted(); } catch (e) { toast(e.message, 'err'); }
  };

  const canEditRequest = (mine || isHR) && ['draft', 'submitted'].includes(req.status);
  const jdEditable = isHR && ['submitted', 'jd_draft', 'jd_rejected'].includes(req.status);

  return (
    <div className="row stretch stack-md" style={{ gap: 18 }}>
      <div className="col" style={{ width: 240, flex: 'none' }}>
        <Summary req={req} />
        {canEditRequest && (
          <div className="row">
            <button className="bt2 sm" onClick={() => setEditing(true)}>Sửa yêu cầu</button>
            <button className="bt2 sm" onClick={() => setConfirmDel(true)}>Xóa</button>
          </div>
        )}
      </div>
      {jdEditable
        ? <JdEditor req={req} onSaved={onSaved} />
        : (
          <div className="col fx" style={{ minWidth: 0 }}>
            {!isHR && ['recruiting', 'closed'].includes(req.status) && (
              <Candidates requestId={req.id} closed={req.status === 'closed'} canReview={user.role === 'manager' && user.department === req.department} />
            )}
            <JdView req={req} user={user} isHR={isHR} onSaved={onSaved} />
          </div>
        )}
      <Dialog open={confirmDel} icon="trash" title="Xóa yêu cầu?" onClose={() => setConfirmDel(false)} onConfirm={del} confirmLabel="Xóa">
        Yêu cầu tuyển {req.position} sẽ bị xóa vĩnh viễn.
      </Dialog>
    </div>
  );
}

// ── HR / TA: soạn JD ───────────────────────────────────────────
/** Build a full JD draft from what the trưởng phòng wrote. TA edits it before sending. */
function suggest(req) {
  const bullets = (text) => (text ?? '').split(/\n|;/).map((x) => x.replace(/^[\s\-•*+]+/, '').trim()).filter(Boolean);
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  const tasks = bullets(req.jobDescription);
  const needs = bullets(req.candidateProfile);
  const description = [
    `Renova tuyển ${req.quantity > 1 ? `${req.quantity} ` : ''}${req.position} cho phòng ${req.department}.${req.reason ? ` ${cap(req.reason.replace(/\.$/, ''))}.` : ''}`,
    '',
    'Công việc chính:',
    ...(tasks.length ? tasks : ['Thực hiện các công việc theo phân công của trưởng phòng']).map((t) => `• ${cap(t)}`),
    '• Phối hợp với các bộ phận liên quan và báo cáo định kỳ cho trưởng phòng',
  ].join('\n');
  const requirements = [
    ...(needs.length ? needs : ['Có kinh nghiệm ở vị trí tương đương']).map((t) => `• ${cap(t)}`),
    '• Chủ động, trách nhiệm, làm việc nhóm tốt',
  ].join('\n');
  const benefits = [
    `• Thu nhập: ${req.salaryRange ? `${req.salaryRange}` : 'cạnh tranh, thỏa thuận theo năng lực'}; xét tăng lương hằng năm`,
    '• Thưởng tháng 13, thưởng hiệu suất theo kết quả công việc',
    '• Đóng BHXH, BHYT, BHTN đầy đủ theo lương; bảo hiểm sức khỏe',
    '• 12 ngày phép/năm, du lịch công ty, đào tạo nội bộ và bên ngoài',
    `• Làm việc tại văn phòng Renova${req.neededBy ? `; dự kiến nhận việc trước ${vnDate(req.neededBy)}` : ''}`,
  ].join('\n');
  return { description, requirements, benefits };
}

function JdEditor({ req, onSaved }) {
  const [f, setF] = useState({ description: req.jdDescription ?? '', requirements: req.jdRequirements ?? '', benefits: req.jdBenefits ?? '' });
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (send) => {
    setBusy(true);
    try {
      const x = await api.put(`/recruitment/${req.id}/jd`, { ...f, send });
      setAsk(false);
      onSaved(x, send ? { title: 'Đã gửi JD', body: `Trưởng phòng ${req.requesterName ?? ''} đã nhận thông báo trong tài khoản và email${req.requesterEmail ? ` (${req.requesterEmail})` : ''}. JD chuyển sang trạng thái “Chờ duyệt”.` } : null);
      if (!send) toast('Đã lưu nháp JD');
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div className="card col fx">
      <div className="row between"><h2>Soạn JD</h2>
        <button className="bt2" onClick={() => {
          if ((f.description || f.requirements) && !window.confirm('Thay nội dung JD hiện tại bằng bản gợi ý?')) return;
          setF(suggest(req)); toast('Đã tạo JD từ yêu cầu của trưởng phòng. Bạn có thể chỉnh sửa trước khi gửi.');
        }}><Icon name="spark" size={16} inline />Gợi ý tạo JD</button>
      </div>
      {req.status === 'jd_rejected' && req.reviewNote && <div className="note"><Icon name="undo" size={16} inline />Trưởng phòng yêu cầu sửa: “{req.reviewNote}”</div>}
      {!f.description && !f.requirements && <div className="note">Bấm <b><Icon name="spark" size={16} inline />Gợi ý tạo JD</b> để tạo bản JD từ mô tả của trưởng phòng, sau đó chỉnh sửa trước khi gửi.</div>}
      <label className="field"><div className="fl">Mô tả công việc</div><textarea rows={7} value={f.description} onChange={set('description')} /></label>
      <label className="field"><div className="fl">Yêu cầu ứng viên</div><textarea rows={5} value={f.requirements} onChange={set('requirements')} /></label>
      <label className="field"><div className="fl">Quyền lợi</div><textarea rows={5} value={f.benefits} onChange={set('benefits')} /></label>
      <div className="row between wrap">
        <span className="muted"><Icon name="bell" size={14} inline />Khi gửi JD, trưởng phòng {req.requesterName} nhận thông báo trong app và email{req.requesterEmail ? ` (${req.requesterEmail})` : ''}.</span>
        <div className="row">
          <button className="bt2" onClick={() => save(false)} disabled={busy}>Lưu nháp</button>
          <button className="btn" onClick={() => setAsk(true)} disabled={busy || !f.description.trim() || !f.requirements.trim()}>Gửi JD</button>
        </div>
      </div>
      <Dialog open={ask} title="Gửi JD cho trưởng phòng?" onClose={() => setAsk(false)} onConfirm={() => save(true)} busy={busy} confirmLabel="Xác nhận gửi">
        JD {req.position} chuyển sang “Chờ duyệt”. {req.requesterName} nhận thông báo trong tài khoản HRM và email kèm nội dung JD.
      </Dialog>
    </div>
  );
}

function JdView({ req, user, isHR, onSaved }) {
  const [reject, setReject] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const canReview = req.status === 'jd_pending' && (user.role === 'admin' || (user.role === 'manager' && user.department === req.department));

  const act = async (path, body, msg) => {
    setBusy(true);
    try { const x = await api.post(`/recruitment/${req.id}/${path}`, body); setReject(false); onSaved(x, msg); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  if (!req.jdDescription && !req.jdRequirements) {
    return (
      <div className="card col fx" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <div className="ic bg-terra"><Icon name="edit" /></div>
        <h3>{req.status === 'draft' ? 'Yêu cầu đang ở dạng nháp' : 'TA đang soạn JD'}</h3>
        <div className="muted">{req.status === 'draft' ? 'Bấm “Sửa yêu cầu” rồi “Gửi cho TA” khi sẵn sàng.' : 'Bạn sẽ nhận email khi JD sẵn sàng để duyệt.'}</div>
      </div>
    );
  }

  return (
    <div className="card col fx">
      <div className="row between wrap">
        <h2>JD · {req.position}</h2>
        <span className="muted">Soạn bởi {req.jdAuthorName ?? 'TA'}</span>
      </div>
      {[['Mô tả công việc', req.jdDescription], ['Yêu cầu', req.jdRequirements], ['Quyền lợi', req.jdBenefits]].map(([k, v]) => (
        <div key={k}><div className="fl">{k}</div><div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{v || '—'}</div></div>
      ))}
      {req.reviewNote && req.status !== 'jd_pending' && <div className="note">Ghi chú duyệt: {req.reviewNote}</div>}
      <div className="row end wrap">
        {canReview && (
          <>
            <button className="bt2" onClick={() => setReject(true)} disabled={busy}><Icon name="undo" size={16} inline />Yêu cầu sửa</button>
            <button className="btn" disabled={busy} onClick={() => act('approve', {}, { title: 'Đã duyệt JD', body: `JD ${req.position} đã được duyệt. Team TA sẽ bắt đầu đăng tuyển.` })}><Icon name="check" size={16} inline />Duyệt JD</button>
          </>
        )}
        {req.status === 'jd_pending' && !canReview && <span className="tg">Chờ trưởng phòng {req.department} duyệt</span>}
        {isHR && req.status === 'recruiting' && (
          <button className="bt2" disabled={busy} onClick={() => act('close', {}, { title: 'Đã đóng tuyển', body: `Vị trí ${req.position} đã đóng.` })}>Đóng tuyển</button>
        )}
      </div>
      <Modal open={reject} onClose={() => setReject(false)} label="Yêu cầu sửa JD">
        <h2>Yêu cầu sửa JD</h2>
        <label className="field"><div className="fl">Cần chỉnh sửa gì?</div><textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></label>
        <div className="row end">
          <button className="bt2" onClick={() => setReject(false)}>Hủy</button>
          <button className="btn tc" disabled={busy || !note.trim()} onClick={() => act('reject', { note }, { title: 'Đã trả lại JD', body: 'TA đã nhận email kèm ghi chú của bạn.' })}>Gửi lại cho TA</button>
        </div>
      </Modal>
    </div>
  );
}
