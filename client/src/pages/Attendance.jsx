import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, qs } from '../lib/api.js';
import { periodRange, shiftPeriod, num } from '../lib/format.js';
import { readTable, guessColumn, toIsoDate, toMinutes, TEMPLATES } from '../lib/sheet.js';
import { CODE_LEGEND, downloadMonthlyTemplate, readMonthlyFiles } from '../lib/attendanceSheet.js';
import { Dialog, EASE, FileDrop, Loading, PageHead, Stepper, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const FIELDS = [
  { key: 'code', label: 'Mã NV', hints: ['Mã NV', 'Mã nhân viên', 'Employee ID', 'AC-No', 'Mã N.Viên', 'ID', 'Mã'], required: true },
  { key: 'date', label: 'Ngày', hints: ['Ngày', 'Date', 'Ngày công'], required: true },
  { key: 'in', label: 'Giờ vào', hints: ['Giờ vào', 'Check-in', 'Clock In', 'Vào', 'In', 'Time', 'Giờ'], required: true },
  { key: 'out', label: 'Giờ ra', hints: ['Giờ ra', 'Check-out', 'Clock Out', 'Ra', 'Out', 'Time', 'Giờ'], required: true },
  { key: 'leave', label: 'Nghỉ phép (P)', hints: ['Nghỉ phép', 'Leave', 'Phép'], required: false },
];
const FORMATS = ['Mẫu Excel chuẩn', 'ZKTeco', 'Ronald Jack', 'Khác (tự ghép cột)'];
const slide = {
  initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 },
  transition: { duration: 0.3, ease: EASE },
};

