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
  let monthNav = null;
  let pickerEl = null;
  let tilesEl = null;
  let weekdayRow = null;
  // While the panel is visible, look for new contributions this often.
  const CHECK_MS = 5000;
  const CHECK_RETRY_MS = 60 * 1000; // wait longer after a failed check

  let timer = null;
  let checkTimer = null;
  let checking = false;
  let nextCheckAt = 0;
  let lastData = null;
  let range = "today"; // "today" | "week" | "month" | "year"
  let weekMode = "this"; // "this" | "last7"
  let monthMode = "this"; // "this" | "last30"
  let pickerYear = null; // year shown in the open month picker, or null when it's closed
  const olderYears = new Map(); // year -> its days, "loading", or { error }
  let monthsBack = 0; // which month the month view shows: 0 is the current one
  let yearMode = "rolling"; // "rolling" | "calendar"
  let repoList = null; // the open list of today's repositories: { host, dialog, isPrivate }, or null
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

  // First day of the month that is `back` months before the current one.
  function monthStart(back) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - back, 1);
  }

  // How many months before the current one a given month is (month is 0-11).
  function monthsBackTo(year, month) {
    const now = new Date();
    return (now.getFullYear() - year) * 12 + now.getMonth() - month;
  }

  // Months from the account's creation up to the current one can be shown.
  function canShowMonth(d, back) {
    const created = new Date(d.created);
    return back >= 0 && back <= monthsBackTo(created.getFullYear(), created.getMonth());
  }

  // Days covering a month: the regular data for about the last year, otherwise that calendar year,
  // fetched the first time it's needed. Returns an array, "loading", or { error }.
  function daysForMonth(d, back) {
    const first = monthStart(back);
    if (!d.days.length || ymd(first) >= d.days[0].date) return d.days;
    const year = first.getFullYear();
    const hit = olderYears.get(year);
    if (hit) {
      if (hit.error) olderYears.delete(year); // shown once; opening the month again retries
      return hit;
    }
    olderYears.set(year, "loading");
    chrome.runtime
      .sendMessage({ type: "year", year })
      .catch(() => ({ ok: false, error: "Extension was reloaded; refresh this page." }))
      .then((res) => {
        olderYears.set(year, res && res.ok ? res.data : { error: (res && res.error) || "No response" });
        if (range === "month") render(lastData);
      });
    return "loading";
  }

  function goToMonth(back) {
    monthsBack = back;
    pickerYear = null;
    render(lastData);
  }

  // Month picker: a year dropdown and the 12 months, shown in place of the tiles.
  function drawPicker(d) {
    pickerEl.textContent = "";
    pickerEl.hidden = pickerYear === null;
    if (pickerEl.hidden) return;
    const years = el("select", "ghc-range");
    years.setAttribute("aria-label", "Year");
    for (let y = new Date().getFullYear(); y >= new Date(d.created).getFullYear(); y--) {
      const o = el("option", null, String(y));
      o.value = y;
      years.appendChild(o);
    }
    years.value = pickerYear;
    years.addEventListener("change", () => {
      pickerYear = Number(years.value);
      drawPicker(d);
      pickerEl.querySelector("select").focus();
    });
    pickerEl.appendChild(years);
    const grid = el("div", "ghc-months");
    MONTH_NAMES.forEach((name, m) => {
      const back = monthsBackTo(pickerYear, m);
      const b = el("button", "ghc-month", name.slice(0, 3));
      b.disabled = !canShowMonth(d, back);
      if (back === monthsBack) b.classList.add("on");
      b.addEventListener("click", () => goToMonth(back));
      grid.appendChild(b);
    });
    pickerEl.appendChild(grid);
  }

  function monthEntries(days, back) {
    const first = monthStart(back);
    const y = first.getFullYear();
    const m = first.getMonth();
    const today = ymd(new Date());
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
    for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
      const date = ymd(d);
      const hit = map.get(date);
      out.push({ date, count: date > today ? null : hit ? hit.contributionCount : 0 });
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
        if (e.date) {
          // A day that hasn't happened yet: outlined.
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
    document.querySelectorAll(".ghc-panel, .ghc-repolist").forEach((n) => n.remove());
    panel = el("div", "ghc-panel");

    const head = el("div", "ghc-head");
    head.appendChild(el("span", "ghc-title", "Commitment"));

    // Streak: a bolt character inline with the number of days in a row with a commit.
    // Plain text on the same line avoids any icon-alignment problems.
    const streak = el("span", "ghc-streak");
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
    // A dash until the real number arrives, because 0 would look like a lost streak.
    streak.appendChild(el("span", "ghc-streak-n", "–"));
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
      monthsBack = 0;
      pickerYear = null;
      chrome.storage.local.set({ panelRange: range });
      if (lastData) render(lastData);
    });
    head.appendChild(select);

    const close = el("button", "ghc-x", "×");
    close.title = "Hide panel";
    close.addEventListener("click", () => {
      if (IN_POPUP) window.close();
      else {
        hide();
        // Fails only if the extension was reloaded, and the panel is hidden either way.
        chrome.runtime.sendMessage({ type: "panelClosed" }).catch(() => {});
      }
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
    monthNav = el("div", "ghc-monthnav");
    monthNav.hidden = true;
    [["‹", "Previous month", 1], ["›", "Next month", -1]].forEach(([text, label, step]) => {
      const b = el("button", "ghc-nav", text);
      b.title = label;
      b.setAttribute("aria-label", label);
      b.addEventListener("click", () => goToMonth(monthsBack + step));
      monthNav.appendChild(b);
    });
    const pick = el("button", "ghc-nav ghc-pick");
    pick.title = "Choose a month";
    pick.setAttribute("aria-label", "Choose a month");
    pick.innerHTML =
      '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" ' +
      'stroke-linecap="round" aria-hidden="true" style="display:block;margin:auto">' +
      '<rect x="1.75" y="2.75" width="12.5" height="11.5" rx="2"/><path d="M1.75 6.5h12.5M5 1v3M11 1v3"/></svg>';
    pick.addEventListener("click", () => {
      pickerYear = pickerYear === null ? monthStart(monthsBack).getFullYear() : null;
      render(lastData);
    });
    monthNav.appendChild(pick);
    tabRow.appendChild(monthNav);
    panel.appendChild(tabRow);
    pickerEl = el("div", "ghc-picker");
    pickerEl.hidden = true;
    panel.appendChild(pickerEl);
    weekdayRow = el("div", "ghc-weekdays");
    weekdayRow.hidden = true;
    panel.appendChild(weekdayRow);
    tilesEl = el("div", "ghc-tiles");
    panel.appendChild(tilesEl);
    panel.appendChild(el("div", "ghc-foot"));
    document.documentElement.appendChild(panel);
  }

  // The dash pulses while the first numbers load, and stays still if they can't be loaded.
  function setStreakState(title, loading = false) {
    const streak = panel.querySelector(".ghc-streak");
    streak.title = title;
    streak.classList.toggle("ghc-loading", loading);
  }

  function render(d) {
    if (lastData && lastData.created !== d.created) olderYears.clear(); // different GitHub account
    lastData = d;
    const streakValue = String(currentStreak(d.days));
    panel.querySelector(".ghc-streak-n").textContent = streakValue;
    setStreakState("Current streak (days in a row with contributions)");
    // Widen the panel for long streaks (4+ digits) so the header doesn't get cramped.
    const extraDigits = Math.max(0, streakValue.length - 3);
    const expanded = range === "year" && yearExpanded;
    if (expanded) {
      // Browsers cap popups at 800px wide.
      panel.style.width = IN_POPUP ? "780px" : "min(860px, calc(100vw - 40px))";
    } else {
      panel.style.width = `${Math.min(344, 280 + extraDigits * 14)}px`;
    }
    pickerEl.hidden = true;
    monthNav.hidden = !(range === "month" && monthMode === "this");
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
      sub.textContent = "";
      sub.append(
        repoButton("Public", d.todayCommits - d.todayPrivate, false),
        " · ",
        repoButton("Private", d.todayPrivate, true)
      );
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
      if (monthMode === "this") {
        const first = monthStart(monthsBack);
        const [prev, next, pick] = monthNav.children;
        prev.disabled = !canShowMonth(d, monthsBack + 1);
        next.disabled = monthsBack === 0;
        pick.setAttribute("aria-expanded", String(pickerYear !== null));
        const name = `${MONTH_NAMES[first.getMonth()]} ${first.getFullYear()}`;
        sub.textContent = monthsBack ? name : `${name} (1st to today)`;

        const days = daysForMonth(d, monthsBack);
        if (Array.isArray(days)) {
          const entries = monthEntries(days, monthsBack);
          big.textContent = `${sumCounts(entries)} contributions`;
          if (pickerYear === null) {
            setWeekdayRow(weekdayLabels());
            drawTiles(entries, "ghc-week", true);
          }
        } else {
          big.textContent = days === "loading" ? "Loading…" : `Couldn't load: ${days.error}`;
        }
        drawPicker(d);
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
        monthsBack ? null : monthMode, // on an earlier month neither tab applies; "This month" returns
        (v) => {
          monthMode = v;
          monthsBack = 0;
          pickerYear = null;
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
    showUpdated(d.updated);
    if (repoList) fillRepoList();
  }

  function commitsText(n) {
    return `${n} commit${n === 1 ? "" : "s"}`;
  }

  // "Public: 3" or "Private: 3" in the Today view. Opens the matching list of repositories.
  function repoButton(label, count, isPrivate) {
    const b = el("button", "ghc-repos", `${label}: ${count}`);
    b.disabled = !count;
    b.title = count ? `Show today's ${label.toLowerCase()} repositories` : "";
    b.addEventListener("click", () => openRepoList(isPrivate));
    return b;
  }

  const REPO_LIST_CSS = `
    :host { all: initial; }
    dialog { box-sizing: border-box; width: min(340px, calc(100vw - 24px)); max-height: min(420px, calc(100vh - 24px));
      padding: 12px 14px 14px; overflow: auto; background: #0d1117; color: #e6edf3; border: 1px solid #30363d;
      border-radius: 10px; box-shadow: 0 12px 36px rgba(0, 0, 0, .55); font: 13px/1.4 "Segoe UI", system-ui, sans-serif;
      color-scheme: dark; }
    dialog::backdrop { background: rgba(1, 4, 9, .55); }
    header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
    h2 { flex: 1; margin: 0; font-size: 14px; font-weight: 600; }
    .x { padding: 0 2px; background: none; border: 0; color: #8b949e; font-size: 18px; line-height: 1; cursor: pointer; }
    .x:hover { color: #e6edf3; }
    a { color: inherit; text-decoration: none; }
    .repo { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 4px 10px; margin-top: 4px;
      background: #161b22; border-radius: 6px; }
    .repo:hover { background: #21262d; }
    .repo:hover .name { text-decoration: underline; }
    .name { flex: 1; min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
    .count { color: #8b949e; font-size: 12px; white-space: nowrap; }
    p { margin: 8px 0 0; color: #8b949e; font-size: 12px; }
    p a { color: #58a6ff; }
    p a:hover { text-decoration: underline; }
    :focus-visible { outline: 2px solid #2ea043; outline-offset: 1px; }
  `;

  function repoLink(cls, url) {
    const a = el("a", cls);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }

  // The list sits in a closed shadow root, so websites can't read your repository names.
  function openRepoList(isPrivate) {
    closeRepoList();
    const host = el("div", "ghc-repolist");
    const root = host.attachShadow({ mode: "closed" });
    const dialog = el("dialog");
    // A stylesheet object rather than a <style> element, which some websites' security rules block.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(REPO_LIST_CSS);
    root.adoptedStyleSheets = [sheet];
    root.append(dialog);
    dialog.addEventListener("close", closeRepoList);
    // A click on the dialog itself, outside its box, is a click on the dimmed page.
    dialog.addEventListener("click", (e) => {
      const r = dialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (e.target === dialog && !inside) closeRepoList();
    });
    repoList = { host, dialog, isPrivate };
    fillRepoList();
    document.documentElement.appendChild(host);
    // A popup is only as tall as its content, so make room for the list.
    if (IN_POPUP) document.body.style.minHeight = "320px";
    dialog.showModal();
  }

  function closeRepoList() {
    if (!repoList) return;
    const { host } = repoList;
    repoList = null;
    host.remove();
    if (IN_POPUP) document.body.style.minHeight = "";
  }

  function fillRepoList() {
    const { dialog, isPrivate } = repoList;
    const d = lastData;
    const kind = isPrivate ? "private" : "public";
    const total = isPrivate ? d.todayPrivate : d.todayCommits - d.todayPrivate;
    const head = el("header");
    const title = el("h2", null, `${total} ${kind} commit${total === 1 ? "" : "s"} today`);
    title.id = "title";
    dialog.setAttribute("aria-labelledby", "title");
    const x = el("button", "x", "×");
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", closeRepoList);
    head.append(title, x);
    dialog.replaceChildren(head);

    const repos = d.todayRepos.filter((r) => r.isPrivate === isPrivate);
    repos.forEach((r) => {
      const a = repoLink("repo", r.url);
      a.append(el("span", "name", r.name), el("span", "count", commitsText(r.count)));
      dialog.appendChild(a);
    });

    if (isPrivate && d.todayHidden) {
      const what = repos.length ? `${d.todayHidden} more can't be listed` : "The repositories can't be listed";
      const note = el("p", null, `${what} because your token can't see them. To list private repositories, tick `);
      const link = repoLink("", "https://github.com/settings/tokens");
      link.textContent = "Open your GitHub tokens";
      link.style.whiteSpace = "nowrap";
      note.append(el("b", null, "repo"), " and ", el("b", null, "read:user"), " on your token and save it. ", link);
      dialog.appendChild(note);
    }
  }

  // Hour and minute only, in the viewer's own locale and system time zone.
  function showUpdated(when) {
    const time = new Date(when).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    panel.querySelector(".ghc-foot").textContent = `Updated ${time}`;
  }

  // Reloads the panel only if today's numbers changed. Skipped while the tab is hidden or the
  // month picker is open, so it never closes the picker.
  async function check() {
    if (checking || document.hidden || pickerYear !== null || Date.now() < nextCheckAt) return;
    checking = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: "check" });
      if (!res || !res.ok) {
        nextCheckAt = Date.now() + CHECK_RETRY_MS;
      } else if (!lastData || res.data.mark !== lastData.mark) {
        await refresh(true);
      } else {
        lastData.updated = res.data.updated;
        showUpdated(res.data.updated);
      }
    } catch {
      clearInterval(checkTimer); // the extension was reloaded, so this script can't reach it anymore
    } finally {
      checking = false;
    }
  }

  async function refresh(quiet = false) {
    if (!panel) return;
    if (!quiet) panel.querySelector(".ghc-foot").textContent = "Updating…";
    if (!lastData) setStreakState("Loading your streak…", true);
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: "stats" });
    } catch (e) {
      res = { ok: false, error: "Extension was reloaded; refresh this page." };
    }
    if (!res || !res.ok) {
      panel.querySelector(".ghc-foot").textContent = (res && res.error) || "No response";
      if (!lastData) setStreakState("Couldn't load your streak");
      return;
    }
    render(res.data);
  }

  function show() {
    build();
    panel.style.display = "block";
    refresh();
    clearInterval(timer);
    timer = setInterval(refresh, 15 * 60 * 1000, true);
    clearInterval(checkTimer);
    nextCheckAt = 0;
    checkTimer = setInterval(check, CHECK_MS);
  }

  function hide() {
    closeRepoList();
    if (panel) panel.style.display = "none";
    clearInterval(timer);
    clearInterval(checkTimer);
    timer = checkTimer = null;
  }

  chrome.storage.local.get(["panelRange", "weekMode", "monthMode", "yearMode", "yearExpanded"], (v) => {
    if (v.panelRange) range = v.panelRange;
    if (v.weekMode) weekMode = v.weekMode;
    if (v.monthMode) monthMode = v.monthMode;
    if (v.yearMode) yearMode = v.yearMode;
    yearExpanded = !!v.yearExpanded;
    if (IN_POPUP) show();
    else syncVisibility();
  });

  function isVisible() {
    return !!panel && panel.style.display !== "none";
  }

  // Whether the panel is open is remembered for each tab separately.
  function syncVisibility() {
    chrome.runtime
      .sendMessage({ type: "panelWanted" })
      .then((res) => {
        if (!res || res.visible === isVisible()) return;
        res.visible ? show() : hide();
      })
      .catch(() => {}); // the extension was reloaded, so there's nothing to ask
  }

  // Catch up right away when the user comes back to the tab.
  document.addEventListener("visibilitychange", () => {
    if (checkTimer) check();
  });

  // The popup is open or closed by the browser, so it takes no show or hide messages.
  if (IN_POPUP) return;

  // Lets the toolbar click know this tab has a live script, and whether its panel is showing.
  // Back and Forward can restore a page as it was left, which may no longer match the tab.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) syncVisibility();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "panel-state") {
      sendResponse({ visible: isVisible() });
    } else if (msg && msg.type === "panel-set") {
      msg.visible ? show() : hide();
      sendResponse({});
    }
  });
})();
