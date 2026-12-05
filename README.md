# Storage & Cookie Editor

A Chrome (Manifest V3) extension that lets you view, edit, add, delete, import and export **cookies**, **localStorage** and **sessionStorage** for the current site, all from one popup.

## Features

- Three tabs: Cookies, Local Storage, Session Storage, each with an item count
- Click any item to edit it inline. You can rename keys and cookies too.
- Cookie fields: value, domain, path, expiry (or session), Secure, HttpOnly, Host-only, SameSite
- Value tools: Format JSON, Minify, URL-decode, URL-encode, copy
- Add new items, delete single items, or delete all items in the current tab
- Search across names, values and domains (`Ctrl+F`)
- "Whole domain" toggle to show cookies for the parent domain and every path
- **Export**
  - the current tab as JSON (download or copy)
  - cookies as Netscape `cookies.txt` or as a `Cookie:` header string
  - everything (cookies, localStorage and sessionStorage) as one JSON backup
- **Import**: paste or pick a file. It accepts:
  - this extension's JSON
  - Cookie-Editor / EditThisCookie JSON
  - a `{"key": "value"}` object
  - Netscape `cookies.txt`
  - a `name=value; ...` header string
  - a full backup

  Tick "Delete existing items first" to replace what is there instead of merging.
- **Pop out** opens the editor in a full tab for more room
- Follows your system's light or dark mode

## Share with another browser

Click **Share** in the header.

- **Send:** pick Cookies, Local Storage and/or Session Storage for the current site and click **Create code**. You get a code like `7MXG-Z35N-ZDVJ` that works once and expires after 10 minutes.
- **Receive:** on the other browser, open **Share → Receive**, type the code and click **Get data**. You see the site and item counts first; nothing changes until you click **Accept** (or **Reject**). If you're on a different site, Accept opens the shared site in a new tab and applies the data there.

The data is gzipped and encrypted with AES-256-GCM using a key derived from the code (PBKDF2) before it leaves the browser. The relay ([`relay/`](relay)) is a Cloudflare Worker that only stores the ciphertext under a hash of the code, in KV with a 10-minute TTL, and deletes it on first read. Anyone who has the code can use the data (including login sessions), so only share it with people you trust.

To run your own relay: `cd relay`, create a KV namespace (`npx wrangler kv namespace create SHARES`), put its id and your account id in `wrangler.toml`, run `npx wrangler deploy`, and set `RELAY_URL` in `src/share.js`.

## Install (unpacked)

1. Download the latest `storage-cookie-editor-v*.zip` from [Releases](../../releases) and extract it to a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select that folder (the one that contains `manifest.json`).
4. Pin the extension and click it on any website.

It works in Chrome, Edge, Brave and other Chromium browsers.

## Updates and CI/CD

Every push to `main` runs [`.github/workflows/release.yml`](.github/workflows/release.yml):

1. **check**: validates `manifest.json`, the scripts and the icons. This also runs on pull requests.
2. **release**: builds `storage-cookie-editor-v<major.minor.run>.zip` with `scripts/build.sh` and publishes it as a [GitHub Release](../../releases).
3. **webstore** (optional): uploads that zip to the Chrome Web Store and submits it for review. Chrome then updates installed copies automatically. This job is skipped until these repository secrets exist:
   - `CWS_CLIENT_ID`
   - `CWS_CLIENT_SECRET`
   - `CWS_REFRESH_TOKEN`
   - `CWS_PUBLISHER_ID`
   - `CWS_EXTENSION_ID`

   See [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api) for how to get them. The first version must be uploaded by hand in the Developer Dashboard.

4. **relay** (optional): deploys the share relay in `relay/` to Cloudflare Workers. Skipped until the `CLOUDFLARE_API_TOKEN` repository secret exists.

**Unpacked installs** can't update themselves. Instead, the popup checks the latest GitHub Release every 30 minutes (or right away with the **Updates** button) and shows a banner when a newer version exists. To update:

1. Click **Download**.
2. Extract the zip over your existing extension folder.
3. Click **Reload extension**.

Your settings and data stay because the folder (and so the extension ID) is the same.

Build locally with `scripts/build.sh [version]`. The zip is written to `dist/`.

## Notes

- Chrome does not let extensions read storage on `chrome://` pages or the Chrome Web Store. Cookies are only shown for http(s) pages.
- Local and session storage are read from the page's top frame.
- Run `python3 icons/make_icons.py` to regenerate the icons (needs Pillow).
