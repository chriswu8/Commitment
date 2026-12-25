(() => {
  let panel = null;
  let timer = null;
  let lastData = null;
  let range = "today"; // "today" | "week" | "year"
  let yearMode = "rolling"; // "rolling" | "calendar", used inside the year view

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
    [
      ["today", "Today"],
      ["week", "Past week"],
      ["year", "Year"],
    ].forEach(([v, label]) => {
      const o = el("option", null, label);
      o.value = v;
      select.appendChild(o);
    });
    select.value = range;
    select.addEventListener("change", () => {
      range = select.value;
      chrome.storage.local.set({ panelRange: range });
      if (panel) panel.querySelector(".ghc-tabs").hidden = range !== "year";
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

    // Year view tabs: rolling 12 months vs. the current calendar year.
    const tabs = el("div", "ghc-tabs");
    tabs.hidden = range !== "year";
    const year = new Date().getFullYear();
    [["rolling", "Rolling year"], ["calendar", `Calendar ${year}`]].forEach(([v, label]) => {
      const b = el("button", "ghc-tab", label);
      b.dataset.mode = v;
      b.addEventListener("click", () => {
        yearMode = v;
        chrome.storage.local.set({ yearMode });
        tabs.querySelectorAll(".ghc-tab").forEach((t) => t.classList.toggle("on", t.dataset.mode === yearMode));
        if (lastData) render(lastData);
      });
      tabs.appendChild(b);
    });
    tabs.querySelector(`[data-mode="${yearMode}"]`).classList.add("on");
    panel.appendChild(tabs);

    panel.appendChild(el("div", "ghc-tiles"));
    panel.appendChild(el("div", "ghc-foot"));
    document.documentElement.appendChild(panel);
  }

  // Palette from empty to brightest. Brightness follows how many contributions a day has,
  // on a log scale against the busiest day in the past year, so one huge day doesn't
  // squash every other day into the same shade.
  const PALETTE = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];

  function makeScale(days) {
    const max = Math.max(0, ...days.map((d) => d.contributionCount));
    const logMax = Math.log(1 + max) || 1;
    return (count) => {
      if (!count) return PALETTE[0];
      const r = Math.log(1 + count) / logMax; // 0..1
      if (r < 0.25) return PALETTE[1];
      if (r < 0.5) return PALETTE[2];
      if (r < 0.75) return PALETTE[3];
      return PALETTE[4];
    };
  }

  function tile(day, colorFor) {
    const t = el("div", "ghc-tile");
    t.style.background = colorFor(day.contributionCount);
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

    // Week view is relative to the busiest day of that week; year view to the busiest day of the year.
    const colorForWeek = makeScale(d.last7);
    const colorForYear = makeScale(d.days);

    if (range === "today") {
      big.textContent = `${d.todayCommits} commit${d.todayCommits === 1 ? "" : "s"} today`;
      sub.textContent = `${d.todayTotal} contributions today`;
    } else if (range === "week") {
      big.textContent = `${d.weekTotal} contributions`;
      sub.textContent = "Last 7 days";
      tiles.classList.add("ghc-week");
      d.last7.forEach((day) => tiles.appendChild(tile(day, colorForWeek)));
    } else if (yearMode === "rolling") {
      big.textContent = `${d.yearTotal} contributions`;
      sub.textContent = "Rolling year (last 12 months)";
      tiles.classList.add("ghc-year");
      d.days.forEach((day) => tiles.appendChild(tile(day, colorForYear)));
    } else {
      // Calendar year: Jan 1 through today, aligned so each column starts on a Sunday.
      const year = new Date().getFullYear();
      const yearDays = d.days.filter((day) => day.date.startsWith(String(year)));
      const total = yearDays.reduce((s, day) => s + day.contributionCount, 0);
      big.textContent = `${total} contributions`;
      sub.textContent = `Calendar ${year} (Jan 1 to today)`;
      tiles.classList.add("ghc-year");
      const colorForCal = makeScale(yearDays);
      const offset = new Date(year, 0, 1).getDay(); // blank tiles before Jan 1
      for (let i = 0; i < offset; i++) {
        const blank = el("div", "ghc-tile");
        blank.style.background = "transparent";
        tiles.appendChild(blank);
      }
      yearDays.forEach((day) => tiles.appendChild(tile(day, colorForCal)));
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

  chrome.storage.local.get(["enabled", "panelRange", "yearMode"], (v) => {
    if (v.panelRange) range = v.panelRange;
    if (v.yearMode) yearMode = v.yearMode;
    if (v.enabled) show();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if ("enabled" in changes) {
      changes.enabled.newValue ? show() : hide();
    }
  });
})();
