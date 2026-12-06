# UI audit, index.html (v145.01), 390x844 @2x

Mode note: antislop mode was not selected by the user and no ~/.config/antislop/settings.json exists. Run as audit (Mode 2 "after" format) because the delegating instruction asked for it. Nothing was modified. Screens rendered: home, Обнуление (select/params/steps), Фрезерование menu, Фрезерование отверстий, Сверление, Документы, Справочник, График работы, Баги и заметки, 3D Viewer shell. Shots: scratchpad/shots-ui/. Note: forms opened via go() without prior state may show empty fields; those were not counted as bugs.

Visual verdict: the screens are tidy and dark-graphite, but read as the stock "iOS dark card list": same rounded card repeated everywhere, blue accent, linear icons in rounded squares, wide-tracked uppercase labels. Little product identity (CNC, metal, numbers).

## HIGH (Hard Gate)

U1. HIGH, R-02. Em dash in UI text: about 19 in HTML plus 13 in JS strings. Examples: buttons "Далее — код" (index.html:2559), "Далее — точки" (2605), "Далее — отверстия →" (2699); "G41 — слева"; section title "Допуски ... — ЕСДП"; empty values "Память: —" (2242). Fix: replace with colon, comma or period; "Далее: код" or just "Код". For empty value use "нет данных" or "0".

U2. HIGH, R-39. Viewport forbids zoom: index.html:148 `maximum-scale=1.0, user-scalable=no`. Owner allowed zoom on 06.12 (DESIGN.md), not yet done. Fix: remove both; keep inputs at 16px so iOS does not auto-zoom; check on iPhone, only on "запускай".

U3. HIGH, R-39 / R-32 / R-26. 14 `<div onclick=` (grep `<div[^>]*onclick`) and only 12 `cursor:pointer` declarations versus 336 onclick; no single base rule. Fix: convert the divs to `<button>`/`<a>`, add one `button,[role=button],summary,select,label[for]{cursor:pointer}` in base layer.

U4. HIGH, R-03. Home header: history button (top:2px, 44px, index.html:1343) and bug button (top:30px, 40px, :1568) are different sizes and sit at different heights, plus the bug button is `position:fixed` and drifts per screen (right:66px/112px overrides at 1568-1570). Seen on the home screenshot: two circles misaligned. Also bug button is 40px, under the 44px tap minimum. Fix: one top-right action row in normal flow, both 44px, same baseline.

U5. HIGH, R-38. Filler data: 62 inputs ship with `value="..."` pre-filled (diameter 50, 10, 100 ...), and Справочник opens already showing a computed "Ø50 H7" result. Looks like real output but nobody entered it. Fix: leave field empty with a grey hint, or mark the pre-fills as defaults ("по умолчанию") and show the result only after input.

U6. HIGH, R-27. Empty/loading/error states are generic: "Пока пусто", "История пуста.", "Облачный каталог пока не загружен", "Рассчитываю…" with no cause and no next action. Fix: each empty state says why and gives one action ("Записей нет. Напишите, что пошло не так, и нажмите Сохранить").

## MEDIUM (Purpose-Gate)

U7. MEDIUM, R-14 / R-05. Every list screen is the same card: Home (7 identical rows), Обнуление (3), Документы, Фрезерование. Same size, radius, icon box, chevron; the screen hierarchy is flat (the most-used action, e.g. Обнуление, looks like "Баги и заметки"). Fix: make 1-2 primary tools visually heavier (large type, full-width tile, last-used/continue block), demote Bugs/Docs to a compact secondary row or bottom bar.

U8. MEDIUM, R-14 (nested). Card inside card: Фрезерование menu puts a 2+1 tile grid inside a large outer card (millMenu screenshot); forms have inputs in a card in a card (probeParams "Куда записать"). Fix: drop the outer container, let tiles sit on the background.

U9. MEDIUM, R-06. Uppercase wide-tracked labels everywhere: "ШАГ 3 ИЗ 4", "КУДА ЗАПИСАТЬ", "ИНСТРУМЕНТ", "ШАПКА ПРОГРАММЫ", "ИТОГИ МЕСЯЦА", "ЗАПИСИ (0)", "ДЕКАБРЬ 2026" (letter-spacing .04 to .14em at :379, :1575, :1586, :1805, :1832, :2142). This is the AI eyebrow pattern. Fix: sentence case, 13px medium, muted color, no tracking; keep uppercase only for axis letters X/Y/Z.

U10. MEDIUM, R-06 / R-16. English eyebrow "LOCAL STORAGE" (index.html:2316) in an otherwise Russian UI, and "CNC HELPER CLOUD", "Загрузить в Cloud", "ключ APP_KEY" shown to the operator. Fix: "Локально на устройстве"; hide APP_KEY/API under an advanced toggle.

U11. MEDIUM, R-01 / R-13. Gradients still live in the rendered UI although v144 declared "no gradients": body radial blue glow (:1962-1963), calendar work days `linear-gradient(180deg,#4b90d0,#34699d)` (:994) giving glossy buttons in the schedule screenshot, plus 58 `gradient(` rules total, many dead. Fix: flat `var(--accent)` for work days, remove body glow, delete dead gradient rules.

U12. MEDIUM, R-13 / R-19. Decorative moving glow: conic-gradient "beam" circling the Play button (:1659, `@property --gc-beam-a`, keyframes gcBeamSpin :1541), a decoration with no UX meaning. Fix: remove; show state by color/icon only.

