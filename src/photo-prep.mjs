// AI receives a new JPEG of the visible image, not the original file/EXIF.
// Fast is only for ordinary food photos; keep label detail and legacy defaults.
export function photoDimensions(width,height,detail=false,fast=false){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>80e6)throw Error('照片尺寸過大或無效，請先裁切後重試。');
 const limit=detail?2400:fast?1440:1800,scale=Math.min(1,limit/Math.max(width,height));
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export const FAST_PHOTO_MAX_BYTES=768*1024;
export async function prepareAIPhoto(file,{detail=false,fast=false,timeoutMs=12000}={}){
 if(!file||!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type)||file.size>18*1024*1024||file.size===0)throw Error('請選擇 18 MB 以下照片。HEIC 需裝置支援轉檔。');
 const compact=fast===true&&detail!==true;
 let url,timer,img,reader,canvas,expired=false;
 const task=async()=>{
  url=URL.createObjectURL(file);img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('此裝置無法轉換照片，請改選 JPG 或 PNG。'));img.src=url;});
  if(expired)throw Error('照片處理逾時');
  const size=photoDimensions(img.naturalWidth,img.naturalHeight,detail,compact);
  canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法處理照片');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size.width,size.height);ctx.drawImage(img,0,0,size.width,size.height);
  const encode=q=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
  let blob=await encode(detail ? .92 : compact ? .78 : .85);
  if(expired)throw Error('照片處理逾時');
  if(compact&&blob?.size>FAST_PHOTO_MAX_BYTES){blob=await encode(.62);if(expired)throw Error('照片處理逾時');}
  if(!blob||blob.type!=='image/jpeg'||!blob.size||blob.size>(compact?FAST_PHOTO_MAX_BYTES:7*1024*1024))throw Error('照片無法轉成合適大小，請裁切或改選較小照片。');
  reader=new FileReader();const imageBase64=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('照片讀取失敗'));reader.onabort=()=>reject(Error('照片處理逾時'));reader.readAsDataURL(blob);});
  if(expired||!imageBase64)throw Error('照片處理未完成');
  return {imageBase64,mimeType:'image/jpeg'};
 };
 try{return await Promise.race([task(),new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('照片處理逾時，請裁切照片或改選較小圖片。'));},timeoutMs);})]);}
 finally{clearTimeout(timer);if(reader?.readyState===1)reader.abort();if(img){img.onload=null;img.onerror=null;img.removeAttribute('src');}if(url)URL.revokeObjectURL(url);if(canvas){canvas.width=0;canvas.height=0;}}
}
