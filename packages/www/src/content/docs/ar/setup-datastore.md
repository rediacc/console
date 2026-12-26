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
sourceHash: "4cd236f99d33782f"
sourceCommit: "ace8d4b65dfd619432e7200bc818f2004a197811"
---

# مخازن البيانات

مخزن البيانات هو مجمّع التخزين على الجهاز الذي يحتفظ بمستودعاته المشفّرة. ينشئ `rdc machine setup` مخزن بيانات محلياً افتراضياً، على قرص الخادم نفسه. تلائم هذه الواجهة الخلفية تقريباً كل نشر على جهاز واحد ولا تحتاج إلى أي شيء غير الخادم.

## تحديد حجم مخزن البيانات

يقبل `--datastore-size` في `rdc machine setup` نسبة من القرص المتاح (`95%`، وهي الافتراضية) أو حجماً مطلقاً مثل `50G` أو `1T`. وتُحدَّد أحجام المستودعات بشكل منفصل عند `repo create` ويمكنها أن تكبر أثناء التشغيل، فلا داعي للحجز الزائد.

افحص المساحة الحرة على جهاز:

```bash
rdc machine status server-1 --system
```

## تكبير مخزن البيانات

مخزن البيانات المحلي الإضافي، أي الذي يطبعه `rdc datastore list`، يُغيَّر حجمه وهو متوقف عن العمل. أوقف مستودعاته، ثم افصله وغيّر حجمه وألحقه من جديد:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

إذا انقطع تغيير الحجم، فشغّل الأمر نفسه مرة أخرى. فهو يُتم ما تبقّى.

أما مخزن البيانات على Ceph فيكبر فقط، ويكبر وهو ملحَق. شغّل هذا على الجهاز الذي يحتفظ به:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

أما مخزن البيانات الذي ينشئه `rdc machine setup` فلا يظهر في تلك القائمة. وسّعه أثناء استخدامه، على الجهاز نفسه:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

تُكبَّر أحجام المستودعات داخل مخزن البيانات بشكل منفصل بـ `rdc repo expand` (قيد التشغيل) أو `rdc repo resize` (متوقف).

## استخدام Ceph لتخزين مشترك

للتخزين المشترك أو القابل للتوسع أفقياً، أنشئ مخزن البيانات على عنقود Ceph خارجي بدلاً من ذلك. يعيش مخزن البيانات على صورة كتل Ceph ‏(RBD)، ويمكن نقله بين الأجهزة، والتفرّع عليه سريع بقدر سرعته على مخزن بيانات محلي.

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
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## نقل مخزن بيانات أو سحبه من الخدمة

| المهمة | الأمر |
|------|---------|
| عرض الحالة | `rdc datastore status <datastore>` |
| إلحاقه بجهاز آخر | `rdc datastore attach <datastore> --to <machine>` |
| أخذه من جهاز لم يعد موجوداً | `rdc datastore attach <datastore> --to <machine> --force` |
| فصله عن جهازه | `rdc datastore detach <datastore>` |
| تفرّع مخزن بيانات | `rdc datastore fork <datastore> --tag <tag>` |
| الحذف | `rdc datastore delete <datastore>` |

ينتمي مخزن البيانات على Ceph إلى جهاز واحد في كل مرة. يمنع `--force` الجهاز القديم من الوصول إليه، وعندما يعود يتركه وشأنه. حدّث أولاً كل جهاز يستخدم مخزن البيانات عبر `rdc machine setup <machine>` ثم أعد تشغيله مرة واحدة. فالإصدار الأقدم لا يعرف لمن ينتمي، ويستخدم اتصال Ceph واحداً لكل مخازن بياناته، فمنعه من أحدها يوقف البقية أيضاً. يحتاج مفتاح Ceph في كل جهاز إلى الصلاحيتين `mon 'profile rbd'` و`osd 'profile rbd pool=<pool>'`. مع مفتاح أضيق يبقى مخزن البيانات مفصولًا بعد إعادة التشغيل ويُرفض `--force`.

## ذات صلة

- [إعداد الجهاز](/ar/docs/setup) للبداية بثلاثة أوامر
- [البنية](/ar/docs/architecture) لمقارنة الواجهتين الخلفيتين
- [Kubernetes](/ar/docs/kubernetes) للعناقيد والوحدات الدائمة
- [المستودعات](/ar/docs/repositories) لإنشاء المستودعات وتغيير أحجامها
