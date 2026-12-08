// Đọc CV dạng PDF → các trường cho bảng dim_candidate.
// Đọc theo vị trí và cỡ chữ trên trang (CV nhiều cột, tiêu đề giãn chữ), không theo thứ tự lưu trong file.
// Chỉ lấy thông tin nhìn thấy trong CV; không suy đoán, thiếu thì để null.
// PDF dạng ảnh (scan) không có lớp chữ nên không đọc được (chưa có OCR).
import { getDocumentProxy } from 'unpdf';

/** → [{ text, x, y, size, end }] : các cụm chữ liền nhau; y tăng dần từ trên xuống, nối qua các trang. */
export async function pdfSegments(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0 });
  const segments = [];
  let offset = 0;
  for (let p = 1; p <= Math.min(pdf.numPages, 10); p++) {
    const page = await pdf.getPage(p);
    const top = page.view[3];
    const items = (await page.getTextContent()).items
      .filter((i) => i.str?.trim())
      .map((i) => ({ text: i.str, x: i.transform[4], y: offset + top - i.transform[5], size: Math.hypot(i.transform[2], i.transform[3]), w: i.width }))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const it of items) {
      const row = rows.at(-1);
      if (row && it.y - row[0].y <= 3) row.push(it); else rows.push([it]);
    }
    for (const row of rows) {
      let seg = null;
      for (const it of row.sort((a, b) => a.x - b.x)) {
        const gap = seg ? it.x - seg.end : 0;
        // Khoảng trống lớn, hoặc đổi cỡ chữ → cụm khác (cột khác / trường khác).
        if (seg && gap < it.size * 0.9 && Math.abs(it.size - seg.size) < 2) {
          seg.text += (gap > it.size * 0.15 ? ' ' : '') + it.text;
          seg.end = it.x + it.w;
        } else {
          seg = { text: it.text, x: it.x, y: row[0].y, size: it.size, end: it.x + it.w };
          segments.push(seg);
        }
      }
    }
    offset += top;
  }
  return segments.map((s) => ({ ...s, text: s.text.normalize('NFC').replace(/\s+/g, ' ').trim() })).filter((s) => s.text);
}

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const squash = (s) => plain(s).replace(/[^a-z]/g, '');

// ── Tiêu đề mục (so khớp không dấu, bỏ khoảng trắng nên nhận cả "E D U C A T I O N") ──
const HEADINGS = {
  education: ['hocvan', 'trinhdohocvan', 'quatrinhhoctap', 'daotao', 'education', 'academicbackground', 'educationalbackground', 'qualifications'],
  experience: ['kinhnghiem', 'kinhnghiemlamviec', 'quatrinhlamviec', 'quatrinhcongtac', 'lichsulamviec', 'experience', 'experiences', 'workexperience', 'workingexperience',
    'professionalexperience', 'employmenthistory', 'workhistory', 'careerhistory', 'internship', 'internships'],
  skills: ['kynang', 'cackynang', 'kynangchuyenmon', 'kynangmem', 'kynangcung', 'kynangtinhoc', 'tinhoc', 'skills', 'skill', 'technicalskills', 'softskills',
    'hardskills', 'keyskills', 'coreskills', 'coreskill', 'professionalskills', 'competencies', 'corecompetencies', 'expertise', 'skillsandtools', 'tools'],
  languages: ['ngoaingu', 'ngonngu', 'languages', 'language', 'foreignlanguages'],
  certificates: ['chungchi', 'bangcapvachungchi', 'certificates', 'certificate', 'certifications', 'certification', 'certificatecompleted', 'certificatescompleted',
    'coursesandcertificates', 'courses', 'licensesandcertifications'],
  contact: ['thongtincanhan', 'personalinformation', 'thongtinlienhe', 'lienhe', 'contact', 'contacts'],
  other: ['muctieu', 'muctieunghenghiep', 'gioithieu', 'gioithieubanthan', 'objective', 'careerobjective', 'summary', 'professionalsummary', 'profile', 'aboutme', 'about',
    'hoatdong', 'activities', 'duan', 'duanthamgia', 'projects', 'project', 'personalprojects', 'references', 'reference', 'nguoithamchieu', 'sothich', 'interests', 'hobbies', 'giaithuong', 'awards', 'honorsandawards', 'achievements', 'thongtinthem'],
};

