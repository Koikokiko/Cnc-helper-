# VIEWER-LAB: переделка экрана «3D Viewer»

Файл для передачи работы. Если ты другой ИИ или человек и открыл это, прочитай до конца, потом `AGENTS.md` и `DESIGN.md`.

## 1. Что это

- `viewer-lab.html` — полная копия приложения «CNC помощник» v146.03 (07.12.2026). При открытии сразу показывает экран «3D Viewer». Внизу стоит метка «ЛАБ · viewer-lab.html», чтобы не спутать с рабочим приложением.
- Здесь переделывается экран «3D Viewer» (оболочка: разметка, кнопки, панели, настройки). Рабочий `index.html` не трогать, пока владелец не скажет «переносим».
- Адрес для проверки на iPhone: адрес приложения на GitHub Pages, где вместо `index.html` стоит `viewer-lab.html`. Лаб и приложение открываются с одного адреса, поэтому видят одни и те же сохранённые программы, модели и привязки (localStorage и IndexedDB общие). Осторожно: тест может перезаписать настоящие данные. Формат хранения не менять без разговора с владельцем.
- Service worker в лабе не регистрируется (в приложении уже есть свой `sw.js`, он берёт свежую версию из сети, пока она есть). Версию в `sw.js` для лаба менять не нужно.

## 2. Почему копия, а не правка в приложении

Стили 3D Viewer в `index.html` лежат в нескольких слоях с `!important`; поправишь одно, ломается другое. План владельца: свежая оболочка на чистом CSS без наслоений поверх готового движка. Движок не переписывать, он отлажен.

## 3. Что можно менять, а что нет

Менять свободно (оболочка):
- разметка экрана `<div class="screen" id="gcodeView">` (в `viewer-lab.html` начинается примерно со строки 3140) и окна рядом: шторки, меню «⋯», редактор программы (комментарий `G-CODE FULLSCREEN EDITOR`);
- CSS экрана: правила `.cnc3d-*`, `.gc-*`, `#gcodeView…`. Они разбросаны по слоям в начале `<style>`; последний слой — блок `<style id="linear-skin">` (общий вид приложения). Новое писать одним чистым блоком в конце, а не поверх `!important`.

Не менять без причины (движок): функции с префиксом `gc` в `<script>` (начинаются с `function gcOpenViewer`, примерно строка 12390), Babylon, расчёт траектории, станки, привязка модели, скрытие проходов за моделью.

Движок находит элементы по `id`. Если переименовать или удалить `id`, экран сломается молча. Перед удалением любого `id` выполни `grep -n "<id>" viewer-lab.html` и поправь все места. Список `id`, которые есть сейчас (135 штук, все начинаются с `gc`):

```
gcA, gcALbl, gcAppModelList, gcAppModelSheet, gcAppProgList, gcAppProgSheet, gcAxMore, gcAxOff, gcAxOn, gcAxRot, gcAxY, gcAxYL, gcAxZ, gcAxZL, gcAxisBox, gcBg, gcBp, gcBpBody, gcBpMsg, gcBpSheet, gcBpSheetBox, gcBpSpindle, gcBpTable, gcCanvas, gcCheckBox, gcChipSheet, gcChipSheetList, gcChipSheetTitle, gcClearSheet, gcClearText, gcCodeHead, gcCodeList, gcCodePanel, gcCoordsLine, gcEdDBody, gcEdDInfo, gcEdDList, gcEdDRow, gcEdFind, gcEdFound, gcEdLoadFile, gcEdM0Apply, gcEdM0Body, gcEdM0List, gcEdM0Note, gcEdMark, gcEdMenu, gcEdMoreBtn, gcEdNext, gcEdOv, gcEdPrev, gcEdRepl, gcEdReplTo, gcEdRunT, gcEdSourcePanel, gcEdTa, gcEdTabs, gcEdTlApply, gcEdTlBody, gcEdTlList, gcEdTlNote, gcEdTlSrc, gcEdUndo, gcF, gcFileSheet, gcFrLive, gcFrPart, gcFsBtn, gcFsDock, gcFsIcon, gcFsMoreBtn, gcIssues, gcLineBack, gcLineForward, gcMachNeg, gcMachPos, gcMachSel, gcMdBr, gcMdBrVal, gcModelBox, gcModelDel, gcModelFile, gcModelInfo, gcModelMore, gcModelOn, gcModelSrcSheet, gcMoreMenu, gcNameEdit, gcNameInput, gcPct, gcPlay, gcPlayFs, gcProgAdd, gcProgFile, gcResetBtn, gcS, gcSeekBar, gcSetBtn, gcSetList, gcSetSheet, gcSettings, gcSpeed, gcSpeedFs, gcStage, gcSummary, gcTbl1x, gcTbl1z, gcTbl2x, gcTbl2z, gcTblRes, gcTblSheet, gcTblSvg, gcTime, gcToolChips, gcToolChipsFs, gcToolName, gcToolNameDesc, gcToolNameOp, gcToolNameT, gcTopActs, gcVBrFs, gcVG0Fs, gcVRapid, gcVRest, gcVRestFs, gcWarn, gcWcsChips, gcX, gcY, gcZ, gc_fs_title, gc_prog_name, gc_sub, gc_title, gcodeView
```

