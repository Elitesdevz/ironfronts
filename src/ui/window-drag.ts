import './styles/window-drag.css';

const HANDLE = '[data-window-drag-handle]';
const CONTROL = 'button, a[href], input, select, textarea, label, [role="button"], [contenteditable]';
const X = '--ifg-window-drag-x';
const Y = '--ifg-window-drag-y';

function offset(panel: HTMLElement, axis: string): number {
  return parseFloat(panel.style.getPropertyValue(axis)) || 0;
}

function move(panel: HTMLElement, x: number, y: number): void {
  panel.dataset.windowMoved = '';
  panel.style.setProperty(X, `${x}px`);
  panel.style.setProperty(Y, `${y}px`);
}

function limits(panel: HTMLElement, x: number, y: number) {
  const rect = panel.getBoundingClientRect();
  const toolbar = panel.querySelector<HTMLElement>('[data-window-drag-toolbar]');
  const toolbarBounds = toolbar?.getClientRects().length ? toolbar.getBoundingClientRect() : rect;
  const { clientWidth, clientHeight } = document.documentElement;
  return {
    minX: x - Math.min(rect.left, toolbarBounds.left),
    maxX: x + clientWidth - Math.max(rect.right, toolbarBounds.right),
    minY: y - Math.min(rect.top, toolbarBounds.top),
    maxY: y + clientHeight - Math.max(rect.bottom, toolbarBounds.bottom),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

let watchingViewport = false;
function watchViewport(): void {
  if (watchingViewport) return;
  watchingViewport = true;
  window.addEventListener('resize', () => {
    for (const panel of document.querySelectorAll<HTMLElement>('[data-window-moved]')) {
      if (!panel.getClientRects().length) {
        // Reopening a hidden window starts from its responsive layout.
        delete panel.dataset.windowMoved;
        panel.style.removeProperty(X);
        panel.style.removeProperty(Y);
        continue;
      }
      const x = offset(panel, X), y = offset(panel, Y);
      const bounds = limits(panel, x, y);
      move(panel, clamp(x, bounds.minX, bounds.maxX), clamp(y, bounds.minY, bounds.maxY));
    }
  });
}

/** Use pointer capture on the window itself so a live header can be re-rendered during a drag. */
export function bindWindowDrag(panel: HTMLElement, header?: HTMLElement): void {
  if (header) header.dataset.windowDragHandle = '';
  if (panel.hasAttribute('data-draggable-window')) return;
  panel.dataset.draggableWindow = '';

  let drag: { id: number; pointerX: number; pointerY: number; x: number; y: number; bounds: ReturnType<typeof limits> } | undefined;
  panel.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || drag || !(event.target instanceof Element)) return;
    const handle = event.target.closest(HANDLE);
    if (handle?.closest('[data-draggable-window]') !== panel || event.target.closest(CONTROL)) return;
    const x = offset(panel, X), y = offset(panel, Y);
    drag = { id: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, x, y, bounds: limits(panel, x, y) };
    panel.setPointerCapture(event.pointerId);
  });
  panel.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.pointerX, dy = event.clientY - drag.pointerY;
    if (!panel.hasAttribute('data-window-dragging') && Math.hypot(dx, dy) < 4) return;
    panel.dataset.windowDragging = '';
    const { bounds } = drag;
    move(panel, clamp(drag.x + dx, bounds.minX, bounds.maxX), clamp(drag.y + dy, bounds.minY, bounds.maxY));
    watchViewport();
  });
  panel.addEventListener('lostpointercapture', (event) => {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    delete panel.dataset.windowDragging;
  });
}
