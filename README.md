# shushot

**For anyone about to share a screenshot: it covers phone numbers, ID numbers, keys and faces first, and nothing leaves your browser.**

**[Try it live](https://kunalm01.github.io/shushot/)** · [![Test and deploy](https://github.com/kunalm01/shushot/actions/workflows/pages.yml/badge.svg)](https://github.com/kunalm01/shushot/actions/workflows/pages.yml)

![A made-up chat screenshot before and after shushot: the phone number, PIN code, UPI ID, card number, PAN, email address, QR code and avatar are covered](docs/before-after.png)

## How it works

```mermaid
flowchart TB
    subgraph FIND["<b>Your screenshot, read in your browser</b>: never uploaded"]
        direction LR
        A["1. Find faces,<br/>QR codes, barcodes"] --> B["2. Read the text<br/>English and Hindi"] --> C["3. Spot numbers,<br/>IDs and keys"]
    end
    FIND --> R["4. <b>You review</b>: tick, untick, draw more"]
    R --> OUT["5. <b>A new image</b>: covered, metadata removed"]
```

**The one design decision that matters:** everything runs on your device, because a tool that hides private data should not ask you to upload it. The text reader, face model and code reader are served by the site itself, about a 13 MB download the first time, and work offline after that.

## What it shows

Every name and number in these pictures is made up.

**Review before anything changes.** Each find is outlined and listed, so you decide what gets covered.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/review-dark.png" />
  <img src="docs/review-light.png" alt="The review screen: coloured outlines on each find and a panel listing them by category with tick boxes" />
</picture>

**A terminal, exported.** Cloud keys, API keys, a login token and IP addresses, each replaced by a label.

![A terminal screenshot with keys, account IDs, tokens and IP addresses covered by labels](docs/terminal-covered.png)

**A profile page, exported.** Indian ID numbers, bank details, a face and a barcode. The name stays unless you add it to your own list of words to hide.

![A customer profile with face, barcode, date of birth, phone, email, ID and bank numbers covered by labels](docs/profile-covered.png)

Covers can be a solid bar, blur, pixels or a label. Several screenshots can be done together and saved as one ZIP.

## Limits

- Text is read by OCR. Small, blurred or stylised text can be missed, and so can small or turned faces. Look over the preview before you share.
- Some values, such as a passport number or an Indian PIN code, look like many other things. They are covered by default only with a label or address nearby.
- Blur and pixels can sometimes be reversed on text. Solid, the default, cannot.
- Phone, postal and ID rules lean towards India, with some US, UK and international formats.

## Run it

Node 20.19 or newer.

```bash
npm install
npm start        # then open http://localhost:8080
```

<details>
<summary>Everything it looks for, privacy checks, shortcuts and tests</summary>

| Category              | What                                                                                                  | How it is checked                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Phone numbers         | Indian mobiles and landlines, international numbers                                                   | Numbering plans, via libphonenumber-js                       |
| Postal codes          | Indian PIN, US ZIP, UK postcodes                                                                      | Address words, a state, or the UK shape                      |
| Indian IDs            | Aadhaar, PAN, GSTIN, passport, vehicle plates, voter ID                                               | Check digits for Aadhaar and GSTIN, shape rules for the rest |
| Financial             | Card numbers, CVV, IFSC, bank accounts, UPI IDs                                                       | Luhn check for cards; accounts need a label                  |
| Contact and identity  | Emails, dates of birth, your own words                                                                | Birth dates need a label                                     |
| Developer secrets     | AWS IDs and keys, API keys, JWTs, private keys, random-looking tokens, IP addresses, secrets in links | Known prefixes, decoded headers, randomness, valid IP ranges |
| Faces                 | Photos and avatars                                                                                    | MediaPipe face detector                                      |
| QR codes and barcodes | Payment, login and tracking codes                                                                     | The browser's detector, or zxing-wasm                        |

**Privacy**

- The page's Content-Security-Policy stops it contacting other sites. MediaPipe tries to send usage metrics from a background worker, which that policy does not reach, so the worker refuses requests to other sites.
- An end-to-end test waits a minute after an analysis and fails if any request left the site.
- Covers are painted into the pixels of a new image, so there is no layer to peel off. Re-encoding drops EXIF data such as GPS location.
- Screenshots are never stored. Your theme and rules, including words you ask it to hide, are kept in this browser.

**Keyboard shortcuts**

| Keys                                                                    | Action                                                   |
| ----------------------------------------------------------------------- | -------------------------------------------------------- |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>V</kbd>, <kbd>O</kbd>                 | Paste or choose images                                   |
| <kbd>[</kbd> <kbd>]</kbd>                                               | Previous or next screenshot                              |
| <kbd>P</kbd>                                                            | Review or preview                                        |
| <kbd>B</kbd>                                                            | Add a box; arrows move it, Shift resizes, Delete removes |
| <kbd>Space</kbd>                                                        | Cover or uncover the focused item                        |
| <kbd>1</kbd> to <kbd>4</kbd>                                            | Solid, blur, pixelate, label                             |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd>, add <kbd>Shift</kbd> to redo | Undo and redo                                            |
| <kbd>C</kbd>, <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>S</kbd>                 | Copy or download                                         |
| <kbd>?</kbd>                                                            | All shortcuts                                            |

**Tests** (Node 22, as CI uses)

```bash
npm test
npm run lint
npx playwright install chromium
npm run test:e2e
```

**Code map:** `src/lib` detection and pixel effects, `src/worker` faces, codes and text detectors, `src/app` OCR and export, `src/ui` screens. `npm run screenshot` rebuilds the chat and review pictures from the running app using made-up samples.

</details>

## Credits

[tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0), [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its BlazeFace model (Apache 2.0), [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js) (MIT) and [IBM Plex](https://github.com/IBM/plex) (SIL Open Font License). Their licences ship with the site in `vendor/` and `fonts/`.

[MIT licence](LICENSE)
