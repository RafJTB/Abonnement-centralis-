import { useEffect } from 'react';

const SELECTOR = '.glass';

/**
 * Lueur qui suit la souris sur tous les panneaux en verre (souris uniquement).
 * La couleur vient de la variable --c du bloc, sinon de l'accent.
 */
export function useHoverGlow() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let current: HTMLElement | null = null;
    let frame = 0;

    const on = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR) ?? null;
        if (el !== current) {
          current?.classList.remove('is-glowing');
          current = el;
          el?.classList.add('is-glowing');
        }
        if (el) {
          const r = el.getBoundingClientRect();
          el.style.setProperty('--mx', `${e.clientX - r.left}px`);
          el.style.setProperty('--my', `${e.clientY - r.top}px`);
        }
      });
    };
    const leave = () => {
      current?.classList.remove('is-glowing');
      current = null;
    };
    window.addEventListener('pointermove', on, { passive: true });
    document.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', on);
      document.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(frame);
    };
  }, []);
}
