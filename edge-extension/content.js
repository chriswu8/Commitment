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

  // True inside popup.html, which reuses this script; false on web pages.
  const IN_POPUP = location.protocol === "chrome-extension:";

  let panel = null;
  let tabsEl = null;
  let expandBtn = null;
  let tilesEl = null;
  let weekdayRow = null;
  let timer = null;
  let lastData = null;
  let range = "today"; // "today" | "week" | "month" | "year"
  let weekMode = "this"; // "this" | "last7"
  let monthMode = "this"; // "this" | "last30"
  let yearMode = "rolling"; // "rolling" | "calendar"
  let yearExpanded = false; // year views only: wide panel with bigger, labeled tiles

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
  // Padded at the start so each column matches its weekday header, like the month grid.
  function last30Entries(days) {
    const today = ymd(new Date());
    const picked = days
      .filter((d) => d.date <= today)
      .slice(-30)
      .map((d) => ({ date: d.date, count: d.contributionCount }));
    if (!picked.length) return picked;
    const [y, m, dd] = picked[0].date.split("-").map(Number);
    const lead = (new Date(y, m - 1, dd).getDay() - WEEK_START_DAY + 7) % 7;
    return [...Array.from({ length: lead }, () => ({ date: null, count: null })), ...picked];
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

  function drawTiles(entries, cls, showNumbers = false) {
    tilesEl.textContent = "";
    tilesEl.className = `ghc-tiles ${cls}`;
    const colorFor = makeScale(entries.map((e) => e.count));
    entries.forEach((e) => {
      const t = el("div", "ghc-tile");
      if (e.count === null) {
        t.style.background = "transparent";
        if (showNumbers && e.date) {
          // A day that hasn't happened yet: outlined, with its date.
          t.classList.add("ghc-upcoming");
          t.title = `${e.date}: upcoming`;
        }
      } else {
        t.style.background = colorFor(e.count);
        t.title = e.date ? `${e.date}: ${e.count} contributions` : "";
      }
      if (showNumbers && e.date) {
        // Day of the month, small and faint in the tile's corner.
        t.appendChild(el("span", "ghc-daynum", String(parseInt(e.date.slice(8), 10))));
      }
      tilesEl.appendChild(t);
    });
  }

  // Rolling year, padded at the start so every row is one weekday (Sunday first, like GitHub's grid).
  function rollingYearEntries(days) {
    const entries = days.map((d) => ({ date: d.date, count: d.contributionCount }));
    if (!entries.length) return entries;
    const lead = DAY_NAMES.indexOf(dayNameOf(entries[0].date));
    return [...Array.from({ length: lead }, () => ({ date: null, count: null })), ...entries];
  }

  // Year grid: one column per week. The expanded version adds month and weekday labels.
  function drawYear(entries) {
    drawTiles(entries, yearExpanded ? "ghc-year ghc-expanded" : "ghc-year");
    // At least 53 columns, so tiles stay small early in a calendar year.
    const columns = `repeat(${Math.max(53, Math.ceil(entries.length / 7))}, minmax(0, 1fr))`;
    tilesEl.style.gridTemplateColumns = yearExpanded ? `26px ${columns}` : columns;
    if (!yearExpanded) return;

    // Row 1 and column 1 hold the labels, so tiles start at row 2, column 2.
    [...tilesEl.children].forEach((t, i) => {
      t.style.gridRow = (i % 7) + 2;
      t.style.gridColumn = Math.floor(i / 7) + 2;
    });
    const addLabel = (text, row, column) => {
      const n = el("span", "ghc-yl", text);
      n.style.gridRow = row;
      n.style.gridColumn = column;
      tilesEl.appendChild(n);
    };
    [1, 3, 5].forEach((d) => addLabel(DAY_NAMES[d], d + 2, 1));
    // Label the column holding the 1st of each month.
    entries.forEach((e, i) => {
      if (e.date && e.date.endsWith("-01")) {
        addLabel(MONTH_NAMES[Number(e.date.slice(5, 7)) - 1].slice(0, 3), 1, Math.floor(i / 7) + 2);
      }
    });
  }

  // Weekday headers (Mon..Sun or Sun..Sat, following WEEK_START_DAY).
  // labels: array of short day names to show, or null to hide the row.
  function setWeekdayRow(labels) {
    weekdayRow.textContent = "";
    weekdayRow.hidden = !labels;
    if (!labels) return;
    labels.forEach((name) => weekdayRow.appendChild(el("span", "ghc-wd", name)));
  }

  // Monday..Sunday (or Sunday..Saturday) in the order the week starts.
  function weekdayLabels() {
    return Array.from({ length: 7 }, (_, i) => DAY_NAMES[(WEEK_START_DAY + i) % 7]);
  }

  // Short day name for a YYYY-MM-DD string, in local time.
  function dayNameOf(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return DAY_NAMES[new Date(y, m - 1, d).getDay()];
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
    // Clear a dead panel left behind by a previous version of the extension.
    document.querySelectorAll(".ghc-panel").forEach((n) => n.remove());
    panel = el("div", "ghc-panel");

    const head = el("div", "ghc-head");
    head.appendChild(el("span", "ghc-title", "Commitment"));

    // Streak: a bolt character inline with the number of days in a row with a commit.
    // Plain text on the same line avoids any icon-alignment problems.
    const streak = el("span", "ghc-streak");
    streak.title = "Current streak (days in a row with contributions)";
    // Gradient flame: blue-white hot base shading to pale gold tip, with a few sparks drifting up.
    streak.innerHTML =
      '<svg width="17" height="24" viewBox="-22 -50 46 68" aria-hidden="true" ' +
      'style="display:block;margin:0 3px 0 0;width:17px;height:24px;overflow:visible">' +
      '<path fill="#FBBF24" stroke="#FFFFFF" stroke-width="0.9" d="M0,-46 C6,-30 16,-24 17,-10 C18,2 12,12 0,14 C-12,12 -16,2 -13,-8 ' +
      'C-11,-16 -4,-20 -4,-30 C-2,-24 0,-22 2,-22 C2,-32 -2,-38 0,-46Z"/>' +
      '<path fill="#FEF08A" transform="translate(0 -6) scale(0.6)" d="M0,-46 C6,-30 16,-24 17,-10 C18,2 12,12 0,14 C-12,12 -16,2 -13,-8 ' +
      'C-11,-16 -4,-20 -4,-30 C-2,-24 0,-22 2,-22 C2,-32 -2,-38 0,-46Z"/>' +
      '<path fill="#FFFFFF" transform="translate(0 -12) scale(0.3)" d="M0,-46 C6,-30 16,-24 17,-10 C18,2 12,12 0,14 C-12,12 -16,2 -13,-8 ' +
      'C-11,-16 -4,-20 -4,-30 C-2,-24 0,-22 2,-22 C2,-32 -2,-38 0,-46Z"/>' +
      '<path fill="#60A5FA" opacity="0.95" d="M-12,10 C-16,2 -14,-6 -8,-10 C-10,-2 -9,4 -6,10 Z"/>' +
      '<path fill="#60A5FA" opacity="0.95" d="M12,10 C16,2 14,-6 8,-10 C10,-2 9,4 6,10 Z"/>' +
      '<circle cx="-12" cy="-36" r="1.2" fill="#FDE68A"/><circle cx="12" cy="-40" r="1" fill="#FEF9C3"/>' +
      '<circle cx="17" cy="-22" r="0.9" fill="#FDE68A"/><circle cx="-17" cy="-28" r="0.9" fill="#FEF9C3"/>' +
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
    close.addEventListener("click", () => {
      if (IN_POPUP) window.close();
      else chrome.storage.local.set({ enabled: false });
    });
    head.appendChild(close);

    panel.appendChild(head);
    panel.appendChild(el("div", "ghc-big"));
    panel.appendChild(el("div", "ghc-sub"));
    // Today view only: comparison with yesterday and the 30-day daily average.
    const stats = el("div", "ghc-stats");
    stats.hidden = true;
    panel.appendChild(stats);
    const tabRow = el("div", "ghc-tabrow");
    tabsEl = el("div", "ghc-tabs");
    tabsEl.hidden = true;
    tabRow.appendChild(tabsEl);
    expandBtn = el("button", "ghc-expand");
    expandBtn.hidden = true;
    expandBtn.addEventListener("click", () => {
      yearExpanded = !yearExpanded;
      chrome.storage.local.set({ yearExpanded });
      render(lastData);
    });
    tabRow.appendChild(expandBtn);
    panel.appendChild(tabRow);
    weekdayRow = el("div", "ghc-weekdays");
    weekdayRow.hidden = true;
    panel.appendChild(weekdayRow);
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
    const expanded = range === "year" && yearExpanded;
    if (expanded) {
      // Browsers cap popups at 800px wide.
      panel.style.width = IN_POPUP ? "780px" : "min(860px, calc(100vw - 40px))";
    } else {
      panel.style.width = `${Math.min(344, 280 + extraDigits * 14)}px`;
    }
    expandBtn.hidden = range !== "year";
    expandBtn.textContent = expanded ? "Collapse" : "Expand";
    const big = panel.querySelector(".ghc-big");
    const sub = panel.querySelector(".ghc-sub");
    tilesEl.textContent = "";
    tilesEl.className = "ghc-tiles";
    tilesEl.style.gridTemplateColumns = "";

    setWeekdayRow(null); // each view below sets labels only where they line up with weekdays

    const stats = panel.querySelector(".ghc-stats");
    stats.hidden = range !== "today";

    if (range === "today") {
      big.textContent = `${d.todayCommits} commit${d.todayCommits === 1 ? "" : "s"} today`;
      sub.textContent = `${d.todayTotal} contributions today`;
      stats.textContent = "";
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yest = byDate(d.days).get(ymd(yesterday));
      const yestCount = yest ? yest.contributionCount : 0;
      const diff = d.todayTotal - yestCount;
      const diffText = diff === 0 ? "same as yesterday" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} vs yesterday`;
      const last30 = d.days.filter((x) => x.date <= ymd(new Date())).slice(-30);
      const avg = last30.length
        ? Math.round(last30.reduce((s, x) => s + x.contributionCount, 0) / last30.length)
        : 0;
      stats.appendChild(el("div", "ghc-stat", diffText));
      stats.appendChild(el("div", "ghc-stat", `Daily average (30 days): ${avg}`));
      stats.appendChild(
        el("div", "ghc-stat", `Longest streak ever: ${d.longestStreak} day${d.longestStreak === 1 ? "" : "s"}`)
      );
      setTabs(null);
    } else if (range === "week") {
      const entries = weekMode === "this" ? weekEntries(d.days) : last7Entries(d.days);
      big.textContent = `${sumCounts(entries)} contributions`;
      if (weekMode === "this") {
        const first = DAY_NAMES[WEEK_START_DAY];
        const last = DAY_NAMES[(WEEK_START_DAY + 6) % 7];
        sub.textContent = `This week (${first} to ${last})`;
        setWeekdayRow(weekdayLabels());
      } else {
        sub.textContent = "Last 7 days, including today";
        // The last 7 days start on whatever weekday it was 6 days ago, so label each tile by its real day.
        setWeekdayRow(entries.map((e) => dayNameOf(e.date)));
      }
      drawTiles(entries, "ghc-week", weekMode === "this");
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
        setWeekdayRow(weekdayLabels());
        drawTiles(entries, "ghc-week", true);
      } else {
        const entries = last30Entries(d.days);
        big.textContent = `${sumCounts(entries)} contributions`;
        sub.textContent = "Last 30 days, including today";
        // Columns line up with the fixed weekday headers; the first row is padded to the right weekday.
        setWeekdayRow(weekdayLabels());
        drawTiles(entries, "ghc-week", true);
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
      drawYear(rollingYearEntries(d.days));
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
      drawYear(entries);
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
    // Hour and minute only, in the viewer's own locale and system time zone.
    const time = new Date(d.updated).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    panel.querySelector(".ghc-foot").textContent = `Updated ${time}`;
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

  chrome.storage.local.get(["enabled", "panelRange", "weekMode", "monthMode", "yearMode", "yearExpanded"], (v) => {
    if (v.panelRange) range = v.panelRange;
    if (v.weekMode) weekMode = v.weekMode;
    if (v.monthMode) monthMode = v.monthMode;
    if (v.yearMode) yearMode = v.yearMode;
    yearExpanded = !!v.yearExpanded;
    if (v.enabled || IN_POPUP) show();
  });

  // The popup is open or closed; it doesn't follow the on/off setting for web pages.
  if (IN_POPUP) return;

  // Lets the toolbar click know this tab has a live script, and whether its panel is showing.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "panel-state") {
      sendResponse({ visible: !!panel && panel.style.display !== "none" });
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if ("enabled" in changes) {
      changes.enabled.newValue ? show() : hide();
    }
  });
})();
