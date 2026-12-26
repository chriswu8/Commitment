// Daily email reminder: at the chosen time, emails the user if they've made fewer commits than their goal that day.
// Loaded by background.js, which provides gql(), loadToday(), commitCount() and localDay().
//
// Storage: reminderOn, reminderEmail, resendKey, reminderTime ("HH:MM", local time),
// reminderGoal (commits a day),
// reminderDay (the last day already handled) and reminderError (why the last try failed, or "").

const REMINDER_ALARM = "daily-reminder";
const DEFAULT_REMINDER_TIME = "20:00"; // leaves four hours to save the streak
const DEFAULT_REMINDER_GOAL = 1;
const REMINDER_RETRY_MS = 10 * 60 * 1000;

function reminderTimeOn(date, time) {
  const [h, m] = (time || DEFAULT_REMINDER_TIME).split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
}

async function sendReminderEmail({ key, to, subject, text, id }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(id && { "Idempotency-Key": id }),
    },
    body: JSON.stringify({ from: "Commitment <onboarding@resend.dev>", to: [to], subject, text }),
  });
  // 409: this reminder was already sent, for example by the user's other browser.
  if (res.ok || (id && res.status === 409)) return;
  const body = await res.json().catch(() => ({}));
  throw new Error(body.message || `Resend returned HTTP ${res.status}`);
}

// Commits so far today (counted like the panel's Today view), whether there's any contribution
// today, and the streak that ends if today stays empty.
async function todayAndStreak(token, user, now) {
  const from = new Date(now.getTime() - 366 * 864e5);
  const [data, todayColl] = await Promise.all([
    gql(token, { login: user, from: from.toISOString(), to: now.toISOString() }),
    loadToday(token, user, now),
  ]);
  const counts = new Map(
    data.contributionCalendar.weeks.flatMap((w) => w.contributionDays).map((d) => [d.date, d.contributionCount])
  );
  let streak = 0;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  while (counts.get(localDay(day))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  const commits = commitCount(todayColl);
  return { commits, active: commits > 0 || !!counts.get(localDay(now)), streak };
}

function reminderMessage({ commits, active, streak }, goal, now) {
  const hours = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 36e5);
  const left = hours >= 2 ? `about ${hours} hours` : "less than 2 hours";
  const goalText = `${goal} ${goal === 1 ? "commit" : "commits"}`;
  // Any contribution keeps the streak, so from here on only the goal is at stake.
  if (active) {
    return {
      subject: commits ? `${commits} of ${goalText} today` : "No commits yet today",
      text: `You've made ${commits || "no"} ${commits === 1 ? "commit" : "commits"} today, and your goal is ${goalText}. You have ${left} left to make ${goal - commits} more.\n`,
    };
  }
  const goalNote = goal > 1 ? ` Your goal is ${goalText} a day.` : "";
  if (!streak) {
    return {
      subject: "No GitHub contributions yet today",
      text: `You haven't contributed on GitHub today. You have ${left} left to start a new streak.${goalNote}\n`,
    };
  }
  const days = `${streak}-day streak`;
  return {
    subject: `Your ${days} ends tonight`,
    text: `You haven't contributed on GitHub today. You have ${left} left to keep your ${days} going.${goalNote}\n`,
  };
}

let reminderRun = Promise.resolve();

// Sends the reminder if it's due, then sets the next alarm. Runs one at a time, so overlapping
// triggers can't send twice.
function checkReminder() {
  reminderRun = reminderRun.then(runReminder, runReminder);
  return reminderRun;
}

async function runReminder() {
  const s = await chrome.storage.local.get([
    "token", "user", "reminderOn", "reminderEmail", "resendKey", "reminderTime", "reminderGoal", "reminderDay",
  ]);
  if (!s.reminderOn || !s.reminderEmail || !s.resendKey) {
    await chrome.alarms.clear(REMINDER_ALARM);
    return;
  }

  const now = new Date();
  const today = localDay(now);
  const due = reminderTimeOn(now, s.reminderTime);
  let next = due;
  if (now >= due) {
    next = reminderTimeOn(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), s.reminderTime);
    if (s.reminderDay !== today) {
      try {
        if (!s.token || !s.user) throw new Error("Add your GitHub username and token.");
        const goal = s.reminderGoal || DEFAULT_REMINDER_GOAL;
        const progress = await todayAndStreak(s.token, s.user, now);
        if (progress.commits < goal) {
          await sendReminderEmail({
            key: s.resendKey,
            to: s.reminderEmail,
            id: `commitment-${today}-${s.reminderTime || DEFAULT_REMINDER_TIME}`,
            ...reminderMessage(progress, goal, now),
          });
        }
        await chrome.storage.local.set({ reminderDay: today, reminderError: "" });
      } catch (err) {
        await chrome.storage.local.set({ reminderError: err.message });
        next = new Date(now.getTime() + REMINDER_RETRY_MS);
      }
    }
  }
  await chrome.alarms.create(REMINDER_ALARM, { when: next.getTime() });
}

// If the browser was closed at the reminder time, this catches up when it opens later that day.
chrome.runtime.onStartup.addListener(checkReminder);
chrome.runtime.onInstalled.addListener(checkReminder);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REMINDER_ALARM) checkReminder();
});
