# Audit antislop-human (a11y), index.html v145.01
Method: Playwright chromium 390x844, computed styles + bounding boxes over 19 screens, ratios via contrast-check.py and own composite calc. Screens in shots-human/. Already-verified main token pairs not repeated.
Note: script blends semi-transparent colors over card/bg; ratios marked "calc".

H1. HIGH | R-39 / R-25 (WCAG 1.4.4) | viewport meta, index.html:148
 `maximum-scale=1.0, user-scalable=no` present. Owner allowed zoom (DESIGN.md 06.12).
 Safe fix: use `width=device-width, initial-scale=1, viewport-fit=cover`. Focus-zoom guard: all form controls already compute to 16px EXCEPT `#gcNameInput` (14.4px, line 1654 area) and `#gcEdTa` / `.gc-ed-ta` (13.5px, lines 1197, 1302). Raise these two to 16px first (or wrap the code editor font in a transform), otherwise iOS will zoom on focus there.

H2. HIGH | R-39 (visible label) | all calculator screens: millHeader, faceScreen, drillScreen, schedule, reference, probeParams, progHeader
 82 of 109 form controls have no accessible name: 67 `<label>` without `for` (only 13 use `for`), inputs have no id-association, no aria-label (e.g. m_t, m_feed, f_rpm, d_pcd, sh_work, ob_wcs, m_wcs). Screen reader says "edit text". Labels are visible, but not bound.
 Fix: `<label for="m_t">`, or wrap the input in the label; for dynamic ones (obControlsHtml, millCoordField) generate id + for.

H3. HIGH | R-25 / non-text contrast (WCAG 1.4.11) | every text input and select (.ios-large-input, .mill-point-input, select, .row.ob-field, .gc-tbl-f, .parts-input)
 Border computed rgb(35,42,51) (=rgba white .08 look): 1.28:1 vs surrounding card, 1.31:1 vs field fill; field fill vs card only 1.02:1. Border contrast calc against the dark card: 1.19:1. Required 3:1. The field boundary is practically invisible for low-vision users, on the main input element of the app.
 Fix: field border `rgba(255,255,255,.38)` (about 3.1:1) or fill `--card3` plus 1px border #6b7380; apply once in the final cascade layer (line ~2055 block).

H4. HIGH | R-03 / R-39 tap target (>=44px) | real controls, measured
 - `.back` "Назад": 97x40 on every sub-screen (also .btn hist rows 103x40 on drawings, "Обновить" 95x40, "Архив деталей" 128x40)
 - `.ob-sign` (+/- sign button in point/probe fields, line 2151): 38x38
 - `.gc-tbl-sg` (sign in table sheet, line 1271): 34x34
 - `.sgn button` (+/- pair in mill points, line 1469): 40x34
 - `.mini-op` (Z/X/Y op chips, point cards): 34x33; `.mini-ico` 52x40
 - `.point-card .del` (delete point): 32x32
 - `.origin-dot` (faceScreen 5 corner dots): 40x40
 - gcodeView: `.gc-back-min` 40x40, `.gc-more-btn` 40x42, `.gcFsBtn` 32x32, `.gc-code-exp` 36x36
 - `memoryClearBtn` 322x42; `.app-storage-btn` (home) 356x16 (11.5px text)
 - Note: `.sign-btn` has 44px min (line 978) but the class is not used in the markup anymore (dead CSS, lines 236/476/612/661/1387/2033). Real sign controls are the ones above.
 Fix: min-height/min-width 44px (or ::after hit-area extension `inset:-6px`) on each; delete the dead `.sign-btn` rules.

