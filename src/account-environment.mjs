export function accountEnvironment(projectUrl){
 if(projectUrl==='https://dbqpodxesnhuyfabhind.supabase.co'||projectUrl==='https://dbqpodxesnhuyfabhind.supabase.co/')return 'production';
 if(projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co'||projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co/')return 'staging';
 return 'unknown';
}

export function canLinkOnWeb({projectUrl,origin,native=false,productionEnabled=false}={}){
 if(native)return false;
 const env=accountEnvironment(projectUrl);
 return env==='staging'?typeof origin==='string'&&origin.startsWith('https://')&&origin!=='https://my-slim-journey.vercel.app':env==='production'&&productionEnabled===true&&origin==='https://my-slim-journey.vercel.app';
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
