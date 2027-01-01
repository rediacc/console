---
title: المستودعات
description: أنشئ مستودعات مشفّرة على أجهزة بعيدة وركّبها واسردها وتفرّع منها واحذفها.
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ar
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# المستودعات

المستودع وحدة مشفّرة ومعزولة على جهاز بعيد، بمفتاح خاص بها يُحفظ في إعدادات العميل. عند تركيبه يوفّر نظام ملفات معزولاً لبيانات التطبيق، وخدمة Docker مخصصة منفصلة عن خدمة المضيف، ونطاق شبكة خاصاً بعنوان مستقل لكل خدمة.

## إنشاء مستودع

```bash
rdc repo create my-app -m server-1 --size 10G
```

الخياران `-m, --machine` و`--size` (مثل `5G` أو `50G`) مطلوبان. يولّد الأمر قيم المستودع، ومنها:

- **معرّف GUID للمستودع**: يعرّف المستودع على الجهاز.
- **مفتاح القرص**: عبارة المرور التي تفتح قرص المستودع ونسخه الاحتياطية. يُحفظ في إعدادات العميل، في الحقل `credential`، ولا يُخزَّن على الجهاز.

> **احفظ مفتاح القرص بأمان.** فقدانه يعني أن البيانات لا يمكن استردادها.

## التركيب وإلغاء التركيب

التركيب جزء من النشر: يفك `rdc repo up` التشفير ويركّب المستودع، ثم ينفّذ Rediaccfile الخاص به. لا يوجد أمر تركيب منفصل.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` غير مقبول في هذا الإصدار. يبدأ التطبيق من قرصه. راجع [الخدمات](/ar/docs/services) للبدء والإيقاف.

## فحص الحالة والسرد

```bash
rdc repo status my-app
rdc repo list -m server-1
```

تعرض القائمة عمود `Type`:

| النوع | المعنى |
|---|---|
| `grand` | مستودع من المستوى الأعلى |
| `fork` | نسخة متفرعة من مستودع آخر |
| `unknown` | لا يستطيع CLI تصنيف المستودع، وعادةً هو بقية عملية مقطوعة |

نظّف المدخلات المجهولة بـ [`rdc machine prune --prune-unknown`](/ar/docs/pruning#delete-unknown-images-with---prune-unknown).

## التفرّع

النسخة المتفرعة مستودع جديد مستقل بمعرّف GUID ونطاق شبكة خاصين به. تتشارك البيانات غير المتغيرة مع أصلها، فتكون جاهزة في ثوانٍ أياً كان الحجم، ولا تستهلك قرصاً إضافياً إلا بقدر ما تتغير.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- تبدأ النسخة المتفرعة بمفتاح القرص الخاص بالأصل وبياناته، بما فيها بيانات الاعتماد المخزّنة في ملفات. راجع [ما لا يعزله Rediacc](/ar/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- لا تُنسخ الأسرار ومنح GPU ومنح الصلاحيات. تبدأ النسخة المتفرعة بدونها. راجع [الأسرار](/ar/docs/repositories-secrets).
- يعود `--no-wait` بعد أن تبدأ الحاويات. تابع التقدم بالأمر `rdc machine status <machine> --containers`.

لتجميد النسخ المتفرعة وتسميتها ودمجها كإيداعات git، راجع [التفرّع بأسلوب Git](/ar/docs/repo-branching).

## إصلاح الملكية

الملفات المرفوعة من محطة عمل تحتفظ بملكية المستخدم المحلي. سلّمها إلى المستخدم الشامل `rediacc`:

```bash
rdc repo admin ownership my-app
```

يضبط `--uid <uid>` مالكاً مختلفاً. ويسلّم `--root-owned` الملفات التي يملكها الجذر إلى ذلك المالك، مع `--dry-run` للمعاينة و`--undo` للتراجع. يبيّن [دليل الترحيل](/ar/docs/migration) متى يُستخدم.

## التحقق وتطبيق قالب

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

يفحص `validate` سلامة نظام الملفات. ويعرض `template list` القوالب المتاحة.

## الحذف

```bash
rdc repo delete my-app
```

يُوقَف التطبيق، ويحتفظ جهازه بالقرص 7 أيام على الأقل. وإلى ذلك الحين يمكن استعادته ببياناته وأسراره ونسخه الاحتياطية السحابية:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

أما النسخة المتفرعة فتُحذف فوراً، ولا يمكن استعادة بياناتها. ويستطيع الشخص أن يحذف تطبيقاً فوراً أيضاً، باستخدام `--now` في طرفية. ولا يستطيع وكيل الذكاء الاصطناعي ذلك.

أضف `--dry-run` للمعاينة. ومع `--now`، أضف `--purge-backups` لحذف نسخه الاحتياطية السحابية بعد [مهلة الحذف](/ar/docs/backup-restore-retention#delayed-destruction)، وهي 7 أيام افتراضياً، بدل تركها تنتهي.

## ذات صلة

- [التخزين وتحديد الأحجام](/ar/docs/repositories-storage): تغيير الحجم والتقليم والنمو التلقائي
- [حدود الموارد](/ar/docs/repositories-limits): الذاكرة ووحدة المعالجة والإدخال/الإخراج ووحدة الذاكرة العشوائية
- [الأسرار](/ar/docs/repositories-secrets): بيانات اعتماد وقت النشر
- [نقل مستودع](/ar/docs/repositories-migrate): سير عملية النقل، والتنظيف
- [الخدمات](/ar/docs/services)
