import type { ReactNode } from 'react';
import { useEffect, useEffectEvent, useId, useRef } from 'react';

interface StyleBDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Panel in the 3D office's direction B: a cream card under a walnut title bar, centred over the dimmed office. A
 *  modal dialog: it takes focus when it opens, keeps Tab inside, closes on Escape and hands focus back to whatever
 *  held it before. Keys are read on the document, since a control that unmounts under focus (a saved form) drops
 *  focus to the body. */
export function StyleBDialog({ isOpen, onClose, title, children }: StyleBDialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(() => onClose());

  useEffect(() => {
    if (!isOpen) return;
    const focusBeforeOpen = document.activeElement;
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      const isOutside = !(active instanceof Node) || !panel.contains(active) || active === panel;
      if (event.shiftKey && (isOutside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (isOutside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (focusBeforeOpen instanceof HTMLElement) focusBeforeOpen.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="style-b">
      <div className="style-b-backdrop" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="style-b-dialog"
      >
        <div className="style-b-dialog-header">
          <h2 id={titleId} className="style-b-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="style-b-button style-b-button-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="style-b-dialog-body">{children}</div>
      </div>
    </div>
  );
}