H5. HIGH | R-25 | text contrast below 4.5:1 (calc, effective color incl. opacity)
 - `.app-ver` (home, "v145.01 ..."): color --muted at opacity .6 (line 1572/2020), 11.84px -> 3.44:1
 - `.local-storage-label` (drawings, "LOCAL STORAGE"): opacity .62, 10.4px -> 3.60:1
 - `.app-storage-btn` (home, "Память: ~72 КБ"): opacity .72, 11.52px -> 4.48:1 (fail by 0.02)
 - Placeholder inside `.row.ob-field` (probeParams/progPoints, "Например, 10"): #71839b on rgb(23,27,33) = 4.46:1 (script). Other placeholders 4.88:1 pass.
 - `.gc-code-line .n` (G-code line numbers, line 1172): #5a6a80 on ~#0e1116 = 3.43:1 (script)
 - `#6f7b8c` (line 677): 3.92:1 on card2; check whether used
 Fix: remove `opacity` from muted text (keep --muted #9097a0, 6.5+:1); placeholder #8394ab; line numbers #7f8ea3 (>=4.5).

H6. MEDIUM | R-39 / C-4 color-only state | `.mini-op.active`, `.mode-choice.active`, `.sgn button.on`, `.ob-sign.active`, mill/face selection chips
 Selected state differs by accent tint/fill only; `aria-pressed` appears 1 time in the whole file; no check mark or other shape cue. Active vs inactive chip border 1.1:1 apart.
 Fix: add `aria-pressed` (or role=radio + aria-checked) in the render functions and a non-color cue (check icon or bold weight/underline) to active chips.

H7. MEDIUM | R-39 / C-4 error state | probeParams/progPoints, `input.error`
 `.row.ob-field input[type=text]{border:0!important}` (line 2149) kills `input.error{border-color}`; computed border on error inputs = 0px, so the red mark never shows on these fields. Only a hint text below (`.hint.error` #f87171 text, passes) remains, with no link between field and message.
 Fix: style `.row.ob-field:has(input.error){border-color:var(--error)}`, add `aria-invalid="true"` and `aria-describedby` to the input; give `#obMsg` `role="alert"` (only 7 live regions in the file).

H8. MEDIUM | R-39 hover/active states | buttons
 Only 4 `:hover` rules in whole CSS (menu-btn, op-btn, mode-choice, .btn, rc-btn). `.back`, `.mini-op`, `.sgn`, `.ob-sign`, `.gc-*` buttons have no hover; `:active` only for some. On iPhone hover is irrelevant, but rule requires distinct states (and desktop/iPad pointer).
 Fix: one shared `@media (hover:hover) button:not(:disabled):hover{...}` plus shared `:active`.

H9. MEDIUM | R-39 disabled/aria | disabled buttons use `opacity .35-.55` only (lines 1000, 1643, 1658, 1705, 1857, 1898, 1929); values differ by component (.42, .35, .45, .5, .55, .75).
 Fix: one disabled token (opacity .45 + `cursor:not-allowed` already set at line 1000) used everywhere; keep text label explaining why when it is the main CTA (obMachineNext "Далее" disabled with no reason beyond the note).

H10. LOW | R-39 labels | `.mill-lbl label` (12.48px, muted), `.gc-tbl-f span` (13px) are small label text; ok on contrast (6.5:1+) but below 14px for the label of the main inputs. Fix: >=13.5px.

H11. LOW | R-39 focus | `.row.ob-field:focus-within` and `.gc-tbl-f:focus-within` show focus only by 1px border-color change to accent (inner input has `outline:none`). Contrast of accent #3e9bf0 vs card = 6.5:1, so it passes 3:1, but 1px is thin. Button focus-visible is fine (2px solid rgb(62,155,240), offset 2px, measured via Tab on probeParams).
 Fix: add `box-shadow:0 0 0 3px var(--accent-soft)` to those wrappers.

H12. LOW | DESIGN consistency | DESIGN.md says `--accent #4b90d0`; computed accent in the live page is rgb(62,155,240)=#3e9bf0 (later :root override at ~line 1953). Several hard-coded blues remain (#9bc1e4, #8fa6c6, #91ccff, #a9c4e8, #438cff/#2868df gradient on .mode-choice.active line 1012). Fix: update DESIGN.md or collapse to the token.

H13. LOW | R-39 landmarks | document has `<html lang="ru">` and unique `<title>` (pass). Screens are `div.screen`, not `<main>`; headings: check one h1 per screen. Fix: make the active screen container `<main>` or add role="main" to the screen wrapper.

PASS (verified): `lang="ru"`; `<title>CNC помощник`; cursor:pointer on all buttons (computed pointer; disabled not-allowed); prefers-reduced-motion present at 4 global blocks plus JS rcStill/matchMedia checks; no icon-only button without name (0 of all buttons lack text/aria-label/title); button focus-visible ring present (2px, 62,155,240); all measured form controls >=16px except two in H1; no horizontal overflow at 390 (scrollWidth 390); `.hint.error` text color #f87171 passes.
