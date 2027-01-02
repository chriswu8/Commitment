importScripts("reminder.js");

const GRAPHQL_URL = "https://api.github.com/graphql";
const QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!, $byRepo: Boolean = false) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      restrictedContributionsCount
      commitContributionsByRepository(maxRepositories: 100) @include(if: $byRepo) {
        repository { nameWithOwner url isPrivate }
        contributions { totalCount }
      }
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount color } }
      }
    }
  }
}`;

const LONGEST_CACHE_MS = 6 * 60 * 60 * 1000; // recompute the all-time streak every 6 hours

async function gqlData(token, query, variables) {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message || "GraphQL error");
  return json.data;
}

async function gql(token, variables) {
  const data = await gqlData(token, QUERY, variables);
  return data.user.contributionsCollection;
}

// YYYY-MM-DD for a Date, in local time (matches the user's "today").
function localDay(d) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

// Daily counts for one calendar year (UTC bounds, up to now for the current year).
async function yearDays(token, login, year) {
  const now = new Date();
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59));
  const end = to > now ? now : to;
  const data = await gqlData(
    token,
    `query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){ contributionsCollection(from:$from,to:$to){ contributionCalendar { weeks { contributionDays { date contributionCount } } } } } }`,
    { login, from: from.toISOString(), to: end.toISOString() }
  );
  return data.user.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
}

// Longest run of consecutive days with at least one contribution, over the account's whole history.
// GitHub's calendar only covers one year per query, so we fetch year by year from account creation.
// Returns that run and the account's creation time.
async function longestStreakEver(token, login) {
  const meta = await gqlData(token, `query($login:String!){ user(login:$login){ createdAt } }`, { login });
  const created = new Date(meta.user.createdAt);
  const now = new Date();
  const counts = new Map();

  for (let y = created.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    for (const day of await yearDays(token, login, y)) counts.set(day.date, day.contributionCount);
  }

  const active = [...counts.entries()]
    .filter(([, c]) => c > 0)
    .map(([date]) => date)
    .sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const date of active) {
    const t = Date.parse(`${date}T00:00:00Z`);
    run = prev !== null && t - prev === 864e5 ? run + 1 : 1;
    if (run > best) best = run;
    prev = t;
  }
  return { value: best, created: meta.user.createdAt };
}

async function getHistory(token, login) {
  const { longestCache } = await chrome.storage.local.get("longestCache");
  if (
    longestCache?.created && longestCache.user === login && Date.now() - longestCache.at < LONGEST_CACHE_MS
  ) {
    return longestCache;
  }
  const history = { user: login, ...(await longestStreakEver(token, login)), at: Date.now() };
  await chrome.storage.local.set({ longestCache: history });
  return history;
}

async function credentials() {
  const { token, user } = await chrome.storage.local.get(["token", "user"]);
  if (!token || !user) {
    throw new Error("Add your GitHub username and token in the extension Options.");
  }
  return { token, user };
}

async function loadYear(year) {
  const { token, user } = await credentials();
  return yearDays(token, user, year);
}

// Today's contributions so far.
function loadToday(token, user, now) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return gql(token, { login: user, from: start.toISOString(), to: now.toISOString(), byRepo: true });
}

// Commits including private work. Without the repo scope GitHub gives private contributions only as
// one number, not split by type, so they all count as commits here.
function commitCount(coll) {
  return coll.totalCommitContributions + coll.restrictedContributionsCount;
}

// The private part of commitCount: what GitHub hides from the token, plus commits in private
// repositories the token can see.
function privateCount(coll) {
  return coll.commitContributionsByRepository
    .filter((r) => r.repository.isPrivate)
    .reduce((sum, r) => sum + r.contributions.totalCount, coll.restrictedContributionsCount);
}

// "owner/repo", or just "repo" for the user's own repositories.
function shortName(name, user) {
  const own = `${user}/`.toLowerCase();
  return name.toLowerCase().startsWith(own) ? name.slice(own.length) : name;
}

// Changes whenever today's numbers do, when a new day starts, or when the token gains or loses
// access to private repositories.
function todayMark(coll, now) {
  return `${localDay(now)}:${commitCount(coll)}:${privateCount(coll)}:${coll.restrictedContributionsCount}:${coll.contributionCalendar.totalContributions}`;
}

// Small, frequent check that tells open panels when to reload. Panels in several windows share
// one request, which keeps well within GitHub's 5,000 requests an hour.
const CHECK_SHARE_MS = 4000;
let lastCheck = { at: 0, result: null };

function checkToday() {
  if (Date.now() - lastCheck.at > CHECK_SHARE_MS) {
    const now = new Date();
    const result = credentials()
      .then(({ token, user }) => loadToday(token, user, now))
      .then((coll) => ({ mark: todayMark(coll, now), updated: now.getTime() }));
    lastCheck = { at: now.getTime(), result };
  }
  return lastCheck.result;
}

async function loadStats() {
  const { token, user } = await credentials();

  const now = new Date();
  const yearAgo = new Date(now.getTime() - 370 * 864e5);

  const [calendarColl, todayColl, history] = await Promise.all([
    gql(token, { login: user, from: yearAgo.toISOString(), to: now.toISOString() }),
    loadToday(token, user, now),
    getHistory(token, user),
  ]);

  const days = calendarColl.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const todayKey = localDay(now);
  const today = days.find((d) => d.date === todayKey);

  // Last 7 days including today.
  const last7 = days.filter((d) => d.date <= todayKey).slice(-7);
  const weekTotal = last7.reduce((sum, d) => sum + d.contributionCount, 0);

  return {
    todayCommits: commitCount(todayColl),
    todayPrivate: privateCount(todayColl),
    // Private commits GitHub counts but won't name, because the token can't see private repositories.
    todayHidden: todayColl.restrictedContributionsCount,
    todayRepos: todayColl.commitContributionsByRepository
      .map((r) => ({
        name: shortName(r.repository.nameWithOwner, user),
        url: r.repository.url,
        isPrivate: r.repository.isPrivate,
        count: r.contributions.totalCount,
      }))
      .sort((a, b) => b.count - a.count),
    todayTotal: today ? today.contributionCount : 0,
    weekTotal,
    last7,
    days,
    yearTotal: calendarColl.contributionCalendar.totalContributions,
    longestStreak: history.value,
    created: history.created,
    mark: todayMark(todayColl, now),
    updated: Date.now(),
  };
}

// The panel is shown or hidden per tab, so it never covers a page you didn't open it on. Session
// storage remembers it while the service worker sleeps and across page loads in that tab.
const panelKey = (tabId) => `panel:${tabId}`;

async function panelVisible(tabId) {
  const key = panelKey(tabId);
  return !!(await chrome.storage.session.get(key))[key];
}

function setPanelVisible(tabId, visible) {
  const key = panelKey(tabId);
  return visible ? chrome.storage.session.set({ [key]: true }) : chrome.storage.session.remove(key);
}

chrome.tabs.onRemoved.addListener((tabId) => setPanelVisible(tabId, false));

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!sender.tab) return false;
  if (msg && msg.type === "panelWanted") {
    panelVisible(sender.tab.id).then((visible) => sendResponse({ visible }));
    return true;
  }
  if (msg && msg.type === "panelClosed") {
    setPanelVisible(sender.tab.id, false).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

// Toggle based on what the clicked tab actually shows. Tabs opened before the extension was
// installed or reloaded have no live content script, so inject it there and show the panel.
chrome.action.onClicked.addListener(async (tab) => {
  let state = null;
  try {
    state = await chrome.tabs.sendMessage(tab.id, { type: "panel-state" });
  } catch {
    // No live content script in this tab.
  }
  if (state) {
    const visible = !state.visible;
    await setPanelVisible(tab.id, visible);
    await chrome.tabs.sendMessage(tab.id, { type: "panel-set", visible }).catch(() => {});
    return;
  }
  try {
    // Saved first, because the injected script asks for it as it starts.
    await setPanelVisible(tab.id, true);
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["panel.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  } catch {
    // New tab pages, browser settings and extension stores don't allow extensions to add panels,
    // so show the same panel in a popup under the icon. It stays set for this tab, so later
    // clicks open and close it directly.
    await setPanelVisible(tab.id, false);
    await chrome.action.setPopup({ tabId: tab.id, popup: "popup.html" });
    await chrome.action.openPopup({ windowId: tab.windowId });
  }
});

// Once the tab goes to another page, try the normal panel again.
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== "loading") return;
  // Fails only if the tab has already closed, and then there's nothing to reset.
  chrome.action.setPopup({ tabId, popup: "" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && (msg.type === "stats" || msg.type === "check" || msg.type === "year")) {
    (msg.type === "stats" ? loadStats() : msg.type === "check" ? checkToday() : loadYear(msg.year))
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // keep the channel open for the async response
  }
  if (msg && (msg.type === "reminderChanged" || msg.type === "testReminder")) {
    const work =
      msg.type === "reminderChanged"
        ? checkReminder()
        : sendReminderEmail({
            key: msg.key,
            to: msg.to,
            subject: "Commitment test email",
            text: "Your reminder emails are working. You'll only get one on days you're below your commit goal.\n",
          });
    work.then(() => sendResponse({ ok: true })).catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  return false;
});
