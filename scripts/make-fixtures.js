// Generates the fake screenshots used by the end-to-end tests, the in-app samples and the
// README images.
//
// Each scene is an HTML page filled with invented data from test/helpers/fake.js, rendered
// in headless Chromium. Faces are drawn avatars, not photos of anyone. QR codes and
// barcodes are generated with zxing-wasm. photo.jpg also gets an EXIF block with a GPS
// position so the tests can check that exports drop it.
//
// Usage: npm run fixtures
// Writes test/fixtures/*.png, test/fixtures/photo.jpg and test/fixtures/expected.json, and
// copies the PNG scenes to assets/samples/. expected.json lists, per image, the findings the
// app must report (by type, with the exact text or its prefix), strings that must not be
// readable in the export, and the on-screen rectangles of the sensitive values, which the
// tests use to check that every pixel of their text was covered.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { addExifToJpeg } from '../test/helpers/exif.js';
import {
  AWS,
  fakeAadhaar,
  fakeGstin,
  fakeJwt,
  fakeToken,
  groupFours,
  seededChars,
  TEST_CARDS,
} from '../test/helpers/fake.js';

// Scenes the app offers under "Try sample screenshots".
const SAMPLES = ['chat.png', 'terminal.png', 'profile.png'];
const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = path.join(root, 'test/fixtures');
const samples = path.join(root, 'assets/samples');

prepareZXingModule({
  overrides: {
    wasmBinary: await readFile(path.join(root, 'node_modules/zxing-wasm/dist/writer/zxing_writer.wasm')),
  },
});

async function code(text, format, scale) {
  const result = await writeBarcode(text, { format, scale });
  if (result.error) throw new Error(`${format}: ${result.error}`);
  // The SVG has a fixed size and no viewBox; add one so CSS can scale it without cropping.
  return result.svg
    .replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '')
    .replace(/<svg width="(\d+)" height="(\d+)"/, '<svg class="code" viewBox="0 0 $1 $2"');
}

