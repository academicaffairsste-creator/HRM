import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { compactVnd, num, vnDate } from '../lib/format.js';
import { Loading, PageHead, Rise, Stagger, useLoad } from '../components/ui.jsx';
import { BarList, ColumnChart, LineChart } from '../components/charts.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';
import Icon from '../components/Icon.jsx';
import { useSortPage, SortTh } from '../components/DataTable.jsx';

const label = (p) => `T${Number(p.slice(5))}`;
const GREEN = 'var(--sage-mid)', TERRA = 'var(--terra)';

export default function Reports() {
  const { data, loading, error, reload } = useLoad(() => api.get('/reports'), []);
  const exp = useSortPage(data?.expiring, { name: (x) => x.name, dept: (x) => x.department, end: (x) => x.endDate });

  if (loading && !data) return <><Loading h={90} /><Loading h={260} /><Loading h={260} /></>;
  if (!data) return <ErrorState error={error} onRetry={reload} />;
  const { kpi, months, payroll, byDepartment, expiring } = data;
  const net = months[months.length - 1].headcount - months[0].headcount;

  return (
    <>
      <PageHead title="Báo cáo nhân sự" sub="Biến động · Chi phí lương · Phòng ban · Hợp đồng" />

      <Stagger className="grid4">
        <Kpi label="Nhân sự hiện tại" value={kpi.headcount} note={net ? `${net > 0 ? '+' : ''}${net} so với ${label(months[0].period)}` : 'Không đổi so với 6 tháng trước'} />
        <Kpi label="Vào làm 12 tháng" value={kpi.joined12} note="người mới" />
        <Kpi label="Nghỉ việc 12 tháng" value={kpi.left12} note={`Tỷ lệ nghỉ việc ${num(kpi.turnoverPct)}%`} warn={kpi.turnoverPct >= 15} />
        <Kpi label="Thâm niên trung bình" value={`${num(kpi.avgTenureYears)} năm`} note="nhân viên đang làm" />
      </Stagger>

      <div className="grid2">
        <Panel title="Nhân sự 6 tháng gần nhất" sub="Số người đang làm cuối tháng">
          <LineChart points={months.map((m) => ({ label: label(m.period), value: m.headcount }))} color={GREEN} label="Số nhân sự theo tháng" />
        </Panel>
        <Panel title="Vào làm và nghỉ việc" sub="Theo tháng">
          <ColumnChart data={months.map((m) => ({ label: label(m.period), values: [m.joined, m.left] }))}
            series={[{ name: 'Vào làm', color: GREEN }, { name: 'Nghỉ việc', color: TERRA }]} label="Vào làm và nghỉ việc theo tháng" />
        </Panel>
        <Panel title="Chi phí lương" sub="Các kỳ đã có dữ liệu chấm công">
          {payroll.length ? (
            <ColumnChart data={payroll.map((p) => ({ label: label(p.period), values: [p.takeHome, p.companyCost] }))}
              series={[{ name: 'Thực lãnh', color: GREEN }, { name: 'Chi phí công ty', color: TERRA }]} format={compactVnd} label="Chi phí lương theo kỳ" />
          ) : <EmptyState icon="chart" title="Chưa có kỳ lương">Import chấm công để xem chi phí lương.</EmptyState>}
        </Panel>
        <Panel title="Nhân sự theo phòng ban" sub={`${byDepartment.length} phòng · đang làm`}>
          <BarList items={byDepartment.map((d) => ({ label: d.department, value: d.n, note: ` · LCB TB ${compactVnd(d.avgLcb)}` }))} />
        </Panel>
      </div>

      <div className="card">
        <div className="row between" style={{ marginBottom: 8 }}>
          <div><h3>Hợp đồng sắp hết hạn</h3><div className="muted">Trong 60 ngày tới</div></div>
          <span className="tg">{expiring.length} hợp đồng</span>
        </div>
        {expiring.length ? (
          <div className="tbl-wrap">
            <table>
              <thead><tr><SortTh id="name" table={exp}>Nhân viên</SortTh><SortTh id="dept" table={exp}>Phòng</SortTh><th>Loại HĐ</th><SortTh id="end" table={exp}>Hết hạn</SortTh><th className="r">Còn lại</th></tr></thead>
              <tbody>
                {exp.view.map((c) => (
                  <tr key={`${c.employeeId}-${c.endDate}`}>
                    <td><Link to={`/ho-so/${c.employeeId}`}><b>{c.name}</b></Link> <span className="muted">{c.code}</span></td>
                    <td>{c.department}</td><td>{c.type}</td><td>{vnDate(c.endDate)}</td>
                    <td className="r"><span className={`tg ${c.daysLeft <= 14 ? '' : 'n'}`}>{c.daysLeft} ngày</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon="check" title="Không có hợp đồng nào sắp hết hạn" />}
      </div>
    </>
  );
}

function Kpi({ label: l, value, note, warn }) {
  return (
    <Rise className="card">
      <div className="lb">{l}</div>
      <div className="num">{value}</div>
      <div style={{ fontSize: 11, color: warn ? 'var(--terra)' : 'var(--accent)' }}>{note}</div>
    </Rise>
  );
}

function Panel({ title, sub, children }) {
  return (
    <div className="card chart-card">
      <h3>{title}</h3>
      <div className="muted" style={{ marginBottom: 6 }}>{sub}</div>
      {children}
    </div>
  );
}
