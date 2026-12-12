// OWNER: Hemel Uddin Chowdhury (22299367) — FR-DV-02 OCR field parsing on real-world layouts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFields } from '../src/services/ocr.js';

test('ocr: a second label on the same line does not leak into the name', () => {
  const f = parseFields('transcript', 'Name: Nafiul Islam Nafis PROGRAM: BACHELOR OF SCIENCE\nCGPA: 3.80\nUniversity: BRAC University');
  assert.equal(f.full_name, 'Nafiul Islam Nafis');
  assert.equal(f.cgpa, 3.8);
  assert.equal(f.institution, 'BRAC University');
});

test('ocr: multi-word labels are trimmed ("Date of Birth:")', () => {
  assert.equal(parseFields('transcript', 'Name: Rakib Hasan Date of Birth: 01/02/2003').full_name, 'Rakib Hasan');
});

test("ocr: the student's name wins over Father's Name", () => {
  assert.equal(parseFields('transcript', "Father's Name: Abdul Karim\nStudent Name: Nusrat Jahan").full_name, 'Nusrat Jahan');
});

test('ocr: a name ending in a label-like word stays whole when nothing follows', () => {
  assert.equal(parseFields('transcript', 'Name: Test Student\nCGPA: 3.5').full_name, 'Test Student');
});

test('ocr: Bangla name label and income', () => {
  const f = parseFields('income_certificate', 'নাম: নুসরাত জাহান\nMonthly income: Tk 18,000\nIssued by: Union Parishad   Date: 01/01/2026');
  assert.equal(f.full_name, 'নুসরাত জাহান');
  assert.equal(f.monthly_income, 18000);
  assert.equal(f.issuing_office, 'Union Parishad');
});
