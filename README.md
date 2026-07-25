# Hearth — profiles, friends & chat starter

A working starter for a social hub: sign up, find people, send friend
requests, and chat 1:1 with friends. Plain HTML/CSS/JS on the frontend,
[Firebase](https://firebase.google.com) (free tier) for accounts, the
database, and real-time messaging.

## Why Firebase?

GitHub Pages only serves static files — it can't run the server code that
real accounts and live chat need. Firebase is a hosted backend (Google's
free-tier service) that handles that part for you, so you don't have to
run or pay for your own server. The frontend still deploys to GitHub
Pages exactly like a normal static site; it just talks to your Firebase
project over the network.

## 1. Create your Firebase project (~5 minutes)

1. Go to the [Firebase console](https://console.firebase.google.com) and
   click **Add project**. Free tier ("Spark plan") is enough for this.
2. Once created, click the **`</>`** (web app) icon on the project overview
   page to register a new web app. Give it any nickname.
3. Firebase will show you a `firebaseConfig` object. Copy your real values
   into **`firebase-config.js`** in this project, replacing the
   `YOUR_...` placeholders.
4. In the left sidebar go to **Build → Authentication → Get started**,
   and enable the **Email/Password** sign-in provider.
5. Go to **Build → Firestore Database → Create database**. Start in
   **production mode** (not test mode).
6. Go to the **Rules** tab of Firestore and replace the default rules
   with the contents of **`firestore.rules`** from this project, then
   click **Publish**. This is what actually keeps people's data private —
   don't skip it.

## 2. Run it locally

No build step needed. Any static file server works, e.g.:

```
npx serve .
```

Then open the printed local URL. Create an account, open the same app
in a second browser (or an incognito window), create a second account,
and add each other as friends to test chat.

## 3. Deploy to GitHub Pages

1. Create a new GitHub repo and push these files (`index.html`,
   `style.css`, `app.js`, `firebase-config.js`) to it.
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick
   `main` and `/ (root)`, then **Save**.
4. GitHub will give you a live URL in a minute or two.

Your `firebase-config.js` values are safe to be public in this file —
Firebase client config is meant to be visible in the browser. Real
security comes entirely from the Firestore rules you published in step 1.

## The "Create" tab — letting users code their own game

There's now a **Create** tab where anyone can write a small self-contained
HTML/CSS/JS game, preview it live, save it, and optionally publish it for
everyone to play. A couple of things worth understanding about how it
works:

- **User code never runs on the main site.** It's only ever loaded into
  `<iframe sandbox="allow-scripts allow-pointer-lock">` via `.srcdoc`.
  Because that sandbox list does **not** include `allow-same-origin`,
  the browser treats each game as a unique, storage-isolated origin — it
  cannot read Hearth's cookies or localStorage, cannot call your Firebase
  project using a player's session, and cannot reach into the parent
  page's DOM. **Don't add `allow-same-origin` to these iframes** — that's
  the one change that would turn this from "sandboxed" into "a way for
  anyone to hijack another player's account."
- It's still a normal webpage inside that sandbox, so it *can* make
  network requests to other sites (e.g. `fetch()`), open external links,
  etc. That's why published games go through the same "Report" flow as
  chat — someone could still build something in bad taste or link
  somewhere unwanted, and that needs human review, not just sandboxing.
- The first time the **Browse** list runs, Firestore may throw an error
  in the browser console about a missing index (querying `public == true`
  ordered by `updatedAt` needs a composite index). The error includes a
  direct link that creates the index for you in one click — open it,
  wait a minute for it to build, then reload.

## What's deliberately left basic (read before real users show up)

This is a working starting point, not a finished product. Before letting
the general public sign up:

- **Terms of Service & Community Guidelines** — there's a placeholder
  line on the sign-up screen; write real ones and link them.
- **Moderation** — the "Report" button (in both chat and games) writes to
  a `reports` collection in Firestore that only you can read (via the
  Firebase console, under Firestore Database → the `reports` collection).
  There's no automated review — decide on a real process (who checks it,
  how often, what happens to a reported account or game) before this is
  public. Published games in particular are open-ended user content —
  plan to spot-check the **Browse** list periodically, not just wait for
  reports.
- **Chat is friends-only by design** — people can't message anyone who
  hasn't accepted a friend request. Keep it that way unless you've built
  out real safety tooling (blocking, rate limits, content filtering) to
  support open messaging.
- **Age / minors** — if anyone under 18 might realistically use this,
  look into what that requires in your country (e.g. COPPA in the US,
  GDPR-K in the EU) before launch — this template doesn't handle age
  verification or parental consent.
- **Password reset / email verification** — not wired up yet. Firebase
  Auth supports both; add them before real users rely on this.
- **Usernames** — checked for uniqueness at signup, but not reserved
  atomically, so a rare race condition could let two people grab the same
  username at the exact same moment. Fine for a starter; worth hardening
  (e.g. a Cloud Function) if you expect real signup volume.

## File overview

| File | Purpose |
|---|---|
| `index.html` | Page structure: auth screen + the app shell (Friends / Chat / Profile tabs) |
| `style.css` | All styling |
| `firebase-config.js` | **Edit this** with your Firebase project's config |
| `app.js` | All app logic — auth, search, friend requests, chat, and the game editor/player |
| `firestore.rules` | Security rules — paste into the Firestore Rules tab (covers users, friends, chat, reports, and games) |
