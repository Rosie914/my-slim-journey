import {mountBinSearch} from './meal-bin-search.mjs';
// A rendered day and its charts share one result, including changes made in place.
const snapshots=new WeakMap();
export function rememberDay(host,date,rows){snapshots.set(host,{date,rows});}
export function rowsFor(host,date){const s=snapshots.get(host);return s?.date===date?s.rows:null;}

export function intakeState(meal,canToggle){
  if(!canToggle)return null;
  if(meal.source!=='planned')return 'planned';
  if(meal.photo_path)return 'ai_photo';
  return meal.meal_items?.some(x=>x.nutrition_source==='ai_estimate')?'ai_text':'manual';
}
export function dayPortions(unit,count){
  if(unit==='g'||unit==='ml')return ['半份','原份','1.5 份','2 份'];
  return [.5,1,1.5,2].map(mult=>{
    const n=Math.round(count*mult*10000)/10000;
    return n===.5?'半'+unit:n+' '+unit;
  });
}

export function makeBin({db,uid,diary,openView,esc,types,dayLabel,clock,busy,lock,redraw}){
  const box=diary.querySelector('#diaryDialogBody');
  const toast=diary.querySelector('[data-meal-toast]');
  const dialog=diary.querySelector('#diaryDialog');
  let timer,sequence=0;
  function hide(){clearTimeout(timer);toast.hidden=true;toast.replaceChildren();}
  function notice(text,token){
    hide();
    const msg=document.createElement('span');msg.textContent=text;toast.append(msg);
    if(token){
      const undo=document.createElement('button');
      undo.type='button';undo.textContent='復原';undo.dataset.undoMeal=token;
      undo.onclick=()=>void move('restore',token,undo);
      toast.append(undo);
    }
    toast.hidden=false;
    timer=setTimeout(hide,token?10000:3300);
  }
  async function list(){
    if(busy())return;
    hide();
    const request=++sequence;
    openView('bin','<section class="meal-bin"></section>');
    diary.querySelector('#diaryDialogTitle').textContent='最近刪除';
    diary.querySelector('#diaryDialogDate').textContent='復原後會回到原本的日期和餐別';
    const panel=box.querySelector('.meal-bin');
    const live=()=>diary.isConnected&&panel.isConnected&&dialog.open&&request===sequence;
    return mountBinSearch({panel,live,busy,types,dayLabel,clock,esc,move,
      read:offset=>db.rpc('msj_bin_list',{p_owner:uid,p_offset:offset})});
  }
  async function move(action,id,button){
    if(busy()||!diary.isConnected)return;
    lock(true);button.disabled=true;clearTimeout(timer);
    const inBin=button.closest('.meal-bin');
    if(inBin)inBin.inert=true;
    let relist=false;
    try{
      const {data,error}=await db.rpc('msj_bin_move',{p_owner:uid,p_id:id,p_action:action});
      if(error||!data?.token||!data.id||(action==='archive'?data.id:data.token)!==id)throw Error();
      if(!diary.isConnected)return;
      if(action==='purge'){
        if(data.photo_to_remove){
          const res=await db.storage.from('meal-photos').remove([data.photo_to_remove]);
          if(res.error){dialog.close();notice('餐點已移除，照片清除未確認');return;}
        }
        relist=true;
      }else{
        if(inBin)dialog.close();
        if(action==='archive')notice('已移到最近刪除',data.token);
        else notice('已復原到 '+dayLabel(new Date(data.eaten_at)));
        redraw(action,data);
      }
    }catch{
      const msg='操作未確認，請重新整理並查看最近刪除。';
      if(inBin){const node=box.querySelector('[role=status]');if(node)node.textContent=msg;}
      else {notice(msg);redraw('retry',{});}
    }finally{
      lock(false);button.disabled=false;
      if(inBin)inBin.inert=false;
      if(relist)void list();
    }
  }
  return {move,list,notice,hide};
}
