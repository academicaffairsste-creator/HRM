// Đọc CV dạng PDF → các trường cho bảng dim_candidate.
// Chỉ lấy thông tin nhìn thấy rõ trong CV; không suy đoán, thiếu thì để null.
// PDF dạng ảnh (scan) không có lớp chữ nên không đọc được (chưa có OCR).
import { getDocumentProxy } from 'unpdf';

export async function pdfText(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0 });
  const pages = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 10); p++) {
    const { items } = await (await pdf.getPage(p)).getTextContent();
    // Giữ thứ tự của file (tốt cho CV 2 cột), xuống dòng khi đổi tọa độ y.
    let text = '', y = null, end = 0;
    for (const it of items) {
      const [x, iy] = [it.transform?.[4], it.transform?.[5]];
      if (y !== null && Math.abs(iy - y) > 3) text += '\n';
      else if (y !== null && x - end > 4) text += ' ';
      text += it.str;
      if (it.str) { y = iy; end = x + it.width; }
    }
    pages.push(text);
  }
  return pages.join('\n').normalize('NFC');
}

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

const SECTIONS = {
  education: ['hoc van', 'trinh do hoc van', 'qua trinh hoc tap', 'education', 'academic background'],
  experience: ['kinh nghiem', 'kinh nghiem lam viec', 'qua trinh lam viec', 'experience', 'work experience', 'professional experience', 'employment history'],
  skills: ['ky nang', 'cac ky nang', 'ky nang chuyen mon', 'skills', 'technical skills'],
  languages: ['ngoai ngu', 'ngon ngu', 'languages'],
  certificates: ['chung chi', 'bang cap va chung chi', 'certificates', 'certifications'],
  other: ['muc tieu', 'muc tieu nghe nghiep', 'gioi thieu', 'gioi thieu ban than', 'objective', 'summary', 'profile', 'about me', 'hoat dong',
    'du an', 'projects', 'thong tin ca nhan', 'thong tin lien he', 'lien he', 'contact', 'references', 'nguoi tham chieu', 'so thich', 'interests',
    'giai thuong', 'awards', 'thong tin them'],
};
const headingOf = (line) => {
  const key = plain(line).replace(/[:\-–•|]+$/g, '').trim();
  return Object.keys(SECTIONS).find((s) => SECTIONS[s].includes(key));
};

function sections(lines) {
  const out = {};
  let current = null;
  for (const line of lines) {
    const h = headingOf(line);
    if (h) { current = h; continue; }
    if (current && current !== 'other') (out[current] ??= []).push(line);
  }
  return out;
}

/** Giá trị sau nhãn "Nhãn: giá trị" (nhãn so khớp không dấu). */
function labelled(lines, labels) {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^[\s•\-*]*([^:：]{2,30})\s*[:：]\s*(.*)$/);
    if (m && labels.includes(plain(m[1]))) {
      const v = m[2].trim() || (lines[i + 1] && !headingOf(lines[i + 1]) ? lines[i + 1].trim() : '');
      if (v) return v;
    }
  }
  return null;
}

const JOB_WORDS = /(nhan vien|chuyen vien|truong|giam sat|ky su|lap trinh|thuc tap|quan ly|ke toan|developer|engineer|manager|executive|specialist|intern|designer|analyst|leader|marketing|sales)/;
const looksLikeName = (line) => /^\p{Lu}[\p{L}'.]*(\s+\p{Lu}[\p{L}'.]*){1,5}$/u.test(line)
  && !headingOf(line) && !JOB_WORDS.test(plain(line)) && !/^(curriculum vitae|resume|so yeu ly lich|ho so)/.test(plain(line));

function toDate(s) {
  const m = s?.match(/(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1940 || y > 2015) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const block = (a, max = 2000) => (a?.length ? a.join('\n').slice(0, max) : null);

export function parseCv(text) {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const flat = lines.join('\n');
  const sec = sections(lines);

  const nameIdx = lines.slice(0, 12).findIndex(looksLikeName);
  const fullName = labelled(lines, ['ho ten', 'ho va ten', 'full name', 'name']) ?? (nameIdx >= 0 ? lines[nameIdx] : null);
  const phone = [...flat.matchAll(/(?:\+?84|\(\+84\)|0)[ .\-]?\d(?:[ .\-]?\d){7,9}/g)]
    .map((m) => m[0].replace(/[^\d+]/g, '')).find((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 12) ?? null;
  const years = plain(flat).match(/(\d{1,2}(?:[.,]\d)?)\s*\+?\s*(?:nam kinh nghiem|years? (?:of )?(?:work(?:ing)? )?experience)/);
  const after = nameIdx >= 0 ? lines[nameIdx + 1] : null;

  return {
    full_name: fullName?.slice(0, 120) ?? null,
    email: flat.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? null,
    phone,
    dob: toDate(labelled(lines, ['ngay sinh', 'sinh ngay', 'date of birth', 'dob', 'birthday']) ?? lines.slice(0, 12).find((l) => toDate(l))),
    gender: labelled(lines, ['gioi tinh', 'gender', 'sex'])?.slice(0, 20) ?? null,
    address: labelled(lines, ['dia chi', 'noi o', 'address'])?.slice(0, 300) ?? null,
    linkedin: flat.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%\-]+/i)?.[0] ?? null,
    position: (labelled(lines, ['vi tri ung tuyen', 'vi tri', 'position', 'applying for']) ?? (after && JOB_WORDS.test(plain(after)) ? after : null))?.slice(0, 150) ?? null,
    years_experience: years ? Number(years[1].replace(',', '.')) : null,
    education: block(sec.education),
    experience: block(sec.experience, 4000),
    skills: block(sec.skills),
    languages: block(sec.languages, 500),
    certificates: block(sec.certificates, 1000),
  };
}
