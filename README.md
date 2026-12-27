# Commitment

See your GitHub contributions and streak in a click, without visiting your GitHub profile.

Commitment is a browser extension for **Microsoft Edge and Google Chrome**. **Its lightweight panel provides quick access to GitHub activity without leaving the current page or needing to open a new tab.** It can also email you on days when you're below your commit goal, while there's still time to catch up.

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
4. Under **Select scopes**, leave everything unchecked. Private contributions still count if **Private contributions** is turned on under **Contribution settings** on your GitHub profile. GitHub doesn't say what type they are, so the panel counts them all as commits. Tick **repo** and **read:user** (under **user**) only if you want them counted by type and listed by name. The **repo** scope also allows changes to your repositories, so keep the token especially safe.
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
| **Today** | Today's commits, split into public and private, how today's contributions compare with yesterday, your 30-day average and your longest streak ever |
| **Week** | This week, or the last 7 days |
| **Month** | This month, or the last 30 days. Use **‹ ›** to move between months, or the calendar icon to jump to any month since you joined GitHub |
| **Year** | The last 12 months, or the calendar year. Click **Expand** for bigger tiles with month and weekday labels |

How to read the panel:

- **Flame:** your current streak, which is how many days in a row you've contributed.
- **Public and Private:** in the Today view, click either one to list the repositories you committed to today, then click a repository to open it on GitHub. Private names appear only if your token has both the **repo** and **read:user** scopes ([how to add them](#troubleshooting)).
- **Tile color:** brighter green means a busier day, compared with the busiest day in that view.
- **White outline:** a day that hasn't happened yet.
- **Contributions:** commits, pull requests, issues and code reviews, as counted on your GitHub profile.

Point at a tile to see its date and count. While the panel is open, it checks for new contributions every 5 seconds and updates by itself. A new commit can take a little longer to appear, because GitHub has to count it first. The longest streak refreshes every 6 hours.

## Daily email reminder (optional)

Set a daily commit goal and get an email on days you're below it. The goal is **1 commit** by default. The email comes at **8 PM** by default, which leaves you four hours to catch up, or at any time you choose.

![The Commitment settings page, with the email reminder turned on, a goal of 5 commits a day and the time set to 8 PM](docs/settings.png)

1. Sign up at [resend.com](https://resend.com), a free email-sending service, with the address that should receive the reminders.
2. In Resend, go to **API Keys > Create API Key**, choose **Sending access**, and copy the key.
3. Open the extension's options, as in [step 3 of the install](#3-enter-your-details), and turn on **Email reminder**.
4. Set your **Daily commit goal** with the slider, or with the number box next to it for goals above 99. Commits are counted like in the **Today** view, including private ones.
5. Keep 8:00 PM, or select **Choose a time** and pick your own.
6. Enter your email and the Resend key, then click **Send a test email**.
7. When the test arrives, click **Save**.

Your browser needs to be open at that time. If it's closed, the reminder is sent when you open it later that day. The Resend key is stored only in your browser and sent only to Resend.

Resend delivers these emails only to the address you signed up with.

<details>
<summary>Get reminders even when your browser is closed</summary>

`reminder.py` sends a simpler reminder from your computer, without the browser. It doesn't use your commit goal: it emails you only on days with no contributions at all. It needs [Python](https://www.python.org/downloads/) 3.10 or newer and a Resend key (steps 1 and 2 above). Turn off **Email reminder** in the extension if you use it, or you'll get two emails.

1. In the project folder, copy `config.example.json` to `config.json` and fill it in:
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
2. Send yourself a test email:
   ```
   python reminder.py --force
   ```
3. On Windows, schedule it for 8 PM every day. Run this in PowerShell with the real path to `reminder.py`:
   ```powershell
   schtasks /Create /SC DAILY /TN "Commitment daily reminder" /TR "python \"C:\path\to\Commitment\reminder.py\"" /ST 20:00
   ```

To send from your own address, verify your domain in Resend and change `from_email`.

</details>

## Troubleshooting

Select a problem to see how to fix it.

<details>
<summary><b>The panel says "Add your GitHub username and token"</b></summary>

The extension doesn't have your GitHub details yet.

1. Right-click the Commitment icon.
2. Select **Options** in Chrome, or **Extension options** in Edge.
3. Enter your GitHub username and token. To create a token, see [Create a GitHub token](#1-create-a-github-token).
4. Click **Save**.

**Result:** The panel shows your contributions the next time you open it.

</details>

<details>
<summary><b>The panel says "GitHub returned HTTP 401"</b></summary>

GitHub rejected your token because it's incorrect, expired or deleted.

1. [Create a new GitHub token](#1-create-a-github-token) and copy it.
2. Right-click the Commitment icon.
3. Select **Options** in Chrome, or **Extension options** in Edge.
4. Replace the old token with the new one.
5. Click **Save**.

**Result:** The error is gone the next time you open the panel.

</details>

<details>
<summary><b>The panel says "Extension was reloaded; refresh this page"</b></summary>

The page was already open when the extension was updated or reloaded, so it's still using the old version.

1. Refresh the page.
2. Click the Commitment icon if the panel doesn't appear.

</details>

<details>
<summary><b>Private repositories aren't listed by name</b></summary>

Your token can count private contributions, but it can't see which repositories they belong to.

**Before you start:** The **repo** scope also allows changes to your repositories. Skip these steps if the count is enough.

1. Open [your GitHub tokens](https://github.com/settings/tokens).
2. Click the token you use for Commitment.
3. Select the **repo** checkbox.
4. Select the **read:user** checkbox, under **user**.
5. Click **Update token**.

**Result:** Clicking **Private** in the **Today** view lists the repositories by name. The token itself stays the same, so you don't need to enter it again.

</details>

<details>
<summary><b>The reminder email doesn't arrive</b></summary>

A test email shows whether the problem is your email address, your Resend key or your spam filter.

1. Right-click the Commitment icon.
2. Select **Options** in Chrome, or **Extension options** in Edge.
3. Check that **Email reminder** is on.
4. Check that **Your email** is the address you signed up to Resend with.
5. Click **Send a test email**.
6. Fix the problem if an error appears next to the button, then send another test.
7. Check your inbox and your spam folder.
8. Click **Save**.

**Note:** The email is sent only on days you're below your commit goal, and only while your browser is open.

</details>

<details>
<summary><b>A newer version doesn't show up after you download it</b></summary>

The browser keeps using the old version until you reload the extension.

1. Replace the files in your existing `extension` folder with the new ones.
2. Go to `edge://extensions` in Edge, or `chrome://extensions` in Chrome.
3. Click the reload arrow on the Commitment card.
4. Refresh any pages you already have open.

</details>