export default function Attendance() {
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [period, setPeriod] = useState(current);
  const [dept, setDept] = useState('');
  const { data, loading, reload } = useLoad(() => api.get('/attendance' + qs({ period, department: dept })), [period, dept]);
  const depts = useLoad(() => api.get('/auth/departments'), []);
  const toast = useToast();
  const [confirmLock, setConfirmLock] = useState(false);
  const [mode, setMode] = useState('monthly');

  const toggleLock = async () => {
    try {
      await api.post('/attendance/lock', { period, locked: !data.locked });
      toast(data.locked ? 'Đã mở khóa kỳ công' : 'Đã khóa kỳ công');
      setConfirmLock(false);
      reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  const periods = Array.from({ length: 6 }, (_, i) => shiftPeriod(current, -i));

  return (
    <>
      <PageHead title="Chấm công" sub="Import · Kiểm tra · Khóa kỳ">
        <span className="lb">Kỳ</span>
        <select style={{ width: 170 }} aria-label="Kỳ công" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {periods.map((p) => <option key={p} value={p}>{periodRange(p)}</option>)}
        </select>
      </PageHead>

      <div className="row wrap" style={{ gap: 8 }}>
        <span className="lb">Loại file</span>
        <button className={`chip ${mode === 'monthly' ? 'on' : ''}`} onClick={() => setMode('monthly')}>File mẫu theo tháng (1–31)</button>
        <button className={`chip ${mode === 'machine' ? 'on' : ''}`} onClick={() => setMode('machine')}>File xuất từ máy chấm công</button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mode} {...slide}>
          {mode === 'monthly'
            ? <MonthlyImport period={period} onSaved={(p) => { if (p.includes(period)) reload(); }} />
            : <ImportWizard period={period} locked={!!data?.locked} onSaved={reload} />}
        </motion.div>
      </AnimatePresence>

      <div className="card col">
        <div className="row between wrap">
          <div>
            <h2>Tổng hợp công tháng {Number(period.slice(5))}</h2>
            {data && <div className="muted">{data.records ? `${num(data.records, 0)} bản ghi đã đọc · ` : ''}{data.rows.length} nhân viên</div>}
          </div>
          <div className="row">
            <select style={{ width: 170 }} aria-label="Phòng ban" value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">Mọi phòng ban</option>
              {(depts.data ?? []).map((d) => <option key={d}>{d}</option>)}
            </select>
            <button className={`btn ${data?.locked ? '' : 'tc'}`} onClick={() => setConfirmLock(true)} disabled={!data}>
              {data?.locked ? <><Icon name="lock" size={16} inline />Đã khóa kỳ</> : 'Khóa kỳ công'}
            </button>
          </div>
        </div>
        {loading && !data ? <Loading h={240} /> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>Mã NV</th><th>Nhân viên</th><th>Phòng</th><th className="r">Đi làm</th><th className="r">Phép</th><th className="r">Lễ</th><th className="r">Không lương</th><th className="r">Công tính lương</th><th className="r">OT (giờ)</th><th>Ngoại lệ</th></tr></thead>
              <tbody>
                {data?.rows.map((a) => (
                  <tr key={a.employeeId}>
                    <td className="muted">{a.code}</td><td>{a.name}</td><td>{a.department}</td>
                    <td className="r">{num(a.workDays)}</td><td className="r">{num(a.leaveDays)}</td><td className="r">{num(a.holidayDays)}</td>
                    <td className="r">{num(a.unpaidDays)}</td><td className="r"><b>{num(a.paidDays)}</b></td><td className="r">{num(a.otHours)}</td>
                    <td>{a.exceptions ? <span className="tg">{a.exceptions} lỗi</span> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data?.rows.length === 0 && <EmptyState>Chưa có dữ liệu chấm công cho kỳ này. Import file từ máy chấm công ở trên.</EmptyState>}
          </div>
        )}
      </div>

      <Dialog open={confirmLock} icon="lock" title={data?.locked ? 'Mở khóa kỳ công?' : 'Khóa kỳ công?'} onClose={() => setConfirmLock(false)} onConfirm={toggleLock}
        confirmLabel={data?.locked ? 'Mở khóa' : 'Khóa kỳ'}>
        {data?.locked
          ? 'Mở khóa cho phép import lại và chỉnh sửa dữ liệu chấm công của kỳ này.'
          : `Sau khi khóa, dữ liệu kỳ ${periodRange(period)} sẽ được dùng để tính lương và không thể import lại.${data?.rows.some((r) => r.exceptions) ? ' Lưu ý: vẫn còn ngoại lệ chưa xử lý.' : ''}`}
      </Dialog>
    </>
  );
}

function ImportWizard({ period, locked, onSaved }) {
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState(FORMATS[0]);
  const [sheet, setSheet] = useState(null);       // { name, headers, rows }
  const [map, setMap] = useState({});
  const [check, setCheck] = useState(null);       // dry-run result
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();

  const onFile = async (file) => {
    setErr('');
    try {
      const t = await readTable(file);
      const m = {};
      for (const f of FIELDS) m[f.key] = guessColumn(t.headers, f.hints);
      // "Time" style exports have one punch column: use it for both in and out.
      if (m.in < 0 && m.out >= 0) m.in = m.out;
      if (m.out < 0 && m.in >= 0) m.out = m.in;
      setSheet({ name: file.name, ...t });
      setMap(m);
      setStep(1);
    } catch (e) { setErr(e.message); }
  };

  const payloadRows = useMemo(() => {
    if (!sheet) return [];
    return sheet.rows.map((r) => {
      const cell = (k) => (map[k] >= 0 ? r[map[k]] : null);
      const leave = String(cell('leave') ?? '').trim();
      return {
        code: String(cell('code') ?? '').trim(),
        date: toIsoDate(cell('date')),
        in: toMinutes(cell('in')),
        out: toMinutes(cell('out')),
        leave: !!leave && /^(p|x|1|có|co|yes|phép|phep)$/i.test(leave),
      };
    });
  }, [sheet, map]);

  const runCheck = async () => {
    if (FIELDS.some((f) => f.required && !(map[f.key] >= 0))) return setErr('Hãy ghép đủ các cột bắt buộc');
    setBusy(true); setErr('');
    try {
      setCheck(await api.post('/attendance/import', { period, rows: payloadRows, dryRun: true }));
      setStep(2);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post('/attendance/import', { period, rows: payloadRows });
      toast(`Đã lưu chấm công cho ${r.employees} nhân viên`);
      setCheck({ ...r });
      onSaved();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const restart = () => { setStep(0); setSheet(null); setCheck(null); setErr(''); };

  return (
    <div className="card col">
      <Stepper steps={['Tải file', 'Ghép cột', 'Kiểm tra']} current={step} />
      {locked && <div className="note"><Icon name="lock" size={16} inline />Kỳ này đã khóa. Mở khóa ở bảng tổng hợp bên dưới nếu cần import lại.</div>}
      <AnimatePresence mode="wait" initial={false}>
        {step === 0 && (
          <motion.div key="s0" className="row stack-md" {...slide}>
            <FileDrop onFile={onFile} style={{ flex: 1, height: 110 }}>
              Kéo thả file .xlsx / .csv từ máy chấm công vào đây<br /><span className="muted">hoặc bấm để chọn file</span>
            </FileDrop>
            <div className="col" style={{ width: 240 }}>
              <select value={format} onChange={(e) => setFormat(e.target.value)}>
                {FORMATS.map((f) => <option key={f}>Mẫu máy: {f}</option>)}
              </select>
              <button className="bt2" onClick={TEMPLATES.attendance}>⬇ File mẫu xuất từ máy (.xlsx)</button>
              <div className="muted">Cột được tự nhận diện theo tên; bạn có thể chỉnh ở bước sau.</div>
            </div>
          </motion.div>
        )}
        {step === 1 && sheet && (
          <motion.div key="s1" className="col" {...slide}>
            <div className="muted">File <b>{sheet.name}</b> · {num(sheet.rows.length, 0)} dòng · {sheet.headers.length} cột</div>
            <div className="grid3" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
              {FIELDS.map((f) => (
                <label key={f.key} className="field">
                  <div className="fl">{f.label}{f.required ? ' *' : ''}</div>
                  <select value={map[f.key] ?? -1} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}>
                    <option value={-1}>— Không dùng —</option>
                    {sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <Preview sheet={sheet} />
            <div className="row end">
              <button className="bt2" onClick={restart}><Icon name="arrowLeft" size={16} inline />Lại</button>
              <button className="btn" onClick={runCheck} disabled={busy || locked}>{busy ? 'Đang kiểm tra…' : <>Kiểm tra<Icon name="arrowRight" size={16} className="after" /></>}</button>
            </div>
          </motion.div>
        )}
        {step === 2 && check && (
          <motion.div key="s2" className="col" {...slide}>
            <div className="row wrap">
              <div className="fx">
                Đã đọc <b>{num(check.records, 0)}</b> bản ghi của <b>{check.employees}</b> nhân viên ·{' '}
                {check.exceptions ? <span className="tg">{check.exceptions} ngoại lệ</span> : <span className="tg g">Không có ngoại lệ</span>}
                {check.exceptions ? ' (thiếu giờ vào/ra) cần xử lý trước khi khóa kỳ' : ''}
              </div>
              {check.saved ? <span className="ok-text"><Icon name="check" size={16} inline />Đã lưu vào kỳ</span> : null}
            </div>
            {(check.unknownCount > 0 || check.outOfPeriod > 0 || check.invalid > 0) && (
              <div className="note">
                {check.unknownCount > 0 && <div><Icon name="alert" size={14} inline />{check.unknownCount} mã NV không có trong hồ sơ: {check.unknownCodes.join(', ')}</div>}
                {check.outOfPeriod > 0 && <div><Icon name="alert" size={14} inline />{check.outOfPeriod} dòng ngoài kỳ {periodRange(period)} đã bỏ qua</div>}
                {check.invalid > 0 && <div><Icon name="alert" size={14} inline />{check.invalid} dòng thiếu mã NV hoặc ngày không hợp lệ</div>}
              </div>
            )}
            <div className="row end">
              <button className="bt2" onClick={restart}>Import lại</button>
              {!check.saved && <button className="btn" onClick={save} disabled={busy || !check.employees}>{busy ? 'Đang lưu…' : 'Lưu vào kỳ công'}</button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {err && <div className="err-text">{err}</div>}
    </div>
  );
}

function Preview({ sheet }) {
  const show = (v) => (v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : String(v ?? ''));
  return (
    <div className="tbl-wrap" style={{ maxHeight: 160, border: '1px solid var(--line-3)', borderRadius: 12 }}>
      <table>
        <thead><tr>{sheet.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{sheet.rows.slice(0, 4).map((r, i) => <tr key={i}>{sheet.headers.map((_, j) => <td key={j}>{show(r[j])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// ── File mẫu theo tháng: nhiều file, mỗi file nhiều sheet, mỗi sheet một tháng ──
function MonthlyImport({ period, onSaved }) {
  const [sheets, setSheets] = useState(null);   // [{ key, file, sheet, period, rows, error, include }]
  const [check, setCheck] = useState(null);     // dry-run result
  const [busy, setBusy] = useState(false);
  const [tplMonths, setTplMonths] = useState(1);
  const toast = useToast();

  const onFiles = async (files) => {
    setCheck(null);
    const list = await readMonthlyFiles(files);
    if (!list.length) return toast('Không tìm thấy sheet nào có cột "Mã NV" và cột ngày 1–31', 'err');
    setSheets(list.map((x) => ({ ...x, include: !x.error })));
  };

  const update = (key, patch) => { setCheck(null); setSheets((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x))); };
  const chosen = (sheets ?? []).filter((x) => x.include && !x.error);
  const dupes = chosen.map((x) => x.period).filter((p, i, a) => p && a.indexOf(p) !== i);
  const payload = () => chosen.map((x) => ({ name: `${x.file} › ${x.sheet}`, period: x.period, rows: x.rows }));

  const run = async (dryRun) => {
    if (chosen.some((x) => !x.period)) return toast('Hãy chọn tháng cho mọi sheet được đánh dấu', 'err');
    if (dupes.length) return toast(`Có nhiều sheet cùng tháng ${dupes[0]}: chỉ giữ một sheet cho mỗi tháng`, 'err');
    setBusy(true);
    try {
      const r = await api.post('/attendance/import-monthly', { sheets: payload(), dryRun });
      setCheck(r);
      if (!dryRun) { toast(`Đã lưu chấm công ${r.sheets.length} tháng`); onSaved(r.sheets.map((x) => x.period)); }
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const template = async () => {
    try {
      const emps = (await api.get('/employees')).filter((e) => e.status === 'active');
      const periods = Array.from({ length: tplMonths }, (_, i) => shiftPeriod(period, i - tplMonths + 1));
      await downloadMonthlyTemplate(periods, emps);
    } catch (e) { toast(e.message, 'err'); }
  };

  const result = (p) => check?.sheets.find((x) => x.period === p);

  return (
    <div className="card col">
      <div className="row stack-md start">
        <FileDrop onFile={onFiles} multiple style={{ flex: 1, height: 110 }}>
          Kéo thả một hoặc nhiều file .xlsx chấm công theo tháng<br />
          <span className="muted">Mỗi sheet là một tháng (VD sheet "T12-2026"), hoặc mỗi file một tháng</span>
        </FileDrop>
        <div className="col" style={{ width: 260 }}>
          <div className="row" style={{ gap: 8 }}>
            <select aria-label="Số tháng trong file mẫu" value={tplMonths} onChange={(e) => setTplMonths(Number(e.target.value))} style={{ width: 120 }}>
              <option value={1}>1 tháng</option><option value={3}>3 tháng</option><option value={6}>6 tháng</option>
            </select>
            <button className="bt2 fx" onClick={template}>⬇ File mẫu</button>
          </div>
          <div className="muted">Mẫu gồm Mã NV, Họ tên, Phòng, cột 1–31 và OT; đã điền sẵn danh sách nhân viên. Chọn nhiều tháng thì mỗi tháng một sheet.</div>
        </div>
      </div>
      <div className="muted" style={{ lineHeight: 1.7 }}>{CODE_LEGEND.map(([c, t]) => <span key={c} style={{ marginRight: 12 }}><b>{c}</b> {t}</span>)}</div>

      {sheets && (
        <>
          <div className="tbl-wrap">
            <table>
              <thead><tr><th /><th>File › Sheet</th><th>Tháng</th><th className="r">Nhân viên</th><th>Kiểm tra</th></tr></thead>
              <tbody>
                {sheets.map((x) => {
                  const r = result(x.period);
                  return (
                    <tr key={x.key} style={{ opacity: x.include ? 1 : 0.5 }}>
                      <td><input type="checkbox" checked={x.include} disabled={!!x.error} onChange={(e) => update(x.key, { include: e.target.checked })} /></td>
                      <td>{x.file}{x.sheet ? <span className="muted"> › {x.sheet}</span> : null}</td>
                      <td>
                        {x.error ? '—' : (
                          <input type="month" value={x.period ?? ''} style={{ width: 150, borderColor: x.period ? undefined : 'var(--danger)' }}
                            onChange={(e) => update(x.key, { period: e.target.value || null })} />
                        )}
                      </td>
                      <td className="r">{x.rows.length}</td>
                      <td>
                        {x.error ? <span className="err-text">{x.error}</span>
                          : !r ? <span className="muted">{x.period ? 'Chưa kiểm tra' : 'Chưa nhận ra tháng, hãy chọn'}</span>
                          : (
                            <span>
                              {num(r.workDays)} công · {r.exceptions ? <span className="tg">{r.exceptions} ô lạ{r.badCodes.length ? `: ${r.badCodes.slice(0, 4).join(', ')}` : ''}</span> : <span className="tg g">Hợp lệ</span>}
                              {r.unknownCount ? <span className="tg" style={{ marginLeft: 6 }}>{r.unknownCount} mã NV lạ</span> : null}
                            </span>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {dupes.length > 0 && <div className="err-text">Có nhiều sheet cùng tháng {dupes.join(', ')}.</div>}
          <div className="row end">
            <button className="bt2" onClick={() => { setSheets(null); setCheck(null); }}>Bỏ</button>
            <button className="bt2" onClick={() => run(true)} disabled={busy || !chosen.length}>Kiểm tra</button>
            <button className="btn" onClick={() => run(false)} disabled={busy || !check || check.saved}>
              {check?.saved ? <><Icon name="check" size={16} inline />Đã lưu</> : `Lưu ${chosen.length} tháng vào chấm công`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