Кроме них движок использует классы-переключатели состояния, например `.gc-fs` (полный экран), `.gc-model-only` (режим «только модель»), `.active`, `.on`, `.sel`. Их тоже сначала искать через `grep`.

## 4. Полный экран

Режим полного экрана (`#gcodeView.gc-fs`) — отдельная раскладка с плавающими панелями поверх модели. Правила для обычного режима писать с `:not(.gc-fs)`, чтобы не ломать полный экран.

## 5. Решения владельца (из переписки)

- Ответ владельцу всегда по-русски, коротко: он работает с iPhone. Список изменений и что проверить.
- Слово «запускай» = делать и выпускать; «не запускай» = только обсуждать, ничего не менять и не собирать.
- Перед каждым выпуском сделать ветку отката в репозитории: `git push origin <коммит>:refs/heads/backup-<версия>-before-<что>`, потом коммит в `main`.
- В начале `index.html` есть журнал версий («ЖУРНАЛ», новые записи сверху): версия, модель, дата, что сделано, ветка отката, «Не проверено на iPhone». Лаб ведёт свою строку в том же формате.
- Стиль: тёмный, плоский, один акцент `#4b90d0` только для ссылок и значков; без синих заливок на выбранных кнопках (выбор — плотная рамка и жирный текст, у переключателей «✓»); кнопки без обводки у «Назад»; без подложек у блоков, секции разделены тонкими линиями и отступами; рамка только у окна с кодом. Подробнее в `DESIGN.md` и в блоке `<style id="linear-skin">`.
- Правила `antislop/` читать перед любой правкой вида (см. `AGENTS.md`). В последней сессии владелец выбрал режим 2 «после»: сначала сделать, потом разбор со списком замечаний и правка по номерам.
- Нужные владельцу доработки 3D Viewer, которые он называл: быстрый доступ к сохранённым привязкам и программам без захода в редактор; пропадающая после перезапуска модель; включение/выключение макета станка и в виде обработки; меньше шума в интерфейсе.

## 6. Как проверять самому (без iPhone)

В облаке есть Python с Playwright и Chrome. Скрипт, снимающий экран лаба:

```python
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///ПУТЬ/viewer-lab.html'); pg.wait_for_timeout(1500)
    pg.evaluate("gcToggleSettings()")          # открыть ⚙
    pg.screenshot(path='lab.png', full_page=True)
    print(errs); b.close()
```

Ограничения: без интернета не грузится Babylon и STEP, поэтому сам 3D-холст пустой; проверяется только оболочка. Снимай на 390 и 320 px. Ошибок страницы (`pageerror`) быть не должно. Шторка «Последние» в снимке полной страницы может торчать снизу: это артефакт, перед снимком скрой `.sheet`.

Проверить на iPhone ты не можешь: в журнале пиши «Не проверено на iPhone», пока владелец не подтвердил.

## 7. Как перенести готовое обратно в приложение

1. Владелец говорит «переносим».
2. Ветка отката: `git push origin <текущий main>:refs/heads/backup-<версия>-before-lab`.
3. В `index.html` заменить разметку экрана `gcodeView` и CSS экрана на версию из лаба. Движок (`gc*`-функции) не копировать, если он не менялся: сравни `diff` двух файлов вне оболочки, расхождений в движке быть не должно.
4. Версию поднять (`APP_VERSION`, `sw.js`: `CACHE_NAME`), добавить запись в журнал.
5. Проверка: все экраны приложения на 390 и 320 px, `pageerror` пусто, 3D Viewer в обычном и полноэкранном режиме.
6. Коммит в `main`. Ссылку на откат сообщить владельцу.

## 8. Если ты подхватываешь работу посреди

- Посмотри `git log` и последние записи журнала в начале `viewer-lab.html`: там написано, что уже сделано.
- Если не знаешь, что владелец ожидает, спроси одним коротким вопросом. Не переписывай движок и не меняй формат хранения.
- Подсказка для запроса новому ИИ: «Прочитай VIEWER-LAB.md, AGENTS.md и DESIGN.md в репозитории Koikokiko/Cnc-helper-, потом продолжай переделку экрана 3D Viewer в viewer-lab.html. index.html не трогать. Отвечай по-русски, коротко».

## 9. lab-4 (08.12.2026)

Текущая оболочка лаба: блок `<style id="viewer-lab-v4">` и последний `<script>` в `viewer-lab.html`. В движке лаба изменены `gcBindOpen`, `gcOnModelOpened` (не включают полный экран), `gcBPanelH`, `gcBViewK`: при переносе в `index.html` взять и эти правки. Откат: ветка `backup-lab-3-before-lab-4`.

lab-5 (08.12.2026): «＋» открывает окно `.lab-add` (программа или модель, затем источник). Откат: `backup-lab-4-before-lab-5`.

lab-7 (09.12.2026): вкладка «Замер» в нижнем меню (`.lab-panel-meas`, блоки `<style id="viewer-lab-v7">` и скрипт `labMeas` перед скриптом оболочки). Касание берёт поверхность движком обнуления (`gcBHit`, `gcBSurface`), значения считаются через `m.xf` в координатах программы. Режим касания — `gc.pick='meas'`, включается только пока панель открыта. Откат: `backup-lab-6-before-lab-7`.
