# Ember — website

The marketing site for Ember. Plain static files: no build step, no framework,
no third-party requests (fonts are self-hosted).

## Run it locally

```
python -m http.server 5173
```

Then open http://localhost:5173.

## Before you publish

1. **A mailbox for privacy@.** The policies give privacy@emberconnections.com
   as the contact, so the domain needs MX records and a mailbox before people
   write to it.
2. **Store links, at launch.** Fill `window.EMBER_CONFIG` near the bottom of
   `index.html`: `APP_STORE_URL`, `PLAY_URL`. Each one you set turns its
   "Coming soon" badge into a download link, the main buttons say "Download
   Ember", and the copy names only the platforms that are live. With both set,
   the email form is removed.

Also:
- `canonical`, `og:url` and `og:image` in `index.html` point at
  https://emberconnections.com/ (social cards need absolute URLs).
- Only make claims the app's policies back (`legal/`). They do say: processed
  in the EU, chats deleted after 90 days, crisis help never behind a paywall.
  Still not "encrypted in transit" (the release checklist has cleartext
  exceptions).

## Deploy

The site is served at **emberconnections.com** (DNS at Namecheap) by the
nginx that runs on `217.160.240.67` (Ubuntu). That nginx also serves
paperfitai.com (a Docker container on port 3000); Ember is one more pair of
`server` blocks picked by domain name, so the other site is never touched.

**Once:**

1. Namecheap → Domain List → emberconnections.com → Advanced DNS: delete the
   parking records (`URL Redirect` on `@`, `CNAME www → parkingpage...`) and add
   `A @ 217.160.240.67` and `A www 217.160.240.67`.
2. From this folder on your PC, install the signup service and the nginx
   site (safe to re-run after changing anything in `deploy/`):
   ```
   .\tools\install-server.ps1
   ```
   nginx reloads only if `nginx -t` passes, so a mistake can't take the other
   site down. Don't remove `default` or the other site's files.
3. Run the first deploy (below). Once the DNS answers with the server's
   address, turn on HTTPS for Ember's names only (certbot edits only those
   blocks, and the renewal timer already on the server covers them):
   ```
   ssh root@217.160.240.67 "certbot --nginx -d emberconnections.com -d www.emberconnections.com"
   ```

**Every deploy**, from this folder on your PC:

```
.\tools\deploy.ps1
```

It uploads only the public files (about 1.7 MB) and swaps them in at once.
`.\tools\deploy.ps1 -Rollback` puts the previous release back;
`-PackageOnly` just builds `ember-site.tgz` so you can upload it another way
(for example through a hosting panel). Other options: `-Server`, `-RemoteUser`,
`-RemotePath`.

HTML (also the clean URLs like `/privacy`), CSS and JS are served with
`Cache-Control: no-cache`, so visitors get a new release on their next visit
without a hard refresh. The server also sends HSTS (one year, apex only).

## Signups

The early-access form posts to `https://emberconnections.com/api/signup`.
nginx passes it to a small Python service on the same server
(`deploy/signups/ember_signups.py`, systemd unit `ember-signups`, standard
library only), which adds one row per new email to
`/var/lib/ember-signups/signups.csv`:

```
signed_up_at,email,consent
2026-11-01 17:08:17,ana@example.com,asked to be emailed at launch (website.html notice)
```

Nothing else is stored (no IP address), the same email twice is one row, a
hidden bot-trap field drops spam, and nginx allows a few tries a minute per
visitor. Get the list on your PC with:

```
scp root@217.160.240.67:/var/lib/ember-signups/signups.csv .
```

(`signups*.csv` is git-ignored: it's personal data.) To delete someone, remove
their row on the server: `ssh root@217.160.240.67`, then edit the file with
`nano /var/lib/ember-signups/signups.csv`.

## Account and data deletion

`delete-account.html` and `delete-data.html` let someone delete their Ember
account, or only what Ember's AI worked out about them (memory notes and
matching records), without the app. Google Play has both URLs (App content →
Data safety), so **don't rename them**:

- https://emberconnections.com/delete-account.html
- https://emberconnections.com/delete-data.html

How they work (`js/deletion.js`, shared by both; spec in the Ember repo,
`doc/website_handover_deletion_2026-12.md`):

1. The person types their email; the page POSTs it to
   `/api/deletion/<account|data>/request`. The answer reads the same whether or
   not an account uses that address.
2. The Ember API mails a one-time link back to the same page,
   `#token=<43 chars>`. It works once, for an hour.
