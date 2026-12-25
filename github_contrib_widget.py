"""GitHub contributions widget.

Shows today's commit count and the last ~year of daily contribution tiles
(same data as the heatmap on your GitHub profile). Sits in the top-right
corner of the right-most monitor.

Setup:
  1. Create config.json next to this file (see config.example.json), or set
     the GITHUB_TOKEN and GITHUB_USER environment variables.
  2. The token needs read access only (classic PAT with no scopes is enough
     for public contributions; add "repo" to include private-repo activity).
  3. Run:  python github_contrib_widget.py
"""

import ctypes
import datetime as dt
import json
import os
import tkinter as tk
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(HERE, "config.json")
GRAPHQL_URL = "https://api.github.com/graphql"
REFRESH_MS = 15 * 60 * 1000  # re-fetch every 15 minutes
TILE = 11
GAP = 3
MARGIN = 16

QUERY = """
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            color
          }
        }
      }
    }
  }
}
"""


def load_config():
    cfg = {}
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg = json.load(f)
    cfg.setdefault("token", os.environ.get("GITHUB_TOKEN", ""))
    cfg.setdefault("user", os.environ.get("GITHUB_USER", ""))
    if not cfg["token"] or not cfg["user"]:
        raise SystemExit("Set 'token' and 'user' in config.json (or GITHUB_TOKEN / GITHUB_USER).")
    return cfg


def fetch_contributions(token, login):
    now = dt.datetime.now(dt.timezone.utc)
    start = now - dt.timedelta(days=370)
    body = json.dumps({
        "query": QUERY,
        "variables": {
            "login": login,
            "from": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "to": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    }).encode("utf-8")
    req = urllib.request.Request(
        GRAPHQL_URL,
        data=body,
        headers={
            "Authorization": f"bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "contrib-widget",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("errors"):
        raise RuntimeError(payload["errors"][0].get("message", "GraphQL error"))
    coll = payload["data"]["user"]["contributionsCollection"]
    return coll


def place_top_right_of_rightmost_screen(root, width, height):
    """Place the window at the top-right corner of the far-right monitor."""
    user32 = ctypes.windll.user32
    SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SM_CXVIRTUALSCREEN = 76, 77, 78
    vx = user32.GetSystemMetrics(SM_XVIRTUALSCREEN)
    vy = user32.GetSystemMetrics(SM_YVIRTUALSCREEN)
    vw = user32.GetSystemMetrics(SM_CXVIRTUALSCREEN)
    x = vx + vw - width - MARGIN
    y = vy + MARGIN
    root.geometry(f"{width}x{height}+{x}+{y}")


class Widget:
    def __init__(self, root, cfg):
        self.root = root
        self.cfg = cfg
        root.title("GitHub Contributions")
        root.configure(bg="#0d1117")
        root.attributes("-topmost", True)

        self.today_label = tk.Label(
            root, text="Today: …", fg="#e6edf3", bg="#0d1117",
            font=("Segoe UI", 16, "bold"), anchor="w",
        )
        self.today_label.pack(fill="x", padx=14, pady=(10, 2))

        self.sub_label = tk.Label(
            root, text="", fg="#8b949e", bg="#0d1117",
            font=("Segoe UI", 9), anchor="w",
        )
        self.sub_label.pack(fill="x", padx=14)

        self.canvas = tk.Canvas(root, bg="#0d1117", highlightthickness=0)
        self.canvas.pack(padx=14, pady=(8, 4))

        bar = tk.Frame(root, bg="#0d1117")
        bar.pack(fill="x", padx=14, pady=(0, 8))
        self.status = tk.Label(bar, text="", fg="#8b949e", bg="#0d1117", font=("Segoe UI", 8))
        self.status.pack(side="left")
        tk.Button(bar, text="Refresh", command=self.refresh, bg="#21262d", fg="#e6edf3",
                  relief="flat", font=("Segoe UI", 8)).pack(side="right")

        self.refresh()

    def refresh(self):
        self.status.config(text="Updating…")
        self.root.update_idletasks()
        try:
            coll = fetch_contributions(self.cfg["token"], self.cfg["user"])
            self.render(coll)
            stamp = dt.datetime.now().strftime("%H:%M")
            self.status.config(text=f"Updated {stamp}")
        except (urllib.error.URLError, RuntimeError, KeyError, TypeError, ValueError) as e:
            self.status.config(text=f"Error: {e}"[:80])
        self.root.after(REFRESH_MS, self.refresh)

    def render(self, coll):
        weeks = coll["contributionCalendar"]["weeks"]
        today = dt.date.today().isoformat()

        today_commits = 0
        today_total = 0
        for w in weeks:
            for d in w["contributionDays"]:
                if d["date"] == today:
                    today_total = d["contributionCount"]
        # Commits today: the calendar only gives totals per day, so the
        # commit-only count for today comes from the collection window ending now.
        today_commits = self._commits_today(today)

        self.today_label.config(text=f"Today: {today_commits} commit{'s' if today_commits != 1 else ''}")
        self.sub_label.config(
            text=f"{today_total} contributions today · {coll['contributionCalendar']['totalContributions']} in the last year"
        )

        self.canvas.delete("all")
        cols = len(weeks)
        width = cols * (TILE + GAP)
        height = 7 * (TILE + GAP)
        self.canvas.config(width=width, height=height)
        for ci, w in enumerate(weeks):
            for d in w["contributionDays"]:
                day = dt.date.fromisoformat(d["date"])
                ri = (day.weekday() + 1) % 7  # Sunday at top, as on GitHub
                x = ci * (TILE + GAP)
                y = ri * (TILE + GAP)
                color = d.get("color") or "#161b22"
                self.canvas.create_rectangle(x, y, x + TILE, y + TILE, fill=color, outline="")

        self.root.geometry("")  # let Tk fit the content
        self.root.update_idletasks()
        w_px = self.root.winfo_reqwidth()
        h_px = self.root.winfo_reqheight()
        place_top_right_of_rightmost_screen(self.root, w_px, h_px)

    def _commits_today(self, today):
        """Count today's commits via a one-day contributionsCollection query."""
        now = dt.datetime.now(dt.timezone.utc)
        start_of_day = dt.datetime.combine(dt.date.today(), dt.time.min).astimezone(dt.timezone.utc)
        body = json.dumps({
            "query": "query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){totalCommitContributions}}}",
            "variables": {
                "login": self.cfg["user"],
                "from": start_of_day.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "to": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            },
        }).encode("utf-8")
        req = urllib.request.Request(
            GRAPHQL_URL, data=body,
            headers={"Authorization": f"bearer {self.cfg['token']}",
                     "Content-Type": "application/json", "User-Agent": "contrib-widget"},
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        return payload["data"]["user"]["contributionsCollection"]["totalCommitContributions"]


def main():
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(1)  # keep coordinates consistent on scaled displays
    except Exception:
        pass
    cfg = load_config()
    root = tk.Tk()
    Widget(root, cfg)
    root.mainloop()


if __name__ == "__main__":
    main()
