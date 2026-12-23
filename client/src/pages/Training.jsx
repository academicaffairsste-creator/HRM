import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { api, qs } from '../lib/api.js';
import { readTable, guessColumn, TEMPLATES } from '../lib/sheet.js';
import { Collapse, Dialog, EASE, FileDrop, Loading, Modal, PageHead, Stepper, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const EMPTY = { course: '', goal: '', audience: '', format: 'Offline', location: '', cost: '', vendor: '', trainer: '', fromMonth: new Date().getMonth() + 1, toMonth: new Date().getMonth() + 1 };

export default function Training() {
  const [params, setParams] = useSearchParams();
  const [year, setYear] = useState(new Date().getFullYear());
  const [showForm, setShowForm] = useState(params.get('them') === '1');
  const [f, setF] = useState(EMPTY);
  const [wiz, setWiz] = useState(false);
  const [note, setNote] = useState('');
  const [detail, setDetail] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [overCell, setOverCell] = useState(null);
  const toast = useToast();
  const { data, loading, setData, reload } = useLoad(() => api.get('/training' + qs({ year })), [year]);

  const toggleForm = () => {
    setShowForm((s) => !s);
    if (params.get('them')) setParams({}, { replace: true });
  };

  const setRemind = async (remind) => {
    setData({ ...data, remind });
    try { await api.put('/training/settings', { remind }); } catch (e) { toast(e.message, 'err'); reload(); }
  };

  const move = async (id, month) => {
    const p = data.programs.find((x) => x.id === id);
    if (!p) return;
    const len = p.toMonth - p.fromMonth;
    const from = Math.min(month, 12 - len);
    if (from === p.fromMonth) return;
    const optimistic = { ...p, fromMonth: from, toMonth: from + len };
    setData({ ...data, programs: data.programs.map((x) => (x.id === id ? optimistic : x)) });
    try {
      await api.patch(`/training/${id}`, { fromMonth: from, toMonth: from + len });
      setNote(`Đã dời “${p.course}” sang T${from}.${data.remind ? ' Mail nhắc sẽ gửi lại theo lịch mới.' : ''}`);
    } catch (e) { toast(e.message, 'err'); reload(); }
  };

  const openWizard = () => {
    if (!f.course.trim()) return toast('Vui lòng nhập tên chương trình', 'err');
    setWiz(true);
  };

  const added = (p) => {
    setData({ ...data, programs: [...data.programs, p] });
    setWiz(false); setShowForm(false); setF(EMPTY);
    setNote(`Đã thêm “${p.course}”.${data.remind ? ' Mail nhắc sẽ gửi tới học viên trước 2 ngày.' : ''}`);
  };

  const set = (k, n) => (e) => setF({ ...f, [k]: n ? Number(e.target.value) : e.target.value });

  return (
    <>
      <PageHead title="Kế hoạch đào tạo" sub="Khóa học · Vendor · Giảng viên">
        <select style={{ width: 110 }} aria-label="Năm" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[-1, 0, 1].map((d) => { const y = new Date().getFullYear() + d; return <option key={y} value={y}>{y}</option>; })}
        </select>
        <button className="btn tc" onClick={toggleForm}>{showForm ? <><Icon name="close" size={16} inline />Đóng</> : <><Icon name="plus" size={16} inline />Thêm chương trình đào tạo</>}</button>
      </PageHead>

      <Collapse open={showForm}>
        <div className="card col">
          <h2>Thông tin chương trình đào tạo</h2>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Tên chương trình *</div><input value={f.course} onChange={set('course')} autoFocus /></label>
            <label className="field" style={{ width: 170 }}><div className="fl">Hình thức</div>
              <select value={f.format} onChange={set('format')}><option>Offline</option><option>Online</option><option>Kết hợp</option></select>
            </label>
          </div>
          <label className="field"><div className="fl">Mục tiêu</div><textarea rows={2} value={f.goal} onChange={set('goal')} /></label>
          <div className="row stack-md">
            <label className="field fx"><div className="fl">Đối tượng tham gia</div><input value={f.audience} onChange={set('audience')} /></label>
            <label className="field" style={{ width: 170 }}><div className="fl">Chi phí dự kiến</div><input value={f.cost} onChange={set('cost')} /></label>
          </div>
          <label className="field"><div className="fl">Địa điểm / link học</div><input value={f.location} onChange={set('location')} /></label>
          <div className="row wrap">
            <label className="field" style={{ width: 140 }}><div className="fl">Từ tháng</div>
              <select value={f.fromMonth} onChange={(e) => { const v = Number(e.target.value); setF({ ...f, fromMonth: v, toMonth: Math.max(v, f.toMonth) }); }}>{MONTHS.map((m) => <option key={m} value={m}>T{m}</option>)}</select>
            </label>
            <label className="field" style={{ width: 140 }}><div className="fl">Đến tháng</div>
              <select value={f.toMonth} onChange={set('toMonth', true)}>{MONTHS.filter((m) => m >= f.fromMonth).map((m) => <option key={m} value={m}>T{m}</option>)}</select>
            </label>
            <div className="fx" />
            <button className="bt2" onClick={toggleForm}>Hủy</button>
            <button className="btn" onClick={openWizard}>Tiếp: học viên, vendor, giảng viên<Icon name="arrowRight" size={16} className="after" /></button>
          </div>
        </div>
      </Collapse>

      <div className="row between wrap">
        <label className="row" style={{ gap: 8, cursor: 'pointer', fontSize: 13 }}>
          <input type="checkbox" checked={!!data?.remind} onChange={(e) => setRemind(e.target.checked)} />
          <Icon name="mail" size={16} inline />Tự động gửi mail nhắc học viên trước 2 ngày
        </label>
        <AnimatePresence mode="wait">
          {note && <motion.span key={note} className="ok-text" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{note}</motion.span>}
        </AnimatePresence>
      </div>

      <div className="card tbl-wrap" style={{ padding: '8px 16px' }}>
        <div style={{ minWidth: 820 }}>
          <div className="tl-row" style={{ borderTop: 0 }}>
            <div className="lb" style={{ padding: '6px 4px' }}>Kéo thả thanh để dời lịch</div>
            {MONTHS.map((m) => <div key={m} style={{ textAlign: 'center', fontSize: 10, letterSpacing: 1, color: 'var(--muted-2)', padding: '6px 0' }}>T{m}</div>)}
          </div>
          {loading && !data ? <Loading h={160} /> : data?.programs.map((s) => (
            <div key={s.id} className="tl-row">
              <div style={{ gridColumn: 1, gridRow: 1, padding: '8px 4px', cursor: 'pointer' }} onClick={() => setDetail(s)}
                role="button" tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && setDetail(s)}>
                <b>{s.course}</b>
                <div className="muted" style={{ fontSize: 11 }}>{s.vendor || '—'} · {s.trainer || '—'} · {s.participants} học viên</div>
              </div>
              {MONTHS.map((m) => (
                <div key={m} className={`tl-cell ${overCell === `${s.id}-${m}` ? 'over' : ''}`} style={{ gridColumn: m + 1 }}
                  onDragOver={(e) => { e.preventDefault(); setOverCell(`${s.id}-${m}`); }}
                  onDragLeave={() => setOverCell(null)}
                  onDrop={(e) => { e.preventDefault(); setOverCell(null); move(dragId, m); }} />
              ))}
              <motion.div layout transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                draggable onDragStart={(e) => {
                  // Defer: re-rendering with pointer-events:none during dragstart cancels the drag in Chrome.
                  setTimeout(() => setDragId(s.id), 0);
                  try { e.dataTransfer.setData('text', String(s.id)); } catch { /* old browsers */ } }}
                onDragEnd={() => { setDragId(null); setOverCell(null); }}
                onClick={() => setDetail(s)}
                style={{ gridRow: 1, gridColumn: `${s.fromMonth + 1} / ${s.toMonth + 2}`, alignSelf: 'center', zIndex: 2, pointerEvents: dragId ? 'none' : 'auto' }}>
                <div className="bar" style={{ background: s.color }} title={`${s.course} · T${s.fromMonth}–T${s.toMonth}`}><Icon name="grip" size={12} inline />{s.vendor || s.course}</div>
              </motion.div>
            </div>
          ))}
          {data?.programs.length === 0 && <EmptyState>Chưa có chương trình nào trong năm {year}.</EmptyState>}
        </div>
      </div>

      <div className="row" style={{ gap: 12 }}>
        <div className="ph arch" style={{ width: 90, height: 90, borderRadius: 20, flex: 'none' }}><Icon name="edit" size={30} /></div>
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>Mỗi thanh trong lịch là một chương trình đào tạo. Thêm chương trình ở trên để lưu mục tiêu, đối tượng, vendor, giảng viên và chi phí. Bấm vào thanh để xem chi tiết.</div>
      </div>

      <Wizard open={wiz} form={f} setForm={setF} year={year} onClose={() => setWiz(false)} onDone={added} />
      <ProgramDetail program={detail} onClose={() => setDetail(null)} onChanged={() => { setDetail(null); reload(); }} />
    </>
  );
}

