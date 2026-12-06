# antislop (rules for AI agents)

Правила из https://github.com/miqdadbadjuber/anti-slop (MIT, релиз 4.0.2), положены в репозиторий как есть, без правок.
Нужны, чтобы любой ИИ-агент, который правит интерфейс CNC помощника, сверялся с ними.

Что здесь:
- `antislop.md` — ядро (всегда читается первым)
- `skills/antislop-ui` — вид и компоненты
- `skills/antislop-layoutmobile` — мобильная вёрстка
- `skills/antislop-human` — контраст, клавиатура, состояния (со скриптом `contrast-check.py`)

Не установлены: `antislop-copywriting`, `antislop-code`, `antislop-pixel`.
Обновление: заменить эти файлы свежим релизом автора целиком, не смешивая версии.
