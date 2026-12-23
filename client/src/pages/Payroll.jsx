import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, qs } from '../lib/api.js';
import { million, periodRange, shiftPeriod, vnd, num } from '../lib/format.js';
import { readPayrollFile, downloadPayrollTemplate, exportPayroll } from '../lib/payrollSheet.js';
import MoneyInput from '../components/MoneyInput.jsx';
import { SortTh, useSortPage } from '../components/DataTable.jsx';
import { Dialog, EASE, Loading, Modal, PageHead, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const ALLOWANCE_LABELS = [['meal', 'Cơm'], ['fuel', 'Xăng xe'], ['travel', 'Đi lại / Gửi xe'], ['phone', 'Điện thoại'], ['housing', 'Nhà ở'], ['otherAllowance', 'PC khác']];
const BONUS_LABELS = [['bonusSales', 'Doanh số'], ['bonusExpansion', 'Mở rộng'], ['bonusSupport', 'Hỗ trợ'], ['bonusExcellent', 'NV Xuất sắc'],
  ['bonusPerformance', 'Thưởng Performance'], ['bonusOther', 'Thưởng khác'], ['bonus13th', 'Thưởng tháng 13']];

export default function Payroll() {
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [period, setPeriod] = useState(current);
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState(null);
  const [ask, setAsk] = useState(false);
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState(null);
  const [editing, setEditing] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [preview, setPreview] = useState(null);
  const fileInput = useRef(null);
  const toast = useToast();

  const { data, loading, error, reload, setData } = useLoad(() => api.get('/payroll' + qs({ period, department: dept })), [period, dept]);
  const depts = useLoad(() => api.get('/auth/departments'), []);
  const all = data?.rows ?? [];
  const rows = q ? all.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(q.toLowerCase())) : all;
  const table = useSortPage(rows, {
    code: (e) => e.code, name: (e) => e.name, dept: (e) => e.department, days: (e) => e.slip.paidDays, income: (e) => e.slip.incomeByDays,
    allowance: (e) => e.slip.totalAllowance, bonus: (e) => e.slip.totalBonus + e.slip.totalOvertime, bh: (e) => e.slip.employeeInsurance,
    tax: (e) => e.slip.tax, net: (e) => e.slip.takeHome,
  });
  const sel = all.find((r) => r.employeeId === selId) ?? rows[0];

  const chosen = all.filter((r) => picked.has(r.employeeId));
  // Người được chọn ở phòng khác vẫn được giữ khi đổi bộ lọc.
  const count = picked.size;
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.employeeId));
  const toggle = (ids, on) => setPicked((cur) => {
    const next = new Set(cur);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
  const showSlip = async (row) => {
    try { setPreview({ name: row.name, ...(await api.get(`/payroll/slip/${row.employeeId}` + qs({ period }))) }); }
    catch (e) { toast(e.message, 'err'); }
  };

  const importFile = async (file) => {
    try {
      const r = await readPayrollFile(file, period);
      if (!r.rows.length) {
        throw new Error(r.months.length
          ? `File không có dòng nào của kỳ ${period.replace('-', '.')}. Các tháng trong file: ${r.months.slice(-6).join(', ')}${r.months.length > 6 ? '…' : ''}. Hãy chọn đúng kỳ rồi import lại.`
          : 'File không có dòng dữ liệu nào');
      }
      const res = await api.post('/payroll/import', { period, rows: r.rows });
      setImported({ name: file.name, ...res, columns: r.columns });
      reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post('/payroll/send', { period, employeeIds: [...picked] });
      setAsk(false); setSent(r); setPicked(new Set()); reload();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const total = (f) => rows.reduce((s, r) => s + f(r.slip), 0);
  const periods = Array.from({ length: 12 }, (_, i) => shiftPeriod(current, 1 - i));

  return (
    <>
      <PageHead title="Bảng lương" sub={`Tháng ${Number(period.slice(5))} · Công chuẩn ${data?.standardDays ?? '—'} · Review · Gửi phiếu`}>
        <select style={{ width: 170 }} aria-label="Kỳ lương" value={period} onChange={(e) => { setPeriod(e.target.value); setImported(null); setPicked(new Set()); }}>
          {periods.map((p) => <option key={p} value={p}>{periodRange(p)}</option>)}
        </select>
        <button className="bt2" onClick={() => fileInput.current?.click()}>⬆ Import file lương & phụ cấp</button>
        <button className="bt2" onClick={() => downloadPayrollTemplate(period, all)} disabled={!all.length}>⬇ File mẫu</button>
        <button className="bt2" onClick={() => exportPayroll(period, rows)} disabled={!rows.length}>⬇ Xuất bảng lương</button>
        <input ref={fileInput} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; }} />
      </PageHead>

      <AnimatePresence>
        {imported && (
          <motion.div className="note row between wrap" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span><Icon name="file" size={16} inline /><b>{imported.name}</b> · {imported.fixedRows} NV cập nhật lương cố định · {imported.monthlyRows} NV có khoản biến động tháng
              {imported.unknownCount ? <> · <Icon name="alert" size={14} inline />{imported.unknownCount} mã NV không có trong hồ sơ ({imported.unknown.slice(0, 5).join(', ')}{imported.unknownCount > 5 ? '…' : ''})</> : ''}
              <br /><span className="muted">Cột nhận diện: {imported.columns.join(', ') || '—'}</span></span>
            <button className="x" onClick={() => setImported(null)} aria-label="Đóng"><Icon name="close" size={16} /></button>
          </motion.div>
        )}
      </AnimatePresence>
      {data && !data.attendanceLocked && <div className="note"><Icon name="alert" size={16} inline />Kỳ công tháng {Number(period.slice(5))} chưa khóa: số công có thể còn thay đổi. Nhân viên chưa có dữ liệu chấm công được tính đủ công chuẩn.</div>}

      <div className="row wrap" style={{ gap: 8 }}>
        <span className="lb">Phòng ban</span>
        {['', ...(depts.data ?? [])].map((d) => (
          <button key={d || 'all'} className={`chip ${dept === d ? 'on' : ''}`} onClick={() => { setDept(d); setSelId(null); }}>{d || 'Tất cả'}</button>
        ))}
        <input style={{ width: 220, marginLeft: 'auto' }} aria-label="Tìm nhân viên" placeholder="Tìm mã NV, họ tên…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid4">
        <Kpi label="Tổng thu nhập" value={total((s) => s.grossIncome)} />
        <Kpi label="BH + thuế NLĐ" value={total((s) => s.totalDeduction)} />
        <Kpi label="Tổng thực lãnh" value={total((s) => s.takeHome)} />
        <Kpi label="Tổng chi phí công ty" value={total((s) => s.companyCost)} warn />
      </div>

      <div className="row start stack-md" style={{ gap: 18 }}>
        <div className="card fx" style={{ padding: '8px 14px' }}>
          {loading && !data ? <Loading h={360} /> : !data ? <ErrorState error={error} onRetry={reload} /> : (
            <div className="tbl-wrap" style={{ maxHeight: 'calc(100vh - 380px)', minHeight: 260 }}>
              <table>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--card)', zIndex: 1 }}>
                  <tr><th><input type="checkbox" style={{ width: 'auto' }} aria-label="Chọn tất cả đang hiện" checked={allPicked}
                    onChange={(e) => toggle(rows.map((r) => r.employeeId), e.target.checked)} /></th><SortTh id="code" table={table}>Mã NV</SortTh><SortTh id="name" table={table}>Họ tên</SortTh><SortTh id="dept" table={table}>Phòng</SortTh><SortTh id="days" table={table} className="r">Công</SortTh><SortTh id="income" table={table} className="r">TN theo công</SortTh><SortTh id="allowance" table={table} className="r">Phụ cấp</SortTh>
                    <SortTh id="bonus" table={table} className="r">Thưởng + OT</SortTh><SortTh id="bh" table={table} className="r">BH NLĐ</SortTh><SortTh id="tax" table={table} className="r">Thuế</SortTh><SortTh id="net" table={table} className="r">Thực lãnh</SortTh><th>Phiếu</th></tr>
                </thead>
                <tbody>
                  {table.view.map((e) => (
                    <tr key={e.employeeId} className={`click ${sel?.employeeId === e.employeeId ? 'sel' : ''}`} onClick={() => setSelId(e.employeeId)}
                      tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && ev.target === ev.currentTarget && setSelId(e.employeeId)}>
                      <td onClick={(ev) => ev.stopPropagation()}><input type="checkbox" style={{ width: 'auto' }} aria-label={`Chọn ${e.name}`}
                        checked={picked.has(e.employeeId)} onChange={(ev) => toggle([e.employeeId], ev.target.checked)} /></td>
                      <td className="muted">{e.code}</td><td>{e.name}</td><td>{e.department}</td>
                      <td className="r">{num(e.slip.paidDays)}{e.slip.hasAttendance ? '' : '*'}</td>
                      <td className="r">{million(e.slip.incomeByDays)}</td><td className="r">{million(e.slip.totalAllowance)}</td>
                      <td className="r">{million(e.slip.totalBonus + e.slip.totalOvertime)}</td>
                      <td className="r">{million(e.slip.employeeInsurance)}</td><td className="r">{million(e.slip.tax)}</td>
                      <td className="r"><b>{million(e.slip.takeHome)}</b></td>
                      <td>{e.sentAt ? <span className="tg g">Đã gửi</span> : <span className="tg n">Chưa</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && <EmptyState>Không có nhân viên.</EmptyState>}
            </div>
          )}
          <div className="muted" style={{ padding: '8px 4px' }}>* chưa có dữ liệu chấm công, tạm tính đủ công chuẩn · {rows.length} nhân viên · giảm trừ bản thân {million(data?.rules.personalDeduction)}, người phụ thuộc {million(data?.rules.dependentDeduction)}</div>
        </div>

        <div className="col" style={{ width: 340, flex: 'none' }}>
          <AnimatePresence mode="wait">
            {sel && (
              <motion.div key={sel.employeeId} initial={{ opacity: 0, rotateY: -10, x: 10 }} animate={{ opacity: 1, rotateY: 0, x: 0 }}
                exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.3, ease: EASE }} style={{ transformPerspective: 800 }}>
                <Payslip row={sel} onEdit={() => setEditing(sel)} onPreview={() => showSlip(sel)} />
              </motion.div>
            )}
          </AnimatePresence>
          <button className="btn" style={{ padding: 13 }} onClick={() => setAsk(true)} disabled={!count}>{count ? <><Icon name="mail" size={16} inline />Gửi phiếu lương ({count})</> : 'Tích chọn nhân viên để gửi'}</button>
          {count > 0 && <button className="bt2 sm" onClick={() => setPicked(new Set())}>Bỏ chọn tất cả</button>}
        </div>
      </div>

      <InputsEditor row={editing} period={period} onClose={() => setEditing(null)}
        onSaved={(row) => { setData({ ...data, rows: data.rows.map((r) => (r.employeeId === row.employeeId ? row : r)) }); setEditing(null); toast('Đã cập nhật khoản tháng này'); }} />
      <Dialog open={ask} title="Gửi phiếu lương?" onClose={() => setAsk(false)} onConfirm={send} busy={busy} confirmLabel="Xác nhận gửi">
        Gửi phiếu lương tháng {Number(period.slice(5))} tới {count} nhân viên qua email: {chosen.slice(0, 8).map((r) => r.name).join(', ')}
        {count > Math.min(chosen.length, 8) ? ` và ${count - Math.min(chosen.length, 8)} người khác` : ''}.
        {chosen.some((r) => r.sentAt) && ' Những người đã nhận phiếu sẽ nhận bản cập nhật.'}
      </Dialog>
      <Dialog open={!!sent} title="Đã gửi" onClose={() => setSent(null)}>
        Phiếu lương đã được xếp hàng gửi tới {sent?.sent} nhân viên.{sent?.noEmail ? ` ${sent.noEmail} nhân viên chưa có email trong hồ sơ.` : ''} Trạng thái gửi xem ở Tài khoản → Nhật ký email.
      </Dialog>
      <Modal open={!!preview} onClose={() => setPreview(null)} wide label="Xem phiếu lương">
        {preview && <SlipPreview preview={preview} onClose={() => setPreview(null)} />}
      </Modal>
    </>
  );
}

