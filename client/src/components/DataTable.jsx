import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/**
 * Sắp xếp + phân trang phía trình duyệt.
 * accessors: { khóa cột: (hàng) => giá trị }. pageSize = 0 → không phân trang.
 */
export function useSortPage(rows, accessors, { pageSize = 0, initial = null } = {}) {
  const [sort, setSort] = useState(initial); // { key, dir: 1 | -1 }
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const get = sort && accessors[sort.key];
    if (!rows || !get) return rows ?? [];
    const cmp = (a, b) => {
      const x = get(a), y = get(b);
      if (x == null || x === '') return y == null || y === '' ? 0 : 1; // trống luôn xuống cuối
      if (y == null || y === '') return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y))) * sort.dir;
    };
    return [...rows].sort(cmp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const cur = Math.min(page, pages - 1);
  const view = pageSize ? sorted.slice(cur * pageSize, (cur + 1) * pageSize) : sorted;

  const toggle = (key) => { setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 })); setPage(0); };
  return { view, sort, toggle, page: cur, pages, setPage, total: sorted.length, pageSize };
}

/** Tiêu đề cột bấm được để sắp xếp. */
export function SortTh({ id, table, children, className = '' }) {
  const on = table.sort?.key === id;
  return (
    <th className={`${className} sortable`} aria-sort={on ? (table.sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-btn" onClick={() => table.toggle(id)}>
        {children}
        <Icon name={on && table.sort.dir === -1 ? 'sortDown' : 'sortUp'} size={13} className={`sort-ic ${on ? 'on' : ''}`} />
      </button>
    </th>
  );
}

/** Thanh chuyển trang; tự ẩn khi chỉ có một trang. */
export function Pager({ table }) {
  if (table.pages <= 1) return null;
  const from = table.page * table.pageSize + 1, to = Math.min(table.total, (table.page + 1) * table.pageSize);
  return (
    <div className="pager">
      <span className="muted">{from}–{to} / {table.total}</span>
      <button className="bt2 sm" disabled={table.page === 0} onClick={() => table.setPage(table.page - 1)} aria-label="Trang trước"><Icon name="arrowLeft" size={14} /></button>
      <span className="muted">Trang {table.page + 1}/{table.pages}</span>
      <button className="bt2 sm" disabled={table.page >= table.pages - 1} onClick={() => table.setPage(table.page + 1)} aria-label="Trang sau"><Icon name="arrowRight" size={14} /></button>
    </div>
  );
}
