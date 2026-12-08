// Giao diện lỗi thì hiện thông báo thay vì trắng màn hình.
import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card col" style={{ maxWidth: 520, margin: '80px auto' }} role="alert">
        <h2>Màn hình gặp lỗi</h2>
        <div>Hãy tải lại trang. Nếu vừa cập nhật ứng dụng, đóng cửa sổ server rồi chạy lại start.bat.</div>
        <div className="muted">{String(this.state.error?.message ?? this.state.error)}</div>
        <div className="row end"><button className="btn" onClick={() => window.location.reload()}>Tải lại trang</button></div>
      </div>
    );
  }
}
