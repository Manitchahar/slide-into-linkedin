# Slide into LinkedIn

**Auto-reply to every new comment on your LinkedIn posts.**

Someone comments "Great post!" on your post. A few seconds later a reply appears under it: **"Hey Jane, thanks!"**

It's a Chrome extension. It runs inside your own logged-in LinkedIn tab. No server, no API keys, no password, no data leaves your browser.

---

## Quick start (5 minutes)

### 1. Get the code

```bash
git clone https://github.com/Manitchahar/slide-into-linkedin.git
```

Or download the ZIP from GitHub (green **Code** button, then **Download ZIP**) and unzip it.

### 2. Load it into Chrome

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (switch in the top-right corner)
3. Click **Load unpacked**
4. Select the **`extension`** folder inside this repo (the folder that contains `manifest.json`)
5. Click the puzzle-piece icon in Chrome's toolbar and **pin** "Slide into LinkedIn"

You'll see a blue speech-bubble icon in the toolbar.

### 3. Open one of your own posts

Log in to LinkedIn and open one of **your own** posts in its own tab. Any of these works:

- Click the timestamp on your post (for example "2h"). The URL looks like `linkedin.com/feed/update/urn:li:activity:...`
- Or go to your profile, then **Activity**, then **Posts**, then click a post

If the tab was already open before you installed, **reload it once**.

### 4. Try it safely first (dry run)

