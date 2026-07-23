# Ember

Landing page for Ember.

## Running it locally

Serve the folder over HTTP - do not open `index.html` from the file system. The hero reads the pixels of `assets/heart.png` to build the 3D heart, and a browser blocks that read on a `file://` page (`The canvas has been tainted by cross-origin data`).

```
python -m http.server 5173
```

Then open http://localhost:5173.

## Before sharing the link

Open `index.html` and set the two values in `window.EMBER_CONFIG`:

- `FORM_ENDPOINT` - a form URL (for example from Formspree) that receives the email. Until this is set, the signup button is disabled and the form shows "The list opens very soon" (and a warning is logged to the console).
- `CONTACT_EMAIL` - the address people write to about their data, shown on the Privacy page.

## Files

- `index.html` - the page and the 3D heart
- `privacy.html`, `terms.html` - cover this website only, not the app
- `assets/` - heart and sky images
