// Báo cáo nhân sự: số liệu tổng hợp cho biểu đồ (chỉ HR / admin, module "reports").
import { Router } from 'express';
import { all, get } from '../db.js';
import { currentPeriod, isoDate } from '../util.js';
import { computePeriod } from './payroll.js';

const r = Router();
const MONTHS = 6;

const two = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();

/** Số người đang làm tại cuối ngày `date` (vào làm trước đó, chưa nghỉ). */
const headcountAt = (date) => get(
  'SELECT COUNT(*) AS n FROM employees WHERE (join_date IS NULL OR join_date <= ?) AND (leave_date IS NULL OR leave_date > ?)',
  date, date).n;

r.get('/', (_req, res) => {
  const now = new Date();
  const today = isoDate(now);

  // 6 tháng gần nhất (cũ → mới): nhân sự đầu/cuối tháng, vào làm, nghỉ việc.
  const months = [];
  for (let i = MONTHS - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear(), m = d.getMonth() + 1;
    const start = `${y}-${two(m)}-01`, end = `${y}-${two(m)}-${two(lastDay(y, m))}`;
    months.push({
      period: `${y}-${two(m)}`,
      headcount: headcountAt(i === 0 ? today : end),
      joined: get('SELECT COUNT(*) AS n FROM employees WHERE join_date BETWEEN ? AND ?', start, end).n,
      left: get('SELECT COUNT(*) AS n FROM employees WHERE leave_date BETWEEN ? AND ?', start, end).n,
    });
  }

  // Chi phí lương các kỳ đã có dữ liệu chấm công (tối đa 6 kỳ gần nhất).
  const periods = all('SELECT DISTINCT period FROM attendance ORDER BY period DESC LIMIT ?', MONTHS).map((x) => x.period).reverse();
  const payroll = periods.map((period) => {
    const slips = computePeriod(period).map((x) => x.slip);
    const sum = (f) => slips.reduce((s, x) => s + f(x), 0);
    return { period, people: slips.length, gross: sum((x) => x.grossIncome), takeHome: sum((x) => x.takeHome), companyCost: sum((x) => x.companyCost) };
  });

  const byDepartment = all(`SELECT department, COUNT(*) AS n, CAST(ROUND(AVG(lcb)) AS INTEGER) AS avgLcb
                            FROM employees WHERE status = 'active' GROUP BY department ORDER BY n DESC, department`);

  // Tỷ lệ nghỉ việc 12 tháng = số người nghỉ / nhân sự bình quân.
  const yearAgo = isoDate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
  const headcount = headcountAt(today);
  const avg = (headcount + headcountAt(yearAgo)) / 2;
  const joined12 = get('SELECT COUNT(*) AS n FROM employees WHERE join_date > ? AND join_date <= ?', yearAgo, today).n;
  const left12 = get('SELECT COUNT(*) AS n FROM employees WHERE leave_date > ? AND leave_date <= ?', yearAgo, today).n;
  const tenure = get(`SELECT AVG((julianday(?) - julianday(join_date)) / 365.25) AS y FROM employees WHERE status = 'active' AND join_date IS NOT NULL`, today).y;

  // Hợp đồng hết hạn trong 60 ngày tới.
  const in60 = isoDate(new Date(now.getTime() + 60 * 86400000));
  const expiring = all(`SELECT e.id AS employeeId, e.code, e.full_name AS name, e.department, c.type, c.end_date AS endDate
                        FROM contracts c JOIN employees e ON e.id = c.employee_id
                        WHERE e.status = 'active' AND c.end_date BETWEEN ? AND ? ORDER BY c.end_date`, today, in60)
    .map((c) => ({ ...c, daysLeft: Math.round((new Date(c.endDate) - new Date(today)) / 86400000) }));

  res.json({
    period: currentPeriod(now), today,
    kpi: { headcount, joined12, left12, turnoverPct: avg ? Math.round((left12 / avg) * 1000) / 10 : 0, avgTenureYears: Math.round((tenure ?? 0) * 10) / 10 },
    months, payroll, byDepartment, expiring,
  });
});

export default r;
