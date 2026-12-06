// Scroll reveal: page sections and cards rise in as they enter the viewport. Purely visual; content is in the DOM from the start.
// Skipped entirely when the visitor prefers reduced motion. Anything inside a dialog is left alone.
import { useEffect } from 'react';

const SEL = '.band, .tile, .irow, .choice, .stat-row > *, .route-steps li, .stay-list li, .place-results a, .review-list > *, .proposal, .locked-card, .facts > div';

export default function Reveal() {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('rv-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -5% 0px', threshold: 0.04 });
    let t;
    const scan = () => document.querySelectorAll(SEL).forEach((el) => {
      if (el.dataset.rv || el.closest('[role=dialog]')) return;
      el.dataset.rv = '1';
      const sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty('--rv-i', String(Math.min(sib, 6)));
      el.classList.add('rv');
      io.observe(el);
    });
    scan();
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 60); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); io.disconnect(); clearTimeout(t); };
  }, []);
  return null;
}