function headingOf(seg, segments) {
  if (seg.text.length > 60) return null;
  const key = squash(seg.text.replace(/&/g, 'and'));
  if (!key) return null;
  // "Languages: ..." bên trong mục kỹ năng là nhãn, không phải tiêu đề.
  if (/[:：]$/.test(seg.text) && segments.some((o) => o !== seg && Math.abs(o.y - seg.y) <= 3 && o.x > seg.end && o.x - seg.end < 150)) return null;
  const exact = Object.keys(HEADINGS).find((k) => HEADINGS[k].includes(key));
  if (exact) return exact;
  // Tiêu đề ghép viết HOA, ví dụ "KINH NGHIỆM & DỰ ÁN".
  if (seg.text === seg.text.toUpperCase() && seg.text.split(' ').length <= 12 && key.length <= 40) {
    if (/experience|kinhnghiem/.test(key)) return 'experience';
    if (/education|hocvan/.test(key)) return 'education';
    if (/skill|kynang/.test(key)) return 'skills';
    if (/certifi|chungchi/.test(key)) return 'certificates';
  }
  return null;
}

/** Gom nội dung dưới mỗi tiêu đề, trong đúng cột của nó. */
function readSections(segments) {
  const heads = segments.map((s) => ({ s, kind: headingOf(s, segments) })).filter((h) => h.kind);
  const out = {};
  const used = new Set(heads.map((h) => h.s));
  for (const { s: h, kind } of heads) {
    const below = heads.filter(({ s }) => s.y > h.y + 3 && Math.abs(s.x - h.x) < 100);
    // Tiêu đề thấp hơn ở cột trái cũng kết thúc mục này nếu bên dưới nó có dòng chữ chạy tràn qua cột đang xét.
    const wide = heads.filter(({ s: f }) => f.y > h.y + 3 && f.x < h.x - 100
      && segments.some((o) => o.y > f.y && o.x < h.x - 10 && o.end > h.x + 10));
    const bottom = Math.min(Infinity, ...[...below, ...wide].map(({ s }) => s.y));
    const beside = heads.filter(({ s }) => Math.abs(s.x - h.x) >= 100);
    let left = 0, right = Infinity;
    if (beside.length) {
      const near = beside.filter(({ s }) => s.y > h.y - 6 && s.y < bottom);
      right = Math.min(Infinity, ...near.filter(({ s }) => s.x > h.x).map(({ s }) => s.x - 5));
      if (beside.some(({ s }) => s.x < h.x)) left = h.x - 25;
    }
    const content = segments.filter((s) => !used.has(s) && s.y > h.y + 3 && s.y < bottom - 3 && s.x >= left && s.x < right);
    if (kind === 'other' || !content.length) continue;
    const rows = [];
    for (const s of content.sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.at(-1);
      if (row && Math.abs(s.y - row.y) <= 3) row.text += ` ${s.text}`; else rows.push({ y: s.y, text: s.text });
    }
    (out[kind] ??= []).push(...rows.map((r) => r.text));
  }
  return out;
}

/** "Nhãn: giá trị", hoặc nhãn một ô và giá trị ở ô bên phải. */
function labelled(segments, labels) {
  const keys = labels.map(squash);
  for (const s of segments) {
    const m = s.text.match(/^[\s•\-*]*([^:：]{2,30})\s*[:：]\s*(.*)$/);
    const label = squash(m ? m[1] : s.text);
    if (!keys.includes(label)) continue;
    if (m?.[2]?.trim()) return m[2].trim();
    const next = segments.filter((o) => o !== s && Math.abs(o.y - s.y) <= 3 && o.x > s.x).sort((a, b) => a.x - b.x)[0];
    const v = next?.text.replace(/^[:：]\s*/, '').trim();
    if (v) return v;
  }
  return null;
}

const JOB = /\b(nhan vien|chuyen vien|truong (phong|nhom)|giam sat|ky su|lap trinh|thuc tap|quan ly|ke toan|tro ly|giang vien|developer|engineer|manager|executive|specialist|intern|internship|designer|analyst|leader|marketing|sales|trainer|consultant|assistant|officer|accountant|recruiter|tester|collaborator|freelancer|fresher|data entry)\b/;
const NOT_NAME = /\b(university|college|school|academy|institute|company|corporation|jsc|ltd|group|bank|project|fundamentals|certificate|course|server|system|dai hoc|cao dang|truong|cong ty|ngan hang|curriculum|vitae|resume|so yeu|ho so|ung tuyen|thanh pho|city|district|street|quan|phuong|duong|data|power|microsoft|google|english|tieng)\b/;

