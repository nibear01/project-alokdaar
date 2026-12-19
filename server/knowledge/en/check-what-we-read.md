---
type: Help Article
title: "Fixing a mismatch on \"Check what we read\""
description: "When the text read from a document differs from your profile, pick the correct value for each highlighted field, then send it for verification."
tags: [documents, ocr, mismatch]
lang: en
audience: [student]
translation: /bn/check-what-we-read.md
status: stable
generated: { by: claude-code/opus-5.5, at: 2026-12-13T00:00:00Z }
stale_after: 2027-06-30T00:00:00Z
sources:
  - id: rules
    resource: https://github.com/nibear01/project-alokdaar/blob/main/docs/RULES.md
    title: Alokdaar product rules
  - id: ocr
    resource: https://github.com/nibear01/project-alokdaar/blob/main/server/src/services/ocr.js
    title: OCR service
---

# Summary

After an upload, Alokdaar reads the document and compares it with your profile. If a value differs, for example your CGPA or name, the field is highlighted. Pick "Use the document's value" or "Keep my profile value" for every highlighted field. Then "Confirm & send for verification" becomes active.

# Good to know

- **We never change your profile without asking.** Your choice is recorded for the admin who verifies the document.
- **If we misread the document,** choose "Keep my profile value". Staff check the document itself.
- **Multi-page grade sheets:** every page is read and the final cumulative CGPA is used, not the first semester's.
- **If your profile is wrong,** choose "Edit my records instead" and fix your records first.
