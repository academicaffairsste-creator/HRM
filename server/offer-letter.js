// Thư mời nhận việc (offer) gửi ứng viên: email HTML, cũng dùng làm trang PDF đính kèm.
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const BLUE = '#3366cc', LIGHT = '#2eadfd';
const vnd = (n) => `${Math.round(n).toLocaleString('vi-VN')} đồng/tháng`;
export const vnDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

export function offerPage({ name, position, department, salary, startDate, note, sender, contact, deadline }) {
  const P = 'margin:0 0 16px;font-size:14px;line-height:1.7;color:#444;';
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Thư mời nhận việc - ${esc(name)}</title>
<style>@page{size:A4;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head>
<body style="margin:0;padding:24px 8px;background:#e8e8e8;font-family:Arial,Helvetica,sans-serif;">
<table align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;background:#fff;">
<tr><td style="height:12px;background:${BLUE};border-bottom:5px solid ${LIGHT};font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:36px 44px;">
<h1 style="margin:0 0 22px;text-align:center;font-size:32px;line-height:1.2;color:${BLUE};">Thư Mời Nhận Việc<br><span style="font-size:20px;">Vị trí ${esc(position)}</span></h1>
<div style="border-top:1.5px solid #222;margin:0 0 28px;"></div>
<p style="${P}font-weight:bold;">Thân gửi ${esc(name || 'Anh/Chị')},</p>
<p style="${P}">Cảm ơn Anh/Chị đã dành thời gian phỏng vấn. Renova Company vui mừng mời Anh/Chị gia nhập phòng ${esc(department)} với vị trí <b>${esc(position)}</b>, theo các điều kiện sau:</p>
<table cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 18px;background:#f4f6fb;border-left:4px solid ${BLUE};"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.9;color:#333;">
<b>Mức lương cơ bản:</b> ${esc(vnd(salary))}<br><b>Ngày bắt đầu làm việc:</b> ${esc(vnDate(startDate))}${note ? `<br><b>Ghi chú:</b> ${esc(note)}` : ''}</td></tr></table>
<p style="${P}">Xin Anh/Chị phản hồi xác nhận${deadline ? ` trước ngày <b>${esc(vnDate(deadline))}</b>` : ''} bằng cách trả lời email này${contact ? ` hoặc liên hệ <b>${esc(contact)}</b>` : ''}. Hồ sơ nhận việc chi tiết sẽ được gửi sau khi Anh/Chị đồng ý.</p>
<p style="${P}margin-bottom:34px;">Trân trọng,</p>
<div style="font-size:20px;font-weight:bold;color:${BLUE};">${esc(sender)}</div>
<div style="font-size:13px;color:#555;margin-top:4px;">Phòng Nhân sự · Renova Company${contact ? ` · ${esc(contact)}` : ''}</div>
<div style="border-top:1.5px solid #222;margin:30px 0 18px;"></div>
<div style="text-align:right;font-size:24px;font-weight:bold;color:#111;">re<span style="color:${BLUE};">nova</span></div>
</td></tr>
<tr><td style="height:12px;background:${BLUE};border-top:5px solid ${LIGHT};font-size:0;">&nbsp;</td></tr>
</table></body></html>`;
}
