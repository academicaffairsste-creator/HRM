// Hướng dẫn sử dụng ngắn, hiện phần phù hợp với vai trò của người đang đăng nhập.
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { PageHead, Rise } from '../components/ui.jsx';

const COMMON = {
  title: 'Dùng chung cho mọi người',
  items: [
    ['Đăng nhập và mật khẩu', 'Tài khoản do quản trị HR cấp. Lần đầu bạn phải đặt mật khẩu mới (ít nhất 8 ký tự). Đổi mật khẩu bất cứ lúc nào ở menu tên bạn, góc trên bên phải. Sau khi đổi, các phiên đăng nhập cũ tự thoát.'],
    ['Thông báo', 'Biểu tượng chuông cho biết việc cần bạn xử lý (CV chờ duyệt, đơn được duyệt…). Một số thông báo còn gửi kèm email.'],
    ['Giao diện tối và điện thoại', 'Nút mặt trăng ở góc dưới bên trái (trên điện thoại: góc trên bên trái) đổi giữa giao diện sáng và tối. Trên điện thoại, thanh điều hướng nằm ở đáy màn hình, mục còn lại trong nút “Thêm”.'],
    ['Bàn phím', 'Nhấn Tab để di chuyển, Enter để mở dòng trong bảng, Esc để đóng hộp thoại. Ở đầu mỗi trang có liên kết “Bỏ qua điều hướng”.'],
  ],
};

const BY_ROLE = {
  employee: {
    title: 'Dành cho nhân viên',
    items: [
      ['Xem phiếu lương và công', 'Trang Cá nhân liệt kê các phiếu lương HR đã gửi (bấm Xem để mở) và công các tháng gần đây. Kỳ HR chưa gửi phiếu thì chưa xem được.'],
      ['Xin nghỉ phép', 'Bấm “Xin nghỉ phép”, chọn loại nghỉ và ngày. Thứ 7, chủ nhật không tính. Phép năm không được vượt số ngày còn lại. Muốn nghỉ nửa ngày thì tích ô nửa ngày.'],
      ['Đăng ký làm thêm giờ', 'Bấm “Đăng ký làm thêm”, chọn ngày, số giờ (0,5–12) và ghi lý do. Tối đa 40 giờ mỗi tháng.'],
      ['Theo dõi và hủy đơn', 'Đơn nằm ở “Đơn của tôi”. HR duyệt hoặc từ chối sẽ báo qua chuông. Đơn còn chờ duyệt thì bạn hủy được.'],
    ],
  },
  manager: {
    title: 'Dành cho trưởng phòng',
    items: [
      ['Gửi yêu cầu tuyển dụng', 'Ở Tuyển dụng, bấm “Yêu cầu mới”: vị trí, số lượng, mức lương, hạn cần người, và bắt buộc có mô tả công việc cùng yêu cầu ứng viên. Bạn chỉ thấy yêu cầu của phòng mình.'],
      ['Duyệt JD', 'Khi HR soạn xong JD, bạn nhận thông báo. Mở yêu cầu để duyệt hoặc yêu cầu sửa (ghi rõ phần cần sửa).'],
      ['Duyệt đơn nghỉ phép và làm thêm giờ', 'Mục Đơn từ liệt kê đơn của nhân viên trong phòng bạn. Bạn nhận thông báo khi có đơn mới; bấm Duyệt hoặc Từ chối (từ chối phải ghi lý do). HR cũng thấy và xử lý được các đơn này. Bạn không thấy đơn của phòng khác.'],
      ['Chọn CV', 'HR gửi các CV đã sàng lọc cho bạn. Tích những CV phù hợp rồi bấm Duyệt, hoặc “Không phù hợp”. Điểm phù hợp chỉ gợi ý thứ tự, hãy mở CV trước khi quyết định.'],
    ],
  },
  hr: {
    title: 'Dành cho HR',
    items: [
      ['Chấm công → Lương → Phiếu lương', 'Import chấm công (log máy hoặc file mẫu theo tháng), xử lý ngoại lệ, khóa kỳ công. Sang Lương: kiểm tra từng người, sửa khoản biến động tháng (thưởng, OT, điều chỉnh), rồi chọn người và gửi phiếu lương qua email.'],
      ['Tuyển dụng', 'Soạn JD từ yêu cầu của trưởng phòng và gửi duyệt. Khi đang tuyển: tải CV PDF, đặt từ khóa sàng lọc, gửi CV cho trưởng phòng. CV được duyệt thì gọi ứng viên chốt lịch rồi gửi thư mời phỏng vấn.'],
      ['Sau phỏng vấn', 'Ghi kết quả → gửi thư mời nhận việc (mức lương chỉ HR thấy) → ghi ứng viên đồng ý hay từ chối → “Tiếp nhận” để tạo hồ sơ nhân viên và danh sách việc vào làm.'],
      ['Hồ sơ nhân sự', 'Thông tin, lương và phụ cấp, hợp đồng, tài liệu scan, phiếu lương và đào tạo của từng người. Tab “Vào / nghỉ việc” có danh sách việc cần làm; làm xong hết mới bấm được “Hoàn tất nghỉ việc” (tài khoản của họ sẽ bị khóa).'],
      ['Đơn từ', 'Duyệt hoặc từ chối đơn nghỉ phép và làm thêm giờ của nhân viên (từ chối phải ghi lý do). Trưởng phòng cũng duyệt được đơn của phòng mình. Tab “Tổng hợp tháng” giúp đối chiếu khi chốt công. Số ngày phép năm chỉnh ngay trên trang.'],
      ['Đào tạo và Báo cáo', 'Đào tạo: lập chương trình, thêm học viên, nhắc lịch. Báo cáo: biến động nhân sự, chi phí lương, cơ cấu phòng ban, hợp đồng sắp hết hạn.'],
    ],
  },
  admin: {
    title: 'Dành cho quản trị HR',
    items: [
      ['Cấp tài khoản', 'Ở Tài khoản: tạo người dùng, chọn vai trò. Trưởng phòng cần phòng ban; nhân viên cần mã nhân viên (mỗi hồ sơ một tài khoản). Cấp lại mật khẩu cũng buộc người đó đổi ở lần đăng nhập sau.'],
      ['Nhật ký và sao lưu', 'Tab Nhật ký thao tác cho biết ai làm gì và lúc nào (không ghi mật khẩu). Hệ thống tự sao lưu mỗi ngày; bạn cũng bấm sao lưu thủ công và tải bản về ở tab Sao lưu.'],
      ['Email', 'Nhật ký email cho biết thư đã gửi, lỗi hay chỉ được ghi lại (khi chưa cấu hình SMTP).'],
    ],
  },
};

export default function Help() {
  const { user } = useAuth();
  const sections = [BY_ROLE[user.role === 'admin' ? 'hr' : user.role], user.role === 'admin' && BY_ROLE.admin, COMMON].filter(Boolean);
  return (
    <>
      <PageHead title="Hướng dẫn sử dụng" sub="Những việc chính theo vai trò của bạn" />
      {sections.map((s) => (
        <Rise key={s.title} className="card col">
          <h3>{s.title}</h3>
          {s.items.map(([q, a]) => (
            <details key={q} className="help-item">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </Rise>
      ))}
      <div className="muted">Gặp lỗi hoặc cần thêm quyền? Liên hệ quản trị HR. <Link to="/">Về trang chính</Link></div>
    </>
  );
}
