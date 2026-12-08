/* Ember — account and data deletion (delete-account.html, delete-data.html).
   Plain script, no dependencies, no inline code in the pages (so a CSP stays
   easy). The Ember API is reached through this site's nginx at
   /api/deletion/<scope>/<step> (deploy/nginx.conf): every call stays on this
   origin, and nothing goes to anyone else.

   Without a link: the form asks for the email and the API mails a one-time
   link back to this page (#token=...). The answer reads the same whether or
   not an account uses that address.

   With a link: the page asks the API which account it is for (preview) and
   deletes (confirm) only when the person presses Yes. Never on page load:
   mail scanners open links on their own. The token is read only from the
   fragment, so it never reaches a server log; it is sent only in the JSON
   body, never stored or logged, and removed from the address bar once it
   has been used, refused or cancelled. */
(function () {
  "use strict";

  var main = document.querySelector("main[data-scope]");
  if (!main || !window.fetch || !window.history || !history.replaceState) return;
  var scope = main.getAttribute("data-scope");            // "account" | "data"

  var COPY = {
    account: {
      question: "Delete the Ember account {email}? This can't be undone.",
      doneTitle: "Account deleted",
      done: "Your Ember account has been deleted. We've sent a confirmation to your email.",
      cancelled: "Nothing was deleted. Your account is still there."
    },
    data: {
      question: "Delete what Ember remembers and your matching records for the Ember account {email}? Your account stays. This can't be undone.",
      doneTitle: "Data deleted",
      done: "What Ember remembered about you and your matching records have been deleted. Your account, cards and chats are still there. We've sent a confirmation to your email.",
      cancelled: "Nothing was deleted."
    }
  }[scope];
  if (!COPY) return;

  var TRY_AGAIN = "That didn't go through. Try again in a minute.";
  var REFUSED = "This link has expired or was already used. Enter your email to get a new one.";
  var UNAVAILABLE = "We couldn't finish this right now, and nothing was deleted. Try again in a minute.";
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var TOKEN = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/;

  var $ = function (id) { return document.getElementById(id); };
  var title = $("del-title");
  var ask = $("del-ask"), sent = $("del-sent"), confirmBox = $("del-confirm"), done = $("del-done");
  var form = $("del-form"), email = $("del-email"), send = form.querySelector("button"), formMsg = $("del-form-msg");
  var who = $("del-who"), actions = $("del-actions"), confirmMsg = $("del-confirm-msg");
  var yes = $("del-yes"), no = $("del-no"), retry = $("del-retry");
  var token = null;

  form.hidden = false;   // the form works only with this script (see the pages' <noscript>)

  function post(step, body) {
    return fetch("/api/deletion/" + scope + "/" + step, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
      cache: "no-store"
    });
  }

  function show(section, heading) {
    [ask, sent, confirmBox, done].forEach(function (s) { s.hidden = s !== section; });
    title.textContent = heading;
  }

  function forgetLink() {
    token = null;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  function busy(on) {
    yes.disabled = no.disabled = retry.disabled = on;
  }

  function finish(heading, text) {
    forgetLink();
    $("del-done-text").textContent = text;
    show(done, heading);
    done.focus();
  }

  function linkRefused() {
    forgetLink();
    show(ask, "Get a new link");
    formMsg.textContent = REFUSED;
    email.focus();
  }

  /* ---- no link yet: ask for one ------------------------------------------ */
  email.addEventListener("input", function () { email.removeAttribute("aria-invalid"); });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (send.disabled) return;
    var value = (email.value || "").trim();
    if (!EMAIL.test(value) || value.length > 254) {
      email.setAttribute("aria-invalid", "true");
      formMsg.textContent = "Please enter a valid email.";
      email.focus();
      return;
    }
    email.removeAttribute("aria-invalid");
    send.disabled = true;
    formMsg.textContent = "One moment…";
    post("request", { email: value })
      .then(function (r) {
        send.disabled = false;
        if (r.ok) {
          // the same words whether or not an account uses this address
          formMsg.textContent = "";
          $("del-sent-text").textContent =
            "If an Ember account uses " + value + ", we've sent it a link. Open it to confirm.";
          show(sent, "Check your email");
          sent.focus();
          return;
        }
        if (r.status === 400) {
          email.setAttribute("aria-invalid", "true");
          formMsg.textContent = "Please enter a valid email.";
          email.focus();
          return;
        }
        formMsg.textContent = TRY_AGAIN;   // 429, 5xx, anything else
      })
      .catch(function () { send.disabled = false; formMsg.textContent = TRY_AGAIN; });
  });

  /* ---- with a link: check it, then delete only on Yes -------------------- */
  function preview() {
    show(confirmBox, "Confirm");
    who.textContent = "Checking your link…";
    confirmMsg.textContent = "";
    actions.hidden = true;
    post("preview", { token: token })
      .then(function (r) {
        if (r.status === 400) { linkRefused(); return null; }
        if (!r.ok) throw new Error("preview failed");
        return r.json();
      })
      .then(function (p) {
        if (!p) return;
        if (typeof p.email !== "string" || (p.scope && p.scope !== scope)) throw new Error("unexpected answer");
        who.textContent = COPY.question.replace("{email}", p.email);
        yes.hidden = no.hidden = false;
        retry.hidden = true;
        actions.hidden = false;
        busy(false);
        no.focus();   // the safe choice gets the focus
      })
      .catch(function () {
        // 429, 5xx or no network: the link may still be fine, so keep it
        who.textContent = TRY_AGAIN;
        yes.hidden = no.hidden = true;
        retry.hidden = false;
        actions.hidden = false;
        busy(false);
        retry.focus();
      });
  }

  $("del-again").addEventListener("click", function () {
    show(ask, "Email me a link");
    email.select();
    email.focus();
  });

  retry.addEventListener("click", function () { if (token) preview(); });

  no.addEventListener("click", function () { finish("Cancelled", COPY.cancelled); });

  yes.addEventListener("click", function () {
    if (!token || yes.disabled) return;
    busy(true);
    confirmMsg.textContent = "Deleting…";
    post("confirm", { token: token })
      .then(function (r) {
        if (r.status === 204 || r.ok) { finish(COPY.doneTitle, COPY.done); return; }
        if (r.status === 400) { busy(false); linkRefused(); return; }
        // 503: a part of Ember couldn't be reached. Nothing was deleted and the
        // same link works again, so keep it and let them retry.
        confirmMsg.textContent = r.status === 503 ? UNAVAILABLE : TRY_AGAIN;
        busy(false);
        yes.focus();
      })
      .catch(function () { confirmMsg.textContent = TRY_AGAIN; busy(false); yes.focus(); });
  });

  function start() {
    var m = TOKEN.exec(location.hash);
    if (m) { token = m[1]; preview(); return; }
    if (/token=/.test(location.hash)) linkRefused();   // a damaged link
  }

  // a link opened in a tab that already shows this page changes only the hash
  window.addEventListener("hashchange", function () {
    if (/token=/.test(location.hash)) start();
  });

  start();
})();