U13. MEDIUM, R-12 / R-10. Shadow and blur layers remain: 103 `box-shadow` rules, 5 `backdrop-filter` rules (:372, :392, :837, :857, :990: blur on cards, header and dialog backdrop at the same time). v144 sets `--glass-shadow:none` but older layers re-add inset highlights and drop shadows. Fix: keep one shadow (bottom sheet only) and one blur (sheet backdrop); strip the rest.

U14. MEDIUM, R-29 / R-01. Palette is mixed: four `:root` blocks (:645, :772, :1325, :1953) with different values for the same tokens (accent #4b90d0 / #4b8bff / #3E9BF0, bg #050506 vs #0A0C0F), hard-coded blues like #438cff/#2868df (:488, :557), steel #8fb0da, and teal #5eead4 in 3D Viewer chips (:1247, :1294, :1322). In the 3D chips teal reads as a different app. Result: 3 blues + teal + steel. Fix: pick one accent (#3E9BF0 final layer wins now), keep teal only if it marks one fixed meaning (e.g. "selected in viewer"), delete the other roots.

U15. MEDIUM, R-31 / C-1 (identity). No identity choice: system font only, single blue, linear icons, no CNC-specific character. DESIGN.md says "Ориентиры не определены". Fix: ask owner for 2-3 reference apps; candidate direction: machine-controller look (large tabular mono numerals for coordinates, hairline dividers instead of cards, one signal color, orange/amber for warnings), with numbers set in `ui-monospace` at large size.

U16. MEDIUM, R-04. All icons are the same Lucide-like 1.7px rounded outline set in a rounded square (home icon-box 44px, :1993-2003); several are generic (folder, calendar, book, bug). Fix: draw 7 home icons as one custom set with square joins/chamfers (matches machining), or drop the icon-boxes and use text + big type.

U17. MEDIUM, R-08. Arrows and chevrons as default affordance: 31 "→" in the file, "Далее — отверстия →" is the only button with an arrow while its siblings have none, plus chevron on every home row. Fix: remove arrows from CTAs; keep the chevron only on navigation rows.

U18. MEDIUM, R-11. Radius chaos and pill overuse: 20+ distinct radii (12px x44, 14 x36, 10 x25, 16, 18, 20, 26, 999px x17, 99px x6, plus 7-22px). Buttons are 26px (almost pills, :1390), chips/tabs are full pills (Программа/Модель/Обнуление, Баг/Идея/Дизайн, Программы/Модели/Всё), cards 20px, inputs 14px. DESIGN.md says --r 20 / --r-sm 14. Fix: three radii only: 14 (controls), 20 (cards/sheets), 50% (round icon buttons); primary button 14 not 26.

U19. MEDIUM, R-09. Decorative status dots: step indicator "ШАГ 3 ИЗ 4 • • • •" duplicates the text next to it (probeParams screenshot); `.origin-dot` ring glow (:714). Fix: keep either the text or the dots; replace with a thin segmented progress line.

U20. MEDIUM, R-16 / R-15. Copy with no information: subtitles "Выберите режим", "Выберите операцию", "Только то, что нужно для этой операции", "Инструменты для работы на ЧПУ" restate the title; buttons "Скопировать для ИИ", "Обновить всё / Обновить". Fix: delete the restating subtitles; give result screens a real verb ("Скопировать программу").

U21. MEDIUM, R-05. Documents screen: four equal buttons in a 2x2 + one full width "Загрузить в Cloud" + search + chips + two explanatory paragraphs in one card, then more cards (docs screenshot). No order by task. Fix: search and file list first, cloud setup behind one "Облако" row.

## LOW (Quality Locks)

U22. LOW, R-20 / C-3. Stacked style layers: 4 `<style>` blocks region (:168-2139, 2140-2162), 4 `:root`, `.menu-btn` redefined 9 times (:202, 383, 605, 850, 860, 1363, 1992, 2161), `.btn` 8 times (:484, 593, 607, 656, 890, 1390, 2023), many `!important` overriding older layers. Fix: delete overridden layers once pixel-compared screenshots match.

U23. LOW, R-11 / spacing. Form screens use label (muted), 46-52px input, 12-26px gaps inconsistently (Сверление: label wraps "Диаметр окружности, мм" so the two inputs in one row sit at different heights, drillScreen shot). Fix: fixed label height or place unit inside input as suffix; one 8px step scale.

U24. LOW, R-25. Muted text #9097a0/#9AA4B2 at .65-.72rem uppercase on #151619 (local-storage label has additional opacity) is borderline for 4.5:1 at that size in a workshop with glare. Fix: raise label size to 13px and measure; weekend/off days in calendar show grey digits on blue (19, 26, 27 pale) with low contrast.

U25. LOW, R-19. Screen change animation, slide-ins and glassIn keyframes coexist (:182, :345, :2092) with different timings. Fix: keep cncScreenIn only.

## Keep (works already)

1. Home list structure and wording: short titles + one-line subtitle with real data ("Записей: 0", "Задач нет"); no fake stats.
2. Final token layer (:1953): flat surfaces, one blue, tabular numerals; menu-btn / icon-box in that layer looks clean.
3. Round "+/−" button at left of a numeric field (owner decision) and mono numerals for machine code/results (Справочник table).
4. Bottom sheets for bugs/history, thumb reachable, safe-area padding.
5. Back button text "Назад" with arrow, consistent on every sub-screen; prefers-reduced-motion handled (:550, :1011).
