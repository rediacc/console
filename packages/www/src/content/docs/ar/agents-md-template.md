---
title: قالب AGENTS.md لمساعدي الذكاء الاصطناعي
description: قالب جاهز للنسخ لضبط Claude Code وCursor ومساعدي البرمجة الآخرين للعمل مع بنية Rediacc التحتية.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: ar
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

يخترع مساعدو البرمجة بالذكاء الاصطناعي خيارات `rdc` غير موجودة، ولا يستطيعون ربط اسم مستودع بجهاز دون أن يسألوا. ملف تعليمات قصير يعالج الأمرين. الصق الكتلة أدناه في `CLAUDE.md` أو `.cursorrules` الخاص بالمشروع، أو في أي ملف تقرأه الأداة.

## القالب

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## التخصيص

1. استبدل `<machine>` و`<repo>` بأسماء حقيقية.
2. شغّل `rdc repo list` لعرض المستودعات مع أجهزتها ومعرّفاتها GUID.
3. شغّل `rdc machine status <machine>` للتأكد من إمكانية الوصول إلى جهاز.
4. شغّل `rdc --help-all` لرؤية كل الأوامر.

## أين تقرأه كل أداة

| الأداة | الملف |
|---|---|
| Claude Code | `CLAUDE.md` في جذر المشروع |
| Cursor | `.cursorrules` في جذر المشروع |
| Cline | موجّه النظام أو تعليمات المشروع |
| Windsurf | `.windsurfrules` في جذر المشروع |

## ذات صلة

- [إعداد Claude Code](/ar/docs/ai-agents-claude-code)
- [مرجع مخرجات JSON](/ar/docs/ai-agents-json-output)
- [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety)
