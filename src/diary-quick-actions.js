// Quick access to the existing diary flows. All writes continue through meal-suite.js.
// No duplicate Supabase mutations or client-side calorie calculations.
export function mountDiaryQuickActions() {
  const diary = document.getElementById("mealDiary");
  const overview = diary?.querySelector(".diary-overview");
  if (!overview || overview.querySelector("#msjDiaryQuick")) return;

  const host = document.createElement("section");
  host.id = "msjDiaryQuick";
  host.className = "msj-diary-quick";
  host.setAttribute("aria-label", "快速記錄飲食");
  host.innerHTML = `
    <button type="button" data-msj-quick="yesterday">複製昨日</button>
    <button type="button" data-msj-quick="recent">最近一餐</button>
    <p class="msj-diary-quick-note" role="status" aria-live="polite" hidden></p>`;
  const tray=overview.querySelector('.meal-shortcuts');
  if(!tray)return;
  tray.prepend(host);overview.querySelector('[data-old-copy]').hidden=true;
  const note = host.querySelector(".msj-diary-quick-note");
  const inform = message => { note.textContent = message; note.hidden = false; };
  host.addEventListener("click", event => {
    const button = event.target.closest("[data-msj-quick]");
    if (!button) return;
    note.hidden = true;
    const action = button.dataset.msjQuick;
    const target = diary.querySelector(action === "yesterday" ? "#diaryCopyYesterday" : "#diaryCopyRecent");
    if (!target || target.disabled) return inform("資料載入中，請稍後再試。");
    if (target.hidden) return inform("請先選擇今天或過去的日期，再複製昨日餐點。");
    target.click();
  });
}
