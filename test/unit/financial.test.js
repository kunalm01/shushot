import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardNetwork } from '../../src/lib/detectors/financial.js';
import { firstOf, textsOf } from '../helpers/detect.js';
import { groupFours, TEST_CARDS } from '../helpers/fake.js';

test('card networks come from the prefix and length', () => {
  assert.equal(cardNetwork(TEST_CARDS.visa), 'Visa');
  assert.equal(cardNetwork(TEST_CARDS.mastercard), 'Mastercard');
  assert.equal(cardNetwork(TEST_CARDS.amex), 'American Express');
  assert.equal(cardNetwork(TEST_CARDS.discover), 'Discover');
  assert.equal(cardNetwork(TEST_CARDS.rupay), 'RuPay');
  assert.equal(cardNetwork('2223003122003222'), 'Mastercard');
  assert.equal(cardNetwork('41111111111111'), null, 'Visa does not issue 14 digits');
  assert.equal(cardNetwork('9111111111111111'), null);
});

test('card numbers in groups, run together or with hyphens', () => {
  const visa = groupFours(TEST_CARDS.visa);
  const found = firstOf(`Card ${visa} exp 12/30`, 'card');
  assert.equal(found.text, visa);
  assert.match(found.detail, /Visa/);
  assert.deepEqual(textsOf(TEST_CARDS.mastercard, 'card'), [TEST_CARDS.mastercard]);
  assert.deepEqual(textsOf(groupFours(TEST_CARDS.visa, '-'), 'card'), [groupFours(TEST_CARDS.visa, '-')]);
  assert.deepEqual(textsOf('Amex 3782 822463 10005', 'card'), ['3782 822463 10005']);
});

test('card near misses: wrong Luhn digit, wrong length, unknown network', () => {
  assert.deepEqual(textsOf('Card 4111 1111 1111 1112', 'card'), []);
  assert.deepEqual(textsOf('Card 4111 1111 1111 111', 'card'), []);
  assert.deepEqual(textsOf('Card 9111 1111 1111 1115', 'card'), []);
});

test('card numbers read through OCR noise', () => {
  assert.deepEqual(textsOf('Card 4lll 1111 1111 1111', 'card'), []);
  assert.deepEqual(textsOf('Card 4111 1111 1111 11l1', 'card'), ['4111 1111 1111 11l1']);
});

test('card security codes after a CVV label', () => {
  assert.deepEqual(textsOf('CVV: 123', 'cvv'), ['123']);
  assert.deepEqual(textsOf('CVC 4567', 'cvv'), ['4567']);
  assert.deepEqual(textsOf('Total 123', 'cvv'), []);
});

test('IFSC branch codes have a zero in fifth place', () => {
  assert.deepEqual(textsOf('IFSC: EXMP0001234', 'ifsc'), ['EXMP0001234']);
  assert.deepEqual(textsOf('Branch EXMPO001234', 'ifsc'), ['EXMPO001234'], 'zero read as O');
  assert.deepEqual(textsOf('IFSC EXMP1001234', 'ifsc'), []);
  assert.deepEqual(textsOf('ABCDOEFGHIJ', 'ifsc'), [], 'all letters with no label');
});

test('account numbers only next to an account label', () => {
  assert.deepEqual(textsOf('A/c No: 001234567890', 'account'), ['001234567890']);
  assert.deepEqual(textsOf('Account number\n50100123456789', 'account'), ['50100123456789']);
  assert.deepEqual(textsOf('Savings a/c 1234 5678 9012', 'account'), ['1234 5678 9012']);
  assert.deepEqual(textsOf('Order 001234567890', 'account'), []);
  assert.deepEqual(textsOf('Account 12345678', 'account'), [], 'eight digits is too short');
});

test('UPI IDs with known handles, and emails are not UPI IDs', () => {
  const upi = firstOf('Pay test.user@okaxis now', 'upi');
  assert.equal(upi.text, 'test.user@okaxis');
  assert.ok(upi.confidence >= 0.9);
  assert.deepEqual(textsOf('UPI 9876543210@ybl', 'upi'), ['9876543210@ybl']);
  assert.ok(firstOf('ping test@someteam', 'upi').confidence < 0.5);
  assert.deepEqual(textsOf('Mail test.user@example.com', 'upi'), []);
  assert.deepEqual(textsOf('Thanks @okaxis', 'upi'), [], 'a mention has no name before the @');
});
