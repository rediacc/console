---
title: الدفع والسحب بالفروق
description: انقل الكتل المتغيرة فقط من مستودع بين الأجهزة، باستخدام أساس ثابت موجود على الطرفين.
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: ar
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# الدفع والسحب بالفروق

عندما يوجد الأساس الثابت نفسه على جهازين، ينقل `rdc repo push` و`rdc repo pull` الكتل المتغيرة فقط بدل الصورة المشفّرة كاملة. مستودع بحجم 1 GB مع بضع كتل متغيرة ينتقل بالميغابايت.

## الفروق التلقائية

لا حاجة إلى خيار في الحالة المعتادة. بعد دفع كامل، يحتفظ CLI بالصورة المدفوعة كأساس ثابت على الجهازين ويسجّله. ويشحن الدفع التالي لذلك المستودع الفروق فقط.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

إعادة دفع كاملة لنسخة متفرعة موجودة تحتاج إلى `--force`، لأنها تستبدل الصورة كلها.

## تثبيت أساس

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- يسمّي `--delta-base <guid>` إيداعاً ثابتاً موجوداً على الجهازين. يجب أن يكون متطابقاً على الطرفين، وهو ما يضمنه إيداع أو نسخة متفرعة بـ `--immutable`.
- يتحكم `--strategy <auto|physical|shared>` في كيفية اكتشاف الكتل المتغيرة. `auto` هو الصواب في الغالبية العظمى من الحالات.
- يكتب `pull --force` فوق مستودع محلي موجود.

## الحدود

- يعمل النقل بالفروق بين الأجهزة فقط. الدفع إلى تخزين كائنات سحابي يرسل الصورة كاملة دائماً.
- يجب أن يكون الأساس موجوداً ومتطابقاً بايتاً ببايت على الجهازين.

راجع [شرح النقل بالفروق](/ar/docs/tutorial-delta-transfer) لتشغيل تطبيقي.

## ذات صلة

- [التفرّع بأسلوب Git](/ar/docs/repo-branching)
- [ترحيل مستودع](/ar/docs/repositories-migrate)
