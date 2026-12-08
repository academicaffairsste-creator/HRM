// Thư mời phỏng vấn (khung xanh, tiêu đề lớn, hai đường kẻ). Hai bản từ cùng nội dung:
//  - email: bảng + style inline (Gmail bỏ position, nên không có góc trang trí)
//  - pdf:   trang A4 đầy đủ góc trang trí, dùng cho file đính kèm và xem trước
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const BLUE = '#3366cc', LIGHT = '#2eadfd';

export function interviewTime(value) {
  const d = new Date(value);
  const days = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())}, ${days[d.getDay()]} ngày ${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function content({ name, position, department, time, place, note, sender, contact }) {
  const P = 'margin:0 0 16px;font-size:14px;line-height:1.7;color:#444;';
  return `
<h1 style="margin:0 0 22px;text-align:center;font-size:32px;line-height:1.2;color:${BLUE};">Thư Mời Phỏng Vấn<br><span style="font-size:20px;">Vị trí ${esc(position)}</span></h1>
<div style="border-top:1.5px solid #222;margin:0 0 28px;"></div>
<p style="${P}font-weight:bold;">Thân gửi ${esc(name || 'Anh/Chị')},</p>
<p style="${P}">Cảm ơn Anh/Chị đã quan tâm và ứng tuyển vị trí <b>${esc(position)}</b> tại <b>Northwind Company</b>. Hồ sơ của Anh/Chị đã được phòng ${esc(department)} xét duyệt, và chúng tôi trân trọng mời Anh/Chị tham gia buổi phỏng vấn.</p>
<table cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 18px;background:#f4f6fb;border-left:4px solid ${BLUE};"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.9;color:#333;">
<b>Thời gian:</b> ${esc(interviewTime(time))}<br><b>Địa điểm / Link:</b> ${esc(place)}${note ? `<br><b>Lưu ý:</b> ${esc(note)}` : ''}</td></tr></table>
<p style="${P}">Anh/Chị vui lòng có mặt trước giờ hẹn 10 phút và mang theo CV. Nếu cần đổi lịch, xin liên hệ ${contact ? `<b>${esc(contact)}</b> hoặc ` : ''}trả lời email này trước buổi phỏng vấn.</p>
<p style="${P}">Chúng tôi rất mong được gặp Anh/Chị.</p>
<p style="${P}margin-bottom:34px;">Trân trọng,</p>
<div style="font-size:20px;font-weight:bold;color:${BLUE};">${esc(sender)}</div>
<div style="font-size:13px;color:#555;margin-top:4px;">Phòng Nhân sự · Northwind Company${contact ? ` · ${esc(contact)}` : ''}</div>
<div style="border-top:1.5px solid #222;margin:30px 0 18px;"></div>
<div style="text-align:right;font-size:24px;font-weight:bold;color:#111;">north<span style="color:${BLUE};">wind</span></div>`;
}

export function interviewEmail(data) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px 8px;background:#e8e8e8;font-family:Arial,Helvetica,sans-serif;">
<table align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;background:#fff;">
<tr><td style="height:12px;background:${BLUE};border-bottom:5px solid ${LIGHT};font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:36px 44px;">${content(data)}</td></tr>
<tr><td style="height:12px;background:${BLUE};border-top:5px solid ${LIGHT};font-size:0;">&nbsp;</td></tr>
</table></body></html>`;
}

export function interviewPage(data) {
  const shape = (css) => `<div style="position:absolute;${css}"></div>`;
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Thư mời phỏng vấn - ${esc(data.name)}</title>
<style>@page{size:A4;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font-family:Arial,Helvetica,sans-serif}</style></head>
<body><div style="position:relative;width:794px;height:1120px;overflow:hidden;margin:0 auto;background:#fff;">
${shape('right:-190px;top:-190px;width:440px;height:440px;border-radius:50%;background:#f4f4f5;')}
${shape('left:-190px;bottom:-190px;width:380px;height:380px;border-radius:50%;background:#f4f4f5;')}
${shape(`right:0;top:0;width:560px;height:12px;border-radius:12px 0 0 12px;background:${BLUE};`)}
${shape(`right:0;top:0;width:12px;height:540px;border-radius:0 0 12px 12px;background:${BLUE};`)}
${shape(`left:0;bottom:0;width:560px;height:12px;border-radius:0 12px 12px 0;background:${BLUE};`)}
${shape(`left:0;bottom:0;width:12px;height:540px;border-radius:12px 12px 0 0;background:${BLUE};`)}
${shape(`right:-62px;top:-62px;width:124px;height:124px;border-radius:50%;background:${BLUE};border:12px solid ${LIGHT};`)}
${shape(`left:-62px;bottom:-62px;width:124px;height:124px;border-radius:50%;background:${BLUE};border:12px solid ${LIGHT};`)}
<div style="position:relative;padding:130px 72px 0;">${content(data)}</div>
</div></body></html>`;
}
