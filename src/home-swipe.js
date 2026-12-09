/**
 * Home-wide iPhone swipe navigation. The handler lives at app level, so swipes
 * work over cards, full-card overlay buttons, graphs, headings, and whitespace.
 * It intentionally leaves native editing controls and modal interactions alone.
 */
export function installHomeSwipe({root, isHome, changeDay, minDistance = 55}) {
  if (!root || typeof isHome !== 'function' || typeof changeDay !== 'function') return () => {};
  let start = null;
  let suppressUntil = 0;
  let suppressClickOwner = null;

  function onStart(event) {
    start = null;
    if (!isHome() || event.touches.length !== 1 || !root.contains(event.target) ||
      document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    const el = event.target;
    // Selecting a date, editing a field, or moving a slider must never change days.
    if (el.closest?.('input, textarea, select, [contenteditable="true"], [role="slider"], .app-tabs, [data-no-swipe]')) return;
    // Preserve horizontal scrolling of charts/tables rather than turning it into a date change.
    for(let node=el;node&&node!==root;node=node.parentElement){
      if(node.scrollWidth>node.clientWidth+4&&/auto|scroll/.test(getComputedStyle(node).overflowX))return;
    }
    const touch = event.touches[0];
    // Preserve iOS's native left/right edge navigation gesture.
    if (touch.clientX < 18 || touch.clientX > window.innerWidth - 18) return;
    start = {x:touch.clientX, y:touch.clientY, started:performance.now(), target:el};
  }

  function onEnd(event) {
    if (!start || !isHome() || event.changedTouches.length !== 1 || event.touches.length) {
      start = null;
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const ms = performance.now() - start.started;
    const owner = start.target.closest?.('button, a, summary, label, [role="button"]');
    start = null;
    if (ms > 1200 || Math.abs(dx) < minDistance || Math.abs(dx) <= 1.55 * Math.abs(dy)) return;
    // A swipe that began over a full-card overlay must not also open that card.
    suppressUntil = performance.now() + 500;
    suppressClickOwner = owner || null;
    changeDay(dx < 0 ? 1 : -1);
  }

  function onCancel() { start = null; }
  function onClick(event) {
    if (!suppressClickOwner || performance.now() > suppressUntil) return;
    if (event.target === suppressClickOwner || suppressClickOwner.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClickOwner = null;
    }
  }

  document.addEventListener('touchstart', onStart, {capture:true, passive:true});
  document.addEventListener('touchend', onEnd, {capture:true, passive:true});
  document.addEventListener('touchcancel', onCancel, {capture:true, passive:true});
  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('touchstart', onStart, true);
    document.removeEventListener('touchend', onEnd, true);
    document.removeEventListener('touchcancel', onCancel, true);
    document.removeEventListener('click', onClick, true);
  };
}
