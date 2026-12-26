const $ = (id) => document.getElementById(id);
const DEFAULT_TIME = "20:00";
const DEFAULT_GOAL = 1;
const MAX_GOAL = 999; // the slider covers 1 to 99; bigger goals use the number field

function setStatus(node, text, isError = false) {
  node.textContent = text;
  node.classList.toggle("error", isError);
}

function chosenTime() {
  return $("whenCustom").checked ? $("time").value : DEFAULT_TIME;
}

// The goal in the number field, or 0 if it isn't a whole number from 1 to MAX_GOAL.
function chosenGoal() {
  const goal = $("goal").valueAsNumber;
  return Number.isInteger(goal) && goal >= 1 && goal <= MAX_GOAL ? goal : 0;
}

// Keeps the slider, buttons and explanation in step with the number field, which holds the goal.
// The slider rests at 99 for bigger goals, and stays put while the number isn't valid.
function showGoal() {
  const goal = chosenGoal();
  const slider = $("goalSlider");
  const commits = `${goal} ${goal === 1 ? "commit" : "commits"}`;
  if (goal) {
    slider.value = goal;
    slider.style.setProperty("--fill", (slider.value - slider.min) / (slider.max - slider.min));
    slider.setAttribute("aria-valuetext", commits);
  }
  $("goalDown").setAttribute("aria-disabled", goal === 1);
  $("goalUp").setAttribute("aria-disabled", goal === MAX_GOAL);
  $("goal").setAttribute("aria-invalid", !goal);
  $("goalHint").classList.toggle("error", !goal);
  const time = chosenTime();
  const at = time
    ? `at ${timeOn(new Date(), time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : "at your chosen time";
  $("goalHint").textContent = !goal
    ? `Enter a whole number from 1 to ${MAX_GOAL}.`
    : goal === 1
      ? `You'll get an email ${at} if you have no commits that day.`
      : `You'll get an email ${at} if you have fewer than ${commits}.`;
}

function stepGoal(change) {
  const goal = chosenGoal() || Number($("goalSlider").value);
  $("goal").value = Math.min(MAX_GOAL, Math.max(1, goal + change));
  showGoal();
}

function timeOn(date, time) {
  const [h, m] = time.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
}

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// What's wrong with the reminder fields, or "" if they're fine.
function reminderProblem() {
  if (!chosenGoal()) return `Enter a commit goal from 1 to ${MAX_GOAL}.`;
  if (!$("email").value.trim() || !$("email").checkValidity()) return "Enter a valid email address.";
  if (!$("key").value.trim().startsWith("re_")) return "Enter your Resend API key. It starts with re_.";
  if (!chosenTime()) return "Choose a time.";
  return "";
}

async function showNext() {
  const s = await chrome.storage.local.get(["reminderOn", "reminderTime", "reminderDay", "reminderError"]);
  $("next").hidden = !s.reminderOn;
  if (!s.reminderOn) return;
  const now = new Date();
  const due = timeOn(now, s.reminderTime || DEFAULT_TIME);
  const day = now < due ? "today" : "tomorrow";
  const at = due.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  $("next").textContent = s.reminderError
    ? `The last reminder failed: ${s.reminderError} Trying again soon.`
    : `Next check: ${day} at ${at}`;
}

chrome.storage.local
  .get(["user", "token", "reminderOn", "reminderEmail", "resendKey", "reminderTime", "reminderGoal"])
  .then((s) => {
    $("user").value = s.user || "";
    $("token").value = s.token || "";
    $("reminderOn").checked = !!s.reminderOn;
    $("reminder").hidden = !s.reminderOn;
    $("email").value = s.reminderEmail || "";
    $("key").value = s.resendKey || "";
    $("goal").value = s.reminderGoal || DEFAULT_GOAL;
    if (s.reminderTime && s.reminderTime !== DEFAULT_TIME) {
      $("whenCustom").checked = true;
      $("time").value = s.reminderTime;
    }
    showGoal();
    showNext();
  });

$("reminderOn").addEventListener("change", () => ($("reminder").hidden = !$("reminderOn").checked));
$("goalSlider").addEventListener("input", () => {
  $("goal").value = $("goalSlider").value;
  showGoal();
});
$("goalDown").addEventListener("click", () => stepGoal(-1));
$("goalUp").addEventListener("click", () => stepGoal(1));
$("time").addEventListener("focus", () => ($("whenCustom").checked = true));
$("time").addEventListener("input", () => ($("whenCustom").checked = true));
// Runs after the listeners above, so the explanation always names the current goal and time.
for (const type of ["input", "change", "focusin"]) $("reminder").addEventListener(type, showGoal);

$("test").addEventListener("click", async () => {
  const problem = reminderProblem();
  if (problem) return setStatus($("testStatus"), problem, true);
  $("test").disabled = true;
  setStatus($("testStatus"), "Sending…");
  const res = await chrome.runtime
    .sendMessage({ type: "testReminder", to: $("email").value.trim(), key: $("key").value.trim() })
    .catch((e) => ({ ok: false, error: e.message }));
  $("test").disabled = false;
  setStatus($("testStatus"), res?.ok ? "Sent. Check your inbox." : res?.error || "No response", !res?.ok);
});

$("save").addEventListener("click", async () => {
  const on = $("reminderOn").checked;
  const problem = on ? reminderProblem() : "";
  if (problem) return setStatus($("status"), problem, true);

  const next = { user: $("user").value.trim(), token: $("token").value.trim(), reminderOn: on, reminderError: "" };
  if (on) {
    Object.assign(next, {
      reminderEmail: $("email").value.trim(),
      resendKey: $("key").value.trim(),
      reminderTime: chosenTime(),
      reminderGoal: chosenGoal(),
    });
    const old = await chrome.storage.local.get(["reminderOn", "reminderTime"]);
    if (!old.reminderOn || old.reminderTime !== next.reminderTime) {
      // A new time that has already passed starts tomorrow instead of emailing right away.
      const now = new Date();
      next.reminderDay = now >= timeOn(now, next.reminderTime) ? dayKey(now) : "";
    }
  }
  await chrome.storage.local.set(next);
  await chrome.runtime.sendMessage({ type: "reminderChanged" }).catch(() => {});
  await showNext();
  setStatus($("status"), "Saved");
  setTimeout(() => setStatus($("status"), ""), 2000);
});
