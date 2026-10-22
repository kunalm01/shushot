import { looksRandom } from '../entropy.js';
import { lineText } from '../text/document.js';
import { hasContext, matchAll } from './context.js';

/**
 * Developer secrets: AWS account IDs, ARNs and keys, API keys with well-known prefixes,
 * JSON Web Tokens, PEM private keys, values after labels like "password:", random-looking
 * tokens, IP addresses and URLs that carry credentials.
 *
 * Long tokens often wrap across lines in terminals and chat bubbles, so the token patterns
 * run on the unwrapped view, where a wrapped line joins the next one.
 */

const AWS_KEY_PREFIXES = 'AKIA|ASIA|ABIA|ACCA|AGPA|AIDA|AIPA|ANPA|ANVA|APKA|AROA|ASCA';
const AWS_KEY_ID = new RegExp(`\\b(?:${AWS_KEY_PREFIXES})[A-Z0-9]{16}\\b`, 'g');
const AWS_SECRET = /(?<![A-Za-z0-9/+])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=])/g;
const AWS_SECRET_WORDS = /aws_secret_access_key|secret[ _-]?access[ _-]?key|secretaccesskey|aws secret/i;
const AWS_ACCOUNT = /(?<![\d][ -]?)(?<!\d)(?:\d{12}|\d{4}-\d{4}-\d{4})(?![ -]?\d)/g;
const AWS_ACCOUNT_WORDS = /\b(aws|account|acct|account id|owner|principal|iam|arn)\b/i;
const ARN =
  /\barn:aws(?:-cn|-us-gov|-iso(?:-[a-z])?)?:[a-z0-9-]+:[a-z0-9-]*:(?:\d{12})?:[A-Za-z0-9_+=,.@\-/:*]+/g;

// Prefixes that providers put on their keys, so a match is a key whatever follows.
const PREFIXED_KEYS = [
  { re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, detail: 'Anthropic API key' },
  { re: /\bsk-(?!ant-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, detail: 'OpenAI-style secret key' },
  { re: /\bgithub_pat_[A-Za-z0-9]{20,}_[A-Za-z0-9]{40,}\b/g, detail: 'GitHub fine-grained token' },
  { re: /\bghp_[A-Za-z0-9]{36}\b/g, detail: 'GitHub personal access token' },
  { re: /\bgho_[A-Za-z0-9]{36}\b/g, detail: 'GitHub OAuth token' },
  { re: /\bgh[usr]_[A-Za-z0-9]{36}\b/g, detail: 'GitHub app token' },
  { re: /\bxoxb-[0-9A-Za-z-]{20,}/g, detail: 'Slack bot token' },
  { re: /\bxoxp-[0-9A-Za-z-]{20,}/g, detail: 'Slack user token' },
  { re: /\bxox[aers]-[0-9A-Za-z-]{20,}/g, detail: 'Slack token' },
  { re: /\bxapp-[0-9A-Za-z-]{20,}/g, detail: 'Slack app token' },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, detail: 'Google API key' },
  { re: /\b[sr]k_(?:live|test)_[0-9A-Za-z]{16,}\b/g, detail: 'Stripe secret key' },
];

const BEARER = /\bBearer ([A-Za-z0-9._~+/-]{16,}=*)/g;

// OCR sometimes reads a zero as "@", so the payload and signature accept it too.
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_@-]{5,}\.[A-Za-z0-9_@-]{10,}/g;

