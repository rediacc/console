---
title: "استكشاف الأخطاء: Docker"
description: عالج الحاويات على خدمة Docker الخطأ، والحاويات بلا شبكة، وخدمة المستودع التي تفشل بعد ترقية وكيل Rediacc.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ar
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# استكشاف الأخطاء: Docker

يشغّل كل مستودع خدمة Docker خاصة به، معزولة عن المضيف وعن المستودعات الأخرى. تأتي معظم مفاجآت Docker من التخاطب مع الخدمة الخطأ أو من ذلك العزل.

## أوامر Docker تستخدم الخدمة الخطأ

لكل مستودع خدمة Docker خاصة به. شغّل أوامر Docker عبر صدفة المستودع، التي تختار الخدمة الصحيحة:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

الحاويات التي تظهر على Docker الخاص بالمضيف تأتي عادةً من `sudo docker` في Rediaccfile. يُسقط `sudo` البيئة التي تختار خدمة المستودع، ويحجب Rediacc الاستدعاء. أزل `sudo`: تعمل دوال Rediaccfile أصلاً بالصلاحيات التي تحتاجها.

## لا شبكة داخل `docker run`

الحاوية المشغَّلة بـ `docker run` العادي داخل صدفة مستودع لا تملك شبكة قابلة للتوجيه، فتفشل `apt update` و`pip install` و`curl` عند DNS. هذا مقصود: المستودعات معزولة بعضها عن بعض، وتحصل الخدمات التي تبدأ بـ `renet compose` على عناوينها الخاصة. وللحاوية لمرة واحدة، أضف `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

وللخدمات الإنتاجية، استخدم Rediaccfile ([الخدمات](/ar/docs/services)).

## تفشل الخدمة بعد ترقية وكيل Rediacc

يُعاد بناء إعداد Docker للمستودع عند كل بدء، فلا حاجة إلى ترحيل. أعد تشغيل خدمات المستودعات على الإصدار المثبّت، مستودعاً تلو الآخر. يعيد هذا تشغيل حاويات كل مستودع:

```bash
rdc machine restart-services server-1 --include-docker
```

إذا ظل مستودع واحد يفشل، فأوقفه وشغّله، ثم اقرأ نتائج فحص الجهاز:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## ذات صلة

- [استكشاف الأخطاء](/ar/docs/troubleshooting)
- [الخدمات](/ar/docs/services)
