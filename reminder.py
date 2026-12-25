"""Daily 'no GitHub contributions today' reminder email.

Run once a day (for example at 9 PM with Windows Task Scheduler). If you have
no contributions today, it emails you through Resend (https://resend.com).
If you already contributed, it does nothing.

Setup:
  1. Create a free Resend account and an API key.
  2. Set the environment variable RESEND_API_KEY (or add "resend_api_key" to config.json).
  3. Set "notify_email" in config.json to the address that should receive reminders.
  4. Optional: set "from_email". Until you verify a domain in Resend, use
     "onboarding@resend.dev"; Resend only delivers those test messages to the
     address you signed up to Resend with.
"""

import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(HERE, "config.json")
GRAPHQL_URL = "https://api.github.com/graphql"
RESEND_URL = "https://api.resend.com/emails"

QUERY = """
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { totalContributions }
    }
  }
}
"""


def load_config():
    cfg = {}
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg = json.load(f)
    cfg["token"] = cfg.get("token") or os.environ.get("GITHUB_TOKEN", "")
    cfg["user"] = cfg.get("user") or os.environ.get("GITHUB_USER", "")
    cfg["resend_api_key"] = cfg.get("resend_api_key") or os.environ.get("RESEND_API_KEY", "")
    cfg["notify_email"] = cfg.get("notify_email", "")
    cfg["from_email"] = cfg.get("from_email", "onboarding@resend.dev")
    missing = [k for k in ("token", "user", "resend_api_key", "notify_email") if not cfg[k]]
    if missing:
        sys.exit(f"Missing settings: {', '.join(missing)} (see config.example.json)")
    return cfg


def start_of_local_day_utc():
    now = dt.datetime.now().astimezone()
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return now.astimezone(dt.timezone.utc), start.astimezone(dt.timezone.utc)


def contributions_today(token, login):
    now_utc, start_utc = start_of_local_day_utc()
    body = json.dumps({
        "query": QUERY,
        "variables": {
            "login": login,
            "from": start_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "to": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    }).encode("utf-8")
    req = urllib.request.Request(
        GRAPHQL_URL, data=body,
        headers={"Authorization": f"bearer {token}", "Content-Type": "application/json",
                 "User-Agent": "contrib-reminder"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("errors"):
        raise RuntimeError(payload["errors"][0].get("message", "GraphQL error"))
    return payload["data"]["user"]["contributionsCollection"]["contributionCalendar"]["totalContributions"]


def send_email(api_key, from_addr, to_addr, subject, text):
    body = json.dumps({"from": from_addr, "to": [to_addr], "subject": subject, "text": text}).encode("utf-8")
    req = urllib.request.Request(
        RESEND_URL, data=body,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json",
                 "User-Agent": "contrib-reminder"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    force = "--force" in sys.argv  # test flag: send the email even if you have contributions
    cfg = load_config()
    count = contributions_today(cfg["token"], cfg["user"])
    today = dt.date.today().isoformat()
    if count > 0 and not force:
        print(f"{today}: {count} contributions so far. No reminder needed.")
        return
    subject = f"No GitHub contributions yet today ({today})"
    text = (
        f"Hi {cfg['user']},\n\n"
        f"GitHub shows no contributions for {today} yet. "
        "Push a commit before the day ends to keep your streak going.\n"
    )
    send_email(cfg["resend_api_key"], cfg["from_email"], cfg["notify_email"], subject, text)
    print(f"{today}: no contributions. Reminder sent to {cfg['notify_email']}.")


if __name__ == "__main__":
    try:
        main()
    except (urllib.error.URLError, RuntimeError) as e:
        sys.exit(f"Reminder failed: {e}")
