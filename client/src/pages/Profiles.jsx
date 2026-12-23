import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { million, vnDate } from '../lib/format.js';
import MoneyInput from '../components/MoneyInput.jsx';
import { SortTh, Pager, useSortPage } from '../components/DataTable.jsx';
import { Loading, Modal, PageHead, useLoad, useToast } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

export default function Profiles() {
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const { data, loading, error, reload } = useLoad(() => api.get('/employees' + qs({ q, department: dept })), [q, dept]);
  const table = useSortPage(data, {
    code: (e) => e.code, name: (e) => e.fullName, dept: (e) => e.department, position: (e) => e.position, grade: (e) => e.grade,
    join: (e) => e.joinDate, lcb: (e) => e.lcb, status: (e) => (e.status === 'active' ? 0 : 1),
  }, { pageSize: 25 });
  const depts = useLoad(() => api.get('/auth/departments'), []);

  return (
    <>
      <PageHead title="Hồ sơ nhân sự" sub="Thông tin · Hợp đồng · Tài liệu">
        <button className="btn tc" onClick={() => setAdding(true)}><Icon name="plus" size={16} inline />Thêm nhân viên</button>
      </PageHead>
      <div className="row wrap">
        <input style={{ maxWidth: 320 }} aria-label="Tìm nhân viên" placeholder="Tìm theo tên, mã NV, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select style={{ width: 180 }} aria-label="Phòng ban" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">Mọi phòng ban</option>
          {(depts.data ?? []).map((d) => <option key={d}>{d}</option>)}
        </select>
        <span className="muted">{data?.length ?? 0} nhân viên</span>
      </div>
      <div className="card" style={{ padding: '8px 16px' }}>
        {loading && !data ? <Loading h={320} /> : !data ? <ErrorState error={error} onRetry={reload} /> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><SortTh id="code" table={table}>Mã NV</SortTh><SortTh id="name" table={table}>Họ tên</SortTh><SortTh id="dept" table={table}>Phòng</SortTh><SortTh id="position" table={table}>Chức danh</SortTh><SortTh id="grade" table={table}>Cấp bậc</SortTh><SortTh id="join" table={table}>Ngày vào làm</SortTh><SortTh id="lcb" table={table} className="r">LCB</SortTh><SortTh id="status" table={table}>Trạng thái</SortTh></tr></thead>
              <tbody>
                {table.view.map((e) => (
                  <tr key={e.id} className="click" onClick={() => navigate(`/ho-so/${e.id}`)}
                    tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && navigate(`/ho-so/${e.id}`)}>
                    <td className="muted">{e.code}</td><td><b>{e.fullName}</b></td><td>{e.department}</td><td>{e.position ?? '—'}</td>
                    <td>{e.grade ?? '—'}</td><td>{vnDate(e.joinDate)}</td><td className="r">{million(e.lcb)}</td>
                    <td>{e.status === 'active' ? <span className="tg g">Đang làm</span> : <span className="tg n">Đã nghỉ</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager table={table} />
            {data?.length === 0 && <EmptyState>Không tìm thấy nhân viên.</EmptyState>}
          </div>
        )}
      </div>
      <EmployeeForm open={adding} onClose={() => setAdding(false)} onSaved={(e) => navigate(`/ho-so/${e.id}`)} departments={depts.data ?? []} />
    </>
  );
}

export function EmployeeForm({ open, onClose, onSaved, employee, departments = [] }) {
  const blank = { code: '', fullName: '', department: '', position: '', dob: '', idNumber: '', joinDate: '', email: '', phone: '', bankAccount: '', status: 'active',
    leaveDate: '', region: 'MNA', grade: '', level: 'Staff', lcb: '', hscv: '', meal: '', fuel: '', travel: '', phoneAllowance: '', housing: '',
    otherAllowance: '', insuranceSalary: '', insuranceStatus: 'Y', taxMethod: 'progressive', dependents: 0, unionMember: false };
  const [f, setF] = useState(employee ? { ...blank, ...employee } : blank);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const money = ['lcb', 'hscv', 'meal', 'fuel', 'travel', 'phoneAllowance', 'housing', 'otherAllowance', 'insuranceSalary', 'dependents'];
      const body = { ...f };
      for (const k of money) body[k] = Number(String(f[k] ?? '').replace(/\D/g, '')) || 0;
      for (const k of ['contracts', 'documents', 'payslips', 'trainings']) delete body[k];
      const x = employee ? await api.patch(`/employees/${employee.id}`, body) : await api.post('/employees', body);
      toast(employee ? 'Đã cập nhật hồ sơ' : 'Đã thêm nhân viên');
      onSaved(x);
      onClose();
    } catch (e2) { toast(e2.message, 'err'); } finally { setBusy(false); }
  };

  const field = (k, label, props = {}) => (
    <label className="field fx"><div className="fl">{label}</div><input value={f[k] ?? ''} onChange={set(k)} {...props} /></label>
  );
  const moneyField = (k, label, props = {}) => (
    <label className="field fx"><div className="fl">{label}</div><MoneyInput value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} {...props} /></label>
  );

  return (
    <Modal open={open} onClose={onClose} wide label="Hồ sơ nhân viên">
      <form className="col" onSubmit={save}>
        <div className="row between"><h2>{employee ? 'Chỉnh sửa hồ sơ' : 'Thêm nhân viên'}</h2><button type="button" className="x" onClick={onClose} aria-label="Đóng"><Icon name="close" size={16} /></button></div>
        <div className="row">{field('code', 'Mã NV *', { required: true, placeholder: 'NV-0049' })}{field('fullName', 'Họ tên *', { required: true })}</div>
        <div className="row">
          <label className="field fx"><div className="fl">Phòng ban *</div>
            <input list="dept-list" value={f.department} onChange={set('department')} required />
            <datalist id="dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
          </label>
          {field('position', 'Chức danh')}
        </div>
        <div className="row">{field('dob', 'Ngày sinh', { type: 'date' })}{field('joinDate', 'Ngày vào làm', { type: 'date' })}{field('idNumber', 'CCCD')}</div>
        <div className="row">{field('email', 'Email', { type: 'email' })}{field('phone', 'Điện thoại')}</div>
        <div className="row">{field('bankAccount', 'Tài khoản ngân hàng')}
          <label className="field fx"><div className="fl">Trạng thái</div>
            <select value={f.status} onChange={set('status')}><option value="active">Đang làm</option><option value="left">Đã nghỉ</option></select>
          </label>
          {field('leaveDate', 'Ngày nghỉ việc', { type: 'date' })}
        </div>
        <h3 style={{ marginTop: 6 }}>Lương &amp; phụ cấp cố định / tháng (VND)</h3>
        <div className="row">
          <label className="field fx"><div className="fl">Miền</div><select value={f.region} onChange={set('region')}><option value="MNA">MNA (Nam)</option><option value="MBA">MBA (Bắc)</option></select></label>
          {field('grade', 'Cấp bậc')}
          <label className="field fx"><div className="fl">Vị trí công việc</div>
            <input list="level-list" value={f.level ?? ''} onChange={set('level')} />
            <datalist id="level-list">{['Staff', 'PG/PB', 'Sup', 'TL', 'ASM', 'Mgr', 'Exec', 'Intern', 'CTV'].map((x) => <option key={x} value={x} />)}</datalist>
          </label>
        </div>
        <div className="row">{moneyField('lcb', 'LCB')}{moneyField('hscv', 'HSCV')}{moneyField('insuranceSalary', 'Lương đóng BH', { placeholder: '= LCB' })}</div>
        <div className="row">{moneyField('meal', 'Cơm')}{moneyField('fuel', 'Xăng xe')}{moneyField('travel', 'Đi lại / Gửi xe')}</div>
        <div className="row">{moneyField('phoneAllowance', 'Điện thoại')}{moneyField('housing', 'Nhà ở')}{moneyField('otherAllowance', 'PC khác')}</div>
        <div className="row">
          <label className="field fx"><div className="fl">BHXH</div>
            <select value={f.insuranceStatus} onChange={set('insuranceStatus')}>
              <option value="Y">Y · Có đóng</option><option value="N">N · Không đóng</option><option value="TS">TS · Thai sản</option><option value="KL">KL · Nghỉ không lương</option>
            </select>
          </label>
          <label className="field fx"><div className="fl">Mức thuế suất</div>
            <select value={f.taxMethod} onChange={set('taxMethod')}><option value="progressive">Lũy tiến</option><option value="flat10">Cố định 10%</option></select>
          </label>
          {field('dependents', 'Số người phụ thuộc', { type: 'number', min: 0 })}
          <label className="field row" style={{ gap: 6, alignItems: 'center', paddingTop: 18 }}>
            <input type="checkbox" checked={!!f.unionMember} onChange={(e) => setF({ ...f, unionMember: e.target.checked })} />Đoàn viên
          </label>
        </div>
        <div className="row end"><button type="button" className="bt2" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}
