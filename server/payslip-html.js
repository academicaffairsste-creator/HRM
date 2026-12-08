// Phiếu lương dạng HTML (bố cục kiểu hóa đơn). Dùng chung cho email và màn hình xem trước,
// nên chỉ dùng bảng + style inline để các trình đọc mail hiển thị đúng.
import { ALLOWANCES, BONUSES } from './payroll-rules.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const money = (n) => `${Math.round(n).toLocaleString('vi-VN')} đ`;
const day = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

const LABEL = 'font-size:13px;font-weight:bold;color:#111;';
const SMALL = 'font-size:12px;color:#555;line-height:1.7;';
const TH = 'font-size:11px;font-weight:bold;color:#222;padding:10px 8px;border-top:2px solid #333;border-bottom:1px solid #ddd;';
const TD = 'font-size:12px;color:#444;padding:9px 8px;border-bottom:1px solid #eee;';

function table(title, items) {
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:14px;">
<tr><th align="left" width="40" style="${TH}">STT</th><th align="left" style="${TH}">${title}</th><th align="right" width="150" style="${TH}">THÀNH TIỀN</th></tr>
${items.map(([label, value, note], i) => `<tr><td style="${TD}">${i + 1}.</td><td style="${TD}">${esc(label)}${note ? `<br><span style="color:#999;font-size:11px;">${esc(note)}</span>` : ''}</td><td align="right" style="${TD}white-space:nowrap;">${money(value)}</td></tr>`).join('\n')}
</table>`;
}

export function payslipHtml(row, now = new Date()) {
  const s = row.slip;
  const [y, m] = s.period.split('-');

  const income = [
    ['Lương cơ bản theo công', s.lcbByDays, `Mức tháng ${money(s.lcb)}`],
    ['Hiệu suất công việc theo công', s.hscvByDays],
    ...ALLOWANCES.map(([k, l]) => [`Phụ cấp ${l.toLowerCase()}`, s.allowances[k]]),
    ...BONUSES.map(([k, l]) => [l, s.bonuses[k]]),
    ['Làm thêm giờ', s.totalOvertime, `${s.otHours} giờ`],
    ['Trợ cấp / thu nhập không thuế', s.severanceNonTax],
    ['Chi hộ', s.paidOnBehalf],
    ['Điều chỉnh trước thuế', s.pretaxAdjust],
  ].filter(([, v]) => v);

  const deductions = [
    ['Bảo hiểm xã hội (8%)', s.employee.bhxh],
    ['Bảo hiểm y tế (1,5%)', s.employee.bhyt],
    ['Bảo hiểm thất nghiệp (1%)', s.employee.bhtn],
    ['Điều chỉnh BHXH', s.employee.adjust],
    ['Đoàn phí', s.unionFee],
    ['Thuế thu nhập cá nhân', s.tax, s.assessable ? `Thu nhập tính thuế ${money(s.assessable)}` : null],
    ['Khoản trừ khác', s.otherDeduct],
  ].filter(([, v]) => v);

  const totalLine = (label, value) => `<tr><td align="right" style="${LABEL}padding:5px 16px;">${label}:</td><td align="right" style="${LABEL}padding:5px 8px;white-space:nowrap;">${value}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Phiếu lương ${m}/${y} - ${esc(row.name)}</title>
<style>@page { size: A4; margin: 10mm; } @media print { body { background:#fff !important; padding:0 !important; zoom:0.82; } * { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }</style></head>
<body style="margin:0;padding:24px 8px;background:#e8e8e8;font-family:Arial,Helvetica,sans-serif;">
<table align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:720px;background:#fff;margin:0 auto;"><tr><td style="padding:36px 40px;">

<table width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="46" valign="middle"><div style="width:40px;height:40px;background:#000;"></div></td>
<td valign="middle" style="padding-left:6px;"><div style="font-size:17px;font-weight:bold;color:#111;">NORTHWIND COMPANY</div><div style="font-size:9px;letter-spacing:2px;color:#999;">PHÒNG NHÂN SỰ</div></td>
<td align="right" valign="middle"><div style="font-size:30px;font-weight:bold;color:#111;">PHIẾU LƯƠNG</div><div style="font-size:12px;font-weight:bold;color:#222;">NGÀY LẬP: ${day(now)}</div></td>
</tr></table>

<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f5;margin-top:32px;"><tr>
<td width="55%" valign="top" style="padding:24px 28px;">
<div style="${LABEL}">NGƯỜI NHẬN</div>
<div style="font-size:13px;font-weight:bold;color:#333;margin:14px 0 8px;">${esc(row.name).toUpperCase()}</div>
<div style="${SMALL}">Mã NV: ${esc(row.code)}<br>${esc(row.position ?? row.level ?? '')}<br>Phòng ${esc(row.department)}<br>${esc(row.email ?? '')}</div></td>
<td valign="top" style="padding:24px 28px;">
<div style="${LABEL}">KỲ LƯƠNG</div>
<div style="font-size:13px;font-weight:bold;color:#333;margin:14px 0 8px;">THÁNG ${m}/${y}</div>
<div style="${SMALL}">Công tính lương: ${s.paidDays}/${s.standardDays}<br>Người phụ thuộc: ${row.dependents}<br>Thuế: ${s.taxMethod === 'flat10' ? 'khấu trừ 10%' : 'lũy tiến'}</div></td>
</tr></table>

<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:34px;"><tr>
<td style="font-size:12px;color:#666;">KỲ: 01/${m}/${y} – ${day(new Date(Number(y), Number(m), 0))}</td>
<td align="right" style="${LABEL}">SỐ PHIẾU: PL${y}${m}-${esc(row.code)}</td></tr></table>

${table('KHOẢN THU NHẬP', income)}
${table('KHOẢN KHẤU TRỪ', deductions)}

<table width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #333;margin-top:-1px;"><tr>
<td width="45%" valign="top" style="padding-top:22px;">
<div style="${LABEL}">THỰC LÃNH</div>
<div style="display:inline-block;margin-top:10px;padding:18px 18px;font-size:26px;color:#111;white-space:nowrap;background-color:#f4f4f4;background-image:repeating-linear-gradient(135deg,#fff 0,#fff 4px,#ececec 4px,#ececec 6px);">${money(s.takeHome)}</div></td>
<td valign="top" style="padding-top:8px;"><table align="right" cellpadding="0" cellspacing="0">
${totalLine('TỔNG THU NHẬP', money(s.grossIncome))}
${totalLine('TỔNG KHẤU TRỪ', money(s.totalDeduction + s.otherDeduct))}
${s.otherAdd ? totalLine(`CỘNG KHÁC${s.otherAddNote ? ` (${esc(s.otherAddNote)})` : ''}`, money(s.otherAdd)) : ''}
${totalLine('THỰC LÃNH', money(s.takeHome))}
</table></td></tr></table>

<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:40px;"><tr>
<td width="32%" valign="top" style="border-right:1px solid #ddd;padding-right:14px;"><div style="${LABEL}">Thông tin thanh toán</div><div style="${SMALL}margin-top:8px;">Chủ TK: ${esc(row.name)}<br>Tài khoản: ${esc(row.bankAccount || 'Chưa cập nhật')}</div></td>
<td valign="top" style="padding:0 18px;"><div style="${LABEL}">Lưu ý</div><div style="${SMALL}margin-top:8px;">Phiếu lương là thông tin bảo mật, vui lòng không chia sẻ. Phản hồi sai sót trong vòng 3 ngày làm việc.</div></td>
<td width="26%" valign="top" align="center"><div style="font-size:12px;font-weight:bold;color:#222;">PHÒNG NHÂN SỰ</div><div style="font-size:12px;color:#999;margin-top:44px;border-top:1px solid #ddd;padding-top:6px;">Northwind Company</div></td>
</tr></table>

<div style="margin-top:44px;"><div style="${LABEL}">Cần giải đáp?</div><div style="${SMALL}">Trả lời email này hoặc liên hệ Phòng Nhân sự.</div></div>

</td></tr></table>
</body></html>`;
}
