# Dancing Laser control panel

One static web page that controls the Dancing Laser over Bluetooth: connect, see the status, switch tonight's show on or off, set the show length and pick a routine. No build step, no dependencies, no external requests.

It works only in **Chrome on Android** (it uses Web Bluetooth). Android asks for the passkey the first time; the page never sees it.

Files: `index.html` (page and styles), `app.js` (Bluetooth and screen), `codec.js` (bytes to values and back, no browser needed), `manifest.webmanifest` and `icon.svg` (so it can be added to the home screen).

## Run it locally

```bash
cd app
python3 -m http.server
```

Open `http://localhost:8000/` in Chrome on a computer to see the page (it shows "Bluetooth not supported" there). Web Bluetooth also works on `localhost` for an Android phone connected by USB debugging with port forwarding (`chrome://inspect`, "Port forwarding"). Otherwise use the published copy.

## Tests

```bash
node --test app/tests/*.test.mjs
```

These cover `codec.js` only. The Bluetooth link needs the board: see `docs/bench-test.md` Part F, items F12 and on.

## Where it is published

GitHub Pages, from the public repository `dancing-laser-app`: `https://<user>.github.io/dancing-laser-app/`. To publish, copy the files in `app/` (not `tests/`) into that repository. All links in the page are relative, so it works under that path.
