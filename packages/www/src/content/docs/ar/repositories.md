---
title: المستودعات
description: أنشئ مستودعات مشفّرة بـ LUKS على أجهزة بعيدة وركّبها واسردها وتفرّع منها واحذفها.
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ar
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# المستودعات

المستودع صورة قرص مشفّرة بـ LUKS على جهاز بعيد. عند تركيبه يوفّر نظام ملفات معزولاً لبيانات التطبيق، وخدمة Docker مخصصة منفصلة عن خدمة المضيف، ونطاقاً خاصاً من عناوين loopback لخدماته.

## إنشاء مستودع

```bash
rdc repo create my-app -m server-1 --size 10G
```

الخياران `-m, --machine` و`--size` (مثل `5G` أو `50G`) مطلوبان. يطبع الأمر ثلاث قيم مولَّدة:

- **معرّف GUID للمستودع**: يعرّف الصورة المشفّرة على الجهاز.
- **بيانات الاعتماد**: عبارة المرور التي تفتح الصورة. تُحفظ في إعدادات CLI المحلية ولا تُخزَّن على الجهاز.
- **معرّف الشبكة**: يحدد الشبكة الفرعية loopback الخاصة بالمستودع.

> **احفظ بيانات الاعتماد بأمان.** فقدانها يعني أن البيانات لا يمكن استردادها.

## التركيب وإلغاء التركيب

التركيب جزء من النشر: يفك `rdc repo up` التشفير ويركّب المستودع، ثم ينفّذ Rediaccfile الخاص به. لا يوجد أمر تركيب منفصل.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

ينشئ `rdc repo down --checkpoint` نقطة تفتيش CRIU للحاويات الموسومة `rediacc.checkpoint=true` قبل إلغاء التركيب. راجع [الخدمات](/ar/docs/services) للبدء والإيقاف.

## فحص الحالة والسرد

```bash
rdc repo status my-app
rdc repo list -m server-1
```

تعرض القائمة عمود `Type`:

| النوع | المعنى |
|---|---|
| `grand` | مستودع من المستوى الأعلى |
| `fork` | نسخة متفرعة بنمط النسخ عند الكتابة من مستودع آخر |
| `unknown` | لا يستطيع CLI تصنيف المستودع، وعادةً هو بقية عملية مقطوعة |

نظّف المدخلات المجهولة بـ [`rdc machine prune --prune-unknown`](/ar/docs/pruning#phase-3---prune-unknown-surgical).

## التفرّع

النسخة المتفرعة مستودع جديد بمعرّف GUID ومعرّف شبكة خاصين به، يتشارك بيانات الأصل بنمط النسخ عند الكتابة. يستغرق التفرّع الوقت نفسه تقريباً لأي حجم.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- تتشارك النسخة المتفرعة بيانات اعتماد الأصل والبيانات على القرص، بما فيها بيانات الاعتماد المخزّنة في ملفات. راجع [ما لا يعزله Rediacc](/ar/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- لا تُنسخ الأسرار ومنح GPU ومنح الصلاحيات. تبدأ النسخة المتفرعة بدونها. راجع [الأسرار](/ar/docs/repositories-secrets).
- يعود `--no-wait` بعد أن تبدأ الحاويات. تابع التقدم بالأمر `rdc machine status <machine> --containers`.

لتجميد النسخ المتفرعة وتسميتها ودمجها كإيداعات git، راجع [التفرّع بأسلوب Git](/ar/docs/repo-branching).

## إصلاح الملكية

الملفات المرفوعة من محطة عمل تصل بمعرّف UID المحلي. اضبطها على المستخدم الشامل (UID 7111):

```bash
rdc repo admin ownership my-app
```

يضبط `--uid <uid>` مالكاً مختلفاً. ويسلّم `--root-owned` الملفات التي يملكها الجذر إلى ذلك المالك، مع `--dry-run` للمعاينة و`--undo` للتراجع. يبيّن [دليل الترحيل](/ar/docs/migration) متى يُستخدم.

## التحقق وتطبيق قالب

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

يفحص `validate` سلامة نظام الملفات. ويعرض `template list` القوالب المتاحة.

## الحذف

```bash
rdc repo delete my-app
```

يدمّر الحذف الصورة المشفّرة ولا يمكن التراجع عنه. يُؤرشف مدخل إعدادات النسخة المتفرعة ويمكن استعادته بالأمر `rdc repo admin archive restore`. وللمستودع الأصلي، يؤرشف `--archive-config` المدخل أيضاً. أضف `--dry-run` للمعاينة، أو `--purge-backups` لحذف نسخه الاحتياطية السحابية الآن بدل تركها تنتهي.

## ذات صلة

- [التخزين وتحديد الأحجام](/ar/docs/repositories-storage): تغيير الحجم والتقليم والنمو التلقائي
- [حدود الموارد](/ar/docs/repositories-limits): الذاكرة ووحدة المعالجة والإدخال/الإخراج ووحدة الذاكرة العشوائية
- [الأسرار](/ar/docs/repositories-secrets): بيانات اعتماد وقت النشر
- [نقل مستودع](/ar/docs/repositories-migrate): الترحيل المباشر والتنظيف
- [الخدمات](/ar/docs/services)
