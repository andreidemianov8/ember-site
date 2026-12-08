"""Builds the policy pages from the Markdown in legal/.

    legal/privacy-policy.md    -> privacy.html   (the app's Privacy Policy)
    legal/terms-of-service.md  -> terms.html     (the app's Terms of Service)
    legal/summaries.md         -> legal.html     (the three plain-language summaries)

When a new version of a document arrives, replace the file in legal/ and run
    python tools/build_legal.py
The Markdown stays as written; three things are adjusted for the web: the
consent keys meant for the developers (`consent_memory`, ...) are left out of
the reader's text, {EFFECTIVE_DATE} is filled in, and emails and web addresses
become links. Standard library only.
"""
import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EFFECTIVE_DATE = "10 December 2026"

# section 4 of the privacy policy lists each consent by its key: readers get a name
CONSENT_NAMES = {
    "consent_process_health_data": "Talking with you",
    "consent_ai_read_messages": "Our AI provider",
    "consent_match_and_risk": "Matching and safety",
    "consent_memory": "Memory",
}


def strip_keys(text):
    """Leaves out the developer keys: ' (`elig_age_18`)', ' — `consent_x`, `consent_y`.'"""
    text = re.sub(r"\s*\((?:`[a-z0-9_]+`(?:,\s*)?)+\)", "", text)
    text = re.sub(r"\s+—\s+(?:`[a-z0-9_]+`(?:,\s*)?)+(?=\.|\s*\||$)", "", text)
    m = re.match(r"^`([a-z0-9_]+)`(\s*\([^)]*\))?\s+—\s+(.*)$", text)
    if m and m.group(1) in CONSENT_NAMES:   # "- `consent_x` (note) — text"
        note = m.group(2) or ""
        text = f"**{CONSENT_NAMES[m.group(1)]}**{note} — {m.group(3)}"
    return text


def inline(text):
    text = strip_keys(text.replace("{EFFECTIVE_DATE}", EFFECTIVE_DATE))
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', text)
    text = re.sub(r"(?<![\w.@/])([\w.+-]+@emberconnections\.com)", r'<a href="mailto:\1">\1</a>', text)
    text = re.sub(r"(?<![/\w])(www\.[a-z0-9.-]+\.[a-z]{2,})", r'<a href="https://\1" rel="noopener">\1</a>', text)
    return text


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", text).lower()).strip("-")


def to_html(md, title_class=""):
    """Markdown as these documents use it: headings, paragraphs, two-level
    lists, tables, rules. Returns (title, body)."""
    lines = md.replace("\r\n", "\n").split("\n")
    out, title, i = [], "", 0
    in_short = False

    def close_short():
        nonlocal in_short
        if in_short:
            out.append("</section>")
            in_short = False

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s or s == "---":
            i += 1
            continue
        if s.startswith("# "):
            title = s[2:].strip()
            i += 1
            continue
        if s.startswith("## "):
            close_short()
            text = inline(s[3:])
            if re.search(r"short version|in short", s, re.I) and "summaries" not in title_class:
                out.append('<section class="doc-short" aria-label="In short">')
                in_short = True
            out.append(f'<h2 id="{slugify(text)}">{text}</h2>')
            i += 1
            continue
        if s.startswith("### "):
            out.append(f"<h3>{inline(s[4:])}</h3>")
            i += 1
            continue
        if s.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            head, body = rows[0], rows[1:]
            out.append('<div class="doc-table"><table><thead><tr>' +
                       "".join(f'<th scope="col">{inline(c)}</th>' for c in head) + "</tr></thead><tbody>" +
                       "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body) +
                       "</tbody></table></div>")
            continue
        if s.startswith("- "):
            items = []   # (text, [subitems])
            while i < len(lines) and (lines[i].strip().startswith("- ") or not lines[i].strip()):
                raw = lines[i]
                if not raw.strip():
                    nxt = next((l for l in lines[i + 1:] if l.strip()), "")
                    if not nxt.strip().startswith("- "):
                        break
                    i += 1
                    continue
                if raw.startswith("  ") and items:
                    items[-1][1].append(raw.strip()[2:])
                else:
                    items.append((raw.strip()[2:], []))
                i += 1
            parts = []
            for text, subs in items:
                sub = "<ul>" + "".join(f"<li>{inline(x)}</li>" for x in subs) + "</ul>" if subs else ""
                parts.append(f"<li>{inline(text)}{sub}</li>")
            out.append("<ul>" + "".join(parts) + "</ul>")
            continue
        if re.fullmatch(r"\[[^\]]+\]", s):   # "[Read the full Privacy Policy]": a link placeholder
            out.append(f'<p class="doc-more">{s[1:-1]}</p>')
            i += 1
            continue
        # a paragraph: consecutive lines. Lines that each start with **Label:** stay separate
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r"(#|\||- |---)", lines[i].strip()):
            para.append(lines[i].strip())
            i += 1
        if all(p.startswith("**") for p in para) and len(para) > 1:
            out.append('<p class="doc-meta">' + "<br>".join(inline(p) for p in para) + "</p>")
        else:
            out.append(f"<p>{inline(' '.join(para))}</p>")
    close_short()
    return title, "\n  ".join(out)


PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title} — Ember</title>
<meta name="description" content="{description}">
<link rel="canonical" href="https://emberconnections.com/{file}">
<meta name="theme-color" content="#1b130f">
<meta name="color-scheme" content="dark">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="stylesheet" href="css/foundation.css">
<link rel="stylesheet" href="css/site.css">
</head>
<body>
<!-- Built by tools/build_legal.py from legal/{source}: edit that file, not this one. -->
<a class="skip" href="#main">Skip to content</a>
<header id="hd">
  <nav class="nav" aria-label="Primary">
    <a class="brand" href="index.html"><span class="orb" aria-hidden="true"></span><span>Ember</span></a>
    <a class="btn btn-ghost btn-sm" href="index.html">Back to the site</a>
  </nav>
</header>

<main id="main" class="doc">
  <h1>{h1}</h1>
  {scope}
  {body}
</main>

{footer}
</body>
</html>
"""


def footer(current):
    links = [("index.html", "Home"), ("privacy.html", "Privacy Policy"), ("terms.html", "Terms"),
             ("legal.html", "Policies in short"), ("website.html", "This website")]
    nav = "\n      ".join(
        f'<a href="{href}"{" aria-current=\"page\"" if href == current else ""}>{label}</a>' for href, label in links)
    return f"""<footer class="foot">
  <div class="wrap foot-inner">
    <a class="brand" href="index.html"><span class="orb" aria-hidden="true"></span><span>Ember</span></a>
    <nav aria-label="Footer">
      {nav}
    </nav>
    <p class="foot-tag">Made for honest, anonymous connection. © 2026 Ember.</p>
  </div>
</footer>"""


def build(source, file, h1, description, scope, link_more=None):
    title, body = to_html((ROOT / "legal" / source).read_text(encoding="utf-8"),
                          title_class="summaries" if source == "summaries.md" else "")
    for text, href in (link_more or {}).items():
        body = body.replace(f'<p class="doc-more">{text}</p>', f'<p class="doc-more"><a href="{href}">{text} →</a></p>')
    words = re.sub(r"<[^>]+>", "", h1)
    page = PAGE.format(title=html.escape(words), description=html.escape(description), file=file.replace(".html", ""),
                       source=source, h1=h1, scope=scope, body=body, footer=footer(file))
    (ROOT / file).write_text(page, encoding="utf-8", newline="\n")
    print(f"{file}: {len(page) // 1024} KB")


if __name__ == "__main__":
    build("privacy-policy.md", "privacy.html", "Privacy <em>Policy</em>",
          "How the Ember app handles your data: what we keep, why, where, for how long, and your rights.",
          '<p class="doc-scope">This is the privacy policy of the Ember app. Leaving your email on this website is covered by <a href="website.html">a separate, short notice</a>. Prefer the short version? <a href="legal.html">Ember\'s policies in short</a>.</p>')
    build("terms-of-service.md", "terms.html", "Terms of <em>Service</em>",
          "The terms for using the Ember app, including Ember Pro.",
          '<p class="doc-scope">These are the terms of the Ember app. Using this website and its early-access list is covered by <a href="website.html">a short notice of its own</a>. Prefer the short version? <a href="legal.html">Ember\'s policies in short</a>.</p>')
    build("summaries.md", "legal.html", "Our policies, <em>in short.</em>",
          "Ember's Terms, Privacy Policy and risk assessment, in plain language.",
          "",
          {"Read the full Terms of Service": "terms.html", "Read the full Privacy Policy": "privacy.html",
           "Contact us about this assessment: privacy@emberconnections.com": "mailto:privacy@emberconnections.com"})
