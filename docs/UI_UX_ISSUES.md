# Alokdaar: UI/UX issues and fixes

Reviewed at commit `b25e1e5`. Paths are relative to `client/src/` unless they start with `server/` or `docs/`.

## How this was checked

- **Browser:** a production build with an invented-data mock API at 1366 × 768, mostly in English, with some student screens in Bangla. The real database was not used.
- **Code:** shared components, layouts, and the main student, provider, donor and public screens. Admin screens got an automated scan with mostly empty data, not a full visual review.
- **Contrast:** calculated from the colours in the code, using the WCAG AA targets (4.5:1 for small text, 3:1 for control borders and focus rings).
- **Not tested:** mobile in a browser, screen readers, real users, real payments, and real uploads.

Each issue says how it was found: **[Seen]** in the browser, **[Measured]** by calculation, or **[Code]** by reading only.

| Priority | Meaning |
|---|---|
| **P0** | Tells users something untrue, or loses their work |
| **P1** | Blocks or confuses a main task, or excludes some users |
| **P2** | Clear friction or inconsistency |
| **P3** | Polish |

The file has two parts: 49 issues (UX-01 to UX-49), then instructions for 10 [micro-interactions](#micro-interactions-to-add) (MI-01 to MI-10).

## Fix these first

1. [UX-01](#ux-01) "Verify chain" does not verify anything
2. [UX-02](#ux-02) The newsletter form discards the email address
3. [UX-03](#ux-03) Choosing "Monthly" is lost before checkout
4. [UX-04](#ux-04) The personal statement can lose typed text
5. [UX-05](#ux-05) One screen error blanks the whole app
6. [UX-06](#ux-06) Failed dashboard requests look like real zeros

---

## P0: Trust and lost work

<a id="ux-01"></a>
### UX-01 "Verify chain" is only an animation [Seen]
- **Where:** `common/pages/Landing.jsx:378-386`, `TrustHub`
- **Problem:** The button turns rows green on a timer, then says "Chain verified". It made **0 network requests**. It would say the same if the ledger had been tampered with.
- **Best fix:** Add a public `GET /api/ledger/public/verify` that reuses `verify()` in `server/src/modules/disbursements/service.js`, but returns only `{ ok, checked_at, records_checked }`. Cache it for about a minute and rate-limit it. Show separate checking, passed, failed and unavailable states. Until that exists, remove the button.
- **Done when:** a broken chain shows a failure, and an unreachable server never shows "verified".

<a id="ux-02"></a>
### UX-02 The newsletter form throws the email away [Seen]
- **Where:** `common/layouts/PublicLayout.jsx:169-176`
- **Problem:** It says "Thanks — we'll share quarterly impact updates" but sends **0 requests**. The server has no newsletter feature.
- **Best fix:** Remove the form and use the space for help and contact links. Only bring it back with real storage, consent text and an unsubscribe link.

<a id="ux-03"></a>
### UX-03 "Monthly" becomes a one-time gift [Seen]
- **Where:** `common/pages/Landing.jsx:358`, `features/donations/Checkout.jsx:38`
- **Problem:** The button reads "Give ৳1,000/mo", but links to `/donate/general/checkout?amount=1000`. Checkout always starts on "One-time".
- **Best fix:** Add `&frequency=monthly` to the link and read it in Checkout as the starting value.
- **Also:** "Monthly" sends a reminder each month and does not charge automatically. Say "Monthly reminder" beside the choice on both screens.

<a id="ux-04"></a>
### UX-04 The personal statement can lose recent typing [Seen]
- **Where:** `features/discovery/ApplyWizard.jsx:266-272`
- **Problem:** Saving waits 1.2 seconds. Leaving the step sooner cancels the save. Typing and then pressing **Back** lost the new words, while the header still said "draft saved automatically".
- **Best fix:** Save unsaved text before Back, Exit and unmount. Keep a local copy keyed by user and application until the server confirms. Warn before closing the tab with unsaved changes.
- **Also:** The "draft saved automatically" text (line 536) is always shown, even on step 1, which only saves on Continue. Replace it with the real state: Unsaved, Saving, Saved at 4:30 PM, or Could not save.

<a id="ux-05"></a>
### UX-05 One screen error blanks the whole app [Seen]
- **Where:** `app/App.jsx`, `app/router.jsx`
- **Problem:** There is no error boundary. When a page received data in an unexpected shape from the mock API, the whole app became an empty page with no menu or message. The mock data caused that error; the blank page is how the app handles any rendering error.
- **Best fix:** Put one error boundary around the page area in `AppShell` and `PublicLayout` so the menu stays, plus one around the app. Offer "Try again" and "Go home", and reset the boundary when the route changes.

<a id="ux-06"></a>
### UX-06 Failed dashboard requests look like zeros [Code]
- **Where:** `common/pages/Dashboard.jsx:21-31`
- **Problem:** Failed requests become `null`, then display as "0 applications" or "৳0 received". A student could think their applications are gone.
- **Best fix:** Keep the error for each request. Show "Couldn't load" and a retry link on the affected card. Show 0 only when the server returned 0.

### UX-07 All-time money is labelled "This month" [Code]
- **Where:** `features/donations/Campaigns.jsx:74`, `server/src/modules/impact/repository.js:156`
- **Problem:** The "This month on Alokdaar" card shows the total of all confirmed donations ever.
- **Best fix:** Rename it "Raised so far on Alokdaar". Rename the misleading `dashboard.thisYear` key too, since its text is now "all time".

### UX-08 "Closing soon" appears on campaigns that are not [Seen]
- **Where:** `common/pages/Landing.jsx:223`, `features/donations/donationUi.jsx:89`, `landing.needHelpSub`
- **Problem:** The first card always gets the badge. In the test it appeared on a campaign with 24 days left.
- **Best fix:** Show it only when `days_left` is between 0 and 14, matching the server's own filter. Change the section text to "Campaigns that need support".

### UX-09 Testimonials need to be confirmed or removed [Code]
- **Where:** `common/pages/Landing.jsx:571`, `landing.story*` in the locale files
- **Problem:** Five named people, roles and quotes are hardcoded. The project has no record showing that they are real or gave consent.
- **Best fix:** Use real quotes with written consent. Otherwise replace the section with "How it works" examples clearly labelled as examples.

### UX-10 Every provider is called "verified" [Code]
- **Where:** `features/donations/CampaignDetail.jsx:133`, `donations:donate.publishedBy`
- **Problem:** The label appears for every provider without checking a verification status.
- **Best fix:** Show "Verified" only from a real, admin-controlled status, with a short explanation of what was checked. Until then, say "Provider".

---

## P1: Main tasks and accessibility

### UX-11 Lantern mode makes the landing page hard to read [Seen, Measured]
- **Where:** `common/pages/Landing.jsx:753`, `index.css:130-141`
- **Problem:** It is on by default and darkens everything away from the pointer. At its darkest, muted text on cream falls from 4.63:1 to **2.55:1**, and green text on white from 5.09:1 to 2.75:1. The choice is forgotten on reload.
- **Best fix:** Turn it off by default, keep it as an optional effect, and remember the choice. If it must stay on, limit it to the hero and never darken text.
- **Note:** Commit `2ea3f83` turned this on deliberately, so agree the change with the team.

### UX-12 New pages can open halfway down [Seen]
- **Where:** `app/App.jsx`, `app/router.jsx`
- **Problem:** Opening "Campaigns" from the landing footer opened `/donate` already scrolled down 1,237 px. Keyboard focus also stays on `<body>`.
- **Best fix:** On a new path, scroll to the top and move focus to the page heading. Keep the browser's position on Back, leave `#hash` links alone, and do nothing when only filters change. Do the same between application steps.

### UX-13 Keyboard focus escapes from dialogs [Seen]
- **Where:** `common/components/Dialog.jsx`
- **Problem:** Tabbing past the last button moved focus to the sidebar behind the open dialog.
- **Best fix:** Use the native `<dialog>` with `showModal()`, or a small focus-trap library. Make the background `inert`, return focus on close, and link the title with `aria-labelledby`.

### UX-14 A stray click closes dialogs that contain typed text [Seen, Code]
- **Where:** `common/components/Dialog.jsx:42`, `features/review/DecisionDialogs.jsx:52`
- **Problem:** Clicking outside closes any dialog. Bulk-reject remarks survive reopening, but the single-applicant decision dialog clears its remarks when it opens again.
- **Best fix:** Add a `dismissible` option. For forms with changes, ignore outside clicks and ask before Escape or Close discards them.

### UX-15 Form errors are not linked to their fields [Seen]
- **Where:** `common/components/ui.jsx:227` (`Field`), `common/components/AuthForm.jsx` (`AuthField`)
- **Problem:** After an invalid checkout, the name field had no `aria-invalid` or `aria-describedby`, and focus did not move to the error.
- **Best fix:** Let `Field` supply the IDs and ARIA values to its input. On failed submit, focus the first invalid field. Add an error summary to long forms. Mark required and optional fields consistently.

### UX-16 Input borders and focus rings are too faint [Measured]
- **Where:** `index.css:20`, `index.css:37-40`, `tailwind.config.js`
- **Problem:** Input borders are **1.29:1** on white. The amber focus ring is **1.68:1** on cream. Both need 3:1.
- **Best fix:** Add separate tokens. Keep `line` for decorative dividers.

| Use | Now | Use instead | New ratio |
|---|---|---|---|
| Control border | `#E7E2D6` | `#8A8C80` | 3.42 on white, 3.08 on cream |
| Focus on light areas | `#F0B429` | `#3F6A2D` | 5.72 on cream |
| Focus on dark areas | `#F0B429` | Keep amber | 7.98 on forest |

### UX-17 Several small-text colours miss the contrast target [Measured]
- **Where:** `tailwind.config.js`, `index.css:39`, `common/pages/Landing.jsx:203`, `features/donations/donationUi.jsx:66`

| Text | Now | Best fix | New ratio |
|---|---|---|---|
| Placeholder on white | 2.84 | Full-strength `#5A5E55` | Over 5.5 |
| Muted on soft green | 4.28 | `muted` → `#5A5E55` | 5.53 |
| Green on soft green ("Eligible") | 4.25 | `leaf` → `#3F6A2D` | 5.29 |
| Amber text on soft amber | 4.11 | `amber-ink` → `#855C00` | 5.21 |
| White on the light end of campaign headers | 3.56 | End the gradient at `#4C733E` | 5.48 |
| Provider name on the same area | 2.71 | Same gradient, full-opacity text | 4.58 |
| Sidebar section labels (`white/40`) | 3.64 | At least `white/60` | 6.30 |

### UX-18 Text is too small, especially in Bangla [Seen, Code]
- **Where:** `index.css:29`, `index.css:32`, and 91 uses of `text-[10px]` or `text-[11px]`
- **Problem:** Labels, dates, hints and payment notes are often 10–11 px. Bangla also gets letter-spacing meant for English capitals.
- **Best fix:** Use 12 px as the minimum and 14 px for instructions and payment information. For `html[lang='bn']`, remove letter-spacing and use 13 px labels with a line height of about 1.6.

### UX-19 The 5% tip is added without asking [Seen]
- **Where:** `features/donations/Checkout.jsx:40`
- **Problem:** The tip is ticked by default, so choosing ৳1,000 shows a total of ৳1,050.
- **Best fix:** Start with no tip. Offer 0%, 5%, 10% and Other, and show the amount in taka beside the choice.

### UX-20 Bulk shortlisting has no confirmation or undo [Code]
- **Where:** `features/review/ReviewQueue.jsx:168`, `features/review/ApplicantDetail.jsx:73`
- **Problem:** Approve, reject and waitlist wait 6 seconds with Undo. Shortlisting, single or bulk, happens at once.
- **Best fix:** Use the same Undo pattern for every decision. For bulk actions, first show the number of people and a few names.

### UX-21 Provider and admin dashboards do not show what needs doing [Seen]
- **Where:** `common/pages/Dashboard.jsx`, `ProviderDashboard`
- **Problem:** The page shows totals, then "Quick links" that repeat the sidebar. Waiting applications, interviews and overdue payments are missing.
- **Best fix:** Replace Quick links with "Needs your attention":
  - **Provider:** applications to review, interviews in the next 7 days, overdue payments, programmes closing soon.
  - **Admin:** documents to check, open tickets, profile requests, failed payments.
  - Each row has a count, the oldest age and a link to the filtered list.

### UX-22 Error messages are technical and often English [Code]
- **Where:** `common/components/Feedback.jsx:64-73`, `features/donations/Checkout.jsx:111`, `features/vault/UploadDialog.jsx`, toasts that use `err.message`
- **Problem:** Users see the server's message and codes such as `GATEWAY_UNAVAILABLE`, even in Bangla.
- **Best fix:** Add a shared `errorText(err, t)` that maps codes to translated text covering what happened and what to do. Use a general message for unknown codes, with the code under "Details for support".

### UX-23 A wrong password is reported as a wrong code [Code]
- **Where:** `common/pages/VerifyEmail.jsx:131`
- **Problem:** The page checks an email code and a password together, but a wrong password shows "That code is not correct".
- **Best fix:** Change the wording only: "The code or password is not correct. Check both." When the password field is visible, mark both inputs as invalid.
- **Do not** remove the password check or return a separate "wrong password" error. The check in `verifyOtp` (`server/src/modules/auth/service.js`) stops someone from taking over an unfinished sign-up, and a separate error would help password guessing.

### UX-24 Sorting and filtering do not survive a page visit [Code]
- **Where:** `features/review/ReviewQueue.jsx`
- **Problem:** The tab, search and page are kept only in memory. Opening an applicant and returning resets the queue. "Find scholarships" already does this correctly through the URL.
- **Best fix:** Keep `tab`, `q` and `page` in the URL. Make "Next applicant" follow the same filtered list.

---

## P2: Friction and consistency

### UX-25 Bangla screens mix two number styles [Seen]
- **Where:** `common/pages/Dashboard.jsx:264` and `:321`, `features/discovery/shared.jsx:25-31`, `common/pages/Profile.jsx:165`
- **Problem:** "৫ দিন" and "5 দিন" appear on the same page. Other examples are "সিজিপিএ 2.9 < 3.5" and "5 জন সদস্য".
- **Best fix:** Pass `formatNumber(n)` for display and keep `count` only for plurals. Add a test that renders main screens in Bangla and finds `0-9`, with exceptions for codes and emails.

### UX-26 Singular and plural wording is wrong [Seen, Code]
- **Where:** `review:queue.bulkRejectTitle`, `dashboard.days`, `landing.impact*`
- **Problem:** "Reject 1 applicants?", "1 days" and "student(s)".
- **Best fix:** Use i18next `_one` and `_other` keys with `count`.

### UX-27 Page titles never change [Seen]
- **Where:** `client/index.html`
- **Problem:** Every tab, bookmark and history entry says "Alokdaar".
- **Best fix:** Add a `usePageTitle()` hook and use titles such as "Review queue · Alokdaar", translated.

### UX-28 Tabs do not work like tabs for keyboard users [Seen]
- **Where:** `common/components/ui.jsx:201`, `common/pages/Landing.jsx`
- **Problem:** There are no arrow keys, `aria-controls` or tab panels. The scrollbar is hidden, so extra tabs are easy to miss.
- **Best fix:** Use a full tab pattern for switching panels. Where tabs only filter a list, use buttons with `aria-pressed`. Add an edge fade when more tabs are available.

### UX-29 Small click targets [Seen, Measured]
- **Where:** `Button size="sm"`, `Chip`, `AmountChips`, `MoreMenu`, `Dialog` close, table checkboxes, carousel dots
- **Problem:** Amount buttons are 30 px high, checkboxes 16 px and carousel dots 8 px.
- **Best fix:** Aim for 44 px on touch screens and at least 32 px with a mouse. Enlarge the clickable area with padding; the visible shape can stay the same.

### UX-30 Some controls have no accessible name [Seen]
- **Where:** `features/review/ReviewQueue.jsx:253-255` (page arrows), `features/vault/admin/VerificationQueue.jsx:52` (search), `features/notifications/NotificationCenter.jsx:206` (unread switch, inside a label)
- **Best fix:** Add translated `aria-label` values for Previous page, Next page and Search documents. Link the switch to its text with `aria-labelledby`.

### UX-31 Hidden labels stay in English [Code]
- **Where:** `common/components/Dialog.jsx:58`, `common/components/Feedback.jsx:17,35,44`, `common/layouts/AppShell.jsx:140`, `common/layouts/PublicLayout.jsx:72,75`
- **Best fix:** Translate "Close", "Loading", "Main", "Primary" and "Alokdaar home".

### UX-32 The language switch is unclear [Seen]
- **Where:** `common/components/LangToggle.jsx`
- **Problem:** One small button shows both languages, with the current one marked only by weight and opacity.
- **Best fix:** Use two buttons, "বাংলা" and "English", with `aria-pressed` and a filled active state. Add `lang="bn"` and `lang="en"` to them.

### UX-33 Main buttons use two different colours [Seen]
- **Where:** `common/components/ui.jsx` (`Button`), `docs/DESIGN.md:12`
- **Problem:** The design document says main actions are amber, but the default button is dark green.
- **Best fix:** Write down and follow one rule: amber for the single most important action on a screen, dark green for normal actions, outline for secondary ones. Update `DESIGN.md` to match.

### UX-34 Placeholder panels look like missing photos [Code]
- **Where:** `features/donations/CampaignDetail.jsx:55`, `:67`; `features/donations/Campaigns.jsx`
- **Problem:** Campaign pages show empty green patterns where donors expect evidence.
- **Best fix:** Remove the two panels under "Why". Use real, consented photos when available, or useful facts such as seats, amount per student and district.

### UX-35 Score bars depend on similar colours [Measured]
- **Where:** `features/review/shared.jsx:16`
- **Problem:** Need (amber) and attendance (light green) have **1.01:1** contrast, so they merge in greyscale and may do so for some colour-blind users. The text shows only weights, not points earned.
- **Best fix:** Put a 2 px white gap between segments, change attendance to blue `#2F5A9E`, and show points: "Merit 36 · Need 36 · Attendance 14".

### UX-36 District rows work only with a mouse [Code]
- **Where:** `features/impact/ImpactMap.jsx:203`
- **Best fix:** Put a real button on the district name inside the row, with `aria-pressed` for the selected one.

### UX-37 Tables lack structure for screen readers [Code]
- **Where:** all tables, such as `ReviewQueue`, `Disbursements`, `RenewalsQueue` and `Analytics`
- **Best fix:** Create one shared `DataTable` with `scope="col"`, a visually hidden caption, a name for the actions column, and a visible cue when it scrolls sideways.

### UX-38 The carousel moves by itself [Code]
- **Where:** `common/pages/Landing.jsx:593`
- **Problem:** Slides change every 5.5 seconds, even with reduced motion turned on. There is no pause button, and hidden slides are not marked as hidden.
- **Best fix:** Remove automatic movement and keep the arrows. If it stays, add Pause, respect reduced motion and make inactive slides `inert`.

### UX-39 The first visit downloads too much [Measured]
- **Where:** `app/router.jsx`, feature `routes.jsx` files
- **Problem:** The main JavaScript file is 1.13 MB (320 kB compressed). Visitors download admin and provider screens too. The hero background adds 189 kB.
- **Best fix:** Load each feature with `React.lazy`, as Analytics and Impact map already do. Aim for under 150 kB compressed on public pages. Offer smaller hero images with `srcset`.

### UX-40 Sign-up asks for the password twice [Seen]
- **Where:** `common/pages/Register.jsx`
- **Problem:** The form already has a show-password button, so "Confirm password" adds work on a long form.
- **Best fix:** Remove the confirmation field and show the password rule as it is met. Use `PasswordInput` on `VerifyEmail.jsx:203`, which has no show button.

### UX-41 Scholarship filters are hard to scan [Seen]
- **Where:** `features/discovery/FindScholarships.jsx`
- **Problem:** Eligibility, location, amount, level and deadline share one row that scrolls sideways. The search box in the header also sits just above the page's own search.
- **Best fix:** Put "Eligible for me" first as a switch, then District, Provider, Level, Amount and Deadline as matching dropdowns. Show active filters below as removable chips. Hide the header search on this page.

---

## P3: Polish

| ID | Issue | Where | Best fix |
|---|---|---|---|
| UX-42 | Stat card arrow shows only on hover **[Code]** | `ui.jsx:77` | Always show it, slightly muted |
| UX-43 | Link-style `Button`s ignore `disabled` and `loading` **[Code]** | `ui.jsx:33` | Render a disabled button in that case |
| UX-44 | Progress bars have no name **[Code]** | `ui.jsx:190` | Add a `label` prop such as "62% funded" |
| UX-45 | Dates can shift for users outside Bangladesh **[Code]** | `common/lib/format.js:43` | Default to `Asia/Dhaka`; treat date-only values as plain dates |
| UX-46 | "Saved" time ignores the app's language and time zone **[Code]** | `ApplyWizard.jsx:298` | Use the shared `formatTime` |
| UX-47 | Browser prompt used when copying fails **[Code]** | `disbursements/shared.jsx:84` | Use a dialog with a selectable link |
| UX-48 | The desktop menu button shows ✕, which looks like "close page" **[Seen]** | `AppShell.jsx` header | Use a sidebar icon and "Hide menu" |
| UX-49 | "14 of 64 districts" and other figures have no date **[Seen]** | Landing, Donate | Add "Updated today" or a similar real timestamp |

---

## Micro-interactions to add

These ten interactions are **new work**, not bugs. Build them after the shared component fixes (step 2 in [Suggested order](#suggested-order)), because most of them reuse `Button`, `Dialog` and the new focus styles. The short rules are also in `docs/DESIGN.md` section 8.

### Rules for all ten

- **No new library.** CSS transitions, pointer events and small hooks are enough, and the main bundle is already too large (UX-39).
- **Build each one once** in `common/components/` or `common/hooks/`, then reuse it. MI-10 is the exception, since only the help desk uses it. Do not copy the code into feature folders.
- **Animate only `transform`, `opacity` and `clip-path`**, except where a section below says otherwise.
- **Respect reduced motion.** `index.css` already shortens CSS animations. Effects driven by JavaScript (MI-02, MI-03 and MI-09) must check `prefers-reduced-motion` themselves.
- **Never rely on `transitionend` or `animationend` to trigger an action.** Reduced motion makes those fire almost at once.
- **Pointer effects** (MI-03 and MI-09) run only under `(hover: hover) and (pointer: fine)`.
- **Motion never delays the task.** Clicks, typing and navigation work immediately.

| Token (add to `:root` in `index.css`) | Value | Use |
|---|---|---|
| `--motion-fast` | `140ms` | Menus, presses |
| `--motion-base` | `220ms` | Switches, pills, skeleton handoff |
| `--motion-slow` | `600ms` | Chatbot icon fill only |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Switch knob and pointer effects returning to rest |

### Where each one goes

| ID | Interaction | Use it here | Do not use it here |
|---|---|---|---|
| MI-01 | Toggle squash | Notification preferences, "Unread only" | Checkboxes, consent |
| MI-02 | Hold to confirm | Permanent actions | Anything with Undo, sign-out, payments |
| MI-03 | Magnetic button | Landing hero buttons | Forms, tables, checkout, delete buttons |
| MI-04 | Tap pill glide | Two- to four-option pill switches | Filter chips that allow several choices |
| MI-05 | Skeleton handoff | Card grids, lists, dashboards | Payment status |
| MI-06 | Button to progress | Uploads and exports | Payment, sign-in, quick saves |
| MI-07 | Origin-aware menu | Row menus, account menu, bell | Dialogs |
| MI-08 | Search expand | Header search | Search boxes inside pages |
| MI-09 | Velocity tilt | Campaign cards | Applicant data, tables, forms |
| MI-10 | Liquid chatbot icon | Floating chat button for students | Other icons, loading states |

### MI-01 Toggle squash
- **Build:** `common/components/Switch.jsx`. It replaces both hand-made switches in `features/notifications/NotificationCenter.jsx` (lines 47 and 206).
- **Behaviour:** While pressed, the knob stretches to about 1.25 times its width toward its direction of travel. On release it slides across and settles with a small spring. Use `transform`, not `left`.
- **Keep:** `role="switch"`, `aria-checked`, and Space and Enter. Link the visible label, which also fixes the switch in UX-30.
- **If saving fails:** slide back and show the error.
- **Done when:** both switches use the component and work by keyboard.

### MI-02 Hold to confirm
- **Build:** `common/components/HoldButton.jsx`, with `onConfirm`, `holdMs = 1000` and `label`.
- **Use it for the final button in these existing dialogs:**
  - Delete a vault document: `features/vault/DocumentDetail.jsx`
  - Void a payment: `features/disbursements/shared.jsx:390`
  - Withdraw an application: `features/discovery/ApplicationDetail.jsx:248`
  - Discard a draft: `features/discovery/ApplyWizard.jsx:578`
  - Delete a help article: `features/helpdesk/admin/KnowledgeAdmin.jsx:157`
- **Behaviour:** A darker fill moves left to right while held. Releasing early drains it and does nothing. Completing it calls the action once, then shows the loading state.
- **Safety:** Time the hold in JavaScript, not from the animation. Cancel it on `pointerup`, `pointercancel`, pointer leaving, blur and Escape. Keep required reasons and dialog text.
- **Accessibility:** Holding Space or Enter also works. Someone who cannot hold can click once, which changes the label to "Click again to confirm" for 5 seconds. Screen-reader clicks use this same path. With reduced motion, use the two-click path and no fill.
- **Do not combine with Undo.** Approve, reject, waitlist and shortlist use Undo (UX-20).
- **Done when:** a quick click alone never deletes anything, and one hold sends one request.

### MI-03 Magnetic button
- **Build:** `common/hooks/useMagnetic.js`.
- **Where:** only "Find a scholarship" and "Donate now" in the `common/pages/Landing.jsx` hero.
- **Behaviour:** Within about 60 px, the button moves toward the pointer by up to 10 px, then springs back. Update a CSS variable in `requestAnimationFrame`; do not set React state on each move.
- **Accessibility:** Move an inner wrapper so the real click area stays still. No effect on touch, keyboard focus or reduced motion.
- **Done when:** the edges remain easy to click and the text stays sharp.

### MI-04 Tap pill glide
- **Build:** `common/components/SegmentedControl.jsx`, with one highlight that slides between options.
- **Replace the hand-made versions in:**
  - `common/pages/Landing.jsx`: role switch, ledger/award tabs, one-time/monthly
  - `features/donations/Checkout.jsx:117`: one-time/monthly
  - `features/discovery/FindScholarships.jsx:102`: grid/list
  - `features/impact/ImpactMap.jsx:159` and `features/impact/LeafletMap.jsx:344`: view modes
- **Behaviour:** Measure the selected option, then move the highlight with `transform`. Animating its width is allowed here because the element is small and positioned absolutely. Measure again with `ResizeObserver`, because Bangla and English labels have different widths. Do not animate the first render.
- **Accessibility:** Use tab roles when it switches a panel and a radio group when it sets a value (see UX-28). Arrow keys work in both.
- **Done when:** the highlight lines up after changing language and resizing the window.

### MI-05 Skeleton handoff
- **Build:** `common/components/SkeletonHandoff.jsx`, taking `loading`, `skeleton` and `children`.
- **Where:** `FindScholarships`, `Campaigns`, `CampaignStrip`, `Dashboard` and `ReviewQueue`.
- **Behaviour:** The skeleton fades out as the content fades in over 220 ms in the same grid cell. Do not stagger more than the first six cards, by 30 ms each.
- **Fix the shapes first:** `SkeletonCards` has a 128 px picture area, but scholarship cards have no picture. Add variants for scholarship, campaign, stat and table row that match the real sizes.
- **Rules:** Wait 150 ms before showing a skeleton, so fast loads do not flash. Keep existing content visible during a refresh. Errors replace the skeleton with the error message, never with zeros (UX-06).
- **Accessibility:** Set `aria-busy` on the container and hide the skeleton from screen readers.
- **Done when:** nothing below the area jumps when the content arrives.

### MI-06 Button to progress
- **Build:** `common/components/ProgressButton.jsx`, with the states `idle`, `working`, `done` and `error`.
- **Where:**
  - Vault upload, `features/vault/UploadDialog.jsx`: use the real signing, uploading, registering and reading stages. Move the existing progress bar into the button instead of showing both.
  - Export shortlist, `features/review/ReviewQueue.jsx`: progress is pages fetched out of total pages.
  - Analytics, donation and award-letter downloads: use a moving bar with no percentage, because the real progress is unknown.
- **Behaviour:** The button keeps its size, fills as work advances, then shows a check for 1.5 seconds. On error it returns to its label with a message beside it.
- **Honesty rule:** never invent a percentage or show the check before the server confirms.
- **Accessibility:** Announce start, finish and failure only. Give the bar `role="progressbar"`, and leave out `aria-valuenow` when progress is unknown.
- **Done when:** a failed export never shows a check, and a double click starts one job.

### MI-07 Origin-aware menu
- **Build:** a shared `common/components/Menu.jsx`, based on `MoreMenu.jsx`.
- **Existing bug to fix:** `MoreMenu.jsx:74` always grows from the top right, even when the menu opens **above** its button. Return the side from the positioning code and use `bottom right` in that case.
- **Where:** `MoreMenu`, the account menu (`common/layouts/AppShell.jsx:323`, which has no animation) and the notification panel (`common/notifications/LiveNotifications.jsx:356`, which can keep its own content).
- **Behaviour:** Scale from 0.96 to 1 and fade in over 140 ms, starting at the corner nearest the button. Close in about 100 ms.
- **Accessibility:** For real menus, focus the first item on open, support arrow keys, Home, End and Escape, and return focus to the button on close.
- **Done when:** the menu visibly grows from its button both above and below.

### MI-08 Search expand
- **Where:** `common/components/GlobalSearch.jsx`.
- **Below 640 px:** Show a search icon in the header, since search is missing there today. Tapping it opens the field across the header, focuses it and shows a Close button.
- **At 640 px and above:** Keep the full field visible and let it widen slightly on focus. Do not hide it behind an icon, because that adds a click and makes it harder to find.
- **Behaviour:** Reveal with `clip-path` over 220 ms, from the icon outward. Results wait until the field is open.
- **Accessibility:** Give the icon a translated label and `aria-expanded`. Escape closes the results first, then the field, and returns focus to the icon.
- **Done when:** the logo, bell and account button neither jump nor receive focus while covered.

### MI-09 Velocity tilt
- **Build:** `common/hooks/useVelocityTilt.js`.
- **Where:** `CampaignCard` in `features/donations/donationUi.jsx` and the cards in `CampaignStrip` on the landing page.
- **Behaviour:** The card leans in the direction the pointer is moving. Faster movement tilts more, up to **5 degrees**, and it returns to flat within 250 ms of the pointer stopping. Smooth the speed over a few frames so it does not shake.
- **Rules:** Use one `requestAnimationFrame` loop per hovered card and stop it when still. Remove the current hover lift from these cards so the two effects do not compete. Never tilt while a button or link inside has keyboard focus.
- **Accessibility:** Off for touch and reduced motion.
- **Done when:** card text stays readable and the Donate button is easy to click.

### MI-10 Liquid chatbot icon
- **Build:** `features/helpdesk/LiquidChatIcon.jsx`. It is used in one feature only, so it does not belong in `common/`.
- **Where:** the floating chat button in `features/helpdesk/ChatbotLauncher.jsx`, which students see in the bottom corner. Keep the existing chat bubble shape, dark green button and position.
- **Behaviour:**
  - **At rest:** the bubble is about one-third full of amber liquid and completely still.
  - **Hover or keyboard focus:** the liquid rises to about two-thirds, with one soft wave.
  - **Opening:** it fills to the top in 600 ms, then the icon changes to the close ✕. The chat panel opens immediately and does not wait for the fill.
  - **Closing:** it drains back to one-third in 220 ms.
- **How:** Clip an SVG wave to the bubble outline with `clipPath`, then move the wave with `transform`. Use a unique clip ID from `useId()`.
- **Rules:** No endless movement, because the button stays on screen while students read and fill in forms. The liquid must not suggest unread messages or progress. Keep the small dot shown before the first open.
- **Accessibility:** Keep the current `aria-label`, `aria-expanded` and focus ring. Hide the SVG from screen readers. With reduced motion, change between the still states without movement. Keep the bubble outline white, so the icon is clear at every fill level.
- **Done when:** the icon stays sharp at 24 px, nothing moves at rest, and rapid clicks never leave it half-filled.

### Build order

1. Motion tokens, then **MI-07** and **MI-01**: small, and they fix existing problems.
2. **MI-04**, **MI-05** and **MI-06**: used on the most screens.
3. **MI-02** and **MI-08**: need the most careful keyboard and touch testing.
4. **MI-10**, **MI-03** and **MI-09**: decorative, so they come last.

Test each one with a mouse, by keyboard alone, with reduced motion on, and in both languages. MI-02 and MI-08 also need testing on a real phone.

---

## Mobile: check before release

These come from the code only and were not tested in a browser.

- **Header search** is hidden below 640 px with no replacement (`GlobalSearch.jsx:112`). Build MI-08 to fix this.
- **Wide tables** in Disbursements, Renewals and Analytics need 560–860 px. Use cards, as the review queue does.
- **The application steps** scroll sideways (`ApplyWizard.jsx:544`). Show "Step 2 of 4: Documents" and a progress bar.
- **Inputs use 14 px text**, which makes iPhone Safari zoom in on focus. Use 16 px on small screens.
- **The chat button and messages** share the bottom corner. Check that they do not cover form buttons.

## What already works well

Keep these while making changes:

- The student dashboard's "Your next step" card.
- Eligibility labels that name the exact rule the student did not meet.
- Undo on approve, reject and waitlist decisions.
- Useful empty states, and loading placeholders on most lists.
- English and Bangla files have matching keys, with no missing Bangla text.
- Global reduced-motion rules for CSS animations.
- No sideways overflow on the 12 admin routes scanned at 1366 px (Analytics did not render with the mock data, so it still needs checking).

## Suggested order

1. **Honesty and lost work:** UX-01 to UX-10. Mostly small changes. UX-01 needs an endpoint, and UX-09 and UX-10 need a team decision.
2. **Shared components:** UX-13 to UX-18, then UX-28 to UX-32. Fixing `Dialog`, `Field`, `Button`, `Tabs` and the colours improves every screen at once.
3. **Main journeys:** UX-11, UX-12, and UX-19 to UX-24.
4. **Everything else:** UX-25 to UX-27 and UX-33 to UX-49.
5. **Micro-interactions:** MI-01 to MI-10, in the build order given in that section.
6. **Last:** a full mobile pass.

## Rules for whoever fixes these

- Add every new text to both `en.json` and `bn.json`.
- Do not import one feature folder from another. Put shared code in `common/`.
- Do not run the API against the live database for UI checks; use mock data.
- Keep each group in its own commit, and run the server tests and client build after each.
- Check every changed screen by keyboard alone, in both languages, and at 200% zoom.
