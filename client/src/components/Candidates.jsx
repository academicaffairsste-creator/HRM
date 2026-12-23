// Ứng viên của một vị trí.
// HR: tải CV, sàng lọc theo từ khóa, gửi trưởng phòng, gửi thư mời phỏng vấn.
// Trưởng phòng: xem các CV được gửi và duyệt.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { vnDate } from '../lib/format.js';
import MoneyInput from './MoneyInput.jsx';
import { Dialog, FileDrop, Loading, Modal, useLoad, useToast } from './ui.jsx';
import Icon from './Icon.jsx';
import { EmptyState, ErrorState } from './States.jsx';

const FIELDS = [
  ['fullName', 'Họ tên'], ['email', 'Email'], ['phone', 'Điện thoại'], ['dob', 'Ngày sinh', 'date'], ['gender', 'Giới tính'],
  ['position', 'Vị trí trong CV'], ['yearsExperience', 'Số năm kinh nghiệm', 'number'], ['linkedin', 'LinkedIn'], ['address', 'Địa chỉ'],
  ['education', 'Học vấn', 'area'], ['experience', 'Kinh nghiệm làm việc', 'area'], ['skills', 'Kỹ năng', 'area'],
  ['languages', 'Ngoại ngữ', 'area'], ['certificates', 'Chứng chỉ', 'area'],
];
const TIERS = [[1, 'Ưu tiên 1 · phù hợp cao'], [2, 'Ưu tiên 2 · cân nhắc'], [3, 'Ưu tiên 3 · ít phù hợp'], [null, 'Chưa xếp nhóm']];
const STAGE = { new: ['Chưa gửi', 'n'], sent: ['Chờ trưởng phòng', ''], approved: ['Đã duyệt', 'g'], rejected: ['Không phù hợp', 'n'], invited: ['Đã mời PV', 'g'],
  passed: ['Đạt phỏng vấn', 'g'], failed: ['Không đạt PV', 'n'], offered: ['Đã gửi offer', ''], accepted: ['Đồng ý nhận việc', 'g'], declined: ['Từ chối offer', 'n'], hired: ['Đã tiếp nhận', 'g'] };
const MAX_FILES = 10;
const when = (v) => (v ? `${v.slice(11, 16)} ${vnDate(v.slice(0, 10))}` : '');

