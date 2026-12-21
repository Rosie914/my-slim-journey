const normalize=text=>String(text??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
const shortDay=day=>day.slice(5).replace('-','/');

export function binMatches(rows,query,filter){
  const tokens=String(query||'').normalize('NFKC').split(/[\s,，、+]+/).map(normalize).filter(Boolean);
  return rows.filter(row=>{
    if(filter==='photo'&&!row.has_photo)return false;
    if(filter==='planned'&&!row.planned||filter==='eaten'&&row.planned)return false;
    const date=row.day,parts=date.split('-');
    const fields=[row.foods,row.kind,date,date.replaceAll('-','/'),shortDay(date),
      Number(parts[1])+'/'+Number(parts[2]),Number(parts[1])+'月'+Number(parts[2])+'日',row.time,
      row.planned?'未吃':'已吃',row.has_photo?'有照片':''].map(normalize);
    return tokens.every(t=>fields.some(x=>x.includes(t)));
  });
}

// The 21st row is a lookahead, not part of the current page. Offsets refer to
// rows read from the server, never to the number matching a local query.
export function binPages(read,live){
  const rows=[],seen=new Set();
  let offset=0,more=true,loading=false,failed=false;
  return {
    rows,get more(){return more},get loading(){return loading},get failed(){return failed},
    async fill(need,redraw){
      if(loading||!live())return;
      loading=true;failed=false;
      try{
        for(let i=0;i<5&&more&&need();i++){
          if(i===0)redraw();
          const data=await read(offset);
          if(!live())return;
          if(!Array.isArray(data)||data.some(x=>!x?.token))throw Error();
          const page=data.slice(0,20);
          for(const row of page)if(!seen.has(row.token)){seen.add(row.token);rows.push(row);}
          more=data.length>20;offset+=page.length;
        }
      }catch{failed=true;}
      finally{loading=false;if(live())redraw();}
    }
  };
}

export function mountBinSearch({panel,read,live,busy,types,dayLabel,clock,esc,move}){
  panel.innerHTML=`<div class="bin-filter" hidden>
    <input type="search" aria-label="搜尋已刪除的食物、餐別或日期" placeholder="食物、餐別或日期" maxlength="100" autocomplete="off" enterkeyhint="search">
    <select aria-label="篩選最近刪除"><option value="">全部</option><option value="eaten">已吃</option><option value="planned">未吃</option><option value="photo">有照片</option></select>
    </div><p role="status"></p><div data-bin-rows></div>
    <button data-bin-next type="button" hidden></button>`;
  const q=s=>panel.querySelector(s),input=q('input'),filter=q('select'),results=q('[data-bin-rows]'),status=q('p'),next=q('[data-bin-next]');
  const pages=binPages(async offset=>{
    const {data,error}=await read(offset);
    if(error||!Array.isArray(data))throw Error();
    return data.map(row=>{
      const at=new Date(row.eaten_at);
      return {...row,day:dayLabel(at),time:clock(at),kind:Object.hasOwn(types,row.meal_type)?types[row.meal_type]:'其他'};
    });
  },live);
  let limit=20;
  const filtered=()=>binMatches(pages.rows,input.value,filter.value);
  const need=()=>filtered().length<limit;
  function draw(){
    const matches=filtered(),more=matches.length>limit||pages.more;
    const searching=!!(input.value.trim()||filter.value);
    q('.bin-filter').hidden=pages.rows.length===0;
    status.textContent=pages.failed?'讀取中斷，請重試。':pages.loading?(searching?'正在搜尋較早的紀錄…':'正在讀取…'):
      !pages.rows.length?'目前沒有刪除的餐點':searching&&!matches.length?
      (pages.more?'已讀取的紀錄中尚未找到符合的餐點':'找不到符合的餐點'):
      (searching?'符合條件 '+Math.min(limit,matches.length)+' 筆':'')+(searching&&more?' · 還有較早的紀錄':'');
    results.innerHTML=matches.slice(0,limit).map(row=>`<article>
      <div><small>${esc(row.day.replaceAll('-','/'))} · ${esc(row.kind)} ${esc(row.time)}</small>
        <b>${esc(row.foods||'餐點')}</b><small>${row.planned?'未吃':'已吃'}${row.has_photo?' · 有照片':''}</small></div>
      <button type="button" data-restore="${esc(row.token)}" aria-label="復原 ${esc(row.foods||'餐點')}">復原</button>
      <details><summary>更多</summary><button type="button" data-purge="${esc(row.token)}">永久刪除</button></details>
    </article>`).join('');
    next.hidden=pages.loading||(!pages.failed&&!more);
    next.textContent=pages.failed?'重試':searching?'繼續搜尋較早紀錄':'載入更多';
  }
  function refresh(){
    limit=20;draw();void pages.fill(need,draw);
  }
  input.oninput=filter.onchange=refresh;
  panel.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||busy()||!live())return;
    if(b===next){
      if(!pages.failed&&filtered().length>=limit)limit+=20;
      draw();void pages.fill(need,draw);return;
    }
    if(b.dataset.restore)return void move('restore',b.dataset.restore,b);
    if(b.dataset.purge&&confirm('永久刪除這筆餐點及其照片？刪除後無法復原。'))void move('purge',b.dataset.purge,b);
  };
  return pages.fill(need,draw);
}
