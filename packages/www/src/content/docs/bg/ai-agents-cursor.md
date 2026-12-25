---
title: "Ръководство за настройка на Cursor"
description: "Конфигурирайте Cursor IDE за работа с инфраструктурата на Rediacc чрез .cursorrules и интегрирания терминал."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: bg
sourceHash: "edd35d6dee0db98a"
---

Накратко: `.cursorrules` зарежда контекста за Rediacc в AI на Cursor, а терминалът му позволява да изпълнява команди `rdc` на вашите реални машини.

## Бърза настройка

1. Инсталирайте CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Копирайте [шаблона AGENTS.md](/bg/docs/agents-md-template) в основната папка на проекта като `.cursorrules`
3. Отворете проекта в Cursor

Cursor чете `.cursorrules` при стартиране. Имайте предвид, че контекстният прозорец е ограничен, затова пишете във файла за вашите реални машини и хранилища, а не общи шаблонни текстове.

## Конфигуриране на .cursorrules

Създайте `.cursorrules` в основната папка на проекта с контекста за инфраструктурата на Rediacc. За пълна версия вижте целия [шаблон AGENTS.md](/bg/docs/agents-md-template).

Основните раздели, които трябва да включите:

- Името на CLI инструмента (`rdc`) и инсталирането му
- Често използваните команди с флага `--output json`
- Преглед на архитектурата (изолация на хранилищата, Docker демони)

## Интеграция с терминала

Cursor може да изпълнява команди `rdc` през вградения си терминал. Чести примери:

### Проверка на състоянието

Попитайте Cursor: *"Check the status of my production server"*

Cursor изпълнява в терминала:
```bash
rdc machine status prod-1 -o json
```

### Внедряване на промени

Кажете на Cursor: *"Deploy the updated nextcloud config"*

Cursor изпълнява в терминала:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Преглед на журналите

Кажете на Cursor: *"Show me the recent mail container logs"*

Cursor изпълнява в терминала:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Настройки на работната среда

За екипни проекти добавете настройки на Cursor, специфични за Rediacc, в `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Съвети

- Режимът Composer на Cursor е удобен за инфраструктурни задачи с няколко стъпки
- Използвайте `@terminal` в чата на Cursor, за да се позовете на скорошния изход от терминала
- Командата `rdc --help-all` дава на Cursor пълна справка за командите
- Комбинирайте `.cursorrules` с файл `CLAUDE.md` за най-добра съвместимост между различните AI инструменти
