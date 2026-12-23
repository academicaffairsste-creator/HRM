// Biểu đồ SVG thuần (không thêm thư viện): dùng token màu của app nên tự đổi theo giao diện sáng/tối.
import { motion } from 'framer-motion';
import { EASE } from './ui.jsx';

const W = 560, H = 230, PAD = { l: 60, r: 12, t: 14, b: 30 };
const innerW = W - PAD.l - PAD.r, innerH = H - PAD.t - PAD.b;

/** Mốc trục "đẹp" ≥ v (1, 2, 2.5, 5, 10 × lũy thừa 10). */
export function niceMax(v) {
  if (!(v > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].map((k) => k * pow).find((x) => x >= v)) ?? 10 * pow;
}

function Grid({ max, ticks = 4, format }) {
  return Array.from({ length: ticks + 1 }, (_, i) => {
    const v = (max / ticks) * i, y = PAD.t + innerH - (v / max) * innerH;
    return (
      <g key={i}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} className="ch-grid" />
        <text x={PAD.l - 8} y={y + 4} textAnchor="end" className="ch-axis">{format(v)}</text>
      </g>
    );
  });
}

/** Cột nhóm: data = [{ label, values: [số, số…] }], series = [{ name, color }]. */
export function ColumnChart({ data, series, format = (v) => v, label }) {
  const max = niceMax(Math.max(...data.flatMap((d) => d.values), 0));
  const slot = innerW / Math.max(1, data.length);
  const bw = Math.min(30, (slot * 0.72) / series.length);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={label}>
        <Grid max={max} format={format} />
        {data.map((d, i) => {
          const x0 = PAD.l + slot * i + (slot - bw * series.length) / 2;
          return (
            <g key={d.label}>
              {d.values.map((v, k) => {
                const h = (v / max) * innerH;
                return (
                  <motion.rect key={k} x={x0 + bw * k} width={bw - 2} rx="4" fill={series[k].color}
                    initial={{ height: 0, y: PAD.t + innerH }} animate={{ height: h, y: PAD.t + innerH - h }}
                    transition={{ duration: 0.7, ease: EASE, delay: i * 0.05 }}>
                    <title>{`${d.label} · ${series[k].name}: ${format(v)}`}</title>
                  </motion.rect>
                );
              })}
              <text x={PAD.l + slot * i + slot / 2} y={H - 9} textAnchor="middle" className="ch-axis">{d.label}</text>
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <Legend series={series} />}
    </>
  );
}

/** Đường + vùng tô: points = [{ label, value }]. Trục bắt đầu từ mức thấp nhất để thấy biến động. */
export function LineChart({ points, color = 'var(--sage-mid)', format = (v) => v, label }) {
  const vals = points.map((p) => p.value);
  const hi = Math.max(...vals), lo = Math.min(...vals);
  const span = Math.max(hi - lo, 4);
  const min = Math.max(0, Math.floor(lo - span * 0.25));
  const step = Math.max(1, Math.ceil((hi + span * 0.25 - min) / 4)); // mốc trục là số nguyên đều nhau
  const max = min + step * 4;
  const INSET = 28; // chừa chỗ để điểm đầu/cuối không đè lên trục
  const x = (i) => PAD.l + INSET + (points.length === 1 ? (innerW - 2 * INSET) / 2 : ((innerW - 2 * INSET) / (points.length - 1)) * i);
  const y = (v) => PAD.t + innerH - ((v - min) / (max - min || 1)) * innerH;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${PAD.t + innerH} L${x(0)},${PAD.t + innerH} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={label}>
      {Array.from({ length: 5 }, (_, i) => {
        const v = min + ((max - min) / 4) * i, yy = y(v);
        return <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={yy} y2={yy} className="ch-grid" /><text x={PAD.l - 8} y={yy + 4} textAnchor="end" className="ch-axis">{Math.round(v)}</text></g>;
      })}
      <motion.path d={area} fill={color} opacity=".14" initial={{ opacity: 0 }} animate={{ opacity: 0.14 }} transition={{ duration: 0.8, delay: 0.3 }} />
      <motion.path d={line} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE }} />
      {points.map((p, i) => (
        <g key={p.label}>
          <circle cx={x(i)} cy={y(p.value)} r="4.5" fill="var(--card)" stroke={color} strokeWidth="2.4"><title>{`${p.label}: ${format(p.value)}`}</title></circle>
          <text x={x(i)} y={y(p.value) - 11} textAnchor="middle" className="ch-val">{format(p.value)}</text>
          <text x={x(i)} y={H - 9} textAnchor="middle" className="ch-axis">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** Thanh ngang xếp hạng: items = [{ label, value, note }]. */
export function BarList({ items, format = (v) => v }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="barlist">
      {items.map((it, i) => (
        <div className="bl-row" key={it.label}>
          <span className="bl-label" title={it.label}>{it.label}</span>
          <span className="bl-track">
            <motion.span className="bl-fill" initial={{ width: 0 }} animate={{ width: `${(it.value / max) * 100}%` }}
              transition={{ duration: 0.7, ease: EASE, delay: i * 0.04 }} />
          </span>
          <span className="bl-val">{format(it.value)}{it.note && <small>{it.note}</small>}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ series }) {
  return (
    <div className="legend">
      {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
    </div>
  );
}
