---
title: دليل إعداد Claude Code
description: دليل خطوة بخطوة لضبط Claude Code لإدارة بنية Rediacc التحتية بشكل مستقل.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: ar
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

يعمل Claude Code مع Rediacc عبر أداة `rdc` في سطر الأوامر. يمنحه ملف المشروع الأوامر والقواعد مرة واحدة، ويتعرّف CLI على Claude Code بوصفه وكيلاً ويطبّق [ضوابط الوكلاء](/ar/docs/ai-agents-safety): التغييرات الحساسة تتطلب `--current`، ويُرفض `rdc config edit`، وتبقى المستودعات الكبرى مغلقة ما لم يوافق إنسان.

## الإعداد

1. ثبّت CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. انسخ [قالب AGENTS.md](/ar/docs/agents-md-template) إلى جذر المشروع باسم `CLAUDE.md`.
3. شغّل Claude Code في مجلد المشروع. يقرأ `CLAUDE.md` عند البدء ويحتفظ به كسياق.

يحتاج `CLAUDE.md` الأدنى إلى العمليات الشائعة وثلاث قواعد:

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

## التصريح المسبق بالأوامر للقراءة فقط

يطلب Claude Code الإذن قبل تشغيل `rdc`. لتجاوز الطلب في فحوص القراءة فقط، اسمح بهذه الأنماط في إعدادات Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

اترك `rdc repo up` و`rdc repo delete` خارج القائمة ليسأل Claude Code في كل مرة.

## أمثلة على المهام

فحص جهاز: اطلب حالة `prod-1`. يشغّل Claude Code الأمر `rdc machine status prod-1 -o json` ويقرأ الجهاز والمستودعات والحاويات والخدمات.

نشر مستودع:

1. اطلب نشر `mail` على `prod-1`.
2. يعاين Claude Code النتيجة بالأمر `rdc repo up mail@prod-1 --dry-run -o json`.
3. بعد الموافقة يشغّل `rdc repo up mail@prod-1 --yes`.

تشخيص حاوية غير سليمة:

1. يسرد Claude Code حالات الحاويات بالأمر `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. يقرأ أحدث السجلات بالأمر `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

مزامنة الملفات: يعاين `rdc repo sync upload mail@prod-1 --local ./config --dry-run` النتيجة، وينقل الأمر نفسه دون `--dry-run` الملفات فعلاً.

## نصائح

- يعمل Claude Code بلا طرفية، فالمخرجات JSON أصلاً و`-o json` اختياري.
- يتيح `rdc --help-all` لـ Claude Code اكتشاف كل الأوامر.
- يُبقي `--fields` استهلاك السياق منخفضاً عندما تهمّ بعض المفاتيح فقط.
- عندما يفشل شرط مسبق، ينقل Claude Code إلى المستخدم الأمر الموجود في الحقل `next.options[].run` من الخطأ.

## ذات صلة

- [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety)
- [إعداد خادم MCP](/ar/docs/ai-agents-mcp)
- [مرجع مخرجات JSON](/ar/docs/ai-agents-json-output)
