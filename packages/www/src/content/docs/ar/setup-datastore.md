---
title: مخازن البيانات
description: حدّد حجم مجمّع التخزين الذي يحتفظ بالمستودعات المشفّرة وكبّره واختر واجهته الخلفية.
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ar
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# مخازن البيانات

مخزن البيانات هو مجمّع التخزين على الجهاز الذي يحتفظ بصور المستودعات. ينشئ `rdc machine setup` مخزن بيانات محلياً افتراضياً: نظام ملفات BTRFS مدعوم بملف على قرص الخادم نفسه. تلائم هذه الواجهة الخلفية تقريباً كل نشر على جهاز واحد ولا تحتاج إلى أي شيء غير الخادم.

## تحديد حجم مخزن البيانات

يقبل `--datastore-size` في `rdc machine setup` نسبة من القرص المتاح (`95%`، وهي الافتراضية) أو حجماً مطلقاً مثل `50G` أو `1T`. وتُحدَّد أحجام المستودعات بشكل منفصل عند `repo create` ويمكنها أن تكبر أثناء التشغيل، فلا داعي للحجز الزائد.

افحص المساحة الحرة على جهاز:

```bash
rdc machine status server-1 --system
```

## تكبير مخزن البيانات

غيّر الحجم أثناء التشغيل، مسمّياً مخزن البيانات الذي يطبعه `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

تُكبَّر أحجام المستودعات داخل مخزن البيانات بشكل منفصل بـ `rdc repo expand` (قيد التشغيل) أو `rdc repo resize` (متوقف).

## استخدام Ceph لتخزين مشترك

للتخزين المشترك أو القابل للتوسع أفقياً، أنشئ مخزن البيانات على عنقود Ceph خارجي بدلاً من ذلك. يعيش مخزن البيانات على صورة RBD مع BTRFS فوقها، وتستخدم النسخ المتفرعة استنساخات RBD بنمط النسخ عند الكتابة بدل reflinks في BTRFS.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| الخيار | الوصف |
|--------|-------------|
| `--backend <type>` | `local` (مدعوم بملف، يبقى على الجهاز) أو `rbd` (Ceph، قابل للنقل بين الأجهزة) |
| `--pool <name>` | مجمّع Ceph، و`rbd` افتراضياً |
| `--image <name>` | اسم صورة RBD، واسم مخزن البيانات افتراضياً |
| `--cluster <name>` | يربط مخزن البيانات بعنقود Kubernetes؛ فلا يحتفظ حينها إلا بمستودعات Kubernetes |

تخزّن الإعدادات أسماء المجمّع والصورة فقط. وتبقى مفاتيح Ceph على الأجهزة.

## إنشاء مستودع على مخزن بيانات مسمّى

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## نقل مخزن بيانات أو سحبه من الخدمة

| المهمة | الأمر |
|------|---------|
| عرض الحالة | `rdc datastore status <datastore>` |
| إلحاقه بجهاز آخر | `rdc datastore attach <datastore> --to <machine>` |
| فصله عن جهازه | `rdc datastore detach <datastore>` |
| تفرّع مخزن بيانات | `rdc datastore fork <datastore> --tag <tag>` |
| الحذف | `rdc datastore delete <datastore>` |

## ذات صلة

- [إعداد الجهاز](/ar/docs/setup) للبداية بثلاثة أوامر
- [البنية](/ar/docs/architecture) لمقارنة الواجهتين الخلفيتين
- [Kubernetes](/ar/docs/kubernetes) للعناقيد والوحدات الدائمة
- [المستودعات](/ar/docs/repositories) لإنشاء المستودعات وتغيير أحجامها
