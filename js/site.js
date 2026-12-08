/* Ember — site behaviour.
   Plain script, no dependencies. Every feature is progressive: without JS
   the page is complete and readable (see the html:not(.js) rules in the CSS).
   Order matters: content-critical blocks (reveal, form) run first, so a
   failure in decorative code can never hide the page or break the signup. */
(function () {
  "use strict";

  var cfg = window.EMBER_CONFIG || {};
  var rmq = matchMedia("(prefers-reduced-motion: reduce)");
  var reduce = rmq.matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var warn = function (m) { if (window.console) console.warn("Ember: " + m); };

  /* ---- reveal on scroll ------------------------------------------------- */
  var io = null;
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.16, rootMargin: "0px 0px -6% 0px" });
    $$(".rv").forEach(function (el) { io.observe(el); });
  } else {
    $$(".rv").forEach(function (el) { el.classList.add("in"); });
  }

  /* ---- early-access form ------------------------------------------------
     The endpoint is the form's own action attribute, so a visitor without
     JS still posts to the right place. Until it is a real https:// URL,
     signups can't be recorded: on the live site the form is replaced by a
     plain "not open yet" line; on localhost it stays, so the owner can
     preview the design. */
  var f = $("#signup");
  if (f) {
    var actionAttr = f.getAttribute("action") || "";
    var endpoint = /^https?:\/\//i.test(actionAttr) ? f.action : "";
    var preview = location.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    var replaceForm = function (text) {
      var p = document.createElement("p");
      p.className = "form-closed";
      p.tabIndex = -1;          // takes focus so the result is read and focus isn't lost
      p.textContent = text;
      f.replaceWith(p);
      return p;
    };
    if (!endpoint && !preview) {
      warn("the #signup form has no endpoint in its action, so the form is replaced by a 'not open yet' line.");
      replaceForm("The list isn't open yet. Please come back soon.");
      $$(".access-sub, .store-note").forEach(function (el) { el.remove(); });
    } else {
      if (!endpoint) warn("preview: the #signup form has no endpoint in its action, so signups are not recorded.");
      f.noValidate = true;      // JS validates; without JS the native required checks apply
      var em = $("#email", f), ag = $("#agree", f), msg = $("#msg", f);
      var btn = $('button[type="submit"]', f);
      var flag = function (el, bad) {
        if (bad) { el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", "msg"); }
        else { el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby"); }
      };
      ag.addEventListener("change", function () { if (ag.checked) flag(ag, false); });
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        flag(em, false); flag(ag, false);
        var v = (em.value || "").trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
          msg.textContent = "Please enter a valid email."; flag(em, true); em.focus(); return;
        }
        if (!ag.checked) {
          msg.textContent = "Please tick the box to join the list."; flag(ag, true); ag.focus(); return;
        }
        if (!endpoint) { msg.textContent = "Preview only: there's no form endpoint yet, so nothing was sent."; return; }
        btn.disabled = true;
        msg.textContent = "One moment…";
        fetch(endpoint, { method: "POST", headers: { Accept: "application/json" }, body: new URLSearchParams(new FormData(f)) })
          .then(function (r) {
            if (r.ok) replaceForm("That's it. We'll write once, when early access opens.").focus();
            else { msg.textContent = "That didn't go through. Try again in a minute."; btn.disabled = false; }
          })
          .catch(function () { msg.textContent = "That didn't go through. Try again in a minute."; btn.disabled = false; });
      });
    }
  }

  /* ---- "please reach real help first" opens the crisis answer ----------- */
  var safety = $("#safety");
  if (safety) {
    $$('a[href="#safety"]').forEach(function (a) {
      a.addEventListener("click", function () { safety.open = true; });
    });
    if (location.hash === "#safety") safety.open = true;
  }

  /* ---- pause every ambient loop (sparks, float, breathe) ---------------- */
  var mt = $(".motion-toggle");
  if (mt) {
    mt.hidden = false;
    mt.addEventListener("click", function () {
      var on = mt.getAttribute("aria-pressed") !== "true";
      document.documentElement.classList.toggle("still", on);
      mt.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ---- launch switch: real store links when they exist ------------------
     Until APP_STORE_URL / PLAY_URL are set, the badges say "Coming soon" and
     lead to the early-access list. When one or both are set, those badges
     become download links, the CTAs say "Download Ember", the copy names only
     the platforms that are live, and the list stays for the other one. */
  var storeUrl = { apple: cfg.APP_STORE_URL, play: cfg.PLAY_URL };
  $$("[data-store]").forEach(function (el) {
    var url = storeUrl[el.getAttribute("data-store")];
    if (!url) return;
    var a = document.createElement("a");
    a.className = el.className;
    a.href = url;
    a.rel = "noopener";
    a.setAttribute("data-store", el.getAttribute("data-store"));
    a.innerHTML = el.innerHTML;
    var small = $("small", a);
    if (small) small.textContent = el.getAttribute("data-store") === "apple" ? "Download on the" : "Get it on";
    var sr = $(".sr-only", a);
    if (sr) sr.remove();
    el.replaceWith(a);
  });
  if (storeUrl.apple || storeUrl.play) {
    var both = !!(storeUrl.apple && storeUrl.play);
    var where = both ? "iPhone and Android" : storeUrl.apple ? "iPhone" : "Android";
    $$("[data-cta]").forEach(function (b) { b.textContent = "Download Ember"; });
    var pill = $(".hero-pill");
    if (pill) pill.lastChild.textContent = "Now on " + where;
    $$("[data-launch]").forEach(function (el) {
      el.innerHTML = el.getAttribute("data-launch").replace("{where}", where);
    });
    var note = $(".store-note");
    if (note) note.remove();
    var row = $(".stores-center"), sf = $("#signup");
    if (row && sf) sf.parentNode.insertBefore(row, sf);   // the store row leads once anything is live
    if (both && sf) sf.remove();                          // nothing left to wait for
  }

  /* ---- snap carousels: dots follow the rail, dots move the rail --------- */
  function wireRail(rail, dotsWrap) {
    if (!rail || !dotsWrap) return;
    var dots = $$("button", dotsWrap);
    var mark = function (i) {
      dots.forEach(function (d, k) {
        d.classList.toggle("on", k === i);
        d.setAttribute("aria-current", k === i ? "true" : "false");
      });
    };
    var tick = false;
    rail.addEventListener("scroll", function () {
      if (tick) return;
      tick = true;
      setTimeout(function () {
        tick = false;
        var kids = rail.children, best = 0, bd = 1e9;
        var mid0 = rail.scrollLeft + rail.clientWidth / 2;
        for (var z = 0; z < kids.length; z++) {
          var mid = kids[z].offsetLeft + kids[z].offsetWidth / 2;
          var dd = Math.abs(mid - mid0);
          if (dd < bd) { bd = dd; best = z; }
        }
        mark(best);
      }, 80);
    }, { passive: true });
    dots.forEach(function (d, k) {
      d.addEventListener("click", function () {
        var kid = rail.children[k];
        if (!kid) return;
        var pad = parseFloat(getComputedStyle(rail).scrollPaddingLeft) || 0;
        rail.scrollTo({ left: kid.offsetLeft - pad, behavior: reduce ? "auto" : "smooth" });
      });
    });
    mark(0);
  }


  /* ---- "how it works" ----------------------------------------------------
     Desktop: the section holds still while you scroll through the steps.
     Each new screen blooms open from the button you'd tap on the one before
     (a CSS transition on a registered custom property, so it is time-based
     and never stutters with the scroll; scrolling back plays it in reverse).
     The step bar fills with the scroll itself, so the page never feels
     stuck between screens. Phones and short windows: one step per swipe. */
  var story = $("#story");
  if (story) {
    try { initStory(story); }
    catch (e) {
      /* never leave the section half-built: the plain steps are readable */
      story.classList.remove("live", "m");
      if (window.console) console.error(e);
    }
  }

  function initStory(story) {
    var list = $(".steps", story),
        steps = $$(".step", story),
        stack = $(".story-stack", story),
        faces = $$(".story-face", story),
        halo = $(".story-halo", story),
        N = steps.length,
        cur = -1, queued = false, mBox = null;
    if (!list || !stack || N < 2 || faces.length !== N) throw new Error("the story markup has changed");

    /* without animatable custom properties the bloom can't run: cross-fade */
    if (!(window.CSS && CSS.registerProperty)) story.classList.add("fade");

    var span = function () { return Math.max(story.offsetHeight - innerHeight, 1); };

    /* the step bar: a segment per step, and a way to jump to one */
    var bar = document.createElement("div");
    bar.className = "story-dots";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Steps");
    var segs = steps.map(function (s, k) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Step " + (k + 1) + ": " + $("h3", s).textContent);
      b.addEventListener("click", function () {
        if (mBox) return;   // the swipe rail wires its own
        var top = story.getBoundingClientRect().top + scrollY;
        scrollTo({ top: top + span() * k / N + (k ? 2 : 0), behavior: reduce ? "auto" : "smooth" });
      });
      bar.appendChild(b);
      return b;
    });
    list.parentNode.insertBefore(bar, list);

    var show = function (i) {
      if (i === cur) return;
      var moved = cur >= 0;
      cur = i;
      steps.forEach(function (s, k) {
        s.classList.toggle("on", k === i);
        s.classList.toggle("past", k < i);
      });
      faces.forEach(function (f, k) {
        f.classList.toggle("on", k <= i);     // revealed, stacked in order
        f.classList.toggle("under", k < i);   // covered, sunk back
      });
      segs.forEach(function (b, k) {
        b.classList.toggle("on", k === i);
        if (k === i) b.setAttribute("aria-current", "step");
        else b.removeAttribute("aria-current");
      });
      /* the ember behind the phone warms as each screen opens */
      if (moved && halo && halo.animate && !reduce) {
        halo.animate([
          { opacity: 0.6, transform: "scale(1)" },
          { opacity: 1, transform: "scale(1.08)", offset: 0.35 },
          { opacity: 0.6, transform: "scale(1)" }
        ], { duration: 1600, easing: "ease-in-out" });
      }
    };

    var update = function () {
      queued = false;
      if (mBox) return;
      var p = clamp01(-story.getBoundingClientRect().top / span()) * N;
      var i = Math.min(N - 1, Math.floor(p));
      show(i);
      segs.forEach(function (b, k) {
        b.style.setProperty("--f", k < i ? "1" : k > i ? "0" : Math.min(1, p - i).toFixed(3));
      });
    };
    var queue = function () {
      if (!queued) { queued = true; requestAnimationFrame(update); }
    };

    /* first paint, or back from the carousel: land on the right step without
       replaying every transition on the way there */
    var settle = function () {
      story.classList.add("instant");
      cur = -1;
      update();
      void story.offsetWidth;
      setTimeout(function () { story.classList.remove("instant"); }, 60);
    };

    /* rebuild as a swipe carousel: one step and its screen per card */
    var toMobile = function () {
      story.classList.remove("live");
      mBox = document.createElement("div"); mBox.className = "m-story";
      var rail = document.createElement("div"); rail.className = "m-rail";
      steps.forEach(function (s, k) {
        var slide = document.createElement("div"); slide.className = "m-slide";
        var shell = document.createElement("div"); shell.className = "m-phone";
        var dev = document.createElement("div"); dev.className = "device";
        slide.appendChild(s);
        dev.appendChild(faces[k]); shell.appendChild(dev); slide.appendChild(shell);
        rail.appendChild(slide);
      });
      segs.forEach(function (b) { b.style.removeProperty("--f"); });
      mBox.appendChild(bar); mBox.appendChild(rail);
      list.parentNode.insertBefore(mBox, list.nextSibling);
      story.classList.add("m");
      wireRail(rail, bar);
    };
    var toDesktop = function () {
      steps.forEach(function (s) { list.appendChild(s); });
      faces.forEach(function (f) { stack.appendChild(f); });
      list.parentNode.insertBefore(bar, list);
      mBox.remove(); mBox = null;
      story.classList.remove("m");
      story.classList.add("live");
      settle();
    };

    var mq = matchMedia("(max-width: 900px), (max-height: 560px)");
    var layoutMode = function () {
      if (mq.matches && !mBox) toMobile();
      else if (!mq.matches && mBox) toDesktop();
    };
    if (mq.addEventListener) mq.addEventListener("change", layoutMode);
    else if (mq.addListener) mq.addListener(layoutMode);
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);

    if (mq.matches) toMobile();
    else { story.classList.add("live"); settle(); }
  }

  /* follow a reduced-motion change made while the page is open */
  var onReduce = function () { reduce = rmq.matches; };
  if (rmq.addEventListener) rmq.addEventListener("change", onReduce);
  else if (rmq.addListener) rmq.addListener(onReduce);
})();
