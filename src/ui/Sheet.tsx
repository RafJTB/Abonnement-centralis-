import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Titre masqué visuellement (l'en-tête est porté par le contenu). */
  hideTitle?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  /** drawer : panneau latéral pleine hauteur (assistant). */
  variant?: 'drawer';
}

const CLOSE_MS = 220;

/**
 * Panneau qui monte du bas sur mobile, fenêtre centrée sur grand écran.
 * Repose sur <dialog> : focus piégé, Échap et arrière-plan inerte gérés par le navigateur.
 */
export function Sheet({ open, onClose, title, hideTitle, children, footer, variant }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      const t = window.setTimeout(() => {
        ref.current?.close();
        setMounted(false);
        setClosing(false);
      }, CLOSE_MS);
      return () => window.clearTimeout(t);
    }
  }, [open, mounted]);

  useEffect(() => {
    const d = ref.current;
    if (mounted && d && !d.open) d.showModal();
  }, [mounted]);

  if (!mounted) return null;

  return (
    <dialog
      ref={ref}
      className={`sheet ${variant ?? ''} ${closing ? 'is-closing' : ''}`}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Clic sur le fond (hors du panneau) : fermeture
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-panel">
        <div className="sheet-grab" aria-hidden="true" />
        <header className={`sheet-head ${hideTitle ? 'sr-only-head' : ''}`}>
          <h2 id="sheet-title" className={hideTitle ? 'sr-only' : ''}>
            {title}
          </h2>
          <button type="button" className="icon-btn ghost sheet-close" onClick={onClose} aria-label="Fermer">
            <Icon name="x" size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
