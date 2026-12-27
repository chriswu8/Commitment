# Commitment

See your GitHub contributions and streak in a click, without visiting your GitHub profile.

Commitment is a browser extension for **Microsoft Edge and Google Chrome**. **Its lightweight panel provides quick access to GitHub activity without leaving the current page or needing to open a new tab.** It can also email you on days when you're below your commit goal, while there's still time to catch up.

![The Commitment panel open on a web page, showing a month of contributions and a 47-day streak](docs/panel.png)

- [Install it](#install)
- [Use it](#how-to-use-it)
- [Set up the daily email reminder](#daily-email-reminder-optional)
- [Fix a problem](#troubleshooting)

## Install

**Before you start:** You need a GitHub account, and Microsoft Edge or Google Chrome.

### 1. Create a GitHub token

A token works like a password. It lets the extension read your contributions without your real password.

1. Open [GitHub's token page](https://github.com/settings/tokens).
2. Click **Generate new token**, then **Generate new token (classic)**.
3. Enter a name, such as `Commitment`.
4. Choose an expiration date.
5. Leave all the checkboxes under **Select scopes** empty.
6. Click **Generate token**.
7. Copy the token. GitHub shows it only once.

**Note:** Don't share your token with anyone.

<details>
<summary><b>Optional: Count your private contributions</b></summary>

Private contributions are the ones you make in private repositories. GitHub shares how many you made only if you allow it.

1. Open your GitHub profile.
2. Click **Contribution settings**, above your contribution graph.
3. Select **Private contributions**.

**Result:** The panel includes your private contributions. It counts them all as commits, because GitHub doesn't say what type they are.

To also see the names of your private repositories, follow the steps under **Private repositories aren't listed by name** in [Troubleshooting](#troubleshooting).

</details>

### 2. Add the extension to your browser

1. Click **Code** at the top of this page, then **Download ZIP**.
2. Unzip the file into a folder you plan to keep. The browser runs the extension from there.
3. Go to `edge://extensions` in Edge, or `chrome://extensions` in Chrome.
4. Turn on **Developer mode**.
5. Click **Load unpacked**.
6. Select the `extension` folder inside the unzipped folder.
7. Pin the Commitment icon to your toolbar.

If you use Git, you can clone the project instead of downloading it:

```
git clone https://github.com/chriswu8/Commitment.git
```

### 3. Enter your details

1. Right-click the Commitment icon.
2. Select **Options** in Chrome, or **Extension options** in Edge.
3. Enter your GitHub username.
4. Paste your token.
5. Click **Save**.

**Result:** The extension is ready. Your username and token are stored only in your browser and sent only to GitHub.

## How to use it

Click the Commitment icon to show the panel. Click it again to hide it. While it's on, the panel appears on every website you visit.

**Note:** Browsers don't allow extensions on some pages, such as a new tab. There, the icon opens the same stats in a small window.

### Choose a view

Use the dropdown at the top of the panel to change the view.

![The Year, Today, Week and Month views](docs/views.png)

| View | What it shows |
| --- | --- |
| **Today** | Today's commits, the change from yesterday, your 30-day average and your longest streak |
| **Week** | This week, or the last 7 days |
| **Month** | This month, or the last 30 days. Click **‹** or **›** to change the month, or the calendar icon to pick one |
| **Year** | The last 12 months, or the calendar year. Click **Expand** for bigger tiles |

### Read the panel

| Item | What it means |
| --- | --- |
| **Contributions** | Your commits, pull requests, issues and code reviews, as counted by GitHub |
| **Flame** | Your streak, which is how many days in a row you've contributed |
| **Tile** | One day. Brighter green means more contributions. Point at a tile to see its date and count |
| **Outlined tile** | A day that hasn't happened yet |
| **Public** and **Private** | Today's commits in public and private repositories. Click either one to list the repositories, then click a repository to open it |

The panel checks for new contributions every 5 seconds while it's open. A new commit can take longer to appear, because GitHub has to count it first. Your longest streak updates every 6 hours.

## Daily email reminder (optional)

Set a daily commit goal, and get an email on days you haven't reached it. The default goal is **1 commit**, and the default time is **8 PM**.

**Example:** Your goal is 5 commits and your time is 8 PM. If you have 3 commits at 8 PM, you get an email. If you have 5 or more, you don't.

![The Commitment settings page, with the email reminder turned on, a goal of 5 commits a day and the time set to 8 PM](docs/settings.png)

### 1. Get a Resend key

[Resend](https://resend.com) is a free service that sends the emails. The key lets the extension use your Resend account.

1. Sign up at [resend.com](https://resend.com) with the email address where you want the reminders. Resend sends them only to that address.
2. Go to **API Keys**, then click **Create API Key**.
3. Select **Sending access**.
4. Create the key, then copy it.

### 2. Turn on the reminder

1. Right-click the Commitment icon.
2. Select **Options** in Chrome, or **Extension options** in Edge.
3. Turn on **Email reminder**.
4. Set your **Daily commit goal**. Use the slider, or type a number for a goal above 99.
5. Keep **8:00 PM**, or select **Choose a time** and enter your own.
6. Enter the email address you used for Resend.
7. Paste your Resend key.
8. Click **Send a test email**, then check your inbox.
9. Click **Save**.

**Result:** The page shows when the next check happens. Your Resend key is stored only in your browser and sent only to Resend.

**Note:** Your browser must be open at the reminder time. If it's closed, the check happens when you next open it that day.

<details>
<summary><b>Advanced: Get reminders when your browser is closed</b></summary>

The `reminder.py` script sends reminders from your computer instead of your browser. It ignores your commit goal and emails you only on days with no contributions.

**Before you start:**

- Install [Python](https://www.python.org/downloads/) 3.10 or newer.
- [Get a Resend key](#1-get-a-resend-key).
- Turn off **Email reminder** in the extension, or you'll get two emails.

**Steps:**

1. Open the project folder.
2. Copy `config.example.json`, and name the copy `config.json`.
3. Replace the sample values in `config.json` with your own. Leave `from_email` as it is.
   ```json
   {
     "user": "your-github-username",
     "token": "your-github-token",
     "notify_email": "you@example.com",
     "resend_api_key": "re_your_resend_key",
     "from_email": "onboarding@resend.dev"
   }
   ```
4. Open a terminal in the project folder, then send yourself a test email:
   ```
   python reminder.py --force
   ```
5. Schedule the script to run every day at 8 PM. On Windows, run this in PowerShell with the real path to `reminder.py`:
   ```powershell
   schtasks /Create /SC DAILY /TN "Commitment daily reminder" /TR "python \"C:\path\to\Commitment\reminder.py\"" /ST 20:00
   ```

**Note:** Keep `config.json` private, because it contains your token and key. Git ignores it, so it won't be uploaded.

To send from your own address, verify your domain in Resend, then change `from_email`.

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
