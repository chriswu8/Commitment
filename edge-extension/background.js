const GRAPHQL_URL = "https://api.github.com/graphql";
const QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount color } }
      }
    }
  }
}`;

async function gql(token, variables) {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: QUERY, variables }),
  });
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message || "GraphQL error");
  return json.data.user.contributionsCollection;
}

// YYYY-MM-DD for a Date, in local time (matches the user's "today").
function localDay(d) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

async function loadStats() {
  const { token, user } = await chrome.storage.local.get(["token", "user"]);
  if (!token || !user) {
    throw new Error("Add your GitHub username and token in the extension Options.");
  }

  const now = new Date();
  const yearAgo = new Date(now.getTime() - 370 * 864e5);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const [calendarColl, todayColl] = await Promise.all([
    gql(token, { login: user, from: yearAgo.toISOString(), to: now.toISOString() }),
    gql(token, { login: user, from: startOfToday.toISOString(), to: now.toISOString() }),
  ]);

  const days = calendarColl.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const todayKey = localDay(now);
  const today = days.find((d) => d.date === todayKey);

  // Last 7 days including today.
  const last7 = days.filter((d) => d.date <= todayKey).slice(-7);
  const weekTotal = last7.reduce((sum, d) => sum + d.contributionCount, 0);

  return {
    todayCommits: todayColl.totalCommitContributions,
    todayTotal: today ? today.contributionCount : 0,
    weekTotal,
    last7,
    days,
    yearTotal: calendarColl.contributionCalendar.totalContributions,
    updated: Date.now(),
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "stats") {
    loadStats()
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // keep the channel open for the async response
  }
  return false;
});
