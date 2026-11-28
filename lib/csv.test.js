import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseRows } from './csv.js';

test('quoted fields with commas, escaped quotes and newlines', () => {
  const rows = parseCsv('a,b,c\n"x, y","say ""hi""","line1\nline2"\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"', c: 'line1\nline2' }]);
});

test('CRLF, BOM, trimmed headers, no trailing newline', () => {
  const rows = parseCsv('﻿ id , name \r\n1,One\r\n2,"Two\r\nlines"');
  assert.deepEqual(rows, [{ id: '1', name: 'One' }, { id: '2', name: 'Two\r\nlines' }]);
});

test('skips fully empty rows, keeps empty fields', () => {
  assert.deepEqual(parseRows('a,b\n\n1,\n,\n"",""\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(parseCsv('a,b\n\n,2\n'), [{ a: '', b: '2' }]);
});

test('gviz style: every value quoted', () => {
  assert.deepEqual(parseCsv('"active","price"\n"TRUE","$240"\n"FALSE",""\n'), [
    { active: 'TRUE', price: '$240' },
    { active: 'FALSE', price: '' },
  ]);
});

test('missing trailing fields become empty strings', () => {
  assert.deepEqual(parseCsv('a,b,c\n1\n'), [{ a: '1', b: '', c: '' }]);
});
