export function accountEnvironment(projectUrl){
 if(projectUrl==='https://dbqpodxesnhuyfabhind.supabase.co'||projectUrl==='https://dbqpodxesnhuyfabhind.supabase.co/')return 'production';
 if(projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co'||projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co/')return 'staging';
 return 'unknown';
}

export function canLinkOnWeb({projectUrl,origin,native=false,productionEnabled=false}={}){
 if(native)return false;
 const env=accountEnvironment(projectUrl);
 return env==='staging'?typeof origin==='string'&&origin.startsWith('https://')&&origin!=='https://my-slim-journey.vercel.app':env==='production'&&productionEnabled===true&&productionLinkOrigin(origin);
}

export function providerAvailability(settings,provider){
 if(!['google','apple'].includes(provider))return 'unknown';
 const value=settings?.external?.[provider];
 return value===true?'enabled':value===false?'disabled':'unknown';
}
export async function readProviderAvailability({projectUrl,key,provider,fetcher=fetch}){
 if(accountEnvironment(projectUrl)==='unknown'||!key||!['google','apple'].includes(provider))return 'unknown';
 try{
  const response=await fetcher(projectUrl.replace(/\/$/,'')+'/auth/v1/settings',{method:'GET',headers:{apikey:key},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return 'unknown';
  return providerAvailability(await response.json(),provider);
 }catch{return 'unknown';}
}

export function validateMemberPreview({mode,url,key}={}) {
 if(mode!=='YES')return true;
 return url==='https://dbqpodxesnhuyfabhind.supabase.co'&&typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key);
}

export function emailLoginMessage(error,environment){
 const code=error?.code;
 if(code==='invalid_credentials')return environment==='staging'?'測試帳號或密碼不符。原本 Slim Journey 會員請使用正式會員版。':'帳號或密碼不符，請確認原本的 Email 與密碼。';
 if(code==='email_not_confirmed')return '請先完成 Email 驗證。';
 if(code==='over_request_rate_limit'||error?.status===429)return '登入次數過多，請稍後再試。';
 return '登入未完成，請確認網路後重試。';
}

export function productionLinkOrigin(origin){return origin==='https://my-slim-journey.vercel.app'||origin==='https://my-slim-journey-git-qa-production-member-v403-nora-tseng.vercel.app';}

export function pendingIdentityForUser(pending,uid,now=Date.now()){
 return !!pending&&typeof uid==='string'&&pending.uid===uid&&['google','apple'].includes(pending.provider)&&Number.isFinite(pending.at)&&now>=pending.at&&now-pending.at<=15*60*1000;
}

export function memberSocialLoginAllowed({projectUrl,origin,native=false,provider,releaseEnabled=false,settings}){
 return !native&&releaseEnabled===true&&projectUrl==='https://dbqpodxesnhuyfabhind.supabase.co'&&['https://my-slim-journey.vercel.app','https://my-slim-journey-git-qa-production-member-v403-nora-tseng.vercel.app'].includes(origin)&&['google','apple'].includes(provider)&&settings?.disable_signup===true&&settings?.external?.[provider]===true;
}
export async function readMemberSocialSettings(projectUrl,key,fetcher=fetch){
 if(accountEnvironment(projectUrl)!=='production'||!key)return null;
 try{const r=await fetcher(projectUrl+'/auth/v1/settings',{headers:{apikey:key},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});return r.ok?await r.json():null;}catch{return null;}
}
