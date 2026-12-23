import Icon from './Icon.jsx';

/** Trạng thái trống: biểu tượng + câu giải thích (+ nút hành động tùy chọn). */
export function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="empty state">
      <span className="state-ic"><Icon name={icon} size={26} /></span>
      {title && <div className="state-title">{title}</div>}
      {children && <div>{children}</div>}
      {action}
    </div>
  );
}

/** Trạng thái lỗi khi tải dữ liệu: kèm nút thử lại. */
export function ErrorState({ error, onRetry, title = 'Không tải được dữ liệu' }) {
  return (
    <div className="empty state err">
      <span className="state-ic"><Icon name="alert" size={26} /></span>
      <div className="state-title">{title}</div>
      {error?.message && <div>{error.message}</div>}
      {onRetry && <button className="bt2 sm" onClick={onRetry}><Icon name="refresh" size={14} inline /> Thử lại</button>}
    </div>
  );
}
