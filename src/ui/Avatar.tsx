import type { CSSProperties } from 'react';
import { initials } from '../features/format';

export function Avatar({ name, color, size = 40 }: { name: string; color: string; size?: number }) {
  return (
    <span
      className="avatar"
      style={{ '--c': color, width: size, height: size, fontSize: Math.round(size * 0.36) } as CSSProperties}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
