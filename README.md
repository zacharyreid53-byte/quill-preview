# Quill

A little app for keeping the funny things your friends and family say, and reading one back at random.

The website versions in this repo:

- **`index.html`** — the Firebase version (the default). Real accounts (email + password via Firebase Authentication), quotes in the Firebase Realtime Database, with server-enforced privacy: each person's quotes are unreadable by anyone but them. Sharing sends a quote straight into another person's collection, wherever they are.
- **`offline.html`** — the original no-setup version. Everything stays in the browser's localStorage with device-local profiles. Open it in any browser and it just works; use its backup box to move quotes between devices.

The iPhone app in [`ios-app/`](ios-app/README.md) is built from the same `index.html`.

`index.html` offers a one-click import of anything saved in `offline.html` on the same browser.

An earlier variant backed by a free [npoint.io](https://www.npoint.io) JSON bin (no accounts service, but no real privacy — a bin has no login of its own) is kept for reference at [`archive/npoint.html`](archive/npoint.html), not actively used.

## Features (all versions)

- **Sign-in page** on its own route (`#/login`); the app lives at `#/app` and redirects you to sign-in when you're signed out.
- **Random quote** — the big card up top; press **Another one** to shuffle, or the star to favorite what's on screen.
- **Clickable quotes** — click any quote in the collection for actions: favorite, share, edit, delete. The **★ Favorites** button filters the list to starred quotes.
- **Sharing** — send a copy straight to another profile/account, or copy the quote as plain text for a group chat.

## Setting up the Firebase version (`index.html`)

One-time setup in the [Firebase console](https://console.firebase.google.com), all on the free plan:

1. **Add project** (Analytics not needed).
2. **Build → Authentication → Get started** → Sign-in method → enable **Email/Password**.
3. **Build → Realtime Database → Create database** → locked mode.
4. In the database's **Rules** tab, paste the contents of [`database.rules.json`](database.rules.json) and **Publish**. The rules keep each person's quotes private to them and let only their friends send them a quote. They also enforce blocking and suspensions. Publish them again whenever that file changes. The account that owns the username `zreid` sees reports; to use another, change it in both the rules and `ADMIN_USERNAME` in `index.html`.
5. **Project settings (gear) → Your apps → Web app (`</>`)** → register the app → copy the `firebaseConfig` values into `QUILL_FIREBASE_CONFIG` near the top of `index.html` (including `databaseURL`). These values aren't secrets — your security rules are what protect the data.
6. Host the file somewhere with a real URL (Firebase auth won't run from a double-clicked file). Easiest: GitHub Pages — repo **Settings → Pages → Deploy from a branch**. Then add that domain (e.g. `yourname.github.io`) in Firebase **Authentication → Settings → Authorized domains**.

Firebase can host the site too: `firebase deploy --only hosting` from this folder publishes it at `quill-230f3.web.app`, using `firebase.json`. That is Quill's main address, and it only changes when someone runs the command, which needs Zach's OK each time. The old GitHub Pages address forwards to it, but keeps its own privacy, terms and support pages because the iPhone app links to them. It never touches the database rules.

Then everyone creates an account on the sign-in page and adds each other as friends by username.

## Reports

Reports and contact messages show up under **Reports** in the menu of the `zreid` account, where you can delete a reported quote or suspend an account. Apple expects reports to be dealt with promptly.

## Data format

Bulk import/export (and offline backups) use a JSON array of quotes:

```json
[
  {
    "text": "I'm not saying it was my fault, but the smoke alarm agreed with me.",
    "by": "Uncle Ray",
    "note": "Thanksgiving 2019",
    "added": "2026-08-15T00:00:00.000Z",
    "fav": true,
    "sharedBy": ""
  }
]
```

A quote with more than one speaker also has `parts`, a list of `{ "text", "by" }` in the order they spoke. Its `text` and `by` repeat the same words in one piece (`"Sam: Hi\nMom: No"`, `"Sam and Mom"`), and `parts` is ignored if they don't match.

Photos and voice clips are kept apart from the quotes, under `media` with the same id, and are not part of the import or export.

Paste an array like this into the app's backup box to bulk-add old quotes you have written down elsewhere.
