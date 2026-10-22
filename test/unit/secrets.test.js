import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jwtHeaderValid, validIPv4, validIPv6 } from '../../src/lib/detectors/secrets.js';
import { looksRandom, shannonEntropy } from '../../src/lib/entropy.js';
import { findIn, firstOf, textsOf } from '../helpers/detect.js';
import { AWS, fakeJwt, fakePem, fakeToken, seededChars } from '../helpers/fake.js';

test('AWS access key IDs and secret keys', () => {
  assert.deepEqual(textsOf(`aws_access_key_id = ${AWS.accessKeyId}`, 'awsKey'), [AWS.accessKeyId]);
  assert.deepEqual(textsOf(`aws_secret_access_key = ${AWS.secretAccessKey}`, 'awsSecret'), [
    AWS.secretAccessKey,
  ]);
  assert.deepEqual(textsOf(`id ${AWS.accessKeyId.slice(0, 19)}`, 'awsKey'), [], 'too short');
  assert.deepEqual(textsOf(`value ${AWS.secretAccessKey}`, 'awsSecret'), [], 'a secret key needs its label');
});

test('AWS account IDs next to a label, or in the console dashed form', () => {
  assert.deepEqual(textsOf(`Account ID: ${AWS.accountId}`, 'awsAccount'), [AWS.accountId]);
  assert.deepEqual(textsOf('Signed in 1111-2222-3333', 'awsAccount'), ['1111-2222-3333']);
  assert.deepEqual(textsOf(`Order ${AWS.accountId}`, 'awsAccount'), []);
  assert.deepEqual(textsOf('Account 1234567890123', 'awsAccount'), [], 'thirteen digits');
});

test('ARNs are covered whole, without a separate account ID finding', () => {
  const arn = `arn:aws:iam::${AWS.accountId}:user/test-user`;
  const found = findIn(`Principal ${arn}`);
  assert.deepEqual(
    found.map((f) => [f.type, f.text]),
    [['arn', arn]],
  );
  assert.deepEqual(textsOf('arn:aws:s3:::amzn-s3-demo-bucket/key', 'arn'), [
    'arn:aws:s3:::amzn-s3-demo-bucket/key',
  ]);
});

test('API keys with provider prefixes', () => {
  const keys = {
    'OpenAI-style secret key': fakeToken(['sk', '-proj-'], 40, 1),
    'Anthropic API key': fakeToken(['sk', '-ant-', 'api03-'], 40, 2),
    'GitHub personal access token': fakeToken(['gh', 'p_'], 36, 3),
    'GitHub OAuth token': fakeToken(['gh', 'o_'], 36, 4),
    'GitHub fine-grained token': `${fakeToken(['github', '_pat_'], 22, 5)}_${seededChars(59, 6)}`,
    'Slack bot token': fakeToken(['xo', 'xb-', '000000000000-'], 24, 7),
    'Slack user token': fakeToken(['xo', 'xp-', '000000000000-'], 24, 8),
    'Google API key': fakeToken(['AI', 'za'], 35, 9),
    'Stripe secret key': fakeToken(['sk', '_test_'], 24, 10),
  };
  for (const [detail, key] of Object.entries(keys)) {
    const found = firstOf(`export KEY=${key}`, 'apiKey');
    assert.equal(found?.text, key, detail);
    assert.equal(found.detail, detail);
  }
  assert.deepEqual(textsOf(fakeToken(['gh', 'p_'], 20, 3), 'apiKey'), [], 'GitHub tokens are 36 characters');
  assert.deepEqual(textsOf('ask-me-anything', 'apiKey'), []);
});

test('ASIA temporary keys are AWS keys', () => {
  const key = fakeToken(['AS', 'IA'], 16, 11).toUpperCase();
  assert.deepEqual(textsOf(key, 'awsKey'), [key]);
});

test('JWTs with a decodable header', () => {
  const jwt = fakeJwt();
  assert.ok(jwtHeaderValid(jwt));
  const found = firstOf(`Authorization: Bearer ${jwt}`, 'jwt');
  assert.equal(found.text, jwt);
  assert.ok(found.confidence > 0.9);
  assert.equal(jwtHeaderValid('eyJub3Rqc29u.eyJhIjoxfQ.sig'), false);
});

test('a JWT that wrapped onto two lines is covered on both', () => {
  // A wrapped line runs to the edge of its block, so the second line is the shorter one.
  const jwt = fakeJwt();
  const cut = jwt.length - 30;
  const found = firstOf(`token ${jwt.slice(0, cut)}\n${jwt.slice(cut)}`, 'jwt');
  assert.equal(found.text.replace('\n', ''), jwt);
  assert.equal(found.boxes.length, 2);
});

test('PEM private key blocks, complete or cut off', () => {
  const pem = fakePem(3);
  const full = firstOf(['config:', ...pem, 'done'].join('\n'), 'privateKey');
  assert.equal(full.boxes.length, 5);
  assert.match(full.detail, /5 lines/);
  const cut = firstOf(pem.slice(0, 3).join('\n'), 'privateKey');
  assert.equal(cut.boxes.length, 3);
  assert.deepEqual(textsOf('-----BEGIN PUBLIC KEY-----', 'privateKey'), []);
});

