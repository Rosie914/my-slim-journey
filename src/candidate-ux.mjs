// Shared review helpers. Nutrition gaps are never silently converted to zero.
const required=['calories','protein_g','carbs_g','fat_g'];
export function mealReadiness(items){
 if(!Array.isArray(items)||items.length===0)return {ready:false,index:-1,field:null,message:'先加入至少一項食物'};
 if(items.length>100)return {ready:false,index:-1,field:null,message:'每餐最多 100 項食物，請先整理清單'};
 for(let i=0;i<items.length;i++){
  const item=items[i],name=typeof item?.food_name==='string'?item.food_name.trim():'';
  if(!name)return {ready:false,index:i,field:'food_name',message:'第 '+(i+1)+' 項尚未填食物名稱'};
  for(const field of required){if(typeof item[field]!=='number'||!Number.isFinite(item[field])||item[field]<0)return {ready:false,index:i,field,message:name+'：請補齊熱量及三大營養素（未知值不可當成 0）'};}
 }
 return {ready:true,index:-1,field:null,message:''};
}
// Only for read-only requests. A deadline releases the UI, not an authorization to retry writes.
export async function accountReadDeadline(task,timeoutMs=10000){
 let timer;try{return await Promise.race([Promise.resolve().then(task),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('查詢逾時，請重新整理')),timeoutMs)})]);}finally{clearTimeout(timer);}
}
