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

## Install (unpacked)

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder (the one that contains `manifest.json`).
4. Pin the extension and click it on any website.

It works in Chrome, Edge, Brave and other Chromium browsers.

## Notes

- Chrome does not let extensions read storage on `chrome://` pages or the Chrome Web Store. Cookies are only shown for http(s) pages.
- Local and session storage are read from the page's top frame.
- Run `python3 icons/make_icons.py` to regenerate the icons (needs Pillow).
