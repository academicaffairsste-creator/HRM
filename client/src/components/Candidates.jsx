// Ứng viên của một vị trí đang tuyển: kéo thả CV PDF, server đọc và lưu vào dim_candidate. Chỉ HR.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { vnDate } from '../lib/format.js';
import { Dialog, FileDrop, Loading, Modal, useLoad, useToast } from './ui.jsx';

const FIELDS = [
  ['fullName', 'Họ tên'], ['email', 'Email'], ['phone', 'Điện thoại'], ['dob', 'Ngày sinh', 'date'], ['gender', 'Giới tính'],
  ['position', 'Vị trí trong CV'], ['yearsExperience', 'Số năm kinh nghiệm', 'number'], ['linkedin', 'LinkedIn'], ['address', 'Địa chỉ'],
  ['education', 'Học vấn', 'area'], ['experience', 'Kinh nghiệm làm việc', 'area'], ['skills', 'Kỹ năng', 'area'],
  ['languages', 'Ngoại ngữ', 'area'], ['certificates', 'Chứng chỉ', 'area'],
];

export default function Candidates({ requestId, closed, onCount }) {
  const { data, loading, setData } = useLoad(() => api.get(`/recruitment/${requestId}/candidates`), [requestId]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const toast = useToast();

  const update = (list) => { setData(list); onCount?.(list.length); };

  const upload = async (files) => {
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
    if (!pdfs.length) return toast('Chỉ nhận CV dạng PDF', 'err');
    setBusy(true);
    try {
      const form = new FormData();
      pdfs.forEach((f) => form.append('files', f));
      const r = await api.upload(`/recruitment/${requestId}/candidates`, form);
      update(r.candidates);
      toast([`Đã thêm ${r.added} CV`, r.skipped && `bỏ qua ${r.skipped} CV trùng`, pdfs.length < files.length && 'bỏ qua file không phải PDF'].filter(Boolean).join(' · '));
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const remove = async () => {
    try {
      await api.del(`/recruitment/candidates/${removing.id}`);
      update(data.filter((c) => c.id !== removing.id));
      setRemoving(null);
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div className="card col">
      <div className="row between"><h3>Ứng viên ({data?.length ?? '…'})</h3><span className="muted">Ô trống = CV không ghi hoặc không đọc được. Bấm “Sửa” để bổ sung.</span></div>
      {!closed && (
        <FileDrop multiple accept=".pdf" onFile={upload} style={{ padding: 22, textAlign: 'center' }}>
          {busy ? 'Đang đọc CV…' : '⬆ Kéo thả CV (PDF) vào đây hoặc bấm để chọn, được nhiều file'}
        </FileDrop>
      )}
      {loading && !data ? <Loading h={120} /> : data?.length ? (
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Họ tên</th><th>Email</th><th>Điện thoại</th><th>Ngày sinh</th><th>Vị trí trong CV</th><th className="r">Năm KN</th><th>Kỹ năng</th><th>CV</th><th /></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id}>
                <td><b>{c.fullName}</b>{c.parseNote && <div className="muted">⚠ {c.parseNote}</div>}</td>
                <td>{c.email}</td><td>{c.phone}</td><td>{c.dob ? vnDate(c.dob) : ''}</td><td>{c.position}</td><td className="r">{c.yearsExperience}</td>
                <td title={c.skills ?? ''} style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.skills}</td>
                <td><a href={`/api/recruitment/candidates/${c.id}/file`} title={c.fileName}>Tải PDF</a></td>
                <td className="r">
                  <div className="row end" style={{ gap: 6 }}>
                    <button className="bt2 sm" onClick={() => setEditing(c)}>Sửa</button>
                    <button className="bt2 sm" onClick={() => setRemoving(c)} aria-label={`Xóa ${c.fullName ?? c.fileName}`}>✕</button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <div className="empty">Chưa có CV nào.</div>}

      <Modal open={!!editing} onClose={() => setEditing(null)} wide label="Hồ sơ ứng viên">
        {editing && <CandidateForm candidate={editing} onClose={() => setEditing(null)}
          onSaved={(c) => { update(data.map((x) => (x.id === c.id ? c : x))); setEditing(null); toast('Đã lưu ứng viên'); }} />}
      </Modal>
      <Dialog open={!!removing} icon="✕" title="Xóa ứng viên?" onClose={() => setRemoving(null)} onConfirm={remove} confirmLabel="Xóa">
        Thông tin và file CV của {removing?.fullName ?? removing?.fileName} sẽ bị xóa vĩnh viễn.
      </Dialog>
    </div>
  );
}

function CandidateForm({ candidate, onClose, onSaved }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, candidate[k] ?? ''])));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    setBusy(true);
    try { onSaved(await api.patch(`/recruitment/candidates/${candidate.id}`, f)); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="row between"><h2>{candidate.fullName ?? candidate.fileName}</h2><button className="x" onClick={onClose} aria-label="Đóng">✕</button></div>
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