test('values after secret labels, but not placeholders', () => {
  assert.deepEqual(textsOf('password: hunter2024', 'secret'), ['hunter2024']);
  assert.deepEqual(textsOf('DB_PASSWORD="s3cr3t-Value"', 'secret'), ['s3cr3t-Value']);
  assert.deepEqual(textsOf('api_key=abc123xyz789', 'secret'), ['abc123xyz789']);
  assert.deepEqual(textsOf('password: ********', 'secret'), []);
  assert.deepEqual(textsOf('token: <redacted>', 'secret'), []);
  assert.deepEqual(textsOf('Card pin: 4821', 'secret'), ['4821']);
  assert.deepEqual(textsOf('pin: enabled', 'secret'), []);
});

test('random-looking tokens, with hex and wordy strings held back', () => {
  const token = seededChars(32, 42);
  assert.ok(looksRandom(token));
  assert.ok(firstOf(`session ${token}`, 'token').confidence >= 0.9);
  assert.ok(firstOf(token, 'token').confidence >= 0.7);
  assert.ok(firstOf('commit 9fceb02d0ae598e95dc970b74767f19372d61af8', 'token').confidence < 0.5);
  assert.equal(looksRandom('getUserProfileByIdentifierV2'), false);
  assert.equal(looksRandom('screenshot_2026_10_21_final.png'), false);
  assert.equal(looksRandom('aaaaaaaaaaaaaaaaaaaaaaa1'), false);
  assert.ok(shannonEntropy('abcd') === 2);
});

test('IPv4 addresses with valid octets', () => {
  assert.deepEqual(textsOf('server 192.0.2.44 is up', 'ipv4'), ['192.0.2.44']);
  assert.deepEqual(textsOf('allow 198.51.100.0/24', 'ipv4'), ['198.51.100.0/24']);
  assert.deepEqual(textsOf('ssh 203.0.113.9:22', 'ipv4'), ['203.0.113.9']);
  assert.ok(firstOf('lan 10.0.0.12', 'ipv4').confidence >= 0.8);
  assert.ok(firstOf('localhost 127.0.0.1', 'ipv4').confidence < 0.5);
  assert.deepEqual(textsOf('bad 192.0.2.256', 'ipv4'), []);
  assert.deepEqual(textsOf('bad 192.0.02.4', 'ipv4'), []);
  assert.deepEqual(textsOf('v1.2.3.4 release', 'ipv4'), []);
  assert.deepEqual(textsOf('version 10.0.19045.1', 'ipv4'), []);
  assert.ok(validIPv4('0.0.0.0'));
});

test('IPv6 addresses, full and compressed', () => {
  assert.deepEqual(textsOf('host 2001:db8::8a2e:370:7334', 'ipv6'), ['2001:db8::8a2e:370:7334']);
  assert.deepEqual(textsOf('2001:0db8:0000:0000:0000:ff00:0042:8329', 'ipv6'), [
    '2001:0db8:0000:0000:0000:ff00:0042:8329',
  ]);
  assert.deepEqual(textsOf('net 2001:db8:abcd::/48', 'ipv6'), ['2001:db8:abcd::/48']);
  assert.ok(validIPv6('::ffff:192.0.2.1'));
  assert.equal(validIPv6('2001:db8::1::2'), false);
  assert.deepEqual(textsOf('at 12:30:45 today', 'ipv6'), []);
  assert.deepEqual(textsOf('mac 00:1A:2B:3C:4D:5E', 'ipv6'), []);
});

test('URLs with credentials or token parameters cover only the secret part', () => {
  const login = firstOf('clone https://deploy:Pa55word@git.example.com/repo.git', 'urlSecret');
  assert.equal(login.text, 'deploy:Pa55word');
  const signed = findIn(
    'https://bucket.example.com/a.png?X-Amz-Credential=EXAMPLE123&X-Amz-Signature=abcdef0123456789&size=2',
  ).filter((f) => f.type === 'urlSecret');
  assert.deepEqual(
    signed.map((f) => f.text),
    ['EXAMPLE123', 'abcdef0123456789'],
  );
  assert.deepEqual(textsOf('https://example.com/reset?token=Zm9vYmFyYmF6', 'urlSecret'), ['Zm9vYmFyYmF6']);
  assert.deepEqual(textsOf('https://example.com/search?q=token&page=2', 'urlSecret'), []);
  assert.deepEqual(textsOf('https://user@example.com/path', 'urlSecret'), []);
});

test('a token cut short by an OCR misread is covered to the end of its word', () => {
  const jwt = fakeJwt();
  const broken = `${jwt.slice(0, -10)}@${jwt.slice(-9)}"`;
  const found = firstOf(`curl -H "Authorization: Bearer ${broken}`, 'jwt');
  assert.equal(found.text, broken.slice(0, -1));
});

test('file names made of words, dates and an extension are not tokens', () => {
  assert.deepEqual(textsOf('Project Notes_9_11_2026.md', 'token'), []);
  assert.deepEqual(textsOf('team-roadmap-2026-q3-final.docx', 'token'), []);
  assert.deepEqual(textsOf('backup_2026_10_22_0930.tar.gz', 'token'), []);
});

test('a random ID inside a link is found on its own', () => {
  const id = `1${seededChars(32, 77)}`;
  const found = firstOf(`files.example.com/drive/folders/${id}`, 'token');
  assert.equal(found.text, id);
  assert.equal(found.detail, 'Random ID in a link');
  const viaHttps = firstOf(`https://files.example.com/d/${id}/view?usp=sharing`, 'token');
  assert.equal(viaHttps.text, id);
  assert.deepEqual(
    textsOf('https://github.com/example-org/example-repo/actions/workflows/pages.yml', 'token'),
    [],
  );
});
