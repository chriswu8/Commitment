(() => {
  // Week starts on Monday (1). Use 0 for Sunday-to-Saturday weeks.
  const WEEK_START_DAY = 1;
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  // Palette from empty to brightest.
  const PALETTE = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];

  let panel = null;
  let tabsEl = null;
  let tilesEl = null;
  let timer = null;
  let lastData = null;
  let range = "today"; // "today" | "week" | "month" | "year"
  let weekMode = "this"; // "this" | "last7"
  let monthMode = "this"; // "this" | "last30"
  let yearMode = "rolling"; // "rolling" | "calendar"

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // YYYY-MM-DD in local time.
  function ymd(d) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function byDate(days) {
    const map = new Map();
    days.forEach((d) => map.set(d.date, d));
    return map;
  }

  // Each entry: { date, count }. count === null means a blank or future slot.
  function weekEntries(days) {
    const now = new Date();
    const today = ymd(now);
    const offset = (now.getDay() - WEEK_START_DAY + 7) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const map = byDate(days);
    return Array.from({ length: 7 }, (_, i) => {
      const date = ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      if (date > today) return { date, count: null };
      const hit = map.get(date);
      return { date, count: hit ? hit.contributionCount : 0 };
    });
  }

  function last7Entries(days) {
    const today = ymd(new Date());
    return days
      .filter((d) => d.date <= today)
      .slice(-7)
      .map((d) => ({ date: d.date, count: d.contributionCount }));
  }

  function monthEntries(days) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const today = ymd(now);
    const map = byDate(days);
    const lead = (new Date(y, m, 1).getDay() - WEEK_START_DAY + 7) % 7;
    const count = new Date(y, m + 1, 0).getDate();
    const out = Array.from({ length: lead }, () => ({ date: null, count: null }));
    for (let day = 1; day <= count; day++) {
      const date = ymd(new Date(y, m, day));
      if (date > today) {
        out.push({ date, count: null });
      } else {
        const hit = map.get(date);
        out.push({ date, count: hit ? hit.contributionCount : 0 });
      }
    }
    return out;
  }

  // Days in a row with at least one contribution, ending today. If today has none yet,
  // the streak still counts from yesterday, so it doesn't reset before the day is over.
  function currentStreak(days) {
    const map = byDate(days);
    const cursor = new Date();
    if (!map.get(ymd(cursor))?.contributionCount) cursor.setDate(cursor.getDate() - 1);
    let n = 0;
    while (map.get(ymd(cursor))?.contributionCount) {
      n++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return n;
  }

  // Last 30 days including today, oldest first; today is the last entry.
  function last30Entries(days) {
    const today = ymd(new Date());
    return days
      .filter((d) => d.date <= today)
      .slice(-30)
      .map((d) => ({ date: d.date, count: d.contributionCount }));
  }

  function calendarYearEntries(days, year) {
    const today = ymd(new Date());
    const map = byDate(days);
    const lead = new Date(year, 0, 1).getDay(); // Sunday-first, like GitHub's grid
    const out = Array.from({ length: lead }, () => ({ date: null, count: null }));
    const jan1 = new Date(year, 0, 1);
    const now = new Date();
    for (let d = new Date(jan1); d <= now; d.setDate(d.getDate() + 1)) {
      const date = ymd(d);
      const hit = map.get(date);
      out.push({ date, count: hit ? hit.contributionCount : 0 });
    }
    return out;
  }

  // Palette by relative size: on a log scale against the busiest entry in the view,
  // so one huge day doesn't squash the rest into one shade.
  function makeScale(counts) {
    const real = counts.filter((c) => c !== null);
    const max = Math.max(0, ...real);
    const logMax = Math.log(1 + max) || 1;
    return (count) => {
      if (!count) return PALETTE[0];
      const r = Math.log(1 + count) / logMax;
      if (r < 0.25) return PALETTE[1];
      if (r < 0.5) return PALETTE[2];
      if (r < 0.75) return PALETTE[3];
      return PALETTE[4];
    };
  }

  function drawTiles(entries, cls) {
    tilesEl.textContent = "";
    tilesEl.className = `ghc-tiles ${cls}`;
    const colorFor = makeScale(entries.map((e) => e.count));
    entries.forEach((e) => {
      const t = el("div", "ghc-tile");
      if (e.count === null) {
        t.style.background = "transparent";
      } else {
        t.style.background = colorFor(e.count);
        t.title = e.date ? `${e.date}: ${e.count} contributions` : "";
      }
      tilesEl.appendChild(t);
    });
  }

  function sumCounts(entries) {
    return entries.reduce((s, e) => s + (e.count || 0), 0);
  }

  // Tab bar: shows options for the current view, or hides itself.
  function setTabs(options, current, onPick) {
    tabsEl.textContent = "";
    if (!options) {
      tabsEl.hidden = true;
      return;
    }
    tabsEl.hidden = false;
    options.forEach(([value, label]) => {
      const b = el("button", "ghc-tab", label);
      b.dataset.mode = value;
      if (value === current) b.classList.add("on");
      b.addEventListener("click", () => onPick(value));
      tabsEl.appendChild(b);
    });
  }

  function build() {
    if (panel) return;
    panel = el("div", "ghc-panel");

    const head = el("div", "ghc-head");
    head.appendChild(el("span", "ghc-title", "Commitment"));

    // Streak: small lightning-bolt icon and the number of days in a row with at least one commit.
    // Inline styles so the host page's own CSS can't shift the icon.
    const streak = el("span", "ghc-streak");
    streak.title = "Current streak (days in a row with contributions)";
    streak.innerHTML =
      '<svg width="11" height="13" viewBox="0 0 24 24" aria-hidden="true" ' +
      'style="display:block;width:11px;height:13px;flex:none;">' +
      '<path fill="#e3b341" d="M13 2 4 14h6l-1 8 9-12h-6z"/>' +
      "</svg>";
    streak.appendChild(el("span", "ghc-streak-n", "0"));
    head.appendChild(streak);

    const select = el("select", "ghc-range");
    [["today", "Today"], ["week", "Week"], ["month", "Month"], ["year", "Year"]].forEach(([v, label]) => {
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
    tabsEl = el("div", "ghc-tabs");
    tabsEl.hidden = true;
    panel.appendChild(tabsEl);
    tilesEl = el("div", "ghc-tiles");
    panel.appendChild(tilesEl);
    panel.appendChild(el("div", "ghc-foot"));
    document.documentElement.appendChild(panel);
  }

  function render(d) {
    lastData = d;
    const streakValue = String(currentStreak(d.days));
    panel.querySelector(".ghc-streak-n").textContent = streakValue;
    // Widen the panel for long streaks (4+ digits) so the header doesn't get cramped.
    const extraDigits = Math.max(0, streakValue.length - 3);
    panel.style.width = `${Math.min(320, 256 + extraDigits * 14)}px`;
    const big = panel.querySelector(".ghc-big");
    const sub = panel.querySelector(".ghc-sub");
    tilesEl.textContent = "";
    tilesEl.className = "ghc-tiles";

    if (range === "today") {
      big.textContent = `${d.todayCommits} commit${d.todayCommits === 1 ? "" : "s"} today`;
      sub.textContent = `${d.todayTotal} contributions today`;
      setTabs(null);
    } else if (range === "week") {
      const entries = weekMode === "this" ? weekEntries(d.days) : last7Entries(d.days);
      big.textContent = `${sumCounts(entries)} contributions`;
      if (weekMode === "this") {
        const first = DAY_NAMES[WEEK_START_DAY];
        const last = DAY_NAMES[(WEEK_START_DAY + 6) % 7];
        sub.textContent = `This week (${first} to ${last})`;
      } else {
        sub.textContent = "Last 7 days, including today";
      }
      drawTiles(entries, "ghc-week");
      setTabs(
        [["this", "This week"], ["last7", "Last 7 days"]],
        weekMode,
        (v) => {
          weekMode = v;
          chrome.storage.local.set({ weekMode });
          render(lastData);
        }
      );
    } else if (range === "month") {
      const now = new Date();
      if (monthMode === "this") {
        const entries = monthEntries(d.days);
        big.textContent = `${sumCounts(entries)} contributions`;
        sub.textContent = `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()} (1st to today)`;
        drawTiles(entries, "ghc-week");
      } else {
        const entries = last30Entries(d.days);
        big.textContent = `${sumCounts(entries)} contributions`;
        sub.textContent = "Last 30 days, including today";
        drawTiles(entries, "ghc-week");
      }
      setTabs(
        [["this", "This month"], ["last30", "Last 30 days"]],
        monthMode,
        (v) => {
          monthMode = v;
          chrome.storage.local.set({ monthMode });
          render(lastData);
        }
      );
    } else if (yearMode === "rolling") {
      big.textContent = `${d.yearTotal} contributions`;
      sub.textContent = "Rolling year (last 12 months)";
      drawTiles(d.days.map((x) => ({ date: x.date, count: x.contributionCount })), "ghc-year");
      setTabs(
        [["rolling", "Rolling year"], ["calendar", `Calendar ${new Date().getFullYear()}`]],
        yearMode,
        (v) => {
          yearMode = v;
          chrome.storage.local.set({ yearMode });
          render(lastData);
        }
      );
    } else {
      const year = new Date().getFullYear();
      const entries = calendarYearEntries(d.days, year);
      big.textContent = `${sumCounts(entries)} contributions`;
      sub.textContent = `Calendar ${year} (Jan 1 to today)`;
      drawTiles(entries, "ghc-year");
      setTabs(
        [["rolling", "Rolling year"], ["calendar", `Calendar ${year}`]],
        yearMode,
        (v) => {
          yearMode = v;
          chrome.storage.local.set({ yearMode });
          render(lastData);
        }
      );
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

  chrome.storage.local.get(["enabled", "panelRange", "weekMode", "monthMode", "yearMode"], (v) => {
    if (v.panelRange) range = v.panelRange;
    if (v.weekMode) weekMode = v.weekMode;
    if (v.monthMode) monthMode = v.monthMode;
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
