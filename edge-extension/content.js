(() => {
  let panel = null;
  let timer = null;
  let lastData = null;
  let range = "today"; // "today" | "week" | "year"

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function build() {
    if (panel) return;
    panel = el("div", "ghc-panel");

    const head = el("div", "ghc-head");
    head.appendChild(el("span", "ghc-title", "GitHub"));

    const select = el("select", "ghc-range");
    [["today", "Today"], ["week", "Past week"], ["year", "Past year"]].forEach(([v, label]) => {
      const o = el("option", null, label);
      o.value = v;
      select.appendChild(o);
    });
    select.value = range;
    select.addEventListener("change", () => {
      range = select.value;
      chrome.storage.local.set({ panelRange: range });
      if (lastData) render(lastData);
    });
    head.appendChild(select);

    const close = el("button", "ghc-x", "×");
    close.title = "Hide panel";
    close.addEventListener("click", () => chrome.storage.local.set({ enabled: false }));
    head.appendChild(close);

    panel.appendChild(head);
    panel.appendChild(el("div", "ghc-big"));
    panel.appendChild(el("div", "ghc-sub"));
    panel.appendChild(el("div", "ghc-tiles"));
    panel.appendChild(el("div", "ghc-foot"));
    document.documentElement.appendChild(panel);
  }

  function tile(day) {
    const t = el("div", "ghc-tile");
    t.style.background = day.color || "#161b22";
    t.title = `${day.date}: ${day.contributionCount} contributions`;
    return t;
  }

  function render(d) {
    lastData = d;
    const big = panel.querySelector(".ghc-big");
    const sub = panel.querySelector(".ghc-sub");
    const tiles = panel.querySelector(".ghc-tiles");
    tiles.textContent = "";
    tiles.className = "ghc-tiles";

    if (range === "today") {
      big.textContent = `${d.todayCommits} commit${d.todayCommits === 1 ? "" : "s"} today`;
      sub.textContent = `${d.todayTotal} contributions today`;
    } else if (range === "week") {
      big.textContent = `${d.weekTotal} contributions`;
      sub.textContent = "Last 7 days";
      tiles.classList.add("ghc-week");
      d.last7.forEach((day) => tiles.appendChild(tile(day)));
    } else {
      big.textContent = `${d.yearTotal} contributions`;
      sub.textContent = "Past year";
      tiles.classList.add("ghc-year");
      d.days.forEach((day) => tiles.appendChild(tile(day)));
    }
    panel.querySelector(".ghc-foot").textContent = `Updated ${new Date(d.updated).toLocaleTimeString()}`;
  }

  async function refresh() {
    if (!panel) return;
    panel.querySelector(".ghc-foot").textContent = "Updating…";
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: "stats" });
    } catch (e) {
      res = { ok: false, error: "Extension was reloaded; refresh this page." };
    }
    if (!res || !res.ok) {
      panel.querySelector(".ghc-foot").textContent = (res && res.error) || "No response";
      return;
    }
    render(res.data);
  }

  function show() {
    build();
    panel.style.display = "block";
    refresh();
    clearInterval(timer);
    timer = setInterval(refresh, 15 * 60 * 1000);
  }

  function hide() {
    if (panel) panel.style.display = "none";
    clearInterval(timer);
    timer = null;
  }

  chrome.storage.local.get(["enabled", "panelRange"], (v) => {
    if (v.panelRange) range = v.panelRange;
    if (v.enabled) show();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if ("enabled" in changes) {
      changes.enabled.newValue ? show() : hide();
    }
  });
})();
