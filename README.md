# Commitment

Commitment is a browser extension for **Microsoft Edge and Google Chrome** that helps you code every day. It shows your GitHub contributions and current streak in a small panel on any web page. An optional script can also email you on days when you haven't contributed yet.

![The Commitment panel open on a web page, showing a month of contributions and a 47-day streak](docs/panel.png)

- [Install it](#install)
- [Use it](#how-to-use-it)
- [Set up the daily email reminder](#daily-email-reminder-optional)
- [Fix a problem](#troubleshooting)

## Install

You need a GitHub account, and Edge or Chrome.

### 1. Create a GitHub token

The extension uses a token to read your contributions.

1. On GitHub, open [Settings > Developer settings > Personal access tokens > Tokens (classic)](https://github.com/settings/tokens).
2. Click **Generate new token**, then **Generate new token (classic)**.
3. Give it a name such as `Commitment` and choose an expiration date.
4. Under **Select scopes**, leave everything unchecked. Tick **repo** only if you want to include private repositories. That scope also allows changes to your repositories, so keep the token especially safe.
5. Click **Generate token** and copy it right away. GitHub shows it only once.

Treat the token like a password, and don't share it.

### 2. Add the extension to your browser

1. Download this project (**Code > Download ZIP**, then unzip it), or clone it:
   ```
   git clone https://github.com/chriswu8/Commitment.git
   ```
2. Go to `edge://extensions` in Edge or `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the `extension` folder. The same folder works in both browsers.
5. Pin the Commitment icon to your toolbar so it's easy to reach.

### 3. Enter your details

1. Right-click the Commitment icon and choose **Options** (Chrome) or **Extension options** (Edge).
2. Enter your GitHub username and paste your token.
3. Click **Save**.

Both are stored only in your browser and sent only to GitHub.

## How to use it

**Click the Commitment icon** to show the panel, and click it again to hide it. Once it's on, the panel appears on every website you visit.

On pages where browsers block extensions, such as a new tab, the icon opens the same stats in a small window instead.

Use the dropdown at the top of the panel to change the view:

![The Year, Today, Week and Month views](docs/views.png)

| View | What it shows |
| --- | --- |
| **Today** | Today's commits and contributions, how they compare with yesterday, your 30-day average and your longest streak ever |
| **Week** | This week, or the last 7 days |
| **Month** | This month, or the last 30 days. Use **‹ ›** to move between months, or the calendar icon to jump to any month since you joined GitHub |
| **Year** | The last 12 months, or the calendar year. Click **Expand** for bigger tiles with month and weekday labels |

How to read the panel:

- **Flame:** your current streak, which is how many days in a row you've contributed.
- **Tile color:** brighter green means a busier day, compared with the busiest day in that view.
- **White outline:** a day that hasn't happened yet.
- **Contributions:** commits, pull requests, issues and code reviews, as counted on your GitHub profile.

Point at a tile to see its date and count. The numbers refresh every 15 minutes, and the longest streak every 6 hours.

## Daily email reminder (optional)

`reminder.py` emails you if you have no contributions that day. It runs on your computer, separately from the extension, and needs [Python](https://www.python.org/downloads/) 3.10 or newer.

1. Sign up at [resend.com](https://resend.com), a free email-sending service, with the address that should receive the reminders.
2. In Resend, go to **API Keys > Create API Key**, choose **Sending access**, and copy the key.
3. In the project folder, copy `config.example.json` to `config.json` and fill it in:
   ```json
   {
     "user": "your-github-username",
     "token": "your-github-token",
     "notify_email": "you@example.com",
     "resend_api_key": "re_your_resend_key",
     "from_email": "onboarding@resend.dev"
   }
   ```
   Keep this file private. Git ignores it, so it won't be uploaded.
4. Send yourself a test email:
   ```
   python reminder.py --force
   ```
5. On Windows, schedule it for 9 PM every day. Run this in PowerShell with the real path to `reminder.py`:
   ```powershell
   schtasks /Create /SC DAILY /TN "Commitment daily reminder" /TR "python \"C:\path\to\Commitment\reminder.py\"" /ST 21:00
   ```

With `onboarding@resend.dev` as the sender, Resend delivers only to the address you signed up with. To send to another address, verify your own domain in Resend.

## Troubleshooting

- **"Add your GitHub username and token":** enter both in the extension's options ([step 3](#3-enter-your-details)).
- **"GitHub returned HTTP 401":** your token is wrong or has expired. Create a new one and save it in the options.
- **"Extension was reloaded; refresh this page":** refresh the page.
- **You downloaded a newer version:** click the reload arrow on the Commitment card on the extensions page.
- **The reminder doesn't arrive:** run `python reminder.py --force` and read the message it prints. Check that `notify_email` is the address you signed up to Resend with.
