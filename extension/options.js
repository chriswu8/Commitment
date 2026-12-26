const $ = (id) => document.getElementById(id);
const DEFAULT_TIME = "20:00";
const DEFAULT_GOAL = 1;

function setStatus(node, text, isError = false) {
  node.textContent = text;
  node.classList.toggle("error", isError);
}

function chosenTime() {
  return $("whenCustom").checked ? $("time").value : DEFAULT_TIME;
}

// The goal in the number field, or 0 if it isn't a whole number of at least 1.
function chosenGoal() {
  const goal = $("goal").valueAsNumber;
  return Number.isSafeInteger(goal) && goal >= 1 ? goal : 0;
}

// Shows the goal everywhere except the control being used. The slider stops at 99 for bigger goals.
function showGoal(source) {
  if (source === $("goalSlider")) $("goal").value = source.value;
  const goal = chosenGoal();
  if (goal && source !== $("goalSlider")) $("goalSlider").value = goal;
  const commits = `${goal.toLocaleString()} ${goal === 1 ? "commit" : "commits"}`;
  $("goalValue").textContent = goal ? commits : "";
  $("goalSlider").setAttribute("aria-valuetext", commits);
  $("goalHint").textContent = !goal
    ? "Enter a whole number, 1 or higher."
    : goal === 1
      ? "You'll get the email if you haven't made a commit by the time below."
      : `You'll get the email if you've made fewer than ${commits} by the time below.`;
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
  if (!chosenGoal()) return "Enter a commit goal of 1 or higher.";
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
    showGoal();
    if (s.reminderTime && s.reminderTime !== DEFAULT_TIME) {
      $("whenCustom").checked = true;
      $("time").value = s.reminderTime;
    }
    showNext();
  });

$("reminderOn").addEventListener("change", () => ($("reminder").hidden = !$("reminderOn").checked));
$("goalSlider").addEventListener("input", () => showGoal($("goalSlider")));
$("goal").addEventListener("input", () => showGoal($("goal")));
$("time").addEventListener("focus", () => ($("whenCustom").checked = true));
$("time").addEventListener("input", () => ($("whenCustom").checked = true));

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
