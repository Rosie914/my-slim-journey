import { qualityFeature, responseQuality, errorQuality, recordQuality } from "./ai-quality.mjs";
// One in-flight AI operation per account/client in this tab; never store request bodies.
const activeRequests=new WeakMap();
// A single deadline covers the provider request AND the SDK error body.
// No automatic resend: a canceled or timed-out request may already have billed tokens.
export async function invokeAiWithDeadline(db, name, body, { timeoutMs = 26000, isCurrent = () => true, uid = null, uncertainHoldMs = 60000, now = Date.now } = {}) {
  if(!isCurrent())throw Object.assign(new Error("已離開此頁面，未送出辨識。"),{code:"view_changed"});
  if(globalThis.navigator?.onLine===false)throw Object.assign(new Error("目前離線，未送出 AI 請求；原有輸入已保留。"),{code:"network"});
  const key=uid??"anonymous";
  let pending=activeRequests.get(db);
  if(!pending){pending=new Map();activeRequests.set(db,pending);}
  const previous=pending.get(key);
  if(previous && previous.until>now())throw Object.assign(new Error(previous.until===Infinity?"已有 AI 辨識或建議正在處理，請等目前操作完成後再試。原有輸入不受影響。":"上一筆辨識結果仍未確認，請稍後再手動重試。原有輸入已保留。"),{code:"local_busy"});
  // A timed-out SDK operation may still be running. Never automatically resend.
  const ticket={until:Infinity};pending.set(key,ticket);
  const release=()=>{if(pending.get(key)===ticket)pending.delete(key);};
  const hold=Number.isFinite(uncertainHoldMs)?Math.max(1000,Math.min(120000,uncertainHoldMs)):60000;
  let settled=false;
  const controller = new AbortController();
  let timer;
  const start = Date.now(), feature = qualityFeature(name, body);
  const observe = outcome => { if(uid && outcome && isCurrent()) recordQuality(uid,feature,outcome,Date.now()-start); };
  const fail = (message, code, errorName = "Error") => Object.assign(new Error(message), { code, name: errorName });
  const providerCodes = Object.freeze({AI_RATE_LIMIT:"rate_limited",AI_BUSY:"service_busy",AI_TIMEOUT:"timeout",AI_INVALID_JSON:"invalid_response",AI_EMPTY_OUTPUT:"invalid_response",AI_NOT_CONFIGURED:"service_busy",MODEL_UNAVAILABLE:"service_busy",AI_DAILY_LIMIT:"daily_limit",AI_GLOBAL_LIMIT:"global_limit",AI_GATE_UNAVAILABLE:"gate_unavailable",AI_PREVIEW_DISABLED:"preview_disabled"});
  const providerCode = code => typeof code === "string" && Object.hasOwn(providerCodes, code) ? providerCodes[code] : undefined;
  const safeMessages={rate_limited:'AI 目前使用量受限，請稍後手動重試；原有輸入已保留。',service_busy:'AI 服務暫時忙碌，請稍後重試或手動記錄。',timeout:'AI 回應逾時，請稍後手動重試。',invalid_response:'AI 回傳格式不完整，請重新辨識或手動記錄。',consent_declined:'未同意 AI 資料傳輸，未送出資料。可使用手動記錄。',consent_unavailable:'無法確認 AI 傳輸同意，請檢查網路後重試。',view_changed:'登入狀態或頁面已變更，未套用結果。',daily_limit:'今日 AI 額度已用完（台灣時間每日重置），原有輸入已保留，可改用手動記錄。',global_limit:'今日服務用量已達上限，原有輸入已保留，可改用手動記錄。',gate_unavailable:'無法確認 AI 額度，未送出辨識。請稍後再試。',preview_disabled:'目前為隔離測試版，AI 尚未開放。照片與原有輸入已保留，可改用手動記錄。'};
  const statusCode = status => status===401||status===403?"authorization":status===429?"rate_limited":status>=500?"service_busy":"request_failed";
  const publicMessage = code => Object.hasOwn(safeMessages,code)?safeMessages[code]:code==="authorization"?"請確認登入狀態後再試。":code==="network"?"網路暫時無法連線，原有輸入已保留。":code==="request_failed"?"AI 暫時無法使用，請稍後重試或手動記錄。":safeMessages.invalid_response;
  const task = async () => {
    if (!isCurrent()) throw fail("已離開此頁面，未送出辨識。", "view_changed");
    let result;
    try { result = await db.functions.invoke(name, { body, signal: controller.signal }); }
    catch { if(!isCurrent())throw fail(publicMessage("view_changed"),"view_changed");if(controller.signal.aborted)throw fail(publicMessage("timeout"),"timeout","AbortError");throw fail(publicMessage("network"),"network"); }
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    if (result.error) {
      const rawStatus = result.error.context?.status ?? result.error.status;
      const status = Number(rawStatus);
      let payload;
      try { payload = await result.error.context?.json?.(); } catch {}
      if (!isCurrent()) throw fail(publicMessage("view_changed"),"view_changed");
      const message = typeof payload?.error === "string" ? payload.error : result.error.message;
      const code = payload?.code === "AI_CONSENT_DECLINED" || /未同意 AI 資料傳輸/.test(message || "") ? "consent_declined" : payload?.code === "AI_CONSENT_UNAVAILABLE" ? "consent_unavailable" : payload?.code === "AI_SESSION_CHANGED" ? "view_changed" : providerCode(payload?.code) || statusCode(status);
      const safeMessage=publicMessage(code);
      throw Object.assign(fail(safeMessage, code), { status });
    }
    if (result.data?.success === false) {const code=providerCode(result.data.code)||"invalid_response";throw fail(publicMessage(code),code);}
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    return result;
  };
  try {
    const work=task().finally(()=>{settled=true;if(ticket.until!==Infinity)release();});
    const result = await Promise.race([
      new Promise((_, reject) => { timer = setTimeout(() => {
        if(!settled)ticket.until=now()+hold;
        controller.abort();
        reject(fail("AI 回應逾時，上一筆可能仍在處理。請稍後手動重試；原有輸入已保留。", "timeout", "AbortError"));
      }, timeoutMs); }),
      work
    ]);
    const quality = responseQuality(feature,result.data);
    if (quality === "invalid_response") throw fail("AI 回傳內容格式不完整，原有輸入已保留，請重試或手動記錄。", "invalid_response");
    observe(quality);
    return result;
  } catch(error) { observe(errorQuality(error)); throw error; } finally { clearTimeout(timer); if(settled||ticket.until===Infinity)release(); }
}
