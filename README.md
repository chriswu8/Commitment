# Commitment

Commitment keeps you coding every day. It shows your GitHub contributions in a small panel on any web page, and it can email you when you haven't committed that day.

- **Today:** your commits and contributions for today.
- **Past week:** the last 7 days as colored tiles.
- **Year:** your yearly heatmap, like your GitHub profile. Use the two tabs inside it to switch between the **Rolling year** (the last 12 months) and the **Calendar year** (January 1 through today).

Tile colors show how busy each day was, relative to the busiest day in the view you're looking at.

The project has two parts:
1. **Browser extension** (`edge-extension`): works in **Microsoft Edge and Google Chrome**. It shows the panel and has an on/off toggle.
2. **Daily reminder script** (`reminder.py`): emails you if you have no contributions that day. It runs on your computer, separately from the browser.

You can use either part on its own.

---

## What you need

- A GitHub account
- Python 3.10 or newer (for the reminder script only)
- Microsoft Edge or Google Chrome
- A free Resend account (for the reminder email only)

---

## Step 1: Get your GitHub username and token

1. Your **username** is the name in your GitHub profile URL: `github.com/<username>`.
2. Create the **token**:
   1. Sign in to GitHub and go to **Settings** (click your profile picture, then Settings).
   2. In the left sidebar, scroll to the bottom and click **Developer settings**.
   3. Click **Personal access tokens**, then **Tokens (classic)**.
   4. Click **Generate new token**, then **Generate new token (classic)**. Confirm your password if asked.
   5. Give it a name such as `Commitment`, and pick an expiration date. A longer expiration is more convenient, but a shorter one is safer.
   6. Under **Select scopes**, leave everything unchecked for public activity. Tick **repo** only if you want private-repository commits counted.
   7. Click **Generate token**, then **copy it right away**. GitHub shows it only once.

Treat the token like a password. Don't share it or commit it to a repository.

## Step 2: Get a Resend API key (reminder email only)

Skip this step if you don't want the daily email.

1. Go to [resend.com](https://resend.com) and click **Sign up**. Sign up with the Google account that should receive the reminders.
2. In the dashboard, click **API Keys** in the sidebar, then **Create API Key**.
3. Give it a name such as `Commitment reminder` and set the permission to **Sending access**.
4. Click **Add**, then **copy the key right away**. It's shown only once. It starts with `re_`.

By default, emails are sent from `onboarding@resend.dev`. Resend delivers those test emails only to the address you signed up with. To send to other addresses, verify your own domain in Resend.

---

## Step 3: Install the browser extension (Edge or Chrome)

The steps are almost the same in both browsers.

1. Get the project. Either download it from GitHub or clone it:
   ```
   git clone https://github.com/chriswu8/Commitment.git
   ```
2. Open the extensions page:
   - **Edge:** go to `edge://extensions`
   - **Chrome:** go to `chrome://extensions`
3. Turn on **Developer mode** (a toggle in the corner of the page).
4. Click **Load unpacked** and select the `edge-extension` folder inside the project.
5. The **Commitment** card appears in the list. Pin its icon to the toolbar if you want quick access.

### Enter your username and token

1. On the Commitment card, click **Details**, then **Extension options**.
   - If you don't see that link, right-click the Commitment icon in the toolbar and choose **Options** (Chrome) or **Extension options** (Edge).
2. Enter your GitHub **username** and paste your **token**.
3. Click **Save**.

Your settings are stored only in this browser profile. The extension sends them only to `api.github.com`.

### Turn the panel on

1. Open any website.
2. Click the Commitment icon in the toolbar. The panel appears in the top-right corner.

Use the dropdown in the panel to switch between views. In the Month view, use the **‹ ›** arrows to move between months, or click the calendar icon to jump to any month since your GitHub account was created. In the Year view, click **Expand** for bigger tiles with month and weekday labels. Click the icon again to hide the panel everywhere.

After changing any file in the extension folder, click the reload arrow on the Commitment card on the extensions page, then refresh your web pages.

---

## Step 4: Set up the daily reminder email (optional)

1. In the project folder, copy `config.example.json` to `config.json`. Keep this file private; it's ignored by git.
2. Fill it in:
   ```json
   {
     "user": "your-github-username",
     "token": "your-github-token",
     "notify_email": "you@example.com",
     "resend_api_key": "re_your_resend_key",
     "from_email": "onboarding@resend.dev"
   }
   ```
   - `notify_email` is where reminders are sent.
   - `from_email` can stay as `onboarding@resend.dev` until you verify a domain.
3. Test it:
   ```powershell
   python reminder.py
   ```
   It prints your contribution count for today. If you have none, it sends the reminder email right away. If you have contributions, it does nothing. To send a test email anyway, run `python reminder.py --force`.
4. Schedule it to run every evening. In PowerShell, from any folder:
   ```powershell
   schtasks /Create /SC DAILY /TN "Commitment daily reminder" /TR "python \"C:\path\to\github-contrib-widget\reminder.py\"" /ST 21:00
   ```
   Replace the path with the real location of `reminder.py`. The script runs at 9 PM each day.

---

## Troubleshooting

- **The panel says "Add your GitHub username and token":** open the extension's Settings (Step 3) and save both values.
- **The panel says GitHub returned an error:** check the token is correct and hasn't expired.
- **The panel doesn't appear on a page:** click the Commitment icon. Browsers don't allow extensions to add panels to the new tab page (even though it can look like Google), browser settings or the extension stores. On those pages, the icon opens the same stats in a small window instead.
- **No extension icon:** make sure the extension is turned on in the extensions page.
- **The reminder doesn't send:** run `python reminder.py --force` to test. Check that `resend_api_key` is set and that `notify_email` matches the address you signed up to Resend with.

## Files

- `edge-extension/`: the browser extension for Edge and Chrome
- `reminder.py`: the daily reminder script
- `github_contrib_widget.py`: a standalone desktop widget (optional, Windows)
- `config.example.json`: template for your settings
