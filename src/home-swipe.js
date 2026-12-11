// Pure gesture classification; vertical intent stays locked until touch ends.
export function swipeIntent(dx,dy,previous=null,threshold=12){
 if(previous)return previous;
 if(!Number.isFinite(dx)||!Number.isFinite(dy))return 'vertical';
 const x=Math.abs(dx),y=Math.abs(dy);
 if(Math.max(x,y)<threshold)return null;
 if(y>=x)return 'vertical';
 if(x>1.55*y)return 'horizontal';
 return null;
}
export function swipeDayOffset(dx,dy,ms,intent,minDistance=55){
 if(![dx,dy,ms,minDistance].every(Number.isFinite)||ms<0||ms>1200||minDistance<=0||intent==='vertical'||Math.abs(dx)<minDistance||Math.abs(dx)<=1.55*Math.abs(dy))return 0;
 return dx<0?1:-1;
}
/**
 * Home-wide iPhone swipe navigation. The handler lives at app level, so swipes
 * work over cards, full-card overlay buttons, graphs, headings, and whitespace.
 * It intentionally leaves native editing controls and modal interactions alone.
 */
const installedSwipeRoots = new WeakMap();
const consumedSwipeEnds = new WeakSet();
export function installHomeSwipe({root, isHome, changeDay, minDistance = 55}) {
  if (!root || typeof isHome !== 'function' || typeof changeDay !== 'function') return () => {};
  installedSwipeRoots.get(root)?.();
  let start = null;
  let suppressUntil = 0;
  let suppressClickOwner = null;

  function onStart(event) {
    start = null;
    suppressClickOwner=null; // A new deliberate tap must not be swallowed.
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
    start = {x:touch.clientX, y:touch.clientY, started:performance.now(), target:el, id:touch.identifier, intent:null};
  }

  function onMove(event) {
    if(!start)return;
    if(!isHome()||event.touches.length!==1||event.touches[0].identifier!==start.id){start=null;return;}
    const t=event.touches[0];
    start.intent=swipeIntent(t.clientX-start.x,t.clientY-start.y,start.intent);
  }
  function onEnd(event) {
    if (!start || !isHome() || event.changedTouches.length !== 1 || event.touches.length) {
      start = null;
      return;
    }
    const touch = event.changedTouches[0];
    if(touch.identifier!==start.id){start=null;return;}
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const ms = performance.now() - start.started;
    const owner = start.target.closest?.('button, a, summary, label, [role="button"]');
    const offset=swipeDayOffset(dx,dy,ms,start.intent,minDistance);
    start = null;
    if(!offset||document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))return;
    // A swipe that began over a full-card overlay must not also open that card.
    suppressUntil = performance.now() + 500;
    suppressClickOwner = owner || null;
    if(consumedSwipeEnds.has(event))return;
    consumedSwipeEnds.add(event);
    changeDay(offset);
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
  document.addEventListener('touchmove',onMove,{capture:true,passive:true});
  document.addEventListener('touchend', onEnd, {capture:true, passive:true});
  document.addEventListener('touchcancel', onCancel, {capture:true, passive:true});
  document.addEventListener('click', onClick, true);
  const dispose = () => {
    start=null;
    if(installedSwipeRoots.get(root)===dispose)installedSwipeRoots.delete(root);
    document.removeEventListener('touchstart', onStart, true);
    document.removeEventListener('touchmove',onMove,true);
    document.removeEventListener('touchend', onEnd, true);
    document.removeEventListener('touchcancel', onCancel, true);
    document.removeEventListener('click', onClick, true);
  };
  installedSwipeRoots.set(root,dispose);
  return dispose;
}
