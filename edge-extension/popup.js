const toggle = document.getElementById("toggle");
const big = document.getElementById("big");
const sub = document.getElementById("sub");
const err = document.getElementById("err");

async function loadStats() {
  err.textContent = "";
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type: "stats" });
  } catch (e) {
    res = { ok: false, error: "Could not reach the extension." };
  }
  if (!res || !res.ok) {
    big.textContent = "—";
    sub.textContent = "";
    err.textContent = (res && res.error) || "No response";
    return;
  }
  const d = res.data;
  big.textContent = `${d.todayCommits} commit${d.todayCommits === 1 ? "" : "s"} today`;
  sub.textContent = `${d.weekTotal} in the past week · ${d.yearTotal} in the past year`;
}

chrome.storage.local.get("enabled", ({ enabled }) => {
  toggle.checked = !!enabled;
});

toggle.addEventListener("change", () => {
  chrome.storage.local.set({ enabled: toggle.checked });
});

document.getElementById("opts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

loadStats();
