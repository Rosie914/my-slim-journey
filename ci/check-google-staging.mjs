// Read-only staging OAuth preflight; never follow redirects or log credentials.
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const project='https://fgnsogxpljsgyjwvkysb.supabase.co';
const callback=project+'/auth/v1/callback';
export const webReturn='https://my-slim-journey-me0o8dody-nora-tseng.vercel.app/';
export const nativeReturn='com.myslimjourney.preview://oauth/google';
const google='https://accounts.google.com';
export function checkRedirect(status,location,expectedClient){
 if(![301,302,303,307,308].includes(status)||!location)return 'AUTH_REDIRECT_MISSING';
 let url;try{url=new URL(location);}catch{return 'AUTH_REDIRECT_INVALID';}
 if(url.origin!==google||url.username||url.password||url.hash||!['/o/oauth2/v2/auth','/o/oauth2/auth'].includes(url.pathname))return 'GOOGLE_DESTINATION_INVALID';
 if(url.searchParams.getAll('redirect_uri').length!==1||url.searchParams.get('redirect_uri')!==callback)return 'CALLBACK_MISMATCH';
 if(url.searchParams.getAll('client_id').length!==1||url.searchParams.get('client_id')!==expectedClient)return 'CLIENT_MISMATCH';
 if(url.searchParams.getAll('state').length!==1||!url.searchParams.get('state'))return 'STATE_MISSING';
 return 'GOOGLE_REDIRECT_OK';
}
export async function preflight(key,expectedClient,request=fetch,mode='web'){
 if(!key||!expectedClient)return 'CONFIG_REQUIRED';
 if(!['web','native'].includes(mode))return 'INVALID_MODE';
 const settings=await request(project+'/auth/v1/settings',{headers:{apikey:key},redirect:'manual',signal:AbortSignal.timeout(10000)});
 if(!settings.ok)return 'SETTINGS_UNAVAILABLE';
 const config=await settings.json();
 if(config?.external?.google!==true)return 'GOOGLE_PROVIDER_DISABLED';
 const authorize=new URL(project+'/auth/v1/authorize');
 authorize.searchParams.set('provider','google');
 authorize.searchParams.set('redirect_to',mode==='native'?nativeReturn:webReturn);
 if(mode==='native'){
  const verifier=randomBytes(32).toString('base64url');
  authorize.searchParams.set('code_challenge',createHash('sha256').update(verifier).digest('base64url'));
  authorize.searchParams.set('code_challenge_method','s256');
 }
 const response=await request(authorize,{redirect:'manual',signal:AbortSignal.timeout(10000)});
 return checkRedirect(response.status,response.headers.get('location'),expectedClient);
}
export async function selfTest(){
 const client='test-client';const valid=new URL(google+'/o/oauth2/v2/auth');
 valid.search=new URLSearchParams({client_id:client,redirect_uri:callback,state:'test-state'});
 assert.equal(checkRedirect(302,valid.href,client),'GOOGLE_REDIRECT_OK');
 assert.equal(checkRedirect(200,valid.href,client),'AUTH_REDIRECT_MISSING');
 assert.equal(checkRedirect(302,valid.href.replace('accounts.google.com','accounts.google.com.evil.test'),client),'GOOGLE_DESTINATION_INVALID');
 assert.equal(checkRedirect(302,valid.href,'other'),'CLIENT_MISMATCH');
 assert.equal(checkRedirect(302,valid.href+'&redirect_uri=x',client),'CALLBACK_MISMATCH');
 assert.equal(checkRedirect(302,valid.href.replace('state=test-state','state='),client),'STATE_MISSING');
 assert.equal(checkRedirect(302,valid.href+'&state=duplicate',client),'STATE_MISSING');
 assert.equal(await preflight('key',client,async()=>({ok:true,json:async()=>({external:{google:false}})})),'GOOGLE_PROVIDER_DISABLED');
 assert.equal(await preflight('key',client,async()=>{throw Error('unexpected network');},'unknown'),'INVALID_MODE');
 for(const mode of ['web','native']){
  let count=0;
  const request=async(input,options)=>{
   assert.equal(options.redirect,'manual');
   if(++count===1)return {ok:true,json:async()=>({external:{google:true}})};
   const url=new URL(input);assert.equal(url.origin,project);
   assert.equal(url.searchParams.get('redirect_to'),mode==='native'?nativeReturn:webReturn);
   if(mode==='native'){assert.match(url.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);assert.equal(url.searchParams.get('code_challenge_method'),'s256');}
   else assert.equal(url.searchParams.has('code_challenge'),false);
   return {status:302,headers:{get:()=>valid.href}};
  };
  assert.equal(await preflight('key',client,request,mode),'GOOGLE_REDIRECT_OK');assert.equal(count,2);
 }
 console.log('PASS: web and native staging OAuth preflight mock tests');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.includes('--self-test'))await selfTest();
 else try{
  const mode=process.argv.includes('--native')?'native':'web';
  const result=await preflight(process.env.STAGING_SUPABASE_PUBLISHABLE_KEY,process.env.STAGING_GOOGLE_CLIENT_ID,fetch,mode);
  console.log(mode+': '+result);
  if(result!=='GOOGLE_REDIRECT_OK')process.exitCode=1;
  else console.log('Preflight only: redirect allowlist, Google consent, callback and session still require end-to-end validation.');
 }catch{console.error('PREFLIGHT_NETWORK_OR_RESPONSE_ERROR');process.exitCode=1;}
}
