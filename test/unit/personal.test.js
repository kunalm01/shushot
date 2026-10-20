import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCalendarDate, parseCustomWords } from '../../src/lib/detectors/personal.js';
import { editDistance, foldWord, fuzzyEquals } from '../../src/lib/fuzzy.js';
import { findIn, textsOf } from '../helpers/detect.js';

test('email addresses', () => {
  assert.deepEqual(textsOf('Write to asha.verma@example.com today', 'email'), ['asha.verma@example.com']);
  assert.deepEqual(textsOf('<test+tag@mail.example.org>', 'email'), ['test+tag@mail.example.org']);
  assert.deepEqual(textsOf('name@localhost', 'email'), []);
  assert.deepEqual(textsOf('see @example.com', 'email'), []);
});

test('dates of birth need a birth label before or above them', () => {
  assert.deepEqual(textsOf('DOB: 14/08/1991', 'dob'), ['14/08/1991']);
  assert.deepEqual(textsOf('Date of Birth 1991-08-14', 'dob'), ['1991-08-14']);
  assert.deepEqual(textsOf('Born on 14th August, 1991', 'dob'), ['14th August, 1991']);
  assert.deepEqual(textsOf('Birthday: Aug 14, 1991', 'dob'), ['Aug 14, 1991']);
  assert.deepEqual(textsOf('जन्म तिथि / DOB: 14/08/1991', 'dob'), ['14/08/1991']);
  assert.deepEqual(textsOf('Date of Birth\n14.08.1991', 'dob'), ['14.08.1991']);
  assert.deepEqual(textsOf('Year of Birth: 1991', 'dob'), ['1991']);
});

test('dates without a label, or impossible dates, are not birth dates', () => {
  assert.deepEqual(textsOf('Invoice date 14/08/1991', 'dob'), []);
  assert.deepEqual(textsOf('DOB: 31/02/1991', 'dob'), []);
  assert.deepEqual(textsOf('DOB: 14/13/1991', 'dob'), []);
  assert.deepEqual(textsOf('DOB: 14/08/1820', 'dob'), []);
});

test('date of birth through OCR noise', () => {
  assert.deepEqual(textsOf('DOB: l4/O8/1991', 'dob'), ['l4/O8/1991']);
});

test('calendar dates', () => {
  assert.ok(isCalendarDate('29', '2', '2024'));
  assert.equal(isCalendarDate('29', '2', '2023'), false);
  assert.ok(isCalendarDate('14', '8', '91'));
});

test('custom words parse one phrase per line or comma', () => {
  assert.deepEqual(parseCustomWords('Asha Verma\n  Project  Falcon , asha verma;;\n'), [
    'Asha Verma',
    'Project Falcon',
  ]);
  assert.deepEqual(parseCustomWords(''), []);
});

test('custom words match whole phrases, case and punctuation aside', () => {
  const found = findIn('Thanks, Asha Verma! See you', { customWords: 'Asha Verma' }).filter(
    (f) => f.type === 'word',
  );
  assert.equal(found.length, 1);
  assert.equal(found[0].text, 'Asha Verma!');
  assert.equal(found[0].boxes.length, 1);
});

test('custom words tolerate OCR errors in longer words only', () => {
  const opts = { customWords: 'Falconridge\nRavi' };
  assert.deepEqual(textsOf('Meet at FaIconridge', 'word', opts), ['FaIconridge']);
  assert.deepEqual(textsOf('Meet at Falconrdige', 'word', opts), ['Falconrdige'], 'swapped letters');
  assert.deepEqual(textsOf('Meet Rani', 'word', opts), [], 'short words must match exactly');
  assert.deepEqual(textsOf('Meet Ravi', 'word', opts), ['Ravi']);
});

test('custom words match when OCR drops a space or embeds the word', () => {
  assert.deepEqual(textsOf('hello AshaVerma', 'word', { customWords: 'Asha Verma' }), ['AshaVerma']);
  const handle = findIn('follow @falconridge_hq', { customWords: 'falconridge' }).find(
    (f) => f.type === 'word',
  );
  assert.equal(handle.text, 'falconridge');
});

test('custom words in Devanagari', () => {
  assert.deepEqual(textsOf('नाम: आशा वर्मा', 'word', { customWords: 'आशा वर्मा' }), ['आशा वर्मा']);
});

test('fuzzy helpers', () => {
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('abcd', 'abdc'), 1);
  assert.equal(editDistance('abcdef', 'uvwxyz', 2), 3);
  assert.equal(foldWord('“Verma,”'), 'verma');
  assert.equal(foldWord('José'), 'jose');
  assert.ok(fuzzyEquals('vermaa', 'verma'));
});