const WIZ = [
  { label: 'Học viên', hint: 'Danh sách nhân viên tham gia (Mã NV, Họ tên, Phòng, Email). Email này dùng để gửi nhắc lịch trước 2 ngày.', drop: 'Kéo thả file danh sách học viên (.xlsx)', tpl: 'participants' },
  { label: 'Vendor', hint: 'Thông tin vendor: tên đơn vị, đầu mối liên hệ, điện thoại, báo giá.', drop: 'Kéo thả file thông tin vendor (.xlsx)', tpl: 'vendor' },
  { label: 'Giảng viên', hint: 'Thông tin giảng viên: họ tên, chuyên môn, liên hệ, thù lao.', drop: 'Kéo thả file thông tin giảng viên (.xlsx)', tpl: 'trainer' },
];

function Wizard({ open, form, setForm, year, onClose, onDone }) {
  const [step, setStep] = useState(0);
  const [participants, setParticipants] = useState([]);
  const [uploaded, setUploaded] = useState(['', '', '']);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const reset = () => { setStep(0); setParticipants([]); setUploaded(['', '', '']); };
  const close = () => { reset(); onClose(); };

  const onFile = async (file) => {
    try {
      const t = await readTable(file);
      const mark = (text) => setUploaded((u) => u.map((x, i) => (i === step ? text : x)));
      if (step === 0) {
        const c = guessColumn(t.headers, ['Mã NV', 'Mã nhân viên', 'Employee ID', 'Mã']);
        if (c < 0) throw new Error('File học viên cần cột "Mã NV"');
        const n = guessColumn(t.headers, ['Họ tên', 'Tên', 'Name']);
        const d = guessColumn(t.headers, ['Phòng', 'Phòng ban', 'Department']);
        const e = guessColumn(t.headers, ['Email', 'Mail']);
        const rows = t.rows.map((r) => ({ code: String(r[c] ?? '').trim(), name: n >= 0 ? r[n] : null, department: d >= 0 ? r[d] : null, email: e >= 0 ? r[e] : null })).filter((r) => r.code);
        setParticipants(rows);
        mark(`${file.name} · ${rows.length} học viên`);
      } else {
        const name = String(t.rows[0]?.[0] ?? '').trim();
        if (!name) throw new Error('Không đọc được tên ở dòng đầu tiên');
        setForm((fm) => ({ ...fm, [step === 1 ? 'vendor' : 'trainer']: name }));
        mark(`${file.name} · ${name}`);
      }
    } catch (e) { toast(e.message, 'err'); }
  };

  const finish = async () => {
    setBusy(true);
    try {
      const p = await api.post('/training', { ...form, year, participants });
      reset();
      onDone(p);
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const w = WIZ[step];
  return (
    <Modal open={open} onClose={close} wide label="Thêm chương trình đào tạo">
      <div className="row between"><h2>{form.course}</h2><button className="x" onClick={close} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
      <Stepper steps={WIZ.map((x) => x.label)} current={step} />
      <AnimatePresence mode="wait">
        <motion.div key={step} className="col" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25, ease: EASE }}>
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>{w.hint}</div>
          {step === 1 && <label className="field"><div className="fl">Tên vendor</div><input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></label>}
          {step === 2 && <label className="field"><div className="fl">Tên giảng viên</div><input value={form.trainer} onChange={(e) => setForm({ ...form, trainer: e.target.value })} /></label>}
          <FileDrop onFile={onFile} style={{ height: 90 }}>{w.drop}</FileDrop>
          <div className="row wrap">
            <button className="bt2" onClick={TEMPLATES[w.tpl]}>⬇ Tải file mẫu</button>
            <span className="fx ok-text">{uploaded[step]}</span>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="row between">
        <button className="bt2" onClick={() => (step === 0 ? close() : setStep(step - 1))}>{step === 0 ? 'Hủy' : <><Icon name="arrowLeft" size={16} inline />Quay lại</>}</button>
        <button className="btn" disabled={busy} onClick={() => (step < 2 ? setStep(step + 1) : finish())}>{step === 2 ? (busy ? 'Đang lưu…' : 'Hoàn tất & lưu vào lịch') : <>Tiếp<Icon name="arrowRight" size={16} className="after" /></>}</button>
      </div>
    </Modal>
  );
}

