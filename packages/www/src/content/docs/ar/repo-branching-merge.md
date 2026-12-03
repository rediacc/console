---
title: دمج الإيداعات وتنظيفها
description: ادمج نسخة متفرعة أو إيداعاً في آخر دون تغيير مستودع حي، ثم اجمع الإيداعات غير القابلة للوصول وافحص المراجع.
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: ar
sourceHash: "2712f21cf0a059ec"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# دمج الإيداعات وتنظيفها

يجلب `rdc repo merge` إيداعاً مصدراً أو نسخة متفرعة إلى نسخة عمل هدف. تُبنى النتيجة في نسخة وتُبدَّل، فالدمج المقطوع يترك الهدف الأصلي سليماً. ويحافظ `rdc repo gc` و`rdc repo admin fsck` على ترتيب مخزن الإيداعات. وللنموذج وراء الإيداعات والفروع، راجع [التفرّع بأسلوب Git](/ar/docs/repo-branching).

## الدمج

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| الخيار | الوصف |
|---|---|
| `--from <source>` | الإيداع أو النسخة المتفرعة المصدر. مطلوب |
| `--force` | يوقف هدفاً مركَّباً أو قيد التشغيل أولاً، ثم يدمج. وبدونه يُرفض هدف كهذا |
| `--resolve <ours\|theirs>` | دمج ثلاثي لكل ملف. الملفات المتغيرة على الجانبين تحتفظ بإصدار الهدف (`ours`) أو تأخذ إصدار المصدر (`theirs`) |
| `--base <guid>` | الجد المشترك للدمج الثلاثي. افتراضه أصل إيداع المصدر، أو الإيداع الحالي للهدف |

بدون `--resolve`، يأخذ الدمج صورة المصدر كاملة، فيصبح الهدف هو المصدر. ومع `--resolve`، تؤخذ الملفات المتغيرة على جانب واحد من ذلك الجانب، وتتبع الملفات المتغيرة على الجانبين الخيار. يُبلَّغ عن المسارات المتعارضة:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

يعمل الحل على الملفات كاملة. ولا ينتج مقاطع على مستوى الأسطر ولا علامات تعارض.

## جمع الإيداعات غير القابلة للوصول

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

الإيداع قابل للوصول عندما يؤدي إليه طرف فرع أو `HEAD` عبر سلسلة الآباء. يسرد `gc` الإيداعات على الجهاز التي لا يصل إليها أي مرجع ولا يحذفها إلا مع `--apply`. ولا يُجمع إيداع مركَّب أو نسخة عمل أبداً.

## فحص المراجع

```bash
rdc repo admin fsck -m server-1
```

`fsck` للقراءة فقط. يبلّغ عن المراجع المعلّقة (فرع أو `HEAD` يشير إلى إيداع غير موجود على الجهاز) والإيداعات اليتيمة (إيداعات لا يصل إليها أي مرجع). استرد اليتامى بالأمر `rdc repo gc --apply`.

## ذات صلة

- [التفرّع بأسلوب Git](/ar/docs/repo-branching)
- [rdc repo diff](/ar/docs/repo-diff)