function SlipPreview({ preview, onClose }) {
  const frame = useRef(null);
  return (
    <>
      <div className="row between">
        <h2>Phiếu lương · {preview.name}</h2>
        <div className="row" style={{ gap: 8 }}>
          <button className="bt2 sm" onClick={() => frame.current?.contentWindow.print()}>In / Lưu PDF</button>
          <button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button>
        </div>
      </div>
      <iframe ref={frame} title="Phiếu lương" sandbox="allow-same-origin allow-modals" srcDoc={preview.html}
        style={{ width: '100%', height: '70vh', border: 0 }} />
    </>
  );
}

function Kpi({ label, value, warn }) {
  return <div className="card"><div className="lb">{label}</div><div className="num" style={{ fontSize: 24, color: warn ? 'var(--terra-ink)' : undefined }}>{million(value)}</div></div>;
}

function Line({ label, value, neg, strong, muted }) {
  if (!value && !strong) return null;
  return (
    <div className="row between" style={{ fontSize: 13, color: muted ? 'var(--muted-2)' : undefined, fontWeight: strong ? 700 : undefined }}>
      <span>{label}</span><span>{neg && value ? '− ' : ''}{vnd(value)}</span>
    </div>
  );
}

function Payslip({ row, onEdit, onPreview }) {
  const s = row.slip;
  return (
    <div className="card col" style={{ gap: 6 }}>
      <div className="row between"><div className="lb">Phiếu lương · {row.code}</div><div className="row" style={{ gap: 6 }}><button className="bt2 sm" onClick={onPreview}>Xem phiếu</button><button className="bt2 sm" onClick={onEdit}>Sửa khoản tháng</button></div></div>
      <b>{row.name}</b>
      <div className="muted">{row.department} · {row.level ?? '—'} · {row.grade ?? '—'} · {row.region} · Công {num(s.paidDays)}/{s.standardDays}</div>
      <hr className="sep" />
      <Line label="Lương cơ bản theo công" value={s.lcbByDays} strong />
      <Line label="Hiệu suất công việc theo công" value={s.hscvByDays} />
      {ALLOWANCE_LABELS.map(([k, l]) => <Line key={k} label={`PC ${l.toLowerCase()}`} value={s.allowances[k]} />)}
      {BONUS_LABELS.map(([k, l]) => <Line key={k} label={l} value={s.bonuses[k]} />)}
      <Line label={`OT chịu thuế (${num(s.otHours)} giờ)`} value={s.otTaxable} />
      <Line label="OT không chịu thuế" value={s.otNonTax} />
      <Line label="Khoán" value={s.lumpTaxable} />
      <Line label="Trợ cấp / TN không thuế" value={s.severanceNonTax} />
      <Line label="Chi hộ" value={s.paidOnBehalf} />
      <Line label="Điều chỉnh trước thuế" value={s.pretaxAdjust} />
      <Line label="Tổng thu nhập" value={s.grossIncome} strong />
      <hr className="sep" />
      <Line label="BHXH 8%" value={s.employee.bhxh} neg />
      <Line label="BHYT 1,5%" value={s.employee.bhyt} neg />
      <Line label="BHTN 1%" value={s.employee.bhtn} neg />
      <Line label="Điều chỉnh BHXH" value={s.employee.adjust} neg />
      <Line label="Đoàn phí" value={s.unionFee} neg />
      {!s.insured && <div className="muted">Không đóng BH ({row.insuranceStatus === 'Y' ? 'nghỉ không lương ≥ 14 ngày' : `trạng thái ${row.insuranceStatus}`})</div>}
      <Line label={s.taxMethod === 'flat10' ? 'Thuế TNCN (khấu trừ 10%)' : `Thuế TNCN (lũy tiến, ${row.dependents} NPT)`} value={s.tax} neg strong />
      <Line label="Thu nhập tính thuế" value={s.assessable} muted />
      <Line label={`Cộng khác${s.otherAddNote ? ` (${s.otherAddNote})` : ''}`} value={s.otherAdd} />
      <Line label="Trừ khác" value={s.otherDeduct} neg />
      <div className="row" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}><span className="fx">Thực lãnh</span><span className="num">{million(s.takeHome)}</span></div>
      <div className="muted">Công ty đóng BH + KPCĐ {vnd(s.companyInsurance)} · Tổng chi phí {vnd(s.companyCost)}</div>
    </div>
  );
}