const PEM_BEGIN = /-*\s*BEGIN ((?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY( BLOCK)?\s*-*/;
const PEM_END = /END ((?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY/;
const PEM_BODY = /^[A-Za-z0-9+/=]{16,}$/;

// "password: hunter2", "api_key = ...". The value runs to the next space or quote.
const LABELLED =
  /(?<![A-Za-z])(password|passwd|pwd|pass|passphrase|secret|client[_ -]?secret|api[_ -]?key|apikey|access[_ -]?token|auth[_ -]?token|refresh[_ -]?token|token|private[_ -]?key|pin)(?![A-Za-z])"?\s?[:=]\s?["']?([^\s"',;]{4,})/gi;

// A token, or a whole link or path, so the random parts inside it can be checked one by one.
const TOKEN_OR_LINK =
  /(?<![A-Za-z0-9+/=_.~:?&#-])[A-Za-z0-9][A-Za-z0-9+/=_.~:?&#-]{19,}(?![A-Za-z0-9+/=_.~:?&#-])/g;
const TOKEN_WORDS =
  /\b(secret|token|key|password|passwd|pwd|api|auth|credential|bearer|private|session|cookie|signature|sig)\b/i;

const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?(?![\d.]*\d)/g;
const IPV6 =
  /(?<![0-9A-Fa-f:.])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:%[0-9A-Za-z]+)?(?:\/\d{1,3})?(?![0-9A-Fa-f:])/g;

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"'`]+/g;
const URL_SECRET_PARAMS = new Set([
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'auth',
  'authorization',
  'key',
  'api_key',
  'apikey',
  'api-key',
  'secret',
  'client_secret',
  'password',
  'pass',
  'pwd',
  'sig',
  'signature',
  'x-amz-signature',
  'x-amz-credential',
  'x-amz-security-token',
  'x-goog-signature',
  'x-goog-credential',
  'code',
  'session',
  'sessionid',
  'session_id',
  'sid',
  'jwt',
  'otp',
  'ticket',
]);

const PLACEHOLDER =
  /^(?:[*•x.#-]+|<[^>]*>|\{[^}]*\}|\$\{?[A-Z_]+\}?|redacted|hidden|changeme|example|null|undefined|none)$/i;

/** True for an IPv4 address with four octets from 0 to 255 and no leading zeros. */
export function validIPv4(value) {
  const parts = value.split('/')[0].split('.');
  return parts.length === 4 && parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}

/**
 * True for a valid IPv6 address: eight groups of up to four hex digits, or fewer groups with
 * one "::", optionally ending in a dotted IPv4 address.
 */
export function validIPv6(value) {
  let address = value.split('/')[0].split('%')[0];
  let groupsNeeded = 8;
  const lastColon = address.lastIndexOf(':');
  if (address.slice(lastColon + 1).includes('.')) {
    if (!validIPv4(address.slice(lastColon + 1))) return false;
    address = `${address.slice(0, lastColon + 1)}0`;
    groupsNeeded = 7;
  }
  const halves = address.split('::');
  if (halves.length > 2) return false;
  const groups = (part) => (part === '' ? [] : part.split(':'));
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  const all = [...head, ...tail];
  if (!all.every((g) => /^[0-9A-Fa-f]{1,4}$/.test(g))) return false;
  if (halves.length === 2) return all.length < groupsNeeded;
  return all.length === groupsNeeded;
}

function ipv4Kind(value) {
  const [a, b] = value.split('.').map(Number);
  if (a === 127 || a === 0 || a === 255) return { detail: 'Loopback or reserved', confidence: 0.3 };
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
    return { detail: 'Private network', confidence: 0.8 };
  }
  return { detail: 'Public address', confidence: 0.9 };
}

function decodeBase64Url(part) {
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return atob(padded);
  } catch {
    return null;
  }
}

/** True when the first part of a JWT decodes to a JSON header with an "alg" field. */
export function jwtHeaderValid(token) {
  const header = decodeBase64Url(token.split('.')[0]);
  if (!header) return false;
  try {
    return typeof JSON.parse(header).alg === 'string';
  } catch {
    return false;
  }
}

function detectAws(plain, unwrapped) {
  const found = [];
  for (const m of matchAll(AWS_KEY_ID, unwrapped.text)) {
    found.push({
      view: 'unwrapped',
      start: m.index,
      end: m.index + m[0].length,
      type: 'awsKey',
      confidence: 0.97,
    });
  }
  for (const m of matchAll(AWS_SECRET, unwrapped.text)) {
    const start = m.index;
    const end = start + m[0].length;
    if (!hasContext(unwrapped, start, end, AWS_SECRET_WORDS, { before: 48, above: 1 })) continue;
    found.push({ view: 'unwrapped', start, end, type: 'awsSecret', confidence: 0.96 });
  }
  for (const m of matchAll(AWS_ACCOUNT, plain.digits)) {
    const start = m.index;
    const end = start + m[0].length;
    const labelled = hasContext(plain, start, end, AWS_ACCOUNT_WORDS, { before: 40, after: 16, above: 1 });
    const dashed = m[0].includes('-');
    if (!labelled && !dashed) continue;
    found.push({ start, end, type: 'awsAccount', confidence: labelled ? 0.92 : 0.55 });
  }
  for (const m of matchAll(ARN, unwrapped.text)) {
    const service = m[0].split(':')[2];
    found.push({
      view: 'unwrapped',
      start: m.index,
      end: m.index + m[0].length,
      type: 'arn',
      detail: `${service.toUpperCase()} resource`,
      confidence: 0.95,
    });
  }
  return found;
}

function detectKeys(unwrapped) {
  const found = [];
  for (const { re, detail } of PREFIXED_KEYS) {
    for (const m of matchAll(re, unwrapped.text)) {
      found.push({
        view: 'unwrapped',
        start: m.index,
        end: m.index + m[0].length,
        type: 'apiKey',
        detail,
        confidence: 0.96,
      });
    }
  }
  for (const m of matchAll(BEARER, unwrapped.text)) {
    const start = m.index + m[0].length - m[1].length;
    found.push({
      view: 'unwrapped',
      start,
      end: m.index + m[0].length,
      type: 'secret',
      detail: 'Bearer token',
      confidence: 0.93,
    });
  }
  for (const m of matchAll(JWT, unwrapped.text)) {
    const valid = jwtHeaderValid(m[0]);
    found.push({
      view: 'unwrapped',
      start: m.index,
      end: m.index + m[0].length,
      type: 'jwt',
      detail: valid ? 'Header decodes' : 'JWT shape',
      // Two base64 JSON objects ("eyJ") joined by dots are distinctive even when OCR errors
      // stop the header from decoding.
      confidence: valid ? 0.97 : 0.94,
    });
  }
  return found;
}

// A private key block covers every line from BEGIN to END. When the screenshot cuts off
// before END, it covers BEGIN and the base64 lines that follow it.
function detectPrivateKeys(plain) {
  const found = [];
  const count = plain.lineStarts.length;
  for (let line = 0; line < count; line += 1) {
    if (!PEM_BEGIN.test(lineText(plain, line))) continue;
    let last = line;
    for (let next = line + 1; next < count; next += 1) {
      const text = lineText(plain, next).replace(/ /g, '');
      if (PEM_END.test(lineText(plain, next))) {
        last = next;
        break;
      }
      if (!PEM_BODY.test(text)) break;
      last = next;
    }
    const start = plain.lineStarts[line];
    const end = plain.lineStarts[last] + lineText(plain, last).length;
    found.push({ start, end, type: 'privateKey', detail: `${last - line + 1} lines`, confidence: 0.99 });
    line = last;
  }
  return found;
}

function detectLabelled(unwrapped) {
  const found = [];
  for (const m of matchAll(LABELLED, unwrapped.text)) {
    const value = m[2];
    if (PLACEHOLDER.test(value)) continue;
    // A PIN label only counts with digits after it, so "pin: enabled" is left alone. Other
    // values need six characters, which skips short words like "pass: none".
    if (m[1].toLowerCase() === 'pin' ? !/^\d{4,6}$/.test(value) : value.length < 6) continue;
    const start = m.index + m[0].length - value.length;
    found.push({
      view: 'unwrapped',
      start,
      end: start + value.length,
      type: 'secret',
      detail: `After "${m[1]}"`,
      confidence: 0.88,
    });
  }
  return found;
}

// The random-looking parts of a token: the whole token, or when it is a path or link that
// reads as words overall, the segments between its slashes and separators. A file ID inside
// a share link ("drive.example.com/folders/1vLU9Lfz...") is found this way.
function randomParts(token) {
  if (/[/?&=#:]/.test(token)) {
    const parts = [];
    let from = 0;
    for (const m of [...token.matchAll(/[/?&=#:]+/g), { index: token.length, 0: '' }]) {
      const value = token.slice(from, m.index).replace(/[.=]+$/, '');
      if (looksRandom(value)) parts.push({ offset: from, value, inLink: true });
      from = m.index + m[0].length;
    }
    // Base64 secrets contain slashes too; when no segment stands out, judge the whole token.
    if (parts.length || token.includes('://')) return parts;
  }
  return looksRandom(token) ? [{ offset: 0, value: token, inLink: false }] : [];
}

function detectTokens(unwrapped) {
  const found = [];
  for (const m of matchAll(TOKEN_OR_LINK, unwrapped.text)) {
    const token = m[0].replace(/[.=]+$/, '');
    if (token.includes('@')) continue;
    for (const part of randomParts(token)) {
      const start = m.index + part.offset;
      const end = start + part.value.length;
      const labelled = hasContext(unwrapped, start, end, TOKEN_WORDS, { before: 40, above: 1 });
      const hex = /^[0-9a-f]+$/i.test(part.value);
      // Bare hex strings are often commit hashes or checksums, which are rarely secret.
      const confidence = labelled ? 0.9 : hex ? 0.4 : 0.72;
      const detail = hex
        ? 'Hex string'
        : part.inLink
          ? 'Random ID in a link'
          : `${part.value.length} random characters`;
      found.push({ view: 'unwrapped', start, end, type: 'token', detail, confidence, exact: part.inLink });
    }
  }
  return found;
}

function detectNetwork(plain, unwrapped) {
  const found = [];
  for (const m of matchAll(IPV4, plain.text)) {
    if (!validIPv4(m[0])) continue;
    // "v1.2.3.4" and "version 10.0.19045.1" are version numbers.
    const before = plain.text.slice(Math.max(0, m.index - 9), m.index);
    if (/\b(?:v|ver\.?|version) ?$/i.test(before)) continue;
    found.push({ start: m.index, end: m.index + m[0].length, type: 'ipv4', ...ipv4Kind(m[0]) });
  }
  for (const m of matchAll(IPV6, plain.text)) {
    if (!m[0].includes('::') && (m[0].match(/:/g) ?? []).length < 7) continue;
    if (!validIPv6(m[0])) continue;
    const loopback = /^::1?(\/\d+)?$/.test(m[0]);
    found.push({
      start: m.index,
      end: m.index + m[0].length,
      type: 'ipv6',
      detail: loopback ? 'Loopback' : undefined,
      confidence: loopback ? 0.3 : 0.9,
    });
  }
  for (const m of matchAll(URL_PATTERN, unwrapped.text)) {
    const url = m[0].replace(/[).,;:!?\]]+$/, '');
    const base = m.index;
    const auth = /^https?:\/\/([^/?#@\s]+:[^/?#@\s]+)@/.exec(url);
    if (auth) {
      const start = base + url.indexOf(auth[1]);
      found.push({
        view: 'unwrapped',
        start,
        end: start + auth[1].length,
        type: 'urlSecret',
        detail: 'User name and password',
        confidence: 0.96,
      });
    }
    const query = url.search(/[?#]/);
    if (query < 0) continue;
    const params = /([?&#;])([^=&#;]+)=([^&#;]*)/g;
    let p;
    while ((p = params.exec(url.slice(query))) !== null) {
      const name = decodeName(p[2]);
      if (!URL_SECRET_PARAMS.has(name) || p[3].length < 4) continue;
      const start = base + query + p.index + p[1].length + p[2].length + 1;
      found.push({
        view: 'unwrapped',
        start,
        end: start + p[3].length,
        type: 'urlSecret',
        detail: `"${name}" parameter`,
        confidence: 0.92,
      });
    }
  }
  return found;
}

function decodeName(name) {
  try {
    return decodeURIComponent(name).toLowerCase();
  } catch {
    return name.toLowerCase();
  }
}

export const secrets = {
  id: 'secrets',
  detect({ plain, unwrapped }) {
    return [
      ...detectAws(plain, unwrapped),
      ...detectKeys(unwrapped),
      ...detectPrivateKeys(plain),
      ...detectLabelled(unwrapped),
      ...detectTokens(unwrapped),
      ...detectNetwork(plain, unwrapped),
    ];
  },
};
