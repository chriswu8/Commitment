# Publishing to Microsoft Edge Add-ons

A store install works with Developer mode turned off. Registration is free.

## Steps

1. Merge to `main`, so the privacy policy is live at https://chriswu8.github.io/Commitment/privacy.html
2. Make the package: `python package.py`
3. Register in [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview).
4. Create an extension and upload `dist/commitment.zip`.
5. Under **Availability**, choose **Public**, or **Hidden** to share it only by link.
6. Fill in the listing with the text below, then submit. Review can take up to seven business days.

## Listing text

**Description**

Commitment shows your GitHub contributions and streak on the page you're on, without opening a new tab. Click the toolbar icon to open a panel in that tab, and click it again to hide it. See today's commits, your current and longest streak, and week, month and year views. You can also turn on an email reminder for days when you're below your commit goal. You need your own GitHub token, and a free Resend key for reminders.

**Privacy policy:** https://chriswu8.github.io/Commitment/privacy.html

**Single purpose:** Show the user's own GitHub contributions and remind them of their daily commit goal.

## Permission justifications

| Permission | Why |
| --- | --- |
| `storage` | Saves the GitHub username, token, reminder settings and which tabs show the panel |
| `activeTab`, `scripting` | Adds the panel to a tab that was already open when the extension was installed or updated |
| `alarms` | Runs the daily reminder |
| Access to all websites | Shows the panel on whichever page the user opens it, and keeps it there as they move between pages |
| `api.github.com` | Reads the user's contributions |
| `api.resend.com` | Sends the reminder email |

**Remote code:** None.
