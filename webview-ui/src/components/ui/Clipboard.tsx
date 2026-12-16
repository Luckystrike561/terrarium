import type { ReactNode } from 'react';
import { useEffect, useEffectEvent, useId, useRef } from 'react';

import { Button } from './Button.js';

interface ClipboardProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Panel styled as a clipboard lifted off the office HUD plank, anchored
 *  above it at the bottom-left rather than centered over the office. A modal
 *  dialog: it takes focus when it opens, keeps Tab inside, closes on Escape
 *  and hands focus back to whatever held it before. Keys are read on the
 *  document, since a control that unmounts under focus (a saved form) drops
 *  focus to the body. */
export function Clipboard({ isOpen, onClose, title, children }: ClipboardProps) {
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
    <>
      <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="fixed left-10 bottom-80 z-51 w-md max-w-[calc(100vw-20px)] wood-plank p-8 pt-18 outline-none"
      >
        <div aria-hidden className="absolute -top-8 left-1/2 -translate-x-1/2 w-88 h-20 metal-clip">
          <div className="mx-auto mt-4 w-40 h-6 bg-metal-dark" />
        </div>
        <div className="paper-sheet flex flex-col max-h-[calc(100vh-130px)]">
          <div className="flex items-center justify-between py-4 px-10 border-b-2 border-border">
            <span id={titleId} className="text-2xl">
              {title}
            </span>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              x
            </Button>
          </div>
          <div className="overflow-y-auto pixel-scrollbar py-4">{children}</div>
        </div>
      </div>
    </>
  );
}
