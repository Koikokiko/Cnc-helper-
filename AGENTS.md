Переделка экрана «3D Viewer» идёт в тестовой копии `viewer-lab.html`; правила и передача работы — в `VIEWER-LAB.md`. `index.html` до слова владельца «переносим» не менять в этой части.

Направление интерфейса (цвета, форма, решения владельца) лежит в `DESIGN.md`: читать его перед любой правкой вида.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read `antislop/antislop.md` (core) and then the skill for the task:
- UI / visual: `antislop/skills/antislop-ui/SKILL.md`
- People: `antislop/skills/antislop-human/SKILL.md`
- Mobile / responsive: `antislop/skills/antislop-layoutmobile/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: replace the files in `antislop/` with a newer release as a whole.
<!-- antislop:end -->
## Работа с владельцем
- «Запускай» — делать и выпускать. «Не запускай» — только обсуждение: без правок и сборки.
- Перед каждым выпуском создать ветку отката backup-<версия>-before-<что>.
- Отвечать по-русски и коротко.
- На замечания отвечать по существу: если прав, объясни почему; если не уверен, проверь; если ошибся, назови ошибку и исправь.
- Если способ не сработал, попробуй другой в рамках задачи. Заменять нужный результат другим только после вопроса.