/** A drawn face. `tone`, `hair` and `shirt` vary the look; nothing here depicts a real person. */
function avatar({
  tone = ['#f1c7a1', '#d9a079', '#b97a55'],
  hair = '#2b1d16',
  shirt = '#3c5a8a',
  bg = '#cfe3f2',
  long = false,
} = {}) {
  const id = Math.random().toString(36).slice(2, 8);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="avatar">
  <defs><radialGradient id="s${id}" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="${tone[0]}"/><stop offset="0.7" stop-color="${tone[1]}"/><stop offset="1" stop-color="${tone[2]}"/></radialGradient></defs>
  <rect width="200" height="200" fill="${bg}"/>
  ${long ? `<path d="M36 100c-6-50 24-78 64-78s70 28 64 78c2 30-4 60-8 74H44c-4-14-10-44-8-74z" fill="${hair}"/>` : ''}
  <path d="M30 200c6-38 36-56 70-56s64 18 70 56z" fill="${shirt}"/>
  <rect x="86" y="126" width="28" height="26" fill="${tone[2]}"/>
  <path d="M42 92c-4-46 28-70 58-70s64 22 58 70c-4-20-14-34-26-40-22 10-48 10-70 0-12 6-18 20-20 40z" fill="${hair}"/>
  <ellipse cx="100" cy="96" rx="44" ry="54" fill="url(#s${id})"/>
  <ellipse cx="57" cy="100" rx="7" ry="11" fill="${tone[1]}"/><ellipse cx="143" cy="100" rx="7" ry="11" fill="${tone[1]}"/>
  <path d="M56 70c10-26 76-30 88 0-14-12-26-16-44-16s-32 4-44 16z" fill="${hair}"/>
  <path d="M68 78q12-7 24 0M108 78q12-7 24 0" stroke="#3a2618" stroke-width="4" fill="none" stroke-linecap="round"/>
  <ellipse cx="80" cy="91" rx="9" ry="6" fill="#fff"/><ellipse cx="120" cy="91" rx="9" ry="6" fill="#fff"/>
  <circle cx="80" cy="91" r="4.5" fill="#3b2a20"/><circle cx="120" cy="91" r="4.5" fill="#3b2a20"/>
  <path d="M100 94c-3 12-7 18-7 22 0 4 4 5 7 5s7-1 7-5" stroke="#a8694a" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M84 128q16 12 32 0q-16 5-32 0z" fill="#b5524a"/>
</svg>`;
}

const AADHAAR = groupFours(fakeAadhaar());
const GSTIN = fakeGstin();
const OPENAI = fakeToken(['sk', '-proj-'], 40, 21);
const GITHUB = fakeToken(['gh', 'p_'], 36, 22);
const ACCESS_TOKEN = seededChars(28, 23);
const JWT = fakeJwt();

const FONT = `font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif;`;
const MONO = `font-family: 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace;`;

async function chatScene() {
  const qr = await code('upi://pay?pa=test.user@okaxis&pn=Test%20User&am=500', 'QRCode', 5);
  const html = `<style>
    body { margin: 0; ${FONT} background: #e9e4dc; }
    .phone { width: 760px; }
    .head { display: flex; align-items: center; gap: 16px; padding: 18px 24px; background: #1f6f5c; color: #fff; }
    .head .avatar { width: 64px; height: 64px; border-radius: 50%; }
    .head b { font-size: 22px; display: block; } .head span { font-size: 15px; opacity: .8; }
    .feed { display: flex; flex-direction: column; gap: 12px; padding: 22px 22px 28px; }
    .msg { max-width: 560px; padding: 12px 16px; border-radius: 14px; font-size: 19px; line-height: 1.4; background: #fff; color: #1b1b1b; box-shadow: 0 1px 1px rgba(0,0,0,.08); }
    .me { align-self: flex-end; background: #d6f5c9; }
    i { font-style: normal; }
    .time { display: block; margin-top: 4px; font-size: 13px; color: #6b6b6b; text-align: right; }
    .code { width: 190px; height: 190px; display: block; background: #fff; }
    .card { padding: 10px; }
  </style>
  <div class="phone" id="shot">
    <div class="head">${avatar({ long: true, hair: '#3a2a1e', shirt: '#b5524a', bg: '#f6d9b8' })}<div><b>Asha Verma</b><span>online</span></div></div>
    <div class="feed">
      <div class="msg">Hi! Here are the details for Saturday.<span class="time">10:41</span></div>
      <div class="msg">Call me on <i data-secret>+91 98765 43210</i> if the driver can't find the gate.<span class="time">10:41</span></div>
      <div class="msg">Address: Flat 12, Sunrise Apartments, MG Road, Pune <i data-secret>411001</i><span class="time">10:42</span></div>
      <div class="msg me">Great. Where should I send the deposit?<span class="time">10:44</span></div>
      <div class="msg">UPI <i data-secret>test.user@okaxis</i> or card <i data-secret>${groupFours(TEST_CARDS.visa)}</i><span class="time">10:45</span></div>
      <div class="msg card">${qr}<span class="time">10:45</span></div>
      <div class="msg">PAN is <i data-secret>ABCPK1234F</i> if you need it for the invoice.<span class="time">10:46</span></div>
      <div class="msg me">Sent. Mail the receipt to <i data-secret>sam.k@example.com</i> please.<span class="time">10:48</span></div>
    </div>
  </div>`;
  return {
    html,
    file: 'chat.png',
    expect: [
      { type: 'phone', text: '+91 98765 43210' },
      { type: 'pin', text: '411001' },
      { type: 'upi', text: 'test.user@okaxis' },
      { type: 'card', text: groupFours(TEST_CARDS.visa) },
      { type: 'pan', text: 'ABCPK1234F' },
      { type: 'email', text: 'sam.k@example.com' },
      { type: 'face' },
      { type: 'qr' },
    ],
    hidden: ['98765', '4111', 'ABCPK1234F', 'okaxis', 'sam.k@example.com'],
  };
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function terminalScene() {
  const secrets = [
    AWS.accessKeyId,
    AWS.secretAccessKey,
    OPENAI,
    GITHUB,
    JWT,
    ACCESS_TOKEN,
    '203.0.113.10',
    '2001:db8::42',
  ];
  const markSecrets = (text) =>
    secrets.reduce(
      (html, secret) => html.split(escapeHtml(secret)).join(`<i data-secret>${escapeHtml(secret)}</i>`),
      escapeHtml(text),
    );
  const lines = [
    ['p', '$ cat ~/.aws/credentials'],
    ['o', '[default]'],
    ['o', `aws_access_key_id = ${AWS.accessKeyId}`],
    ['o', `aws_secret_access_key = ${AWS.secretAccessKey}`],
    ['p', '$ aws sts get-caller-identity --query Account'],
    ['o', `"${AWS.accountId}"`],
    ['o', `Principal: arn:aws:iam::${AWS.accountId}:user/demo-user`],
    ['p', `$ export OPENAI_API_KEY=${OPENAI}`],
    ['p', `$ export GITHUB_TOKEN=${GITHUB}`],
    ['p', `$ curl -H "Authorization: Bearer ${JWT}"`],
    ['p', `$ curl "https://files.example.com/v1/report.pdf?access_token=${ACCESS_TOKEN}"`],
    ['p', '$ ssh deploy@203.0.113.10'],
    ['o', 'Connecting to 2001:db8::42 on port 22'],
  ];
  const html = `<style>
    body { margin: 0; background: #2b2d31; }
    .win { width: 1180px; border-radius: 12px; overflow: hidden; background: #16181d; box-shadow: 0 20px 50px rgba(0,0,0,.5); }
    .bar { height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #24262c; color: #9aa0aa; ${FONT} font-size: 14px; }
    .bar i { width: 13px; height: 13px; border-radius: 50%; display: inline-block; }
    i { font-style: normal; }
    pre { margin: 0; padding: 20px 24px 26px; ${MONO} font-size: 18px; line-height: 1.55; white-space: pre-wrap; word-break: break-all; color: #e6e6e6; }
    .p { color: #9fe2a6; } .o { color: #d7dae0; }
  </style>
  <div class="win" id="shot"><div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span style="margin-left:10px">deploy — zsh</span></div>
  <pre>${lines.map(([k, t]) => `<span class="${k}">${markSecrets(t)}</span>`).join('\n')}</pre></div>`;
  return {
    html,
    file: 'terminal.png',
    expect: [
      { type: 'awsKey', prefix: 'AKIA' },
      { type: 'awsSecret' },
      { type: 'awsAccount', text: AWS.accountId },
      { type: 'arn' },
      { type: 'apiKey', prefix: 'sk-proj-' },
      { type: 'apiKey', prefix: 'ghp_' },
      { type: 'jwt' },
      { type: 'urlSecret', prefix: ACCESS_TOKEN.slice(0, 6) },
      { type: 'ipv4', text: '203.0.113.10' },
      { type: 'ipv6', text: '2001:db8::42' },
    ],
    // Short slices only: expected.json is committed, and whole key-shaped strings in it
    // would trip secret scanners.
    hidden: ['IOSFODNN7', OPENAI.slice(8, 20), GITHUB.slice(4, 16), '203.0.113.10'],
  };
}

// Marks the sensitive part of a profile value: the whole value, or only the ZIP code or
// postcode at the end of an address.
function secretCell(value) {
  const postal = value.match(/^(.*?)(\d{5}|EC1A 1BB)$/);
  if (postal && value.includes(',')) return `${postal[1]}<i data-secret>${postal[2]}</i>`;
  return `<i data-secret>${value}</i>`;
}

async function profileScene() {
  const barcode = await code('5901234123457', 'EAN13', 3);
  const rows = [
    ['Name', 'Asha Verma'],
    ['जन्म तिथि / DOB', '14/08/1991'],
    ['Mobile', '+91 98765 43210'],
    ['Email', 'asha.verma@example.com'],
    ['Aadhaar', AADHAAR],
    ['PAN', 'ABCPK1234F'],
    ['GSTIN', GSTIN],
    ['Passport No.', 'K1234567'],
    ['Voter ID (EPIC)', 'ABC1234567'],
    ['Vehicle', 'MH 12 AB 1234'],
    ['Bank A/c No.', '001234567890'],
    ['IFSC', 'EXMP0001234'],
    ['US office', '1600 Example Ave, Springfield, IL 62704'],
    ['UK office', '1 Example Street, London EC1A 1BB'],
  ];
  const html = `<style>
    body { margin: 0; background: #eef1f5; ${FONT} }
    .card { width: 980px; padding: 32px 36px; background: #fff; display: grid; grid-template-columns: 180px 1fr; gap: 32px; }
    h1 { grid-column: 1 / -1; margin: 0; font-size: 28px; color: #18324d; }
    .side { display: grid; gap: 18px; align-content: start; }
    .side .avatar { width: 180px; height: 180px; border-radius: 12px; }
    table { border-collapse: collapse; width: 100%; font-size: 20px; }
    td { padding: 9px 0; border-bottom: 1px solid #e3e7ec; }
    td:first-child { width: 230px; color: #5a6675; }
    td:last-child { color: #141a21; font-weight: 500; }
    i { font-style: normal; }
    .code { width: 200px; height: auto; display: block; }
    .label { font-size: 13px; color: #5a6675; }
  </style>
  <div class="card" id="shot"><h1>Customer profile</h1>
  <div class="side">${avatar({ tone: ['#e2b38c', '#c48a62', '#9c6643'], hair: '#1d1612', shirt: '#2f6f5e', bg: '#dfe8f0' })}<div><div class="label">Member card</div>${barcode}</div></div>
  <table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${secretCell(v)}</td></tr>`).join('')}</table></div>`;
  return {
    html,
    file: 'profile.png',
    words: 'Asha Verma',
    expect: [
      { type: 'word', text: 'Asha Verma' },
      { type: 'dob', text: '14/08/1991' },
      { type: 'phone', text: '+91 98765 43210' },
      { type: 'email', text: 'asha.verma@example.com' },
      { type: 'aadhaar', text: AADHAAR },
      { type: 'pan', text: 'ABCPK1234F' },
      { type: 'gstin', text: GSTIN },
      { type: 'passport', text: 'K1234567' },
      { type: 'voterId', text: 'ABC1234567' },
      { type: 'plate', text: 'MH 12 AB 1234' },
      { type: 'account', text: '001234567890' },
      { type: 'ifsc', text: 'EXMP0001234' },
      { type: 'zip', text: '62704' },
      { type: 'postcode', text: 'EC1A 1BB' },
      { type: 'face' },
      { type: 'barcode' },
    ],
    hidden: ['ABCPK1234F', AADHAAR.slice(0, 9), 'K1234567', 'EXMP0001234'],
  };
}

function teamScene() {
  const people = [
    [
      'Asha Verma',
      'asha.verma@example.com',
      { long: true, hair: '#3a2a1e', shirt: '#b5524a', bg: '#f6d9b8' },
    ],
    [
      'Ravi Kumar',
      'ravi.kumar@example.com',
      { tone: ['#c99a74', '#a8744f', '#86573a'], hair: '#141010', shirt: '#2f6f5e' },
    ],
    [
      'Sam Taylor',
      'sam.taylor@example.org',
      { tone: ['#f6d2b8', '#e3ad8c', '#c98b67'], hair: '#8a5a2b', bg: '#dfe8f0' },
    ],
    [
      'Meera Iyer',
      'meera.iyer@example.net',
      {
        long: true,
        tone: ['#d9a77f', '#b97f58', '#94603f'],
        hair: '#1d1612',
        shirt: '#5b4a9e',
        bg: '#e6e1f5',
      },
    ],
    [
      'Jo Park',
      'jo.park@example.com',
      { tone: ['#f3d3b0', '#ddb08a', '#c08e68'], hair: '#2b2b2b', shirt: '#c9822c', bg: '#f3ead2' },
    ],
  ];
  const html = `<style>
    body { margin: 0; background: #fff; ${FONT} }
    .team { width: 1280px; padding: 28px 36px; }
    h1 { margin: 0 0 18px; font-size: 24px; color: #1b2430; }
    .row { display: flex; align-items: center; gap: 16px; padding: 12px 0; border-bottom: 1px solid #eceff3; font-size: 17px; }
    .avatar { width: 44px; height: 44px; border-radius: 50%; flex: none; }
    .name { width: 220px; font-weight: 600; color: #1b2430; }
    .mail { color: #4a5568; }
  </style>
  <div class="team" id="shot"><h1>Team directory</h1>
  ${people.map(([name, mail, look]) => `<div class="row">${avatar(look)}<span class="name">${name}</span><span class="mail"><i data-secret>${mail}</i></span></div>`).join('')}
  </div>`;
  return {
    html,
    file: 'team.png',
    expect: people.map(([, mail]) => ({ type: 'email', text: mail })),
    faces: people.length,
    hidden: ['ravi.kumar', 'meera.iyer'],
  };
}

// A browser's site-information button: a grey circle with two slider marks. Its two dots
// and lines are arranged like eyes and a mouth, so it tests that icons are not taken for faces.
const TUNE_ICON = `<svg class="tune" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#3c4043"/>
  <g stroke="#e3e3e3" stroke-width="2" stroke-linecap="round" fill="none"><path d="M9 12h7M21 20h2"/><circle cx="20" cy="12" r="2.6"/><circle cx="12" cy="20" r="2.6"/><path d="M16 20h-1"/></g></svg>`;

// A dark file browser: a share link with a random folder ID, file names built from words and
// dates (which must not be mistaken for secrets) and a small account avatar.
function filesScene() {
  const folderId = `1${seededChars(32, 41)}`;
  const files = [
    ['Deployment Runbook', 'Oct 5', 'Test User', '24 KB'],
    ['Meeting_notes_9_11_2026.md', 'Oct 3', 'Sam Taylor', '12 KB'],
    ['architecture-overview-v2.drawio', 'Sep 24', 'Jo Park', '27 KB'],
    ['release-checklist-2026-q3.docx', 'Sep 21', 'Test User', '53 KB'],
    ['Budget_FY2026_draft.xlsx', 'Sep 18', 'Meera Iyer', '1.9 MB'],
    ['onboarding-guide.pdf', 'Sep 12', 'Ravi Kumar', '15 KB'],
  ];
  const html = `<style>
    body { margin: 0; background: #1f1f1f; ${FONT} color: #e3e3e3; }
    .app { width: 1300px; }
    .bar { display: flex; align-items: center; gap: 14px; padding: 10px 18px; background: #2b2b2b; }
    .url { flex: 1; padding: 8px 16px; border-radius: 18px; background: #1f1f1f; font-size: 15px; color: #e3e3e3; }
    .bar .avatar { width: 30px; height: 30px; border-radius: 50%; }
    .nav { color: #9aa0a6; font-size: 20px; letter-spacing: 10px; }
    .tune { width: 34px; height: 34px; padding: 4px; border: 2px solid #8ab4f8; border-radius: 8px; }
    .crumbs { padding: 22px 28px 10px; font-size: 24px; }
    table { width: calc(100% - 56px); margin: 0 28px 24px; border-collapse: collapse; font-size: 15px; }
    th { text-align: left; font-weight: 500; color: #c4c7c5; padding: 10px 0; border-bottom: 1px solid #444; }
    td { padding: 13px 0; border-bottom: 1px solid #333; }
    td:first-child { color: #fff; }
  </style>
  <div class="app" id="shot">
    <div class="bar"><span class="nav">&larr; &rarr; &#8635;</span>${TUNE_ICON}<span class="url">files.example.com/drive/folders/<i data-secret>${folderId}</i></span>
      ${avatar({ tone: ['#f6d2b8', '#e3ad8c', '#c98b67'], hair: '#8a5a2b', bg: '#c9d8f0' })}</div>
    <div class="crumbs">Shared drives › Example Team › Engineering</div>
    <table><tr><th>Name</th><th>Date modified</th><th>Owner</th><th>File size</th></tr>
    ${files.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>
  </div>`;
  return {
    html,
    file: 'files.png',
    expect: [{ type: 'token', prefix: folderId.slice(0, 6) }],
    absent: files.map(([name]) => ({ type: 'token', text: name })),
    faces: 1,
    hidden: [folderId.slice(4, 16)],
  };
}

function photoScene() {
  const html = `<style>
    body { margin: 0; background: #c9b79c; ${FONT} }
    .note { width: 720px; padding: 40px 44px; background: #fff7b0; transform: rotate(-1.5deg); margin: 40px; box-shadow: 0 12px 30px rgba(0,0,0,.25); font-size: 28px; line-height: 1.5; color: #2a2a2a; }
    b { font-size: 32px; }
  </style>
  <div id="shot" style="padding: 10px"><div class="note"><b>House sitter notes</b><br>Wi-Fi password: hunter2024<br>Gate code pin: 4821<br>Vet: +44 20 7946 0018</div></div>`;
  return {
    html,
    file: 'photo.jpg',
    expect: [
      { type: 'secret', text: 'hunter2024' },
      { type: 'secret', text: '4821' },
      { type: 'phone', text: '+44 20 7946 0018' },
    ],
    hidden: ['hunter2024', '7946'],
    exif: { make: 'ExampleCam', model: 'Model 0', lat: 51.4769, lon: -0.0005 },
  };
}

async function main() {
  await mkdir(fixtures, { recursive: true });
  await mkdir(samples, { recursive: true });
  const browser = await chromium.launch();
  const manifest = {};
  try {
    const scenes = [
      await chatScene(),
      await terminalScene(),
      await profileScene(),
      teamScene(),
      filesScene(),
      photoScene(),
    ];
    for (const scene of scenes) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 1 });
      await page.setContent(`<!doctype html><meta charset="utf-8">${scene.html}`);
      await page.evaluate(() => document.fonts.ready);
      const secrets = await page.evaluate(() => {
        const origin = document.querySelector('#shot').getBoundingClientRect();
        return [...document.querySelectorAll('[data-secret]')].flatMap((node) =>
          [...node.getClientRects()].map((r) => ({
            x: Math.round(r.left - origin.left),
            y: Math.round(r.top - origin.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
          })),
        );
      });
      const target = path.join(fixtures, scene.file);
      const jpeg = scene.file.endsWith('.jpg');
      const shot = await page
        .locator('#shot')
        .screenshot({ type: jpeg ? 'jpeg' : 'png', quality: jpeg ? 90 : undefined });
      await writeFile(target, scene.exif ? addExifToJpeg(new Uint8Array(shot), scene.exif) : shot);
      await page.close();
      if (SAMPLES.includes(scene.file)) await copyFile(target, path.join(samples, scene.file));
      manifest[scene.file] = {
        words: scene.words ?? '',
        expect: scene.expect,
        hidden: scene.hidden,
        faces: scene.faces ?? null,
        absent: scene.absent ?? [],
        secrets,
      };
      console.log(`Saved ${path.relative(root, target)}`);
    }
  } finally {
    await browser.close();
  }
  await writeFile(path.join(fixtures, 'expected.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

try {
  await main();
} catch (error) {
  console.error(`Fixture generation failed: ${error.message}`);
  process.exit(1);
}
