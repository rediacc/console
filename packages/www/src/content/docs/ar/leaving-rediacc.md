---
title: "مغادرة Rediacc"
description: "خذ كل تطبيق مع بياناته ومفاتيحه وإعداداته، وشغّله باستخدام Docker العادي."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: ar
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# مغادرة Rediacc

تنقل هذه الخطوات تطبيقاً إلى خادم Linux لا يعمل عليه Rediacc. وتستمر التطبيقات في العمل على أجهزتها في هذه الأثناء. نفّذ الخطوتين 1 و2 قبل انتهاء الخطة المدفوعة. تخص الخطوات مستودعات Docker على التخزين المحلي الافتراضي، لا مستودعات Kubernetes ولا Ceph. لا يمكن قراءة اللقطات في حاوية تخزين (bucket) خاصة بك إلا بحساب Rediacc مفتوح، لذا نزّلها مسبقاً.

- يحتاج الخادم الجديد إلى Docker مع Compose وإلى `cryptsetup`. انقل الصورة إلى هناك على قرص خارجي، أو انسخها باستخدام `rsync --sparse`.
- يحتاج القرص إلى مساحة للصورة التي قد تبلغ الحجم الكامل للمستودع. ويحتاج الخادم الجديد أيضاً إلى مساحة للملفات المستخرجة.
- تستخدم الأوامر الوسم `latest` والإعدادات `rediacc`. يحل أي وسم آخر محل `latest` في المؤشرات وأسماء الملفات. ولإعدادات أخرى أضف `--config <name>`، وملفها هو `<name>.json`.

## 1. احفظ الإعدادات والمفاتيح

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. يجلب `rdc vault disable` أحدث الإعدادات ويبقيها على هذا الجهاز. تخطَّ الأمر إذا لم تكن الإعدادات في [تخزين الإعدادات](/ar/docs/config-storage) قط.
2. انسخ `~/.config/rediacc/rediacc.json` إلى مكان آمن. يحتوي الملف بنص صريح على مفاتيح SSH ومفتاح القرص لكل مستودع والأسرار المخزنة.
3. يعرض الأمران الآخران مفتاح القرص لمستودع واحد، وهو الحقل `credential`، وأسراره. احفظهما في مدير كلمات مرور. ويحتاجان إلى طرفية تفاعلية.
4. مع كلمة مرور رئيسية، تبقى الأسرار في الملف مشفّرة، وتطلبها الأوامر أعلاه. ويحوّل `rdc config master-password remove` الملف إلى نص صريح.

## 2. انسخ التطبيق وبياناته

لا يتوقف التطبيق إلا أثناء نسخ صورته.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

شغّل التطبيق مجدداً بالأمر `rdc repo up my-app`، وهو آخر أمر أعلاه. النسخة هي `server-1/my-app.latest.<time>.img` على القرص، ولا تتضمن التغييرات اللاحقة. وللنقل النهائي، نفّذ أول أمرين مرة أخرى واترك التطبيق متوقفاً. يكتب كل تشغيل ملفاً خاصاً به. ومع `--update` يرسل الفروق فقط، وتحل النسخة الجديدة محل الأقدم.

للحالات الأقدم، نزّل النسخ الاحتياطية المستضافة أيضاً. يعرض `rdc backup manifests -o json` المعرّفات، كلٌّ مع مستودعه وجهازه:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

تحصل كل لقطة على ملف خاص بها، `my-app.latest.<snapshot>.img`، فيتسع لها كلها مجلد واحد. الرمز المميز والخيارات موضحة في [تنزيل النسخ الاحتياطية](/ar/docs/backup-download).

## 3. افتح النسخة دون Rediacc

الصورة قرص Linux قياسي مشفّر. على أي خادم Linux فيه `cryptsetup`، افتح أحدث ملف وأدخل مفتاح القرص من الخطوة 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

يحافظ `cp -a` على مالكي الملفات، وهو ما تحتاجه قواعد البيانات. توجد الصورة المنزّلة مع `--store` مباشرةً في المجلد المحدد في `--to`، دون مجلد الجهاز.

## 4. شغّله باستخدام Docker العادي

عدّل ملف compose أولاً:

1. أضف `ports:` لكل خدمة يجب الوصول إليها. كان وكيل Rediacc يتولى ذلك من قبل.
2. استبدل المتغيرات التي يضبطها Rediacc، مثل `SERVICE_IP` و`DB_IP` وغيرها من أسماء `<SERVICE>_IP`، وكذلك `REDIACC_*`. استخدم اسم الخدمة للاتصال و`0.0.0.0` للاستماع.
3. استبدل كل متغير `REDIACC_SECRET_<KEY>` وكل مسار ملف يوفّره Rediacc ضمن `secrets:` بملف `.env` أو ملف سر خاص بالتطبيق.
4. انقل وحدات التخزين المسماة. توجد بياناتها في `.rediacc/docker/data/volumes/<volume>/_data`.
5. نفّذ يدوياً ما تفعله `up()` في Rediaccfile قبل تشغيل الحاويات.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

اقرأ مخرجات `docker compose config` قبل التشغيل. فهي تحذّر من كل متغير غير مضبوط. ومع ذلك يبدأ Compose ويستخدم قيمة فارغة، حتى لسر منسي.

تظل أسماء الخدمات تعمل بين الحاويات. بعد ذلك وجّه النطاق إلى الخادم الجديد، مع وكيل عكسي من اختيارك لـ HTTPS.

## ما يحدث بعد انتهاء الخطة

| ماذا | بعد الانتهاء |
|---|---|
| التطبيقات العاملة | تستمر في العمل ويمكن إعادة تشغيلها. راجع [ما تحتاجه كل عملية](/ar/docs/subscription-licensing-operations) |
| تجديد التراخيص | يستمر، مهما كان عدد الأجهزة |
| النسخ الاحتياطية المستضافة | لا نسخ جديدة. تعمل الاستعادة والتنزيل 30 يوماً، ثم تُحذف النسخ. وتصل رسائل تذكير بالبريد الإلكتروني |
| النسخ في حاوية تخزين (bucket) خاصة بك | تبقى الملفات في الحاوية، لكن لا يقرؤها إلا حساب Rediacc مفتوح. نزّلها كما في الخطوة 2 مع `--from <store-id>` |
| الحساب المغلق | يمكن للمالك استعادته خلال 30 يوماً. بعد ذلك يُحذف الحساب وبياناته، بما فيها تخزين الإعدادات |
