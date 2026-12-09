import { qualityFeature, responseQuality, errorQuality, recordQuality } from "./ai-quality.mjs";
// One in-flight AI operation per account/client in this tab; never store request bodies.
const activeRequests=new WeakMap();
// A single deadline covers the provider request AND the SDK error body.
// No automatic resend: a canceled or timed-out request may already have billed tokens.
export async function invokeAiWithDeadline(db, name, body, { timeoutMs = 26000, isCurrent = () => true, uid = null } = {}) {
  const key=uid??"anonymous";
  let pending=activeRequests.get(db);
  if(!pending){pending=new Set();activeRequests.set(db,pending);}
  if(pending.has(key))throw Object.assign(new Error("已有 AI 辨識或建議正在處理，請等目前操作完成後再試。原有輸入不受影響。"),{code:"local_busy"});
  pending.add(key);
  const controller = new AbortController();
  let timer;
  const start = Date.now(), feature = qualityFeature(name, body);
  const observe = outcome => { if(uid && outcome && isCurrent()) recordQuality(uid,feature,outcome,Date.now()-start); };
  const fail = (message, code, errorName = "Error") => Object.assign(new Error(message), { code, name: errorName });
  const providerCodes = Object.freeze({AI_RATE_LIMIT:"rate_limited",AI_BUSY:"service_busy",AI_TIMEOUT:"timeout",AI_INVALID_JSON:"invalid_response",AI_EMPTY_OUTPUT:"invalid_response",AI_NOT_CONFIGURED:"service_busy",MODEL_UNAVAILABLE:"service_busy"});
  const providerCode = code => typeof code === "string" && Object.hasOwn(providerCodes, code) ? providerCodes[code] : undefined;
  const task = async () => {
    if (!isCurrent()) throw fail("已離開此頁面，未送出辨識。", "view_changed");
    const result = await db.functions.invoke(name, { body, signal: controller.signal });
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    if (result.error) {
      const status = result.error.context?.status ?? result.error.status;
      let payload;
      try { payload = await result.error.context?.json?.(); } catch {}
      const message = typeof payload?.error === "string" ? payload.error : result.error.message;
      const code = payload?.code === "AI_CONSENT_DECLINED" || /未同意 AI 資料傳輸/.test(message || "") ? "consent_declined" : payload?.code === "AI_CONSENT_UNAVAILABLE" ? "consent_unavailable" : payload?.code === "AI_SESSION_CHANGED" ? "view_changed" : providerCode(payload?.code) || "request_failed";
      throw Object.assign(fail(String(message || "AI 暫時無法使用，請稍後再試。").slice(0, 500), code), { status, context: result.error.context });
    }
    if (result.data?.success === false) throw fail(String(result.data.error || "辨識內容不完整").slice(0, 500), providerCode(result.data.code) || "invalid_response");
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    return result;
  };
  try {
    const result = await Promise.race([
      new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail("AI 回應逾時，請稍後手動重試。", "timeout", "AbortError")); }, timeoutMs); }),
      task()
    ]);
    const quality = responseQuality(feature,result.data);
    if (quality === "invalid_response") throw fail("AI 回傳內容格式不完整，原有輸入已保留，請重試或手動記錄。", "invalid_response");
    observe(quality);
    return result;
  } catch(error) { observe(errorQuality(error)); throw error; } finally { clearTimeout(timer); pending.delete(key); }
}
