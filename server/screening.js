// Sàng lọc ứng viên: đối chiếu CV với từ khóa của vị trí → điểm 0–100 và nhóm ưu tiên 1/2/3.
// Chỉ là gợi ý thứ tự đọc; HR chỉnh được từ khóa và tự đặt lại nhóm cho từng người.
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

const KNOWN = ['Python', 'Java', 'JavaScript', 'TypeScript', 'Node.js', 'React', 'Go', 'C#', 'C++', 'PHP', 'SQL', 'PostgreSQL', 'MySQL', 'Docker', 'Kubernetes', 'AWS',
  'microservice', 'message queue', 'fintech', 'API', 'ETL', 'Power BI', 'Excel', 'SAP', 'MISA', 'SEO', 'Google Ads', 'Facebook Ads', 'content', 'marketing', 'Photoshop',
  'kế toán', 'thuế', 'báo cáo tài chính', 'bán hàng', 'telesales', 'chăm sóc khách hàng', 'giao tiếp', 'thuyết trình', 'làm việc nhóm', 'quản lý kho', 'xe nâng',
  'tuyển dụng', 'đào tạo', 'tiếng Anh', 'tiếng Trung', 'tiếng Nhật'];

const hasWord = (haystack, word) => new RegExp(`(^|[^a-z0-9])${plain(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`).test(haystack);

export function suggestKeywords(text) {
  const p = plain(text);
  return KNOWN.filter((k) => hasWord(p, k)).slice(0, 15).join(', ');
}

export const keywordList = (s) => [...new Set(String(s ?? '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 30);

export const minYears = (text) => Number(plain(text).match(/(\d{1,2})\s*\+?\s*(?:nam|years?)(?![a-z])/)?.[1] ?? 0) || null;

/** → { score, tier, matched, missing } ; score null khi chưa có tiêu chí. */
export function screen(candidate, keywords, years) {
  const haystack = plain([candidate.cv_text, candidate.position, candidate.skills, candidate.experience, candidate.education, candidate.certificates, candidate.languages].join('\n'));
  const matched = keywords.filter((k) => hasWord(haystack, k));
  const missing = keywords.filter((k) => !matched.includes(k));
  let total = keywords.length, got = matched.length;
  // Số năm chỉ tính khi CV có ghi; không ghi thì không cộng, không trừ.
  if (years && candidate.years_experience !== null) {
    total++;
    if (candidate.years_experience >= years) { got++; matched.push(`≥ ${years} năm`); } else missing.push(`≥ ${years} năm`);
  }
  const score = total ? Math.round((got / total) * 100) : null;
  const auto = score === null ? null : score >= 70 ? 1 : score >= 40 ? 2 : 3;
  return { score, tier: candidate.priority ?? auto, matched, missing };
}
