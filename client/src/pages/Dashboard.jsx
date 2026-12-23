import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api } from '../lib/api.js';
import plantPot from '../assets/plant-pot.webp';
import plantTrio from '../assets/plant-trio.webp';
import { EASE, Loading, Rise, Stagger, useLoad } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorState } from '../components/States.jsx';

const SHORTCUTS = [
  { to: '/cham-cong', label: 'Import chấm công', icon: 'upload', bg: 'var(--sage)' },
  { to: '/tuyen-dung', label: 'Yêu cầu tuyển dụng', icon: 'plus', bg: 'var(--terra)' },
  { to: '/luong', label: 'Gửi phiếu lương', icon: 'mail', bg: 'var(--sage)' },
  { to: '/dao-tao?them=1', label: 'Thêm buổi học', icon: 'plus', bg: 'var(--terra)' },
];

export default function Dashboard() {
  const { data, loading, error, reload } = useLoad(() => api.get('/dashboard'), []);

  if (loading && !data) return <><Loading h={220} /><Loading h={90} /><Loading h={260} /></>;
  if (!data) return <ErrorState error={error} onRetry={reload} />;
  const { stats, payroll, calendar, todos } = data;
  const pct = payroll.total ? Math.round((payroll.ready / payroll.total) * 100) : 0;

  return (
    <div className="page dash">
      <div className="row start stack-md" style={{ gap: 24 }}>
        <div className="col fx">
          <h1>Tổng quan<br />nhân sự</h1>
          <div className="sub">Chấm công · Tuyển dụng · Lương</div>
          <div style={{ color: 'var(--text-2)', lineHeight: 1.5 }}>Một nơi cho mọi tác vụ HR,<br />từ tuyển người đến trả lương.</div>
        </div>
        <div className="gc hero row" style={{ width: 640, maxWidth: '100%', gap: 20 }}>
          <div className="col fx">
            <div className="lb" style={{ color: '#cfd5c3' }}>Kỳ lương tháng {calendar.month} · {payroll.locked ? 'đã khóa công' : 'đang chốt công'}</div>
            <div className="num" style={{ fontSize: 46 }}>{pct}%</div>
            <div className="progress">
              <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1.1, ease: EASE, delay: 0.2 }} />
            </div>
            <div style={{ fontSize: 12, color: '#d6dccb' }}>
              {payroll.ready}/{payroll.total} nhân viên đã chốt công{payroll.sent ? ` · ${payroll.sent} phiếu lương đã gửi` : ''}
            </div>
          </div>
          <img className="hero-art" src={plantPot} alt="" />
        </div>
      </div>

      <Stagger className="grid4">
        <Stat label="Nhân sự" value={stats.headcount} note={stats.joined ? `${stats.joined} mới trong tháng` : 'Không có biến động'} trend={stats.joined ? 'up' : null} icon="users" tone="sage" to="/ho-so" />
        <Stat label="Vị trí đang mở" value={stats.openPositions} note={stats.newRequests ? `${stats.newRequests} yêu cầu mới` : 'Không có yêu cầu mới'} trend={stats.newRequests ? 'up' : null} icon="target" tone="terra" to="/tuyen-dung" />
        <Stat label="Khóa học tháng này" value={stats.coursesThisMonth} note={`${stats.enrolled} lượt ghi danh`} icon="book" tone="sage" to="/dao-tao" />
        <Stat label="HĐ sắp hết hạn" value={stats.expiringContracts} note="trong 30 ngày tới" trend="down" warn icon="file" tone="terra" to="/ho-so" />
      </Stagger>

      <div className="row stretch stack-md main-row" style={{ gap: 20 }}>
        <div className="card" style={{ width: 430 }}>
          <div className="row between"><div className="lb" style={{ color: 'var(--ink)' }}>Lịch tháng {calendar.month}</div><span className="muted">{calendar.year}</span></div>
          <Calendar {...calendar} today={Number(data.today.slice(8, 10))} />
        </div>
        <div className="fx row stretch todo-panel">
        <div className="fx col">
          <div className="lb" style={{ color: 'var(--ink)' }}>Việc cần làm</div>
          {todos.length === 0 && <div className="muted">Không có việc tồn đọng</div>}
          <Stagger className="col">
            {todos.map((t, i) => (
              <Rise key={t.title}>
                <Link to={t.to} className="todo">
                  <span className="num" style={{ color: 'var(--terra-fade)' }}>{String(i + 1).padStart(2, '0')}</span>
                  <div className="fx">{t.title}<div className="muted" style={{ fontSize: 11 }}>{t.note}</div></div>
                  {t.urgent && <span className="tg">Gấp</span>}
                </Link>
              </Rise>
            ))}
          </Stagger>
        </div>
        <img className="side-art" src={plantTrio} alt="" />
        </div>
      </div>

      <div className="row wrap" style={{ gap: 12, marginTop: 'auto' }}>
        <span className="lb" style={{ color: 'var(--ink)', width: 120 }}>Lối tắt</span>
        {SHORTCUTS.map((s) => (
          <Link key={s.to} to={s.to} className="card fx shortcut" style={{ minWidth: 200 }}>
            <span className="ic sm" style={{ background: s.bg, color: '#fff' }}><Icon name={s.icon} size={16} /></span><span className="fx">{s.label}</span><Icon name="chevron" size={16} />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, note, icon, tone, warn, to, trend }) {
  return (
    <Rise>
      <Link to={to} className="card row stat" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="fx">
          <div className="lb">{label}</div>
          <div className="num">{value}</div>
          <div style={{ fontSize: 11, color: warn ? 'var(--terra)' : 'var(--accent)' }}>{trend && <Icon name={trend === 'up' ? 'arrowUp' : 'arrowDown'} size={12} inline />}{note}</div>
        </div>
        <div className={`ic bg-${tone}`}><Icon name={icon} size={22} /></div>
      </Link>
    </Rise>
  );
}

function Calendar({ year, month, events, today }) {
  const first = new Date(year, month - 1, 1).getDay(); // 0 = CN
  const offset = (first + 6) % 7;                       // week starts Monday
  const days = new Date(year, month, 0).getDate();
  return (
    <div className="cal" style={{ marginTop: 10 }}>
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <i key={d} className="h">{d}</i>)}
      {Array.from({ length: offset }, (_, i) => <i key={`x${i}`} />)}
      {Array.from({ length: days }, (_, i) => {
        const d = i + 1;
        const ev = events[d];
        return <i key={d} className={`${d === today ? 'td ' : ''}${ev ? 'ev' : ''}`} title={ev?.join('\n')}>{d}</i>;
      })}
    </div>
  );
}
