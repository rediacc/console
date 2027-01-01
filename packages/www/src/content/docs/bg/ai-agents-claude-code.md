---
title: "Ръководство за настройка на Claude Code"
description: "Настройване стъпка по стъпка на Claude Code за самостоятелно управление на инфраструктура с Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: bg
sourceHash: "3202010b720b586d"
---

Claude Code работи с Rediacc чрез командния ред `rdc`. Един файл в проекта му дава командите и правилата веднъж, а CLI разпознава Claude Code като агент и прилага [ограниченията за агенти](/bg/docs/ai-agents-safety): чувствителните промени изискват `--current`, `rdc config edit` се отказва, а оригиналните хранилища (grand) остават затворени, освен ако човек изрично не ги разреши.

## Настройка

1. Инсталирайте CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Копирайте [шаблона AGENTS.md](/bg/docs/agents-md-template) в основната папка на проекта като `CLAUDE.md`.
3. Стартирайте Claude Code в папката на проекта. При стартиране той чете `CLAUDE.md` и го пази като контекст.

Един минимален `CLAUDE.md` съдържа честите операции и три правила:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Предварително разрешаване на командите само за четене

Claude Code иска разрешение, преди да изпълни `rdc`. За да няма въпрос при проверките, които само четат, разрешете тези шаблони в настройките на Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Не добавяйте `rdc repo up` и `rdc repo delete`, за да пита Claude Code всеки път.

## Примерни задачи

Проверка на машина: поискайте състоянието на `prod-1`. Claude Code изпълнява `rdc machine status prod-1 -o json` и прочита машината, хранилищата, контейнерите и услугите.

Внедряване на хранилище:

1. Поискайте внедряване на `mail` на `prod-1`.
2. Claude Code прави преглед с `rdc repo up mail@prod-1 --dry-run -o json`.
3. След одобрение изпълнява `rdc repo up mail@prod-1 --yes`.

Диагностика на неизправен контейнер:

1. Claude Code извежда състоянията на контейнерите с `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Прочита последните записи в дневника с `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Синхронизиране на файлове: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` прави преглед, а същата команда без `--dry-run` прехвърля файловете.

## Съвети

- Claude Code работи без терминал, затова изходът вече е JSON и `-o json` не е задължително.
- `rdc --help-all` позволява на Claude Code да открие всички команди.
- `--fields` пести контекст, когато ви трябват само някои ключове.
- Когато предварително условие не е изпълнено, Claude Code предава на потребителя командата от полето `next.options[].run` на грешката.

## Свързани теми

- [Безопасност на AI агентите](/bg/docs/ai-agents-safety)
- [Настройка на MCP сървър](/bg/docs/ai-agents-mcp)
- [Справочник за JSON изхода](/bg/docs/ai-agents-json-output)