export default function Candidates({ requestId, closed, isHR, canReview, onCount }) {
  const { data, loading, setData } = useLoad(() => api.get(`/recruitment/${requestId}/candidates`), [requestId]);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [inviting, setInviting] = useState(null);
  const [asking, setAsking] = useState(false);
  const [step, setStep] = useState(null); // { kind: 'result' | 'offer' | 'hire', candidate }
  const [note, setNote] = useState('');
  const toast = useToast();
  const list = data?.candidates ?? [];

  const apply = (next) => { setData(next); onCount?.(next.candidates.length); };
  const reload = async () => apply(await api.get(`/recruitment/${requestId}/candidates`));
  const run = async (fn, msg) => {
    setBusy(true);
    try { await fn(); if (msg) toast(msg); return true; }
    catch (e) { toast(e.message, 'err'); return false; }
    finally { setBusy(false); }
  };

  const upload = (files) => {
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
    if (!pdfs.length) return toast('Chỉ nhận CV dạng PDF', 'err');
    if (pdfs.length > MAX_FILES) return toast(`Mỗi lần chọn tối đa ${MAX_FILES} CV (bạn đang chọn ${pdfs.length})`, 'err');
    return run(async () => {
      const form = new FormData();
      pdfs.forEach((f) => form.append('files', f));
      const r = await api.upload(`/recruitment/${requestId}/candidates`, form);
      apply(r);
      toast([`Đã thêm ${r.added} CV`, r.skipped && `bỏ qua ${r.skipped} CV trùng`, pdfs.length < files.length && 'bỏ qua file không phải PDF'].filter(Boolean).join(' · '));
    });
  };

  // HR chọn CV chưa gửi (hoặc bị loại); trưởng phòng chọn CV chờ duyệt (hoặc đổi quyết định).
  const selectable = (c) => !closed && (isHR ? ['new', 'rejected'].includes(c.stage) : canReview && ['sent', 'approved', 'rejected'].includes(c.stage));
  const chosen = list.filter((c) => picked.has(c.id) && selectable(c));
  const toggle = (id) => setPicked((cur) => { const next = new Set(cur); next.has(id) ? next.delete(id) : next.add(id); return next; });

  const send = () => run(async () => {
    apply(await api.post(`/recruitment/${requestId}/candidates/send`, { ids: chosen.map((c) => c.id) }));
    setPicked(new Set()); setAsking(false);
  }, 'Đã gửi CV và thông báo cho trưởng phòng');
  const review = (approve) => run(async () => {
    apply(await api.post(`/recruitment/${requestId}/candidates/review`, { ids: chosen.map((c) => c.id), approve, note }));
    setPicked(new Set()); setNote('');
  }, approve ? 'Đã duyệt, TA được thông báo' : 'Đã phản hồi cho TA');

  return (
    <div className="card col">
      <div className="row between wrap">
        <h3>{isHR ? `Ứng viên (${list.length})` : `CV chờ bạn chọn (${list.length})`}</h3>
        <span className="muted">Điểm phù hợp chỉ để gợi ý thứ tự, hãy mở CV trước khi quyết định.</span>
      </div>
      {isHR && !closed && (
        <FileDrop multiple accept=".pdf" onFile={upload} style={{ padding: 18, textAlign: 'center' }}>
          {busy ? 'Đang xử lý…' : '⬆ Kéo thả CV (PDF) vào đây hoặc bấm để chọn nhiều file (tối đa 10 CV mỗi lần)'}
        </FileDrop>
      )}
      {isHR && data && <Keywords key={data.keywords} requestId={requestId} keywords={data.keywords} minYears={data.minYears} onSaved={apply} />}

      {loading && !data ? <Loading h={120} /> : list.length ? (
        <div className="tbl-wrap">
          <table>
            <thead><tr><th /><th>Ứng viên</th><th>Vị trí / kinh nghiệm</th><th>Phù hợp</th>{isHR && <th>Nhóm</th>}<th>Trạng thái</th><th /></tr></thead>
            {TIERS.map(([tier, title]) => {
              const group = list.filter((c) => (c.tier ?? null) === tier);
              if (!group.length) return null;
              return (
                <tbody key={title}>
                  <tr><td colSpan={isHR ? 7 : 6} style={{ fontWeight: 700 }}>{title} ({group.length})</td></tr>
                  {group.map((c, i) => (
                    <tr key={c.id}>
                      <td>{selectable(c) && <input type="checkbox" style={{ width: 'auto' }} checked={picked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Chọn ${c.fullName ?? c.fileName}`} />}</td>
                      <td><b>{i + 1}. {c.fullName ?? c.fileName}</b><div className="muted">{[c.phone, c.email].filter(Boolean).join(' · ')}</div>{c.parseNote && <div className="muted"><Icon name="alert" size={14} inline />{c.parseNote}</div>}</td>
                      <td>{c.position}<div className="muted">{c.yearsExperience !== null ? `${c.yearsExperience} năm` : ''}</div></td>
                      <td style={{ maxWidth: 220 }}>
                        {c.score === null ? '—' : <b>{c.score}%</b>}
                        <div className="muted" title={c.missing.length ? `Chưa thấy: ${c.missing.join(', ')}` : ''}>{c.matched.join(', ')}</div>
                      </td>
                      {isHR && (
                        <td>
                          <select style={{ width: 120 }} value={c.priority ?? ''} aria-label="Nhóm ưu tiên"
                            onChange={(e) => run(async () => { await api.patch(`/recruitment/candidates/${c.id}`, { priority: e.target.value }); await reload(); })}>
                            <option value="">Tự động</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>
                          </select>
                        </td>
                      )}
                      <td>
                        <span className={`tg ${STAGE[c.stage][1]}`}>{STAGE[c.stage][0]}</span>
                        {c.reviewNote && <div className="muted">{c.reviewNote}</div>}
                        {c.interviewAt && <div className="muted">{when(c.interviewAt)}</div>}
                        {c.interviewNote && <div className="muted">{c.interviewNote}</div>}
                        {c.offerSalary ? <div className="muted">Offer {(c.offerSalary / 1e6).toLocaleString('vi-VN')} tr · từ {vnDate(c.offerStart)}</div> : null}
                      </td>
                      <td className="r">
                        <div className="row end wrap" style={{ gap: 6 }}>
                          {isHR && !closed && ['approved', 'invited'].includes(c.stage) && (
                            <button className="btn" onClick={() => setInviting(c)}><Icon name="mail" size={16} inline />{c.stage === 'invited' ? 'Gửi lại thư' : 'Gửi Interview Letter'}</button>
                          )}
                          {isHR && c.stage === 'invited' && <button className="btn" onClick={() => setStep({ kind: 'result', candidate: c })}><Icon name="check" size={16} inline />Kết quả PV</button>}
                          {isHR && c.stage === 'passed' && <button className="btn" onClick={() => setStep({ kind: 'offer', candidate: c })}><Icon name="mail" size={16} inline />Gửi offer</button>}
                          {isHR && c.stage === 'offered' && (
                            <>
                              <button className="btn" onClick={() => run(async () => apply(await api.post(`/recruitment/candidates/${c.id}/offer-response`, { accepted: true })), 'Đã ghi: ứng viên đồng ý')}>Đồng ý</button>
                              <button className="bt2 sm" onClick={() => run(async () => apply(await api.post(`/recruitment/candidates/${c.id}/offer-response`, { accepted: false })), 'Đã ghi: ứng viên từ chối')}>Từ chối</button>
                            </>
                          )}
                          {isHR && c.stage === 'accepted' && <button className="btn" onClick={() => setStep({ kind: 'hire', candidate: c })}><Icon name="users" size={16} inline />Tiếp nhận</button>}
                          {isHR && c.stage === 'hired' && c.hiredEmployeeId && <Link className="bt2 sm" to={`/ho-so/${c.hiredEmployeeId}`}>Hồ sơ</Link>}
                          <button className="bt2 sm" onClick={() => setViewing(c)}>Chi tiết</button>
                          <a className="bt2 sm" href={`/api/recruitment/candidates/${c.id}/file`} title={c.fileName}>CV</a>
                          {isHR && <button className="bt2 sm" onClick={() => setEditing(c)}>Sửa</button>}
                          {isHR && <button className="bt2 sm" onClick={() => setRemoving(c)} aria-label={`Xóa ${c.fullName ?? c.fileName}`}><Icon name="trash" size={15} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      ) : <EmptyState>{isHR ? 'Chưa có CV nào.' : 'TA chưa gửi CV nào.'}</EmptyState>}

      {!closed && isHR && list.length > 0 && (
        <div className="row end">
          <button className="btn" disabled={!chosen.length || busy} onClick={() => setAsking(true)}>
            {chosen.length ? `Gửi ${chosen.length} CV cho trưởng phòng` : 'Tích chọn CV để gửi trưởng phòng'}
          </button>
        </div>
      )}
      {!closed && !isHR && canReview && list.length > 0 && (
        <>
          <label className="field"><div className="fl">Ghi chú cho TA (không bắt buộc)</div><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="row end">
            <button className="bt2" disabled={!chosen.length || busy} onClick={() => review(false)}><Icon name="close" size={16} inline />Không phù hợp</button>
            <button className="btn" disabled={!chosen.length || busy} onClick={() => review(true)}><Icon name="check" size={16} inline />Duyệt {chosen.length || ''} CV đã chọn</button>
          </div>
        </>
      )}

      <Dialog open={asking} title="Gửi CV cho trưởng phòng?" onClose={() => setAsking(false)} onConfirm={send} busy={busy} confirmLabel="Xác nhận gửi">
        Trưởng phòng sẽ nhận thông báo trong app và email để chọn: {chosen.map((c) => c.fullName ?? c.fileName).join(', ')}.
      </Dialog>
      <Modal open={!!viewing} onClose={() => setViewing(null)} wide label="Chi tiết ứng viên">
        {viewing && (
          <>
            <div className="row between"><h2>{viewing.fullName ?? viewing.fileName}</h2><button className="x" onClick={() => setViewing(null)} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
            {FIELDS.filter(([k]) => viewing[k] !== null && k !== 'fullName').map(([k, label]) => (
              <div key={k}><div className="fl">{label}</div><div style={{ whiteSpace: 'pre-wrap' }}>{k === 'dob' ? vnDate(viewing[k]) : viewing[k]}</div></div>
            ))}
          </>
        )}
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} wide label="Hồ sơ ứng viên">
        {editing && <CandidateForm candidate={editing} onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await reload(); toast('Đã lưu ứng viên'); }} />}
      </Modal>
      <Modal open={!!inviting} onClose={() => setInviting(null)} wide label="Thư mời phỏng vấn">
        {inviting && <InviteForm candidate={inviting} onClose={() => setInviting(null)}
          onSent={(next) => { apply(next); setInviting(null); toast('Đã gửi thư mời phỏng vấn'); }} />}
      </Modal>
      <Modal open={!!step} onClose={() => setStep(null)} wide={step?.kind === 'offer'} label="Bước tiếp theo của ứng viên">
        {step && <StepForm step={step} onClose={() => setStep(null)}
          onDone={(next, msg) => { apply(next); setStep(null); toast(msg); }} />}
      </Modal>
      <Dialog open={!!removing} icon="trash" title="Xóa ứng viên?" onClose={() => setRemoving(null)} confirmLabel="Xóa"
        onConfirm={() => run(async () => { await api.del(`/recruitment/candidates/${removing.id}`); setRemoving(null); await reload(); })}>
        Thông tin và file CV của {removing?.fullName ?? removing?.fileName} sẽ bị xóa vĩnh viễn.
      </Dialog>
    </div>
  );
}

function Keywords({ requestId, keywords, minYears, onSaved }) {
  const [value, setValue] = useState(keywords);
  const toast = useToast();
  const save = async (e) => {
    e.preventDefault();
    try { onSaved(await api.put(`/recruitment/${requestId}/keywords`, { keywords: value })); toast('Đã sàng lọc lại'); }
    catch (err) { toast(err.message, 'err'); }
  };
  return (
    <form className="row" onSubmit={save} style={{ alignItems: 'flex-end' }}>
      <label className="field fx">
        <div className="fl">Tiêu chí sàng lọc (từ khóa, cách nhau bằng dấu phẩy){minYears ? ` · yêu cầu ≥ ${minYears} năm` : ''}</div>
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="VD: Python, SQL, tiếng Anh" />
      </label>
      <button className="bt2">Sàng lọc</button>
    </form>
  );
}

function InviteForm({ candidate, onClose, onSent }) {
  const [f, setF] = useState({ time: candidate.interviewAt ?? '', place: candidate.interviewPlace ?? '', contact: '', note: '' });
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState(null);
  const [warn, setWarn] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPreview(null); setWarn(null); };

  const problem = (sending) => (!f.time ? 'Chưa điền thời gian phỏng vấn. Hãy gọi ứng viên chốt lịch rồi điền vào đây.'
    : !f.place.trim() ? 'Chưa điền địa điểm hoặc link phỏng vấn.'
      : sending && !confirmed ? 'Bạn chưa xác nhận đã gọi cho ứng viên.'
        : sending && !candidate.email ? 'Ứng viên chưa có email. Đóng lại và bấm “Sửa” để bổ sung.' : null);

  const act = async (sending) => {
    const p = problem(sending);
    if (p) return setWarn(p);
    setBusy(true);
    try {
      const url = `/recruitment/candidates/${candidate.id}/${sending ? 'invite' : 'letter-preview'}`;
      const r = await api.post(url, { ...f, confirmed });
      if (sending) onSent(r); else setPreview(r.html);
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="row between"><h2>Thư mời phỏng vấn · {candidate.fullName ?? candidate.fileName}</h2><button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
      <div className="note"><Icon name="phone" size={16} inline />Gọi cho ứng viên{candidate.phone ? ` (${candidate.phone})` : ''} để chốt lịch trước khi gửi thư. Thư gửi tới: <b>{candidate.email ?? 'chưa có email'}</b></div>
      <div className="row stack-md">
        <label className="field fx"><div className="fl">Thời gian phỏng vấn *</div><input type="datetime-local" value={f.time} onChange={set('time')} /></label>
        <label className="field fx"><div className="fl">Địa điểm hoặc link *</div><input value={f.place} onChange={set('place')} placeholder="VD: Phòng họp tầng 3 / link Google Meet" /></label>
      </div>
      <div className="row stack-md">
        <label className="field fx"><div className="fl">SĐT liên hệ đổi lịch</div><input value={f.contact} onChange={set('contact')} /></label>
        <label className="field fx"><div className="fl">Lưu ý thêm</div><input value={f.note} onChange={set('note')} /></label>
      </div>
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={confirmed} onChange={(e) => { setConfirmed(e.target.checked); setWarn(null); }} />
        Tôi đã gọi và ứng viên xác nhận lịch này
      </label>
      {warn && <div className="note" role="alert"><Icon name="alert" size={16} inline />{warn}</div>}
      {preview && <iframe title="Xem trước thư" sandbox="" srcDoc={preview} style={{ width: '100%', height: '55vh', border: 0 }} />}
      <div className="row end">
        <button className="bt2" onClick={() => act(false)} disabled={busy}>Xem trước thư</button>
        <button className="btn" onClick={() => act(true)} disabled={busy}>{busy ? 'Đang xử lý…' : 'Gửi thư'}</button>
      </div>
    </>
  );
}

function CandidateForm({ candidate, onClose, onSaved }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, candidate[k] ?? ''])));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    setBusy(true);
    try { await api.patch(`/recruitment/candidates/${candidate.id}`, f); await onSaved(); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="row between"><h2>{candidate.fullName ?? candidate.fileName}</h2><button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
      <div className="grid3" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {FIELDS.map(([k, label, type]) => (
          <label key={k} className="field" style={type === 'area' || k === 'address' ? { gridColumn: '1 / -1' } : undefined}>
            <div className="fl">{label}</div>
            {type === 'area'
              ? <textarea rows={3} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              : <input type={type ?? 'text'} step={type === 'number' ? '0.5' : undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
          </label>
        ))}
      </div>
      <div className="row end"><button className="bt2" onClick={onClose}>Hủy</button><button className="btn" onClick={save} disabled={busy}>Lưu</button></div>
    </>
  );
}

/** Kết quả phỏng vấn / thư mời nhận việc / tiếp nhận thành nhân viên. */
function StepForm({ step, onClose, onDone }) {
  const { kind, candidate: c } = step;
  const name = c.fullName ?? c.fileName;
  const [f, setF] = useState({ pass: true, note: '', salary: c.offerSalary ?? '', startDate: c.offerStart ?? '', contact: '', deadline: '', code: '' });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPreview(null); };

  const submit = async (previewOnly) => {
    setBusy(true);
    try {
      if (kind === 'result') onDone(await api.post(`/recruitment/candidates/${c.id}/result`, { pass: f.pass, note: f.note }), f.pass ? 'Đã ghi: đạt phỏng vấn' : 'Đã ghi: không đạt phỏng vấn');
      else if (kind === 'offer') {
        const body = { salary: f.salary, startDate: f.startDate, note: f.note, contact: f.contact, deadline: f.deadline || undefined };
        if (previewOnly) setPreview((await api.post(`/recruitment/candidates/${c.id}/offer-preview`, body)).html);
        else onDone(await api.post(`/recruitment/candidates/${c.id}/offer`, body), 'Đã gửi thư mời nhận việc');
      } else {
        const r = await api.post(`/recruitment/candidates/${c.id}/hire`, { code: f.code });
        onDone(r, `Đã tạo hồ sơ nhân viên mã ${r.code}. Mở hồ sơ để làm danh sách việc vào làm.`);
      }
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const title = { result: 'Kết quả phỏng vấn', offer: 'Thư mời nhận việc', hire: 'Tiếp nhận thành nhân viên' }[kind];
  return (
    <>
      <div className="row between"><h2>{title} · {name}</h2><button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
      {kind === 'result' && (
        <>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className={`chip ${f.pass ? 'on' : ''}`} onClick={() => setF({ ...f, pass: true })}>Đạt</button>
            <button type="button" className={`chip ${!f.pass ? 'on' : ''}`} onClick={() => setF({ ...f, pass: false })}>Không đạt</button>
          </div>
          <label className="field"><div className="fl">Nhận xét của người phỏng vấn</div><textarea rows={3} value={f.note} onChange={set('note')} /></label>
        </>
      )}
      {kind === 'offer' && (
        <>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Lương cơ bản (đồng/tháng) *</div><MoneyInput value={f.salary} onChange={(v) => { setF({ ...f, salary: v }); setPreview(null); }} /></label>
            <label className="field fx"><div className="fl">Ngày bắt đầu làm việc *</div><input type="date" value={f.startDate} onChange={set('startDate')} /></label>
          </div>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Hạn phản hồi</div><input type="date" value={f.deadline} onChange={set('deadline')} /></label>
            <label className="field fx"><div className="fl">SĐT liên hệ</div><input value={f.contact} onChange={set('contact')} /></label>
          </div>
          <label className="field"><div className="fl">Ghi chú thêm (thử việc, phúc lợi…)</div><input value={f.note} onChange={set('note')} /></label>
          <div className="note"><Icon name="mail" size={16} inline />Thư gửi tới <b>{c.email ?? '(chưa có email)'}</b>. Mức lương chỉ HR xem được; trưởng phòng không thấy.</div>
          {preview && <iframe title="Xem trước thư" sandbox="" srcDoc={preview} style={{ width: '100%', height: '50vh', border: 0 }} />}
        </>
      )}
      {kind === 'hire' && (
        <>
          <div className="note">Hồ sơ nhân viên sẽ được tạo từ thông tin ứng viên và offer ({c.offerSalary ? `${(c.offerSalary / 1e6).toLocaleString('vi-VN')} tr` : '—'}, vào làm {vnDate(c.offerStart)}), kèm danh sách việc vào làm.</div>
          <label className="field"><div className="fl">Mã nhân viên (để trống = tự cấp mã kế tiếp)</div><input value={f.code} onChange={set('code')} /></label>
        </>
      )}
      <div className="row end">
        <button className="bt2" onClick={onClose}>Hủy</button>
        {kind === 'offer' && <button className="bt2" onClick={() => submit(true)} disabled={busy}>Xem trước thư</button>}
        <button className="btn" onClick={() => submit(false)} disabled={busy}>{busy ? 'Đang xử lý…' : { result: 'Lưu kết quả', offer: 'Gửi thư', hire: 'Tiếp nhận' }[kind]}</button>
      </div>
    </>
  );
}
