---
title: دليل الترحيل
description: انقل مشروعاً قائماً، بملفاته وخدمات Docker وقواعد بياناته، إلى مستودع Rediacc مشفّر.
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: ar
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# دليل الترحيل

ينتقل مشروع قائم، سواء على خادم تقليدي أو جهاز تطوير، إلى مستودع مشفّر في ست خطوات: أنشئ المستودع، وارفع الملفات، وأصلح الملكية، وأضف Rediaccfile، وكيّف ملف compose، وشغّل الخدمات. المتطلبات [CLI rdc](/ar/docs/installation) مثبّتاً وجهاز مرّ بـ[إعداد الجهاز](/ar/docs/setup).

## 1. إنشاء مستودع

حدّد حجمه للمشروع مع صور Docker وبيانات الحاويات.

```bash
rdc repo create my-project -m server-1 --size 20G
```

يمكن تكبير مستودع متوقف بـ `rdc repo resize`، ومستودع قيد التشغيل بـ `rdc repo expand`.

## 2. رفع الملفات

ركّب المستودع دون تشغيل الخدمات، وعاين النقل، ثم ارفع.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

المزامنات اللاحقة التي يجب أن تطابق المجلد المحلي تماماً تضيف `--mirror`، الذي يحذف الملفات البعيدة غير الموجودة محلياً. شغّله مع `--dry-run` أولاً. المزيد من الخيارات في [الأدوات](/ar/docs/tools).

## 3. إصلاح ملكية الملفات

تحمل الملفات المرفوعة ملكية المستخدم المحلي. لملفات المستودع مالك مشترك واحد، ليملك VS Code والطرفيات والأدوات الوصول نفسه. يطبّقه هذا الأمر:

```bash
rdc repo admin ownership my-project
```

عندما توجد حاويات Docker، يكتشف الأمر مجلدات بياناتها القابلة للكتابة ويتخطاها، لأن خدمات مثل MariaDB أو Nextcloud تملك ملفاتها بمستخدميها الخاصين.

- شغّله بعد الرفع.
- شغّله مرة أخرى بعد أول `repo up` عندما ينبغي استبعاد مجلدات البيانات. قبل أن تعمل الحاويات لا يُستبعد شيء، وتعيد الحاويات إنشاء بياناتها عند أول بدء.
- يختار `--uid <uid>` مالكاً مختلفاً للملفات القديمة. أبقِ الافتراضي للمستودعات الجديدة.

## 4. إضافة Rediaccfile

يحدد `Rediaccfile` في جذر المشروع كيف تبدأ الخدمات وتتوقف.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

استخدم `renet compose --` ولا تستخدم `docker compose` أو `sudo docker` أبداً. يضيف الغلاف شبكة المضيف والعناوين الخاصة بكل خدمة واكتشاف الخدمات التي تعتمد عليها المستودعات، ويُرفض `docker compose` المجرد أثناء التحقق. كما يُسقط `sudo` المتغير `DOCKER_HOST`، فتذهب الحاويات إلى خدمة النظام. تفاصيل دورة الحياة في [الخدمات](/ar/docs/services).

## 5. تكييف ملف compose

أزل تعيينات `ports:` و`network_mode`، واربط الخدمات بالاسم. التفاصيل ومثال قبل وبعد في [ترحيل ملفات Compose](/ar/docs/migration-compose).

## 6. تشغيل الخدمات

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

يركّب `repo up` المستودع ويشغّل خدمة Docker الخاصة به وينفّذ `up()` من ملفات Rediaccfile. ولبدء الخدمات تلقائياً بعد إعادة تشغيل الخادم، شغّل `rdc repo admin autostart enable my-project`، الذي يخزّن مفتاحاً على الخادم فيستطيع أي صاحب صلاحيات جذر تركيب المستودع. راجع [الخدمات](/ar/docs/services-autostart).

## قواعد البيانات والاعتماديات

للمشاريع ذات قاعدة بيانات، مثل WordPress مع MariaDB أو واجهة API مع Redis، ارفع الملفات ثم شغّل `repo up` لتنشئ الحاويات مجلدات بياناتها، ثم شغّل إصلاح الملكية. تخطَّ `node_modules` عند الرفع وثبّت الاعتماديات في `up()`.

## استكشاف الأخطاء

| العَرَض | الحل |
|---------|-----|
| رفض الإذن بعد الرفع | شغّل `rdc repo admin ownership my-project` |
| توقفت حاوية عن العمل بعد إصلاح الملكية | أوقف بـ `rdc repo down`، واحذف مجلد بيانات تلك الحاوية وشغّل `rdc repo up`؛ فتعيد الحاوية إنشاءه |
| حاوية لا تبدأ | اقرأ `rdc repo logs my-project -c <container>` وتأكد من أن الخدمة بدأت عبر `renet compose` |

## ذات صلة

- [ترحيل ملفات Compose](/ar/docs/migration-compose)
- [الخدمات](/ar/docs/services)
- [قواعد Rediacc](/ar/docs/rules-of-rediacc)
- [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore)
