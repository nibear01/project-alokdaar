// OWNER: Hemel Uddin Chowdhury (22299367) — FR-DV-02 OCR field parsing on real-world layouts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDistrict, parseDate, parseFields, parseIdentity } from '../src/services/ocr.js';




// ============================================================================
// TESTS FOR READING FIELDS FROM DOCUMENT TEXT
// CODE SEGMENT 454 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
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

/* ── NID / birth certificate → first-login setup ─────────────────────── */




test('NID front: English name, Bangla parents, date and 10-digit number', () => {
  const nid = 'Government of the People\'s Republic of Bangladesh\nNational ID Card / জাতীয় পরিচয়পত্র\n'
    + 'নাম: নুসরাত জাহান\nName: NUSRAT JAHAN\nপিতা: আব্দুল করিম\nমাতা: রহিমা বেগম\nDate of Birth: 15 Mar 2004\nID NO: 1234 567 890';
  const f = parseFields('birth_certificate', nid);

  // Check the result.
  assert.equal(f.id_kind, 'nid');
  assert.equal(f.full_name, 'NUSRAT JAHAN');
  assert.equal(f.father_name, 'আব্দুল করিম');
  assert.equal(f.mother_name, 'রহিমা বেগম');
  assert.equal(f.date_of_birth, '2004-03-15');
  assert.equal(f.nid_no, '1234567890');
  assert.equal(f.birth_certificate_no, undefined);
});




test('birth certificate: number, parents, address district and upazila', () => {
  const bc = 'Birth Registration Certificate\nBirth Registration Number: 20044912345678901\nName: Nusrat Jahan\n'
    + 'Date of Birth: 15/03/2004\nFather\'s Name: Abdul Karim   Nationality: Bangladeshi\nMother\'s Name: Rahima Begum\n'
    + 'Permanent Address: Village Char, Upazila: Chilmari, Kurigram';
  const f = parseFields('birth_certificate', bc);

  // Check the result.
  assert.equal(f.id_kind, 'birth_certificate');
  assert.equal(f.birth_certificate_no, '20044912345678901');
  assert.equal(f.father_name, 'Abdul Karim');
  assert.equal(f.mother_name, 'Rahima Begum');
  assert.equal(f.district, 'Kurigram');
  assert.equal(f.upazila, 'Chilmari');
});




test('Bangla digits and labels are read', () => {
  const f = parseIdentity('জন্ম তারিখ: ১৫/০৩/২০০৪\nজন্ম নিবন্ধন নম্বর: ২০০৪৪৯১২৩৪৫৬৭৮৯০১\nঠিকানা: চিলমারী, কুড়িগ্রাম');
  assert.equal(f.date_of_birth, '2004-03-15');
  assert.equal(f.birth_certificate_no, '20044912345678901');
  assert.equal(f.district, 'Kurigram');
});




test('dates: accepted formats, impossible and future dates dropped', () => {
  assert.equal(parseDate('2004-03-15'), '2004-03-15');
  assert.equal(parseDate('15 March 2004'), '2004-03-15');
  assert.equal(parseDate('15-03-2004'), '2004-03-15');
  assert.equal(parseDate('31/02/2004'), undefined);
  assert.equal(parseDate('01/01/2999'), undefined);
  assert.equal(parseDate('soon'), undefined);
});




test('NID front: prefers English Name even when photo noise precedes it and Bangla নাম is garbled', () => {
  const nid = 'Government of the People\'s Republic of Bangladesh\nNational ID Card / জাতীয় পরিচয়পত্র\n'
    + 'নাম: CRN VPN a\nRafiqul | Name: RAFIQUL ISLAM\nপিতা: মোঃ করিম উদ্দিন\nমাতা: রহিমা বেগম\nDate of Birth: 01 Jan 2000\nID NO: 1234567890';
  const f = parseFields('birth_certificate', nid);

  // Check the result.
  assert.equal(f.id_kind, 'nid');
  assert.equal(f.full_name, 'RAFIQUL ISLAM');
  assert.equal(f.father_name, 'মোঃ করিম উদ্দিন');
  assert.equal(f.mother_name, 'রহিমা বেগম');
  assert.equal(f.nid_no, '1234567890');
});




test('NID front: skips parent/program mid-line Name labels and supports semicolon OCR glitches', () => {
  const txt = "Father's Name: Abdul Karim\nProgram Name: BSc CSE\nName; NUSRAT JAHAN";
  assert.equal(parseFields('transcript', txt).full_name, 'NUSRAT JAHAN');
});




test('district: none when no district is named; ID numbers of odd length ignored', () => {
  assert.equal(findDistrict('Village Char, somewhere'), undefined);
  assert.equal(parseIdentity('National ID\nID NO: 12345678901').nid_no, undefined);
});
