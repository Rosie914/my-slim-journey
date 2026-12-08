// A single deadline covers the provider request AND the SDK error body.
// No automatic resend: a canceled or timed-out request may already have billed tokens.
export async function invokeAiWithDeadline(db, name, body, { timeoutMs = 26000, isCurrent = () => true } = {}) {
  const controller = new AbortController();
  let timer;
  const fail = (message, code, errorName = "Error") => Object.assign(new Error(message), { code, name: errorName });
  const task = async () => {
    if (!isCurrent()) throw fail("已離開此頁面，未送出辨識。", "view_changed");
    const result = await db.functions.invoke(name, { body, signal: controller.signal });
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    if (result.error) {
      const status = result.error.context?.status ?? result.error.status;
      let payload;
      try { payload = await result.error.context?.json?.(); } catch {}
      const message = typeof payload?.error === "string" ? payload.error : result.error.message;
      const code = payload?.code === "AI_CONSENT_DECLINED" || /未同意 AI 資料傳輸/.test(message || "") ? "consent_declined" : "request_failed";
      throw Object.assign(fail(String(message || "AI 暫時無法使用，請稍後再試。").slice(0, 500), code), { status, context: result.error.context });
    }
    if (result.data?.success === false) throw fail(String(result.data.error || "辨識內容不完整").slice(0, 500), "invalid_response");
    if (!isCurrent()) throw fail("已離開此頁面，未套用辨識結果。", "view_changed");
    return result;
  };
  try {
    return await Promise.race([
      new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail("AI 回應逾時，請稍後手動重試。", "timeout", "AbortError")); }, timeoutMs); }),
      task()
    ]);
  } finally { clearTimeout(timer); }
}