const INPUT_FIELDS = [
  ['workDaysOverride', 'Công tính lương (để trống = theo chấm công)'],
  ...BONUS_LABELS,
  ['otTaxableHours', 'Số giờ OT (để trống = theo chấm công)'], ['otNonTaxHours', 'Số giờ OT không thuế'], ['lumpTaxable', 'Khoán (chịu thuế)'],
  ['severanceNonTax', 'Trợ cấp thôi việc / TN không thuế'], ['paidOnBehalf', 'Chi hộ'], ['pretaxAdjust', 'Điều chỉnh TN trước thuế'],
  ['insuranceAdjustEmployee', 'Điều chỉnh BHXH NLĐ'], ['insuranceAdjustCompany', 'Điều chỉnh BHXH công ty'],
  ['otherAdd', 'Các khoản cộng khác (sau thuế)'], ['otherAddNote', 'Diễn giải'], ['otherDeduct', 'Các khoản trừ khác (sau thuế)'],
];

// Ô số giờ/ngày có phần thập phân và ô ghi chú giữ nguyên; còn lại là số tiền (VND), có thể âm (điều chỉnh).
const PLAIN_FIELDS = new Set(['workDaysOverride', 'otTaxableHours', 'otNonTaxHours', 'otherAddNote']);

function InputsEditor({ row, period, onClose, onSaved }) {
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [lastId, setLastId] = useState(null);
  if (row && row.employeeId !== lastId) { setLastId(row.employeeId); setF({ ...row.inputs }); }

  const save = async () => {
    setBusy(true);
    try { onSaved(await api.put(`/payroll/inputs/${row.employeeId}`, { period, data: f })); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!row} onClose={onClose} wide label="Khoản biến động tháng">
      {row && (
        <>
          <div className="row between"><h2>{row.name} · tháng {Number(period.slice(5))}</h2><button className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
          <div className="muted">Lương cố định và phụ cấp cố định sửa trong Hồ sơ nhân viên. Ở đây là các khoản chỉ áp dụng cho tháng này (VND).</div>
          <div className="grid3" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            {INPUT_FIELDS.map(([k, l]) => (
              <label key={k} className="field"><div className="fl">{l}</div>
                {PLAIN_FIELDS.has(k)
                  ? <input value={f[k] ?? ''} inputMode={k === 'otherAddNote' ? 'text' : 'decimal'}
                      onChange={(e) => setF({ ...f, [k]: e.target.value === '' ? undefined : e.target.value })} />
                  : <MoneyInput allowNegative value={f[k]} onChange={(v) => setF({ ...f, [k]: v === '' ? undefined : v })} />}
              </label>
            ))}
          </div>
          <div className="row end"><button className="bt2" onClick={onClose}>Hủy</button><button className="btn" onClick={save} disabled={busy}>Lưu & tính lại</button></div>
        </>
      )}
    </Modal>
  );
}
