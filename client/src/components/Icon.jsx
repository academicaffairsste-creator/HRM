// Bộ biểu tượng dùng chung: lưới 24px, nét 1.7, bo tròn (cùng phong cách với NavIcon).
const P = {
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: <><path d="M12 3.8 2.9 19.5h18.2z" /><path d="M12 10v4.5M12 17.2v.1" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2.8" /><path d="m3.6 7.6 8.4 5.6 8.4-5.6" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.8" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.8 20c.6-3.4 3-5.2 6.2-5.2s5.6 1.8 6.2 5.2" /><circle cx="17.5" cy="9" r="2.6" /><path d="M16.6 14.3c2.8-.3 4.7 1.3 5.1 4.3" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>,
  book: <><path d="M4 5.5A2 2 0 0 1 6 3.5h13V17H6.5A2.5 2.5 0 0 0 4 19.5z" /><path d="M4 19.5A2 2 0 0 0 6 21.5h13V17M8.5 7.5h6" /></>,
  file: <><path d="M7 3.5h7.5L19 8v12.5H7z" /><path d="M14.5 3.5V8H19M9.5 13h6M9.5 16.5h6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <><path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5z" /><path d="m14.5 6 3.5 3.5" /></>,
  trash: <path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 13h8.4L17 7" />,
  phone: <path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5 5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 5.5a2 2 0 0 1 2-2z" />,
  arrowLeft: <path d="M19 12H5m6-6-6 6 6 6" />,
  arrowRight: <path d="M5 12h14m-6-6 6 6-6 6" />,
  arrowUp: <path d="M12 19V5m-6 6 6-6 6 6" />,
  arrowDown: <path d="M12 5v14m-6-6 6 6 6-6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  spark: <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  grip: <><circle cx="9" cy="6" r="1.2" /><circle cx="15" cy="6" r="1.2" /><circle cx="9" cy="12" r="1.2" /><circle cx="15" cy="12" r="1.2" /><circle cx="9" cy="18" r="1.2" /><circle cx="15" cy="18" r="1.2" /></>,
  upload: <path d="M12 16V4m-5 5 5-5 5 5M5 20h14" />,
  download: <path d="M12 4v12m-5-5 5 5 5-5M5 20h14" />,
  chart: <path d="M4 20h16M7 20v-7M12 20V6M17 20V10" />,
  inbox: <><path d="M3.5 13.5 6 5.5h12l2.5 8" /><path d="M3.5 13.5v5a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-5h-5l-1 2.5h-5l-1-2.5z" /></>,
  refresh: <path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15m0 5v-5h-5" />,
  sortUp: <path d="m7 14 5-5 5 5" />,
  sortDown: <path d="m7 10 5 5 5-5" />,
};

/** `inline`: nằm trong dòng chữ (căn giữa theo chữ, cách chữ một khoảng nhỏ). */
export default function Icon({ name, size = 18, inline = false, className = '', ...rest }) {
  return (
    <svg className={`icn ${inline ? 'inline' : ''} ${className}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {P[name]}
    </svg>
  );
}
export const hasIcon = (name) => typeof name === 'string' && name in P;