3. With a link, the page calls `preview`, shows the masked address and deletes
   (`confirm`) **only when the person presses Yes**. Never on page load: mail
   scanners open links on their own.

The token stays in the URL fragment (never in a query string, storage or a
log), goes only in the JSON body, and is removed from the address bar once
used, refused or cancelled. All calls are same-origin; nginx forwards
`/api/deletion/` to the Ember API (`location ^~ /api/deletion/` in
`deploy/nginx.conf`) without cookies or the visitor's address. Nothing is
stored on this server.

**Going live** (only once the Ember backend runs on the Pi, or every call
answers 404): the server's nginx file has certbot's HTTPS lines, so
`install-server.ps1` doesn't replace it. Add the `limit_req_zone ...
ember_deletion` line and the `location ^~ /api/deletion/` block from
`deploy/nginx.conf` to `/etc/nginx/sites-available/ember` on the server (the
location inside the `server` block that has `listen 443`), then
`nginx -t && systemctl reload nginx`, then `.\tools\deploy.ps1`.

**The API address.** Both Ember blocks (`/api/deletion/` and
`/api/apple/callback`) forward over https to the test API,
`https://demo.emberconnections.com` (the Pi), and check its certificate
(`proxy_ssl_*` lines). When the production API exists, change both
`proxy_pass` lines to its address, on the server and here.

**Testing without the backend:** the mock in the spec (§8) serves the site
plus a fake `/api/deletion/*`: `python -I mock_site.py . 5174`, then open
http://localhost:5174/delete-account.html. Tokens: 43 × `a` works, 43 × `b`
answers 503 on confirm, anything else is refused.

## Sign in with Apple (Android)

Apple has no Android SDK. The app opens Apple's page in a browser tab, and Apple POSTs the result to
the return URL registered on the Services ID:

- https://emberconnections.com/api/apple/callback

Because of that registration, **don't rename this URL**.

nginx forwards it to the Ember API (`location = /api/apple/callback` in `deploy/nginx.conf`). The API
answers with an `intent://` redirect back into the app. Nothing is stored or checked here.

**Going live** (the Ember backend must be on the Pi first): add the `limit_req_zone ... ember_apple`
line and the `location = /api/apple/callback` block to `/etc/nginx/sites-available/ember` on the
server, inside the `listen 443` block, the same way as the deletion block. Then run
`nginx -t && systemctl reload nginx`.

Spec: `doc/apple_signin_guide.md` in the Ember repo.

## Files

- `index.html` — the landing page.
- `privacy.html`, `terms.html`, `legal.html` — the app's Privacy Policy, Terms
  of Service and their plain-language summaries. **Generated: don't edit.**
  Edit `legal/*.md` (copies of the app's legal docs) and run
  `python tools/build_legal.py`. The build drops the developer consent keys,
  fills the effective date (`EFFECTIVE_DATE` at the top of the script) and
  links emails and web addresses.
- `website.html` — the notice for this website and its early-access list
  (hand-written; the signup checkbox links to it).
- `delete-account.html`, `delete-data.html`, `js/deletion.js` — account and
  data deletion (see above).
- `css/foundation.css` — the app's design tokens, fonts, buttons, the orb and
  the phone frame, taken from the Ember app's theme so both look the same.
- `css/site.css` — the page layout.
- `js/site.js` — reveal-on-scroll, the "how it works" story (pinned on
  desktop, one step per swipe on mobile), the launch switch and the form.
- `deploy/` — the nginx config and the signup service; `tools/install-server.ps1`
  installs them, `tools/deploy.ps1` ships the pages.
- `assets/app/*.png` — real screenshots of the app. `assets/app/web/` holds the
  WebP versions the page actually loads.
- `assets/fonts/` — Newsreader and Hanken Grotesk, subset from the app's own
  font files.
- `promo/` — the Instagram reel (`reel.html`; `node promo/save-server.js`, then
  open `/promo/reel.html?render=1` to render `ember-reel.mp4`).

## Updating the screenshots

The screenshots are rendered from the real app, headlessly, with the app's
test fakes (no backend, no account). In the app repo:

```
flutter test test/_site_shots --no-pub
```

That writes 1179×2556 PNGs straight into `assets/app/` here. Then, in this
repo:

```
python tools/build_images.py   # WebP versions for the page
python tools/build_og.py       # the share image, assets/og.png
```

`tools/build_fonts.py` rebuilds the web fonts from the app's TTFs (needs
`pip install fonttools brotli`).
