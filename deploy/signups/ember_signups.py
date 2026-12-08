#!/usr/bin/env python3
"""Early-access signups for emberconnections.com.

A tiny HTTP service behind nginx (POST /api/signup). Each new email becomes
one row in a CSV on this server; nothing is sent anywhere else. Standard
library only.

    signed_up_at (UTC), email, consent

The same email twice is not a new row. A filled-in honeypot field (bots) is
answered as a success and dropped. The page's script asks for JSON; a browser
without JavaScript posts the form natively and gets a short HTML page back.

Settings (environment): EMBER_SIGNUPS_CSV, EMBER_SIGNUPS_PORT.
"""
import csv
import fcntl
import json
import os
import re
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

CSV_PATH = os.environ.get("EMBER_SIGNUPS_CSV", "/var/lib/ember-signups/signups.csv")
PORT = int(os.environ.get("EMBER_SIGNUPS_PORT", "8090"))
HEADER = ["signed_up_at", "email", "consent"]
CONSENT = "asked to be emailed at launch (website.html notice)"
MAX_BODY = 4096
EMAIL = re.compile(r"^[^@\s,;\"<>]{1,64}@[^@\s,;\"<>]+\.[^@\s,;\"<>]{2,}$")

THANKS_PAGE = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Ember</title>
<body style="font:18px/1.6 system-ui,sans-serif;background:#120c09;color:#f4e9df;
display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<p>{message}<br><a href="/" style="color:#f2913c">Back to Ember</a></p></body></html>"""


def add_signup(email):
    """Appends the email unless it is already on the list. True if it was new."""
    os.makedirs(os.path.dirname(CSV_PATH), exist_ok=True)
    with open(CSV_PATH, "a+", newline="", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)   # one writer at a time
        f.seek(0)
        rows = list(csv.reader(f))
        known = {r[1].lstrip("'").lower() for r in rows[1:] if len(r) > 1}
        if email.lower() in known:
            return False
        w = csv.writer(f)
        if not rows:
            w.writerow(HEADER)
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        # a leading = + - @ would run as a formula when the file is opened in a spreadsheet
        safe = "'" + email if email[0] in "=+-@" else email
        w.writerow([stamp, safe, CONSENT])
        f.flush()
        os.fsync(f.fileno())
        return True


class Handler(BaseHTTPRequestHandler):
    server_version = "ember-signups"
    sys_version = ""

    def do_POST(self):
        if self.path.split("?")[0] != "/api/signup":
            return self.reply(404, False, "Not found.")
        try:
            size = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            size = -1
        if size < 0 or size > MAX_BODY:
            return self.reply(413, False, "That didn't go through.")
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ctype != "application/x-www-form-urlencoded":
            return self.reply(415, False, "That didn't go through.")
        form = parse_qs(self.rfile.read(size).decode("utf-8", "replace"))
        field = lambda k: (form.get(k) or [""])[0].strip()

        if field("website"):   # the honeypot: people never see it, bots fill it
            return self.reply(200, True, "That's it. We'll write once, when early access opens.")
        email = field("email")
        if not EMAIL.match(email) or len(email) > 254:
            return self.reply(400, False, "Please enter a valid email.")
        if not field("agree"):
            return self.reply(400, False, "Please tick the box to join the list.")
        try:
            add_signup(email)
        except OSError as e:
            self.log_error("could not save a signup: %s", e)
            return self.reply(500, False, "That didn't go through. Try again in a minute.")
        return self.reply(200, True, "That's it. We'll write once, when early access opens.")

    def do_GET(self):
        self.reply(405, False, "Not here.")

    def reply(self, status, ok, message):
        wants_json = "application/json" in (self.headers.get("Accept") or "")
        if wants_json:
            body = json.dumps({"ok": ok, "message": message}).encode()
            ctype = "application/json"
        else:
            body = THANKS_PAGE.format(message=message).encode()
            ctype = "text/html; charset=utf-8"
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        # no addresses or emails in the journal: only the request line and status
        if args and str(args[0]).startswith(("POST", "GET")):
            return
        super().log_message(fmt, *args)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