1. Click the toolbar icon
2. Tick **Dry run (don't post)**
3. Tick **Auto-reply on**

A small black panel appears in the bottom-left of the LinkedIn page saying **Auto-reply: DRY RUN**. Every comment it *would* reply to gets a green outline, and the popup's **Recent activity** lists them. Nothing is posted.

### 5. Go live

Untick **Dry run**. The panel now says **Auto-reply: ON**.

Leave the tab open. When someone comments, the page refreshes within about 30 seconds, their comment is outlined in green, and your reply is posted under it. The toolbar badge counts how many replies were sent.

---

## Settings (toolbar popup)

| Setting | Default | What it does |
| --- | --- | --- |
| **Auto-reply on** | off | Master switch. |
| **Ask me before each reply** | off | Shows **Send / Skip** buttons in the page panel before each reply. Off = fully automatic. |
| **Dry run (don't post)** | off | Outlines and logs who it would reply to, posts nothing. |
| **Reply text** | `Hey {first}, thanks!` | `{first}` = commenter's first name, `{name}` = full name. |
| **Your name on LinkedIn** | auto | Only fill in if auto-detection fails (see Troubleshooting). |
| **Your profile URL** | auto | Same. Example: `https://www.linkedin.com/in/your-handle/` |
| **Check for new comments every (sec)** | 30 | The page reloads after this many quiet seconds to pick up new comments. `0` = never reload. |
| **Max replies per hour** | 20 | Safety cap. |
| **Sort comments by most recent** | on | Switches the comment list to "Most recent" so new comments show up. |
| **Check this page** | | Shows what the extension sees on the current tab. Use it when something looks wrong. |
| **Clear history** | | Forgets which comments were already handled, so it will consider them again. |

Settings save instantly, and the open LinkedIn tab picks them up without a reload.

## What it replies to, and what it skips

It replies to: each **new top-level comment** on **your own** post.

It skips:

- **Your own comments**
- **Comments you've already answered**, either by the extension or by hand (a reply under it, or a later comment of yours that names the person)
- **Other people's posts and reposts**, even if you open them. It never comments on someone else's post.
- **Replies inside threads**: only top-level comments get a reply

Each comment is answered at most once. It remembers what it handled, even after reloads.

---

## Demo script (for a client call)

1. **Before the call:** install, open one of your posts, turn on **Dry run** and **Auto-reply on**, and check the panel says "Watching N comments". Then turn Dry run off.
2. **On the call:** share the LinkedIn tab. Show the panel: *Auto-reply: ON*.
3. Ask someone on the call to comment on the post from their phone.
4. Within about 30 seconds the page refreshes, their comment lights up green, and **"Hey {name}, thanks!"** appears under it. The toolbar badge ticks up.
5. **Human-in-the-loop:** turn on **Ask me before each reply**. The next comment shows a **Send / Skip** prompt in the panel first.
6. Change **Reply text** live (for example `Thanks {first}! Glad it helped 🙌`) to show it's configurable.

Tip: test once before the call with a second account, so you know the timing on your connection.

---

## Troubleshooting

Click the toolbar icon, then **Check this page**. You'll see something like:

```json
{
  "allowed": true,
  "myName": "Jane Doe",
  "mySlug": "jane-doe",
  "comments": 4,
  "mine": 1,
  "done": 1,
  "otherPost": 0,
  "newToReply": ["Sam Lee"]
}
```

| What you see | Meaning and fix |
| --- | --- |
| "Open a LinkedIn post in this tab, then reload it once" | The page was open before you installed. Reload the tab. |
| `allowed: false` | You're not on a post page. Open the post itself (URL contains `/feed/update/` or `/posts/`). |
| `myName` or `mySlug` empty | Auto-detect failed. Fill in **Your name** and **Your profile URL** in the popup. |
| `otherPost` > 0 | It thinks this isn't your post. If it is yours, fill in **Your profile URL**. |
| `newToReply` is empty but there's a new comment | It was already handled, or it's a reply inside a thread. Use **Clear history** to retry. |
| `comments: 0` | LinkedIn hasn't loaded the comments yet. Scroll down to the comments, or LinkedIn changed its page layout (see below). |
| Panel says "Hourly cap reached" | Raise **Max replies per hour**, or wait. |
| Activity shows `failed:no-editor` or `failed:no-submit` | LinkedIn changed its reply box. Selectors are at the top of `extension/content.js`. |

After editing any file, go to `chrome://extensions` and click the **reload** arrow on the extension, then reload the LinkedIn tab.

---

## How it works

```
extension/
├── manifest.json   Chrome Manifest V3. Permissions: storage only, linkedin.com only
├── content.js      Runs on linkedin.com: finds comments, decides who to reply to, types and submits replies
├── popup.html/js   The toolbar popup (settings + activity log)
├── background.js   Sets the toolbar badge
└── icons/
```

1. `content.js` loads on every LinkedIn page, but only acts on single-post pages.
2. It works out who you are from the left sidebar (your profile link) and who wrote the post. If it's not you, it stops.
3. It finds each comment, reads the author's name, and skips yours and ones already answered.
4. For each new one it waits a random 3 to 7 seconds, clicks **Reply**, types the text the same way a keyboard would, and clicks the submit button.
5. It saves the comment's ID in `chrome.storage.local`, so a comment is never answered twice.
6. A `MutationObserver` plus a 5-second check picks up comments as they render, and the page reloads after 30 quiet seconds to fetch new ones. It never reloads while you're typing or while a Send / Skip prompt is open.

## Run the tests

```bash
npm install
npm test
```

The tests load `content.js` into simulated LinkedIn pages (jsdom) and check: who gets a reply, already-answered detection, dry run, Send / Skip approval, templates, and markup without LinkedIn's class names.

## Tested on live LinkedIn (Nov 2026)

- Posted a real reply under a real comment using this code; LinkedIn showed it as a threaded reply.
- On real pages, it detected the logged-in user, treated their own posts as theirs, and ignored other people's posts and reposts (including a company repost).
- Detected a comment the owner had already answered by hand and skipped it.
- The status panel and the "Most recent" sort were checked against LinkedIn's current layout.

## Limits and risk

- **LinkedIn's User Agreement prohibits automation.** Accounts that automate can be restricted. Keep the hourly cap low, vary the reply text, and use accounts you're willing to risk.
- LinkedIn changes its page layout often. When it does, selectors in `content.js` may need updating. **Check this page** shows what broke.
- It only works while the post tab is open in Chrome on a computer that's awake.
- It replies with one fixed template (with the name filled in), not AI-written text.

## Roadmap

- For people who **like** a post: send a connection request, or like their latest post
- Approval through **Telegram** instead of the in-page panel
- **AI-written replies** based on what the comment says
- Watch **all** your recent posts from one tab

## Credits

The reply-box typing and submit-button approach is adapted from [LinkedIn Engage](https://github.com/LucasSantana-Dev/linkedin-engage) v1.36.30 by Lucas Santana (MIT License). See `THIRD_PARTY_LICENSE-linkedin-engage.txt`.
