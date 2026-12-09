// Web/PWA implementation: never pretend a browser has HealthKit access.
// Optional native overlay replaces this module with a Capacitor bridge.
export function mountNativeStatus(db,uid,root=document.querySelector('.app-account')){
 if(!root||!uid||root.querySelector('#msjNativeStatus'))return;
 const panel=document.createElement('details');panel.id='msjNativeStatus';panel.className='msj-native-preview';panel.innerHTML='<summary>iPhone 健康整合狀態</summary><div class="msj-native-body"><p><strong>目前為網頁版（PWA）</strong></p><p>原生 HealthKit 及 App Store 訂閱仍在測試準備階段。現在請沿用 Apple Fitness 捷徑同步步數、活動與全天總消耗。</p><button type="button">前往 Apple Fitness 捷徑設定</button><p>此版本不會自動開啟健康權限或收費。</p></div>';root.append(panel);panel.querySelector('button').onclick=()=>{const dest=root.querySelector('#healthSyncPanel')||document.querySelector('#healthSyncPanel');if(dest){dest.open=true;dest.scrollIntoView({block:'start',behavior:'smooth'});}};
}
