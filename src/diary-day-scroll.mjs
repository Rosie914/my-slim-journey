/** Keep date navigation from pulling the reader to the calendar. */
export function createDiaryScrollGuard({overview,isCurrent=()=>overview?.isConnected,viewport=window,events=document,raf=fn=>requestAnimationFrame(fn),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}){
 let active=null;
 const eventTypes=['touchstart','pointerdown','wheel','keydown'];
 function cancel(){active?.(false);}
 function run(change){
  cancel();
  if(!overview||!isCurrent())return change();
  const x=viewport.scrollX,y=viewport.scrollY,prior=overview.style.minHeight;
  const height=Math.ceil(overview.getBoundingClientRect().height);
  overview.style.minHeight=`${Math.max(height,parseFloat(prior)||0)}px`;
  let done=false,timer=null;
  function release(restore){
   if(done)return;done=true;
   if(timer!==null)clearTimer(timer);
   for(const type of eventTypes)events.removeEventListener(type,onInput,true);
   overview.style.minHeight=prior;
   if(active===release)active=null;
   if(restore&&isCurrent())viewport.scrollTo(x,y);
  }
  function onInput(){release(false);}
  function settle(){if(!done)raf(()=>raf(()=>release(true)));}
  active=release;
  for(const type of eventTypes)events.addEventListener(type,onInput,{capture:true,passive:true});
  timer=setTimer(()=>release(true),4000);
  try{const result=change();Promise.resolve(result).then(settle,settle);return result;}
  catch(error){release(false);throw error;}
 }
 return {run,cancel};
}
