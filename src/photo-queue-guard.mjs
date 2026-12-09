// Exact byte duplicate check only; no fingerprints or photos are persisted or sent.
const types=new Set(['image/jpeg','image/png','image/webp','image/heic','image/heif']);
export async function checkPhotoSelection(files,{digest=bytes=>globalThis.crypto.subtle.digest('SHA-256',bytes),isCurrent=()=>true}={}){
 if(!Array.isArray(files)||files.length>4||files.some(f=>!f||!types.has(f.type)||!Number.isSafeInteger(f.size)||f.size<=0||f.size>18*1024*1024||typeof f.arrayBuffer!=='function'))throw Error('每次最多四張、每張 18 MB 以下有效照片。');
 const seen=new Set();const duplicates=[];
 for(let i=0;i<files.length;i++){
  if(!isCurrent())return {status:'stale',duplicates:[]};
  const bytes=await files[i].arrayBuffer();
  if(bytes.byteLength!==files[i].size)throw Error('照片讀取不完整，請重新選擇。');
  const hash=await digest(bytes);
  if(!isCurrent())return {status:'stale',duplicates:[]};
  const key=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  if(key.length!==64)throw Error('照片完整性檢查未完成。');
  if(seen.has(key))duplicates.push(i);else seen.add(key);
 }
 return {status:duplicates.length?'duplicate':'ready',duplicates};
}
