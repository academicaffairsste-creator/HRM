// Email delivery. Every email is first written to the outbox table (db.sendMail);
// this module sends it over SMTP when SMTP_HOST is set, otherwise marks it 'logged'.
//
//   SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (true for 465), SMTP_USER, SMTP_PASS,
//   MAIL_FROM ("HR Northwind <hr@northwind.vn>")
import nodemailer from 'nodemailer';
import { htmlToPdf } from './pdf.js';
import { get, run, setMailDeliverer } from './db.js';

const configured = !!process.env.SMTP_HOST;
const transport = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

export const mailConfigured = configured;

async function deliver(id) {
  const m = get('SELECT * FROM outbox WHERE id = ?', id);
  if (!m) return;
  // Địa chỉ của dữ liệu mẫu không bao giờ được gửi thật (tên miền có thể thuộc người khác).
  if (!transport || /@northwind\.vn$/i.test(m.to_email)) {
    run("UPDATE outbox SET status = 'logged' WHERE id = ?", id);
    return;
  }
  try {
    // Phiếu lương và thư mời luôn kèm PDF; không tạo được PDF thì báo lỗi, không gửi thư thiếu file.
    const page = m.attach_html ?? (m.kind === 'payslip' ? m.html : null);
    const attachments = page
      ? [{ filename: m.attach_name ?? 'phieu-luong.pdf', content: await htmlToPdf(page), contentType: 'application/pdf' }]
      : undefined;
    await transport.sendMail({
      attachments,
      from: process.env.MAIL_FROM ?? process.env.SMTP_USER,
      to: m.to_email,
      subject: m.subject,
      text: m.body ?? '',
      html: m.html ?? undefined,
    });
    run("UPDATE outbox SET status = 'sent', error = NULL WHERE id = ?", id);
  } catch (e) {
    run("UPDATE outbox SET status = 'failed', error = ? WHERE id = ?", String(e.message).slice(0, 500), id);
    console.error(`Gửi email #${id} thất bại:`, e.message);
  }
}

// Deliver after the current DB transaction has committed.
// Gửi lần lượt từng thư để không mở hàng trăm tiến trình trình duyệt cùng lúc.
let queue = Promise.resolve();
setMailDeliverer((id) => setImmediate(() => { queue = queue.then(() => deliver(id)).catch((e) => console.error(e)); }));
