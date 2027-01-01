---
title: التفرّع بأسلوب Git
description: "عامل النسخ المتفرعة كإيداعات Git: جمّد نسخة متفرعة في إيداع ثابت، وسمِّ الفروع، واسحب الإيداعات إلى نسخ متفرعة قابلة للكتابة، وتنقّل في السجل."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: ar
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# التفرّع بأسلوب Git

يحوّل Rediacc النسخ المتفرعة الفورية إلى سجل بأسلوب Git. **الإيداع** نسخة متفرعة مجمّدة وثابتة البايتات ترفض التركيب. و**الفرع** اسم يشير إلى إيداع. يحوّل `rdc repo checkout` إيداعاً إلى نسخة متفرعة قابلة للكتابة، ويجمع `rdc repo merge` خطّي سجل.

يحتفظ الجهاز بالإيداعات. ويحتفظ إعداد CLI المحلي بأسماء الفروع و`HEAD` وسجل المراجع، وهذا هو التقسيم نفسه الذي يجريه Git بين الكائنات والمراجع.

## متى تستخدمه

- جمّد نسخة متفرعة تستحق الحفظ، مثل نتيجة تشغيل وكيل ذكاء اصطناعي في نسخة متفرعة من الإنتاج، وسمِّها.
- أودِع قبل ترحيل محفوف بالمخاطر لتحصل على نقطة تراجع لا يمكن أن تتغير.
- قارن أي إيداعين بـ [`rdc repo diff`](/ar/docs/repo-diff).
- ادمج خط عمل تمت مراجعته بـ [`rdc repo merge`](/ar/docs/repo-branching-merge).

يكفي `rdc repo fork` العادي لنسخة مؤقتة. وتؤتي الإيداعات ثمارها عندما تستحق حالةٌ أن تُسمّى أو تُشحن.

## الإيداع

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

يجب أن تكون النسخة المتفرعة مركَّبة. يسجّل الإيداع الرسالة والمؤلف والوقت والأصل، وتواصل نسخة العمل دون تغيير. ويُرفض إيداع مستودع ثابت: اسحبه إلى نسخة متفرعة قابلة للكتابة أولاً.

## الفرع

```bash
rdc repo branch my-app:work --branch staging
```

يسجّل هذا اسماً في الإعدادات المحلية فقط. وتحتاج النسخة المتفرعة إلى إيداع واحد على الأقل.

## السحب

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

تسحب الصيغة الأولى إيداعاً بمعرّف GUID الكامل، وهو ما يطبعه `rdc repo commit`. أما المعرّف المختصر فلا يُعثر عليه. ومع `--from`، يكون الوسيط الأول اسم فرع على نسخة العمل تلك. يتم السحب شبه فورياً لأي حجم مستودع.

## التنقل في السجل

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

يقرأ `log` سلسلة الآباء المسجّلة عند الإيداع دون تركيب أي شيء، الأحدث أولاً. تضم نتيجة JSON الحقول `success` و`start` ومصفوفة `entries`. ولكل مدخل `guid` و`parent` و`immutable`، وعند ضبطها `message` و`author` و`committed_at`.

## النسخ المتفرعة الثابتة

ينشئ `rdc repo fork --immutable` نسخة متفرعة مجمّدة في خطوة واحدة، دون إيداع منفصل. مفيد كأساس يجب أن يتطابق على جهازين للـ[النقل بالفروق](/ar/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## القيود

- أسماء الفروع و`HEAD` وسجل المراجع تعيش في الإعدادات المحلية، لا على الجهاز. دفع إيداع يشحن الإيداع لا اسم الفرع.
- لا يمكن تركيب إيداع. اسحبه لتشغيله أو تعديله.
- السجل سلسلة آباء واحدة. يتوقف `log` عند إيداع تفتقد بياناته الوصفية على الجهاز المستعلَم.

## ذات صلة

- [الدمج والتنظيف](/ar/docs/repo-branching-merge)
- [الدفع والسحب بالفروق](/ar/docs/repo-branching-delta)
- [rdc repo diff](/ar/docs/repo-diff)
- [المستودعات](/ar/docs/repositories)
- [شرح التفرّع](/ar/docs/tutorial-branching)
