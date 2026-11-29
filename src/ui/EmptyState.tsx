import type { ReactNode } from 'react';

/** Petit dessin aux couleurs du thème : une pile de cartes d'abonnement. */
function Illustration() {
  return (
    <svg width="168" height="116" viewBox="0 0 168 116" fill="none" aria-hidden="true" className="empty-art">
      <rect x="34" y="14" width="100" height="62" rx="14" fill="rgb(var(--accent-rgb) / .14)" stroke="rgb(var(--accent-rgb) / .35)" />
      <rect x="22" y="30" width="124" height="70" rx="16" fill="var(--glass-strong)" stroke="var(--line-2)" />
      <rect x="36" y="46" width="26" height="26" rx="8" fill="url(#g1)" />
      <rect x="72" y="50" width="48" height="7" rx="3.5" fill="rgb(var(--ov) / .22)" />
      <rect x="72" y="62" width="30" height="6" rx="3" fill="rgb(var(--ov) / .12)" />
      <rect x="36" y="82" width="96" height="6" rx="3" fill="rgb(var(--ov) / .08)" />
      <rect x="36" y="82" width="58" height="6" rx="3" fill="url(#g2)" />
      <circle cx="140" cy="22" r="13" fill="url(#g1)" />
      <path d="M140 16v12M134 22h12" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#8b93ff" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#60a5fa" />
          <stop offset="1" stopColor="#818cf8" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function EmptyState({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty glass">
      <Illustration />
      <h2 className="empty-title">{title}</h2>
      <p className="empty-text">{text}</p>
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}
