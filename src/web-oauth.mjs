// Web social login navigation is explicit, restricted to our configured Auth origin.
export function webOAuthDestination(value, projectUrl, provider, redirectTo) {
 if(!['google','apple'].includes(provider)||typeof value!=='string'||value.length>8192)throw Error('Invalid social login');
 const url=new URL(value),project=new URL(projectUrl),returnUrl=new URL(redirectTo);
 if(project.protocol!=='https:'||url.origin!==project.origin||url.protocol!=='https:'||url.username||url.password||url.hash||url.pathname!=='/auth/v1/authorize')throw Error('Invalid authorization destination');
 if(returnUrl.protocol!=='https:'&&returnUrl.hostname!=='localhost'&&returnUrl.hostname!=='127.0.0.1')throw Error('Invalid return address');
 if(url.searchParams.getAll('provider').length!==1||url.searchParams.get('provider')!==provider||url.searchParams.getAll('redirect_to').length!==1||url.searchParams.get('redirect_to')!==returnUrl.href)throw Error('Invalid login redirect');
 // Supabase returns skip_http_redirect with skipBrowserRedirect on some SDK versions.
 // The real browser must receive the normal OAuth redirect.
 url.searchParams.delete('skip_http_redirect');
 return url.href;
}
export function webOAuthError(locationHref){
 const url=new URL(locationHref),hash=new URLSearchParams(url.hash.slice(1));
 // Ignore ordinary app URL fragments and successful auth callbacks.
 const q=url.searchParams.has('error')||url.searchParams.has('error_code')?url.searchParams:hash.has('error')||hash.has('error_code')?hash:null;
 if(!q||hash.has('access_token')||url.searchParams.has('code'))return null;
 const code=q.get('error_code')||q.get('error');
 const message=code==='access_denied'||code==='user_cancelled'?'已取消登入，可以再試一次。':'社群登入未完成，請重新選擇登入方式或使用 Email。';
 // Never display or log provider-supplied descriptions or tokens.
 if(q===hash)url.hash='';else for(const k of ['error','error_code','error_description'])url.searchParams.delete(k);
 return {message,cleanUrl:url.pathname+url.search+url.hash};
}
