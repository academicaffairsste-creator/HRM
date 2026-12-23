// Dấu hiệu và chữ "renova": một chữ r có chiếc lá nhỏ (ý "đổi mới"), dùng chung cho thanh bên, đăng nhập và favicon.
export function BrandMark({ size = 40 }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="currentColor" opacity=".16" />
      <path d="M17 35V16M17 24.5c0-5.5 3.6-8.5 9-8.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M27 31c0-6 4-9.5 10-9.5 0 6-3.5 10-10 9.5z" fill="var(--terra)" />
    </svg>
  );
}

export function Wordmark({ className = '' }) {
  return <span className={`wordmark ${className}`}>re<span>nova</span></span>;
}
