---
type: Help Article
title: "How eligibility is decided"
description: "Each programme sets minimum grades, an income limit, districts, education levels and required documents; you see exactly which one you miss."
tags: [eligibility, programmes, discovery]
lang: en
audience: [student]
translation: /bn/eligibility.md
status: stable
generated: { by: claude-code/opus-5.5, at: 2026-12-13T00:00:00Z }
stale_after: 2027-06-30T00:00:00Z
sources:
  - id: rules
    resource: https://github.com/nibear01/project-alokdaar/blob/main/docs/RULES.md
    title: Alokdaar product rules
  - id: discovery
    resource: https://github.com/nibear01/project-alokdaar/blob/main/documents/api-flows/discovery.md
    title: Discovery API flow
---

# Summary

Every programme lists its criteria, and each programme card shows whether you match. If you don't, the card names the exact reason, for example "Needs CGPA 3.00, you have 2.80". Only eligible students can start the application wizard.

# The criteria a programme can set

- **Minimum grade:** a CGPA out of 4 (diploma and above) or a GPA out of 5 (SSC/HSC). Grades are never converted between the two scales.
- **Maximum household income:** compared with your latest household record.
- **Districts:** if the programme lists districts, your district must be one of them.
- **Education levels:** if none are listed, all levels may apply.
- **Required documents:** these must be in your [Document vault](/en/document-vault.md).

# Tips

- Keep your [academic and household records](/en/renewal.md) up to date: eligibility and your score use the latest ones.
- Use the "Eligible only" filter on Find scholarships to hide programmes you can't apply to.
