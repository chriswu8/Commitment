# GitHub Contributions Widget

A small always-on-top window showing:
- Commits you made today
- Your daily contribution tiles for the last year (same data as your GitHub profile heatmap)

It opens in the top-right corner of the right-most monitor.

## Setup

1. Create a GitHub personal access token (classic, no scopes needed for public activity; add `repo` to include private-repo activity).
2. Copy `config.example.json` to `config.json` and fill in your username and token. Keep `config.json` private; do not commit it.
3. Install Python 3.10+ (tkinter is included with the standard Windows installer).
4. Run:

```powershell
python github_contrib_widget.py
```

The window refreshes every 15 minutes, or on the Refresh button.

## Notes

- "Today" uses your local date. GitHub's calendar uses UTC days, so late-evening commits may appear on a different day on the tiles.
- Commit counts come from GitHub's `totalCommitContributions`, which counts commits attributed to you; it is not a raw push log.
