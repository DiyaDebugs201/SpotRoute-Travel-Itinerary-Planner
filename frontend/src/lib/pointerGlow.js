// Feeds the pointer position to the main call-to-action buttons (.btn-go) so their highlight can follow the mouse.
// One delegated listener, mouse only (touch and pen are ignored), skipped under prefers-reduced-motion. Nothing runs when the pointer is elsewhere.
export function initPointerGlow() {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  const ok = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !ok()) return;
    const b = e.target instanceof Element ? e.target.closest('.btn-go') : null;
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--mx', `${e.clientX - r.left}px`);
    b.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}
