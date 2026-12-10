// Staging-only Google OAuth preflight. Does not sign in or follow redirects.
import assert from 'node:assert/strict';
const project = 'https://fgnsogxpljsgyjwvkysb.supabase.co';
const callback = project + '/auth/v1/callback';
const preview = 'https://my-slim-journey-me0o8dody-nora-tseng.vercel.app/';
const google = 'https://accounts.google.com';
export function checkRedirect(status, location, expectedClient) {
  if (![301,302,303,307,308].includes(status) || !location) return 'AUTH_REDIRECT_MISSING';
  let url;
  try { url = new URL(location); } catch { return 'AUTH_REDIRECT_INVALID'; }
  if (url.origin !== google || url.username || url.password || url.pathname !== '/o/oauth2/v2/auth' && url.pathname !== '/o/oauth2/auth') return 'GOOGLE_DESTINATION_INVALID';
  if (url.searchParams.getAll('redirect_uri').length !== 1 || url.searchParams.get('redirect_uri') !== callback) return 'CALLBACK_MISMATCH';
  if (url.searchParams.getAll('client_id').length !== 1 || url.searchParams.get('client_id') !== expectedClient) return 'CLIENT_MISMATCH';
  if (!url.searchParams.get('state')) return 'STATE_MISSING';
  return 'GOOGLE_REDIRECT_OK';
}
export async function preflight(key, expectedClient, request = fetch) {
  if (!key || !expectedClient) return 'CONFIG_REQUIRED';
  const settings = await request(project + '/auth/v1/settings', {headers: {apikey:key}, redirect:'manual', signal:AbortSignal.timeout(10000)});
  if (!settings.ok) return 'SETTINGS_UNAVAILABLE';
  const config = await settings.json();
  if (config?.external?.google !== true) return 'GOOGLE_PROVIDER_DISABLED';
  const authorize = new URL(project + '/auth/v1/authorize');
  authorize.searchParams.set('provider','google');
  authorize.searchParams.set('redirect_to',preview);
  const response = await request(authorize,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  return checkRedirect(response.status,response.headers.get('location'),expectedClient);
}
async function selfTest() {
  const client='test-client';
  const valid=new URL(google+'/o/oauth2/v2/auth');
  valid.search=new URLSearchParams({client_id:client,redirect_uri:callback,state:'test-state'});
  assert.equal(checkRedirect(302,valid.href,client),'GOOGLE_REDIRECT_OK');
  assert.equal(checkRedirect(200,valid.href,client),'AUTH_REDIRECT_MISSING');
  assert.equal(checkRedirect(302,valid.href.replace('accounts.google.com','accounts.google.com.evil.test'),client),'GOOGLE_DESTINATION_INVALID');
  assert.equal(checkRedirect(302,valid.href,'other'),'CLIENT_MISMATCH');
  assert.equal(checkRedirect(302,valid.href+'&redirect_uri=x',client),'CALLBACK_MISMATCH');
  assert.equal(checkRedirect(302,valid.href.replace('state=test-state','state='),client),'STATE_MISSING');
  assert.equal(await preflight('key',client,async()=>({ok:true,json:async()=>({external:{google:false}})})),'GOOGLE_PROVIDER_DISABLED');
  let count=0;
  assert.equal(await preflight('key',client,async()=>++count===1?{ok:true,json:async()=>({external:{google:true}})}:{status:302,headers:{get:()=>valid.href}}),'GOOGLE_REDIRECT_OK');
  assert.equal(count,2);
  console.log('PASS: 9 mocked staging OAuth assertions');
}
if(process.argv.includes('--self-test')) await selfTest();
else {
  try {
    const result=await preflight(process.env.STAGING_SUPABASE_PUBLISHABLE_KEY,process.env.STAGING_GOOGLE_CLIENT_ID);
    console.log(result); // Never log raw redirects, keys, tokens, state or provider errors.
    if(result!=='GOOGLE_REDIRECT_OK') process.exitCode=1;
    else console.log('Preflight only: real sign-in, return allowlist and native session still require end-to-end tests.');
  } catch { console.error('PREFLIGHT_NETWORK_OR_RESPONSE_ERROR'); process.exitCode=1; }
}
