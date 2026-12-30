---
type: Help Article
title: "Uploading documents to your vault"
description: "Upload each document once (PDF, JPG, PNG or WEBP, up to 5 MB); it is checked and reused for every application."
tags: [documents, vault, upload, rejected, re-upload, file size, pdf]
lang: en
audience: [student]
translation: /bn/document-vault.md
status: stable
generated: { by: claude-code/opus-5.5, at: 2026-12-13T00:00:00Z }
stale_after: 2027-06-30T00:00:00Z
sources:
  - id: rules
    resource: https://github.com/nibear01/project-alokdaar/blob/main/docs/RULES.md
    title: Alokdaar product rules
  - id: documents
    resource: https://github.com/nibear01/project-alokdaar/blob/main/documents/api-flows/documents.md
    title: Documents API flow
---

# Summary

The Document vault keeps your birth certificate, transcript, income certificate and institution ID. Upload each one once; after it's verified it's reused in every application. Files can be PDF, JPG, PNG or WEBP, up to 5 MB.

# The four documents

- Birth certificate
- Transcript (grade sheet)
- Income certificate
- Institution ID

# What happens after upload

1. **Processing:** we read the text on the document (OCR), every page of a PDF.
2. **Check what we read:** if something doesn't match your profile, you choose which value is right: [Check what we read](/en/check-what-we-read.md).
3. **Pending:** waiting for an admin to verify.
4. **Verified** or **Rejected** (with a reason). After a rejection, use Re-upload.

# Photo tips

- Use daylight, no flash.
- Keep the whole page in the frame and flat.
- Make sure the text is sharp and readable.