/** Tên: cụm 2–6 từ viết hoa; ưu tiên khớp với email, rồi tới cỡ chữ lớn và vị trí đầu trang. */
function findName(segments, email, headSet) {
  const mail = squash(email?.split('@')[0] ?? '');
  const maxSize = Math.max(...segments.map((s) => s.size));
  let best = null, bestScore = 0;
  for (const s of segments) {
    const text = s.text.replace(/\s*[-|,(].*$/, '').trim();
    if (headSet.has(s) || !/^[\p{L}'.]+( [\p{L}'.]+){1,5}$/u.test(text)) continue;
    const words = text.split(' ');
    if (!words.every((w) => w[0] === w[0].toUpperCase()) || words.filter((w) => w.length === 1).length > 1) continue;
    const p = plain(text);
    if (NOT_NAME.test(p) || JOB.test(p)) continue;
    const inMail = mail ? words.filter((w) => squash(w).length > 1 && mail.includes(squash(w))).length : 0;
    const score = inMail * 20 + (s.size / maxSize) * 30 + (s.y < 200 ? 15 : 0) + (/^(nguyen|tran|le|pham|hoang|huynh|vo|vu|phan|truong|dang|bui|do|ho|ngo|duong|ly|dinh|mai|trinh|dao|luong)\b/.test(p) ? 15 : 0);
    if (score > bestScore) { best = text; bestScore = score; }
  }
  return bestScore >= 25 ? best : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function toDate(str) {
  if (!str) return null;
  const s = plain(str).replace(/thang|nam/g, '/').replace(/^ngay\s*/, '');
  let d, mo, y, m;
  if ((m = s.match(/(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4})/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/\b([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})/))) [d, mo, y] = [+m[2], MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[3]];
  else if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?,? (\d{4})/))) [d, mo, y] = [+m[1], MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[3]];
  else return null;
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1950 || y > 2012) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const PLACE = /(ho chi minh|hcmc|tp\.? ?hcm|ha noi|hanoi|da nang|can tho|hai phong|binh duong|dong nai|\bquan \d|\bdistrict\b|\bward\b|\bphuong\b|\bstreet\b|\bcity\b|viet ?nam$)/;
const block = (a, max = 2000) => (a?.length ? a.join('\n').slice(0, max) : null);

export function parseCv(segments) {
  const ordered = [...segments].sort((a, b) => a.y - b.y || a.x - b.x);
  const flat = ordered.map((s) => s.text).join('\n');
  const sec = readSections(ordered);
  const headSet = new Set(ordered.filter((s) => headingOf(s, ordered)));

  const email = flat.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? null;
  const fullName = labelled(ordered, ['họ tên', 'họ và tên', 'full name', 'name']) ?? findName(ordered, email, headSet);
  const phone = [...flat.matchAll(/(?:\(\+?84\)|\+?84|\(?0)\)?[ .\-]?\d(?:[ .\-()]{0,2}\d){7,9}/g)]
    .map((m) => m[0].replace(/[^\d+]/g, '')).find((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 12) ?? null;
  const years = plain(flat).match(/(\d{1,2}(?:[.,]\d)?)\s*\+?\s*(?:nam kinh nghiem|years? (?:of )?(?:work(?:ing)? )?experience)/);

  const nameSeg = fullName && ordered.find((s) => s.text.startsWith(fullName));
  // Chức danh ứng tuyển: ghi rõ, hoặc dòng ngay dưới tên.
  const title = nameSeg && ordered.find((s) => s.y > nameSeg.y && s.y - nameSeg.y < 45 && Math.abs(s.x - nameSeg.x) < 120 && s.text.length < 60 && JOB.test(plain(s.text)));
  const header = ordered.filter((s) => !headSet.has(s) && s.y < (Math.min(Infinity, ...[...headSet].map((h) => h.y)) || 200));
  const place = [...header, ...(sec.contact ?? []).map((text) => ({ text }))].find((s) => s.text.length < 120 && PLACE.test(plain(s.text)) && !NOT_NAME.test(plain(s.text).replace(/thanh pho|city|district|street|quan|phuong|duong/g, '')));
  const bare = ordered.find((s) => s.text.length <= 22 && toDate(s.text));

  return {
    full_name: fullName?.slice(0, 120) ?? null,
    email,
    phone,
    dob: toDate(labelled(ordered, ['ngày sinh', 'sinh ngày', 'date of birth', 'dob', 'birthday', 'birth date'])) ?? toDate(bare?.text),
    gender: (labelled(ordered, ['giới tính', 'gender', 'sex']) ?? ordered.find((s) => /^(nam|nu|male|female)$/.test(plain(s.text)) && s.y < 250)?.text)?.slice(0, 20) ?? null,
    address: (labelled(ordered, ['địa chỉ', 'nơi ở', 'chỗ ở hiện tại', 'address', 'location']) ?? place?.text)?.slice(0, 300) ?? null,
    linkedin: flat.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%\-]+/i)?.[0] ?? null,
    position: (labelled(ordered, ['vị trí ứng tuyển', 'vị trí', 'position', 'applying for', 'job title']) ?? title?.text)?.slice(0, 150) ?? null,
    years_experience: years ? Number(years[1].replace(',', '.')) : null,
    education: block(sec.education),
    experience: block(sec.experience, 4000),
    skills: block(sec.skills),
    languages: block(sec.languages, 500),
    certificates: block(sec.certificates, 1000),
  };
}
