/* Ember — password reset (reset-password.html).
   Plain script, no dependencies, no inline code in the page. The Ember API is
   reached through this site's nginx at /api/password/reset and
   /api/password/recover (deploy/nginx.conf): every call stays on this origin.

   With a link (#userId=<number>&token=<uuid>): both values are read from the
   fragment, which never reaches a server log, and removed from the address
   bar and history at once. They stay only in this script's variables, so a
   retry after a 429 or 5xx works. The new password is sent only in the JSON
   body: never logged, stored or put in the address.

   Without a link, or after a refused one: the form asks for the email and the
   API mails a new link. The answer reads the same whether or not an account
   uses that address. */
(function () {
  "use strict";

  if (!window.fetch || !window.history || !history.replaceState) return;

  var MIN = 8, MAX = 128;
  var LENGTH = "Use 8 to 128 characters.";
  var MISMATCH = "The two passwords don't match.";
  var TOO_MANY = "Too many tries. Wait a minute and try again.";
  var TRY_AGAIN = "Something went wrong. Try again in a moment.";
  var BAD_EMAIL = "Enter a valid email address.";
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var USER_ID = /^[1-9][0-9]{0,14}$/;   // a JSON number that stays exact
  var UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

  var $ = function (id) { return document.getElementById(id); };
  var title = $("pw-title");
  var setBox = $("pw-set"), done = $("pw-done"), ask = $("pw-ask"), sent = $("pw-sent");
  var setForm = $("pw-set-form"), pw = $("pw-new"), pw2 = $("pw-again"), setMsg = $("pw-set-msg");
  var submit = setForm.querySelector(".pw-submit");
  var askForm = $("pw-ask-form"), email = $("pw-email"), askMsg = $("pw-ask-msg");
  var askLead = $("pw-ask-lead"), send = askForm.querySelector("button");
  var ASK_LEAD = askLead.textContent;

  var userId = null, token = null;

  function show(section, heading, focus) {
    [setBox, done, ask, sent].forEach(function (s) { s.hidden = s !== section; });
    title.textContent = heading;
    if (focus) title.focus();
  }

  function post(path, body) {
    return fetch("/api/password/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
      cache: "no-store"
    });
  }

  function errorCode(r) {
    return r.json().then(function (b) { return b && typeof b.code === "string" ? b.code : ""; },
                         function () { return ""; });
  }

  /* ---- the link ---------------------------------------------------------- */
  // Reads the fragment and removes it from the address bar and history before
  // anything else. Returns "link", "bad" (a damaged link) or "none".
  function takeLink() {
    var hash = location.hash;
    if (!/(?:^#|&)(?:userId|token)=/.test(hash)) return "none";   // e.g. #main
    history.replaceState(null, "", location.pathname);
    var id = null, tok = null;
    hash.slice(1).split("&").forEach(function (part) {
      var i = part.indexOf("=");
      if (i < 0) return;
      var key = part.slice(0, i), value = part.slice(i + 1);
      if (key === "userId") id = value;
      else if (key === "token") tok = value;
    });
    if (id === null || tok === null || !USER_ID.test(id) || !UUID.test(tok)) return "bad";
    userId = Number(id);
    token = tok;
    return "link";
  }

  function forgetLink() { userId = null; token = null; }

  /* ---- states ------------------------------------------------------------ */
  function setState(focus) {
    // a new link opened after "changed" (which took the form out)
    if (!setForm.parentNode) setBox.insertBefore(setForm, setMsg);
    pw.value = pw2.value = "";
    setMsg.textContent = "";
    submit.disabled = false;
    show(setBox, "Choose a new password", focus);
  }

  function askState(refused, focus) {
    askLead.textContent = refused ? "Reset links work once, for 60 minutes. Ask for a new one below." : ASK_LEAD;
    askMsg.textContent = "";
    send.disabled = false;
    show(ask, refused ? "This link has expired or was already used." : "Email me a link", focus);
  }

  function linkRefused() {
    forgetLink();
    pw.value = pw2.value = "";
    setMsg.textContent = "";
    askState(true, true);
  }

  function changed() {
    forgetLink();
    // the passwords leave the page with the form
    pw.value = pw2.value = "";
    if (setForm.parentNode) setForm.parentNode.removeChild(setForm);
    setMsg.textContent = "";
    show(done, "Your password has been changed.", true);
  }

  /* ---- show / hide ------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll(".pw-toggle"), function (b) {
    b.addEventListener("click", function () {
      var input = $(b.getAttribute("aria-controls"));
      var showing = b.getAttribute("aria-pressed") !== "true";
      input.type = showing ? "text" : "password";
      b.setAttribute("aria-pressed", showing ? "true" : "false");
      b.textContent = showing ? "Hide" : "Show";
    });
  });

  /* ---- set the new password ---------------------------------------------- */
  [pw, pw2].forEach(function (f) {
    f.addEventListener("input", function () { pw.removeAttribute("aria-invalid"); pw2.removeAttribute("aria-invalid"); });
  });

  function refuse(field, text) {
    field.setAttribute("aria-invalid", "true");
    setMsg.textContent = text;
    field.focus();
  }

  setForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (submit.disabled) return;
    if (userId === null || token === null) { linkRefused(); return; }
    var value = pw.value;
    if (value.length < MIN || value.length > MAX) { refuse(pw, LENGTH); return; }
    if (pw2.value !== value) { refuse(pw2, MISMATCH); return; }
    submit.disabled = true;
    setMsg.textContent = "One moment…";
    post("reset", { userId: userId, token: token, password: value })
      .then(function (r) {
        if (r.ok) { changed(); return; }
        if (r.status === 404) { linkRefused(); return; }
        if (r.status === 400) {
          return errorCode(r).then(function (code) {
            if (code === "INVALID_RECOVERY_TOKEN") { linkRefused(); return; }
            submit.disabled = false;
            refuse(pw, LENGTH);
          });
        }
        submit.disabled = false;
        setMsg.textContent = r.status === 429 ? TOO_MANY : TRY_AGAIN;
      })
      .catch(function () { submit.disabled = false; setMsg.textContent = TRY_AGAIN; });
  });

  /* ---- ask for a link ---------------------------------------------------- */
  email.addEventListener("input", function () { email.removeAttribute("aria-invalid"); });

  function badEmail() {
    email.setAttribute("aria-invalid", "true");
    askMsg.textContent = BAD_EMAIL;
    email.focus();
  }

  askForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (send.disabled) return;
    var value = (email.value || "").trim();
    if (!EMAIL.test(value) || value.length > 254) { badEmail(); return; }
    email.removeAttribute("aria-invalid");
    send.disabled = true;
    askMsg.textContent = "One moment…";
    post("recover", { email: value })
      .then(function (r) {
        send.disabled = false;
        if (r.ok) {
          // the same words whether or not an account uses this address
          askMsg.textContent = "";
          var text = $("pw-sent-text"), strong = document.createElement("strong");
          strong.textContent = value;
          text.textContent = "";
          text.appendChild(document.createTextNode("If there's an Ember account with a password for "));
          text.appendChild(strong);
          text.appendChild(document.createTextNode(", we've sent a link to reset it. It works once, for 60 minutes. Nothing there? Check your spam folder."));
          show(sent, "Check your email", true);
          return;
        }
        if (r.status === 400) { badEmail(); return; }
        askMsg.textContent = r.status === 429 ? TOO_MANY : TRY_AGAIN;
      })
      .catch(function () { send.disabled = false; askMsg.textContent = TRY_AGAIN; });
  });

  $("pw-again-email").addEventListener("click", function () {
    askState(false, true);
    email.select();
  });

  /* ---- start ------------------------------------------------------------- */
  function start(focus) {
    var link = takeLink();
    if (link === "link") setState(focus);
    else if (link === "bad") { forgetLink(); askState(true, focus); }
    else if (!focus) askState(false, false);
  }

  // a link opened in a tab that already shows this page changes only the hash
  window.addEventListener("hashchange", function () { start(true); });

  start(false);
})();
