import { useRef, type PointerEvent, type ReactElement, type ReactNode } from 'react';

/** Distance in px a finger must travel on the handle to open or close the drawer. */
const DRAG_THRESHOLD = 24;

/** Settings drawer for phones: drag the handle up or down, or tap it. */
export function Drawer({ open, setOpen, children }: { open: boolean; setOpen: (b: boolean) => void; children: ReactNode }): ReactElement {
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const onDown = (e: PointerEvent<HTMLButtonElement>): void => {
    start.current = e.clientY;
    dragged.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onUp = (e: PointerEvent<HTMLButtonElement>): void => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    start.current = null;
    if (Math.abs(dy) >= DRAG_THRESHOLD) {
      dragged.current = true;
      setOpen(dy < 0);
    }
  };
  return (
    <section className={open ? 'drawer open' : 'drawer'} aria-label="Tiroir de réglages">
      <button
        type="button"
        className="drawer-handle"
        aria-expanded={open}
        aria-controls="drawer-body"
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={() => {
          start.current = null;
        }}
        onClick={() => {
          // A drag already decided; the click that follows it is ignored.
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          setOpen(!open);
        }}
      >
        <span className="grip" aria-hidden="true" />
        {open ? 'Fermer les réglages' : 'Réglages'}
      </button>
      <div id="drawer-body" className="drawer-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

