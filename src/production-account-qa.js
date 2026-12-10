import {createClient} from '@supabase/supabase-js';
import {PROJECT,TABLES,allowedRequest,validConfig,loginMessage} from './production-account-qa-policy.mjs';
const q=s=>document.querySelector(s),form=q('#login'),status=q('#status'),result=q('#result'),submit=q('#submit'),logout=q('#logout');
const url=import.meta.env.VITE_MSJ_QA_PROJECT_URL,key=import.meta.env.VITE_MSJ_QA_PUBLIC_KEY;
if(!validConfig(url,key)){status.textContent='正式會員驗證環境未設定，未連線。';submit.disabled=true;throw Error('QA configuration unavailable');}
const guardedFetch=(input,init={})=>{
 const raw=typeof input==='string'?input:input instanceof URL?input.href:input.url;
 const method=init.method??input?.method??'GET';
 if(!allowedRequest(raw,method))return Promise.reject(Error('QA request blocked'));
 return fetch(input,{...init,redirect:'error',cache:'no-store'});
};
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:guardedFetch}});
let busy=false;
function clearResult(){result.replaceChildren();result.hidden=true;}
form.onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;submit.disabled=true;clearResult();status.textContent='正在登入原本正式帳號…';
 const password=q('#password');const email=q('#email').value.trim();const secret=password.value;password.value='';
 try{
 const {error}=await db.auth.signInWithPassword({email,password:secret});if(error)throw error;
 const user=await db.auth.getUser();if(user.error||!user.data?.user?.id)throw Error('No verified user');
 const uid=user.data.user.id;form.hidden=true;logout.hidden=false;status.textContent='已登入原正式會員，正在核對紀錄…';
 const rows=await Promise.all(TABLES.map(async ([table,label])=>{
  try{const r=await db.from(table).select('id',{head:true,count:'exact'}).eq('user_id',uid).abortSignal(AbortSignal.timeout(10000));return [label,!r.error&&Number.isSafeInteger(r.count)&&r.count>=0?r.count:null];}catch{return [label,null];}
 }));
 const check=await db.auth.getUser();if(check.error||check.data?.user?.id!==uid)throw Error('Account changed');
 for(const [label,count] of rows){const row=document.createElement('li');const name=document.createElement('span');name.textContent=label;const val=document.createElement('strong');val.textContent=count===null?'無法讀取':count+' 筆';row.append(name,val);result.append(row);}
 result.hidden=false;status.textContent=rows.every(([,n])=>n!==null)?'原正式會員驗證成功。這些是目前帳號的雲端紀錄筆數。':'原正式會員已登入；部分紀錄尚無法核對。';
 }catch(error){clearResult();status.textContent=loginMessage(error);if(!form.hidden){await db.auth.signOut({scope:'local'}).catch(()=>{});}}finally{busy=false;submit.disabled=false;}
};
logout.onclick=async()=>{if(busy)return;busy=true;logout.disabled=true;try{const r=await db.auth.signOut({scope:'local'});if(r.error)throw r.error;clearResult();form.hidden=false;logout.hidden=true;status.textContent='已登出。';}catch{status.textContent='登出未確認，請關閉此頁。';}finally{busy=false;logout.disabled=false;}};
