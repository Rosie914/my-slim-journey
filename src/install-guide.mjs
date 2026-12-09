// Web onboarding only. No network, analytics, permission prompt or auto-install.
let pendingPrompt=null;
let listenersInstalled=false;
export function installMode({native=false,standalone=false,ua='',platform='',touch=0,prompt=false}={}){
 if(native)return 'native';
 if(standalone)return 'installed';
 const ios=/iPhone|iPad|iPod/i.test(ua)||(platform==='MacIntel'&&touch>1);
 if(ios){const safari=/Safari\//.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|Instagram|FBAN|FBAV|Line\//i.test(ua);return safari?'ios-safari':'ios-browser';}
 if(prompt)return 'prompt';
 return /Android/i.test(ua)?'android':'desktop';
}
const copies={
 'ios-safari':['在 Safari 點選「分享」，選擇「加入主畫面」。若有「以網頁 App 開啟」選項，請開啟，再按「加入」。','加入後可從 My Diet 可頌圖示直接開啟。網頁版不能直接讀取 Apple 健康。'],
 'ios-browser':['若要加入主畫面，建議先使用 Safari 開啟目前網站，再從分享選單選擇「加入主畫面」。','仍可直接在目前瀏覽器使用飲食與體態紀錄。'],
 android:['在支援的瀏覽器選單選擇「安裝應用程式」或「加入主畫面」；名稱會依瀏覽器而異。','不支援時仍可直接使用網站。'],
 desktop:['支援 PWA 的瀏覽器可能會在網址列或選單提供安裝選項；也可以直接將此網站加入書籤。','不必安裝其他程式即可使用網頁版。'],
 prompt:['可使用此瀏覽器的安裝功能加入主畫面。','安裝後仍然是網頁 App，不是 App Store 原生版。']
};
export function setupInstallGuide(win=globalThis.window){
 if(!win||listenersInstalled)return;
 listenersInstalled=true;
 win.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingPrompt=event;});
 win.addEventListener('appinstalled',()=>{pendingPrompt=null;for(const node of win.document.querySelectorAll('[data-msj-install-guide]'))node.remove();});
}
export function mountInstallGuide(anchor,{native=false,win=globalThis.window}={}){
 if(!anchor||!win)return null;
 anchor.querySelector('[data-msj-install-guide]')?.remove();
 const nav=win.navigator;
 const mode=installMode({native,standalone:nav.standalone===true||win.matchMedia?.('(display-mode: standalone)')?.matches===true,ua:nav.userAgent,platform:nav.platform,touch:nav.maxTouchPoints,prompt:!!pendingPrompt});
 if(mode==='native'||mode==='installed')return null;
 const doc=anchor.ownerDocument;
 const el=doc.createElement('details');el.dataset.msjInstallGuide='';el.className='msj-install-guide';
 const summary=doc.createElement('summary');summary.textContent='加入 My Diet 主畫面';el.append(summary);
 const body=doc.createElement('div');body.className='msj-install-body';
 for(const copy of copies[mode]){const p=doc.createElement('p');p.textContent=copy;body.append(p);}
 if(mode==='prompt'){
  const btn=doc.createElement('button');btn.type='button';btn.textContent='安裝網頁 App';const status=doc.createElement('p');status.setAttribute('role','status');
  btn.addEventListener('click',async()=>{const event=pendingPrompt;pendingPrompt=null;btn.disabled=true;try{if(!event)throw Error();await event.prompt();const choice=await event.userChoice;if(el.isConnected)status.textContent=choice?.outcome==='accepted'?'已提出安裝要求，請依瀏覽器提示完成。':'可以稍後從瀏覽器選單安裝。';}catch{if(el.isConnected)status.textContent='目前無法顯示安裝視窗，請使用瀏覽器選單。';}});
  body.append(btn,status);
 }
 el.append(body);anchor.append(el);return el;
}