function ProgramDetail({ program: p, onClose, onChanged }) {
  const [del, setDel] = useState(false);
  const toast = useToast();
  const people = useLoad(() => (p ? api.get(`/training/${p.id}/participants`) : Promise.resolve([])), [p?.id]);

  const addPeople = async (file) => {
    try {
      const t = await readTable(file);
      const c = guessColumn(t.headers, ['Mã NV', 'Mã nhân viên', 'Mã']);
      if (c < 0) throw new Error('File học viên cần cột "Mã NV"');
      const r = await api.post(`/training/${p.id}/participants`, { rows: t.rows.map((x) => ({ code: String(x[c] ?? '').trim() })) });
      toast(`Hiện có ${r.participants} học viên`);
      people.reload();
    } catch (e) { toast(e.message, 'err'); }
  };
  const remove = async () => {
    try { await api.del(`/training/${p.id}`); toast('Đã xóa chương trình'); setDel(false); onChanged(); } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <Modal open={!!p && !del} onClose={onClose} wide label="Chi tiết chương trình">
        {p && (
          <>
            <div className="row between"><h2>{p.course}</h2><button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
            <div className="grid3" style={{ fontSize: 13 }}>
              <div><div className="fl">Thời gian</div>T{p.fromMonth}–T{p.toMonth}/{p.year}</div>
              <div><div className="fl">Hình thức</div>{p.format}</div>
              <div><div className="fl">Chi phí</div>{p.cost || '—'}</div>
              <div><div className="fl">Vendor</div>{p.vendor || '—'}</div>
              <div><div className="fl">Giảng viên</div>{p.trainer || '—'}</div>
              <div><div className="fl">Địa điểm</div>{p.location || '—'}</div>
            </div>
            {p.goal && <div><div className="fl">Mục tiêu</div>{p.goal}</div>}
            <div className="fl">Học viên ({people.data?.length ?? 0})</div>
            <div className="tbl-wrap" style={{ maxHeight: 180 }}>
              <table><tbody>
                {(people.data ?? []).map((x) => <tr key={x.employee_code}><td className="muted">{x.employee_code}</td><td>{x.full_name}</td><td>{x.department}</td><td className="muted">{x.email}</td></tr>)}
              </tbody></table>
            </div>
            <FileDrop onFile={addPeople} style={{ height: 60 }}>Thêm học viên từ file .xlsx</FileDrop>
            <div className="row between"><button className="bt2" onClick={() => setDel(true)}>Xóa chương trình</button><button className="btn" onClick={onClose}>Đóng</button></div>
          </>
        )}
      </Modal>
      <Dialog open={del} icon="trash" title="Xóa chương trình?" onClose={() => setDel(false)} onConfirm={remove} confirmLabel="Xóa">
        “{p?.course}” và danh sách học viên sẽ bị xóa.
      </Dialog>
    </>
  );
}
