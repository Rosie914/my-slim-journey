export const PROJECT='https://dbqpodxesnhuyfabhind.supabase.co';
export const TABLES=Object.freeze([['meals','飲食'],['weight_logs','體重與體脂'],['activity_logs','活動'],['goal_stages','目標階段']]);
export function allowedRequest(raw,method='GET'){
 try{
 const u=new URL(raw);if(u.origin!==PROJECT||u.username||u.password||u.hash)return false;
 const m=String(method).toUpperCase();
 if(u.pathname==='/auth/v1/token')return m==='POST'&&u.searchParams.getAll('grant_type').length===1&&u.searchParams.get('grant_type')==='password';
 if(u.pathname==='/auth/v1/logout')return m==='POST';
 if(u.pathname==='/auth/v1/user')return m==='GET';
 return ['GET','HEAD'].includes(m)&&TABLES.some(([t])=>u.pathname==='/rest/v1/'+t);
 }catch{return false;}
}
export function validConfig(url,key){return url===PROJECT&&typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key);}
export function loginMessage(error){return error?.code==='invalid_credentials'?'正式帳號或密碼不符，請先確認原本 Slim Journey 是否能登入。':error?.code==='email_not_confirmed'?'請先完成原帳號的 Email 驗證。':'登入或連線未完成，請確認網路與原本帳號。';}
