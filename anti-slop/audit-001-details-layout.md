# Layout audit (mobile) - index.html v145.01
Method: Playwright chromium, 320x640 / 375x667 / 390x844 / 430x932 / 844x390 / 1280x800, all 29 .screen via go(), plus 3D Viewer, menu and schedule settings opened. Screenshots in shots-layout/.
Clean results (verified): no horizontal scroll (scrollWidth == clientWidth) on any screen except L2; zero inputs with font-size < 16px; no JS errors on load; "more" menu and bug sheet fit 100dvh in all sizes; no clipped overflow:hidden text found.

L1. HIGH, R-39 (Delivery Gate: "block zoom"), R-03 - all screens, line 148 viewport `maximum-scale=1.0, user-scalable=no` + lines 162-163 gesturestart preventDefault. Pinch-zoom is blocked; owner already allowed zoom (DESIGN.md 06.12). Fix: remove maximum-scale/user-scalable and the gesture handlers (inputs are already 16px, so no focus-zoom), restrict touch-action on the 3D canvas only.

L2. HIGH, R-03 - Schedule > "Настройка графика", 320x640, selector `#sh_t2` (.ios-large-input, time field "Конец смены"). Measured left 188 / right 335 in a 320px viewport; the card edge is cut (screenshot 320x640_schedule_open.png). Native time input has intrinsic min-width, grid column has no min-width:0. Fix: `.field{min-width:0}` on the 2-col grid, `input{min-width:0;width:100%}`, or stack to one column below 360px.

L3. HIGH, R-03 (Navbar comfortable, no collisions) - every screen, lines 1563-1570 `.bug-fab` fixed top:22px right:14px (home: right:66px; gcodeView: right:66px) 40x40. At 320 it sits on the "3D Viewer" title and next to the "⋯" button (320x640_viewer.png); on home it hugs the history button; it floats above content on all other screens. Fix: put the bug button into the header row/menu (or the "⋯" menu) instead of a global fixed element.

L4. HIGH, R-03 (tap target 44px) - measured under 44px: `.back "← Назад"` 97x40 on every sub-screen; `.origin-dot` 40x40 visible / 30px defined at line 712 (face milling); gc buttons `.gc-back-min` 40x40, `.gc-more-btn` 40x42, `#gcFsBtn` 32x32, `.gc-code-exp` 36x36, `button.sel "Все"` 54x36; Documents tabs 'Программы/Модели/Всё' h40; partsScreen 'Обновить'/'Архив деталей' h40; bug-fab 40x40. Fix: min-height/width 44px (use padding or ::after hit area).

L5. HIGH, R-03 - `button#appStorage.app-storage-btn` (home, line 1573) is 16px high, width 100% - a real button ("Память: ~144 КБ") with a 16px target under the version text. Fix: min-height 44px or make it non-interactive text plus a proper button.

L6. MEDIUM, R-03/R-05 (100vh) - lines 174 and 180: `body{min-height:100vh}` `.screen{min-height:100vh}` (also line 1791 `max-height:calc(100vh - 40px)` has a dvh fallback; 1849 `min(86vh,820px)`, 1577 `min(88vh,...)`). On iOS Safari 100vh is the large viewport, so every short screen (home docH == 844 at 844) gets a pointless scroll under the toolbar. Fix: `min-height:100dvh` (keep 100vh as fallback line before it); same in 1849.

L7. MEDIUM, R-03 (reflow, "Two-State Layout"/"Desktop-only") - line 1009 `@media(min-width:600px)` puts the 440px column in a bordered 30px-radius frame with 22px margins. A phone in landscape (844x390) hits this: usable height becomes 346px, the frame clips the 3D header/tabs (844x390_viewer_more.png), and the bug-fab floats outside the frame at the far right. Fix: gate the frame with `(min-width:600px) and (min-height:700px)`; add a real landscape state for the 3D Viewer (side-by-side canvas + controls).

L8. MEDIUM, R-03 - Fixed elements ignore the 440px column: `.bug-fab` is positioned by viewport right, `body` is max-width 440 (line 167). At 1280x800 the button is 400+px away from the app column. Same fix as L3.

L9. MEDIUM, R-03 (fixed-px / scale) - tiny type on a phone: `.cnc3d-readout span .67rem`, `.gc-stock label .67rem` (line 1099), `.app-storage-btn .72rem`, `.cnc3d-note .72rem`, `.gc-axis-title .72rem` (all ~10.7-11.5px). Labels of numeric fields (the owner's pain area) are the smallest text in the app. Fix: min 12px (.75rem) for labels, 13px for readouts.

L10. MEDIUM, R-03 - 3D Viewer, 320px: `.cnc3d-controls` and `.cnc3d-readouts` switch to 2 columns at max-width:390px (line 1035) but `.cnc3d-step-controls` stays `1fr 1fr 1.2fr` (line 1032) with 9px/7px padding: the 3 buttons are ~85px each, "Пуск / ↺ / ×1" row fits but a 4th label would not (no wrap). Fix: use `repeat(auto-fit,minmax(88px,1fr))` for these rows instead of fixed fractions.

L11. MEDIUM, R-03 (layout layers) - CSS has duplicated/overridden rules for the same selectors (e.g. `.gc-stock` 1097 vs `.gc-axis .gc-stock` 1665 vs 1156; `select, input[type=text]` at 585, 928, 1380; `.origin-dot` 712 vs 958; `.bug-fab` overrides per screen at 1568-1570). This is the cause of the repeated "stretched counter" regressions (v142.27). Fix: collapse to one definition per component, delete the older layers (DESIGN.md already lists this).

L12. LOW, R-03 - Only 6 @media rules in 12.5k lines (lines 558, 594, 1008, 1035, 1849-1859); the only mid-range state is 600px. 390-600px and 600-1024px share one layout. Fix: define a small-phone (<=360) and a tablet (>=720, two-column) state deliberately.

L13. LOW, R-03 - Documents screen docH 1016 and Справочник 1861 / Фрезерование 1634 / Сверление 1785 at 390x844: long single-column forms with no sticky primary action; result button ("Далее / Рассчитать") is below the fold on 640px-high phones. Fix: sticky bottom action bar with `padding-bottom:calc(12px + env(safe-area-inset-bottom))`, and matching bottom padding on .screen.

L14. LOW, R-03 - `td` calendar cells in Schedule are 36x46 at 320 (small<44 wide) and sit with 0 gap; targets too close for a thumb. Fix: min-width 44px at >=360, or gap 2px and larger cells; at 320 use 7 x 40px cells + 4px gap.

L15. LOW, R-35 - Safe areas: bottom sheets, gc overlays and fullscreen viewer use env(safe-area-inset-*) (lines 321, 686, 1075-1078, 1179, 1577, 1791) - OK; but `.screen{padding:20px 16px 40px}` (line 180) and the home screen do not add safe-area-inset-top/left/right, so in landscape on iPhone (viewport-fit=cover) the content sits under the notch/rounded corners. Fix: `padding-left:max(16px,env(safe-area-inset-left))` etc. on `.screen`.
