# shushot

[![Test and deploy](https://github.com/kunalm01/shushot/actions/workflows/pages.yml/badge.svg)](https://github.com/kunalm01/shushot/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Cover phone numbers, ID numbers, keys and faces in a screenshot before you share it. Nothing leaves your browser.**

![A chat screenshot before and after shushot: the phone number, PIN code, UPI ID, card number, PAN, email address, QR code and avatar are covered with solid bars](docs/before-after.png)

**Live demo:** [kunalm01.github.io/shushot](https://kunalm01.github.io/shushot/) (press **Try sample screenshots** to see it work on fake data)

## Why

A screenshot is the fastest way to show someone a bug, a booking or a bank transfer, and it usually carries more than intended: a phone number in a chat, an AWS key in a terminal, a face in the corner, a GPS position in the file. Covering those by hand is slow and easy to get wrong. Online redaction tools fix the speed but ask you to upload the very image you are trying to protect.

shushot reads the screenshot on your own device, finds the sensitive parts and covers them. You review what it found, add anything it missed, and download or copy the result.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/review-dark.png" />
  <img src="docs/review-light.png" alt="The review screen: a chat screenshot with coloured outlines around each finding, and a panel listing them by category with tick boxes, cover styles and download buttons" />
</picture>

## What it finds

Text is read with OCR in English and Hindi (Hindi can be switched off in Rules for speed). Formats with a check digit are only reported when the check digit is right, which keeps false alarms down. Values that look like many other things, such as a six-digit PIN code or a passport number, need a label nearby to be covered by default; without one they are listed as "possible" and left unticked.

| Category              | What                                                                                                                                                                                                                                    | How it is checked                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Phone numbers         | Indian mobiles and landlines with STD codes, international numbers                                                                                                                                                                      | Real numbering plans, via libphonenumber-js                                         |
| Postal codes          | Indian PIN, US ZIP and ZIP+4, UK postcodes                                                                                                                                                                                              | PINs need address words nearby; ZIPs need a state; UK shape rules                   |
| Indian IDs            | Aadhaar and Aadhaar VID, PAN, GSTIN, passport, vehicle plates, voter ID (EPIC)                                                                                                                                                          | Verhoeff for Aadhaar, mod 36 for GSTIN, holder type for PAN, state codes for plates |
| Financial             | Card numbers with network, CVV, IFSC, bank account numbers, UPI IDs                                                                                                                                                                     | Luhn and network prefixes; accounts need an "A/c" or "Account" label                |
| Contact and identity  | Emails, dates of birth, and names or words you add yourself                                                                                                                                                                             | Birth dates need a DOB label; your words match despite OCR misreads                 |
| Developer secrets     | AWS account IDs, ARNs and access keys, API keys (`sk-`, `ghp_`, `gho_`, `github_pat_`, `xoxb-`, `xoxp-`, `AIza`, `AKIA`, `ASIA`), JWTs, PEM private keys, random-looking tokens, IPv4 and IPv6, URLs with passwords or token parameters | Prefixes, decoded JWT headers, entropy, valid IP ranges                             |
| Faces                 | Photos and avatars down to about 40 px                                                                                                                                                                                                  | MediaPipe face detector, scanned in tiles and confirmed at several crops            |
| QR codes and barcodes | Payment, login and tracking codes                                                                                                                                                                                                       | The browser's BarcodeDetector, or zxing-wasm where there is none                    |

Then you decide. Tick or untick each finding, switch a whole category on or off for every screenshot at once, drag on the image to cover anything else, and undo or redo any step. Covers can be a solid bar (the default), blur, pixelation or a label such as `[PHONE]`. Blur and pixelation can sometimes be reversed on text, so the app says so when you pick them.

Several screenshots can be handled together with the same rules, and downloaded as one ZIP or one by one. Words to hide and category choices can be saved as named rules in your browser.

![A recording of the review flow: a screenshot is dropped in, read, reviewed, previewed with labels and downloaded](docs/review.gif)

## Privacy

- **No uploads.** Text recognition, face detection and code reading run in your browser, in Web Workers, from files this site serves. The page's Content-Security-Policy (`default-src 'none'`, `connect-src 'self'`) stops the page from contacting any other site. That policy does not reach into workers, which matters because MediaPipe, the face detection library, sends usage metrics to Google from inside one. The detection worker therefore refuses requests to other sites, so those metrics are never sent. An end-to-end test waits past MediaPipe's one minute timer after an analysis and fails if any request leaves the site.
- **Flattened pixels.** Covers are painted into a new image, so there is no hidden layer and the covered text is gone. The tests read each export back with OCR and check, pixel by pixel, that every pixel of the sensitive text is covered.
- **Metadata removed.** Exports are re-encoded from the pixels, which drops EXIF data such as GPS location, camera model and capture time. shushot tells you what the original carried.
- **Nothing kept.** Images stay in the tab's memory. Only your saved rules and theme go into local storage, and the app works when storage is blocked.
- **Works offline.** After the first visit a service worker keeps the app and its models (about 27 MB, downloaded once), and it can be installed as an app.

## Limits

OCR is good but not perfect. Very small, blurred or stylised text may be misread or missed, and so may faces that are tiny, turned away or partly hidden. Look over the preview before you share, and drag a box over anything shushot did not catch.

## Keyboard shortcuts

| Keys                                                                    | Action                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------ |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>V</kbd>                               | Paste screenshots                                                  |
| <kbd>O</kbd>                                                            | Choose images                                                      |
| <kbd>[</kbd> <kbd>]</kbd>                                               | Previous or next screenshot                                        |
| <kbd>P</kbd>                                                            | Switch between review and preview                                  |
| <kbd>B</kbd>                                                            | Add a box; arrow keys move it, Shift resizes it, Delete removes it |
| <kbd>Space</kbd>                                                        | Cover or uncover the focused item                                  |
| <kbd>1</kbd> to <kbd>4</kbd>                                            | Solid, blur, pixelate or label                                     |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd>, add <kbd>Shift</kbd> to redo | Undo and redo                                                      |
| <kbd>C</kbd>                                                            | Copy the covered image                                             |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>S</kbd>                               | Download (a ZIP when there are several)                            |
| <kbd>?</kbd>                                                            | Show all shortcuts                                                 |

## How it works

```
src/lib/      detection, checksums, OCR word model, pixel effects, metadata reader, ZIP writer, review state (pure, unit tested)
src/worker/   the detection worker: text detectors, faces, QR codes and barcodes
src/app/      OCR pool, analysis pipeline, cover rendering and export
src/ui/       viewer, findings panel, screenshot strip, rules dialog
scripts/      build, dev server, fixture and screenshot generators
```

Each screenshot goes through face and code detection first, then OCR with code areas blanked out so their patterns are not read as text. OCR word boxes are corrected against the pixels, because Tesseract sometimes cuts the last character short. Detectors search the recognised text and report character ranges, which become cover rectangles for just those characters, even inside a longer word. Overlapping matches are resolved so each value is reported once.

The app is plain JavaScript modules. esbuild bundles it and copies tesseract.js, its English and Hindi data, the MediaPipe face model and zxing-wasm into the site, so nothing is fetched from a CDN.

## Run locally

Requires Node 20.19 or newer.

```bash
npm install
npm start
```

Then open http://localhost:8080. `npm start` rebuilds `dist/` when sources change. `npm run build` makes a one-off build.

## Run the tests

```bash
npm test
npm run lint
npx playwright install chromium
npm run test:e2e
```

Unit tests (`node:test`) cover every detector with true positives, near misses such as a wrong check digit or length, OCR noise and matches that span several words. End-to-end tests (Playwright) load fake screenshots, check the findings, toggle and undo, draw boxes, export in every style, confirm with OCR and a pixel check that covered text is gone and metadata is stripped, check the CSP, and run analysis offline.

Every fixture is made from invented data by `npm run fixtures`: obviously fake names, `example.com` addresses, documentation IP ranges, AWS's documented example IDs and card numbers published for testing. Faces are drawn avatars. Indian mobile numbers have no reserved fictional range, so the fixtures use a common placeholder pattern. The README images come from the running app with `npm run screenshot`.

## Credits

[tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0), [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its BlazeFace model (Apache 2.0), [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js) (MIT) and [IBM Plex](https://github.com/IBM/plex) (SIL Open Font License). Their licences ship with the site in `vendor/` and `fonts/`.

## License

[MIT](LICENSE)
