---
title: الشبكات
description: "كيف تصبح الخدمات في المستودعات المعزولة قابلة للوصول: عزل شبكة النواة والوكيل العكسي والمسارات التلقائية ونشر تطبيقي كامل."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: ar
sourceHash: "fc64105ce4d0a360"
sourceCommit: "ee7c0947f5b215a3c314a58358e6260795c50bbb"
---

# الشبكات

يعمل كل مستودع في خدمة Docker معزولة خاصة به ونطاق عناوين loopback خاص به. يكتشف وكيل عكسي على الجهاز الحاويات العاملة من تسمياتها ويوجّه إليها ترافيك الإنترنت، بما فيه TLS وتحويل TCP/UDP. تغطي هذه الصفحة النموذج ونشراً كاملاً. وتوجد التفاصيل في الصفحات الفرعية.

لمعرفة كيف تحصل الخدمات على عناوين loopback ونظام الخانات `.rediacc.json`، راجع [الخدمات](/ar/docs/services-networking).

## عزل الشبكة

العزل تلقائي ويحتاج إلى نواة Linux 6.1 أو أحدث.

- تربط الخدمات بـ `0.0.0.0` أو `127.0.0.1` كالمعتاد. تعيد النواة كتابة العنوان إلى عنوان loopback المخصص للخدمة.
- يُحظر الاتصال بعنوان loopback خارج نطاق `/26` الخاص بالمستودع، فلا يستطيع مستودع الوصول إلى آخر. النسخ المتفرعة هي الاستثناء الوحيد: تُحوَّل اتصالاتها إلى نطاق الأصل نحو خدمات النسخة المتفرعة نفسها (راجع [الحدود](/ar/docs/limits)).

## كيف يعمل التوجيه

يعمل مكوّنان على كل جهاز. يكتشف خادم التوجيه الحاويات عبر جميع خدمات المستودعات ويقرأ تسمياتها. ويستعلم Traefik خادم التوجيه كل بضع ثوانٍ ويطبّق النتيجة: توجيه HTTP/HTTPS وإنهاء TLS وتحويل TCP/UDP.

تصبح الحاوية التي تبدأ بـ `renet compose` قابلة للتوجيه دون ضبط يدوي للوكيل. تحديث renet على جهاز يعيد تشغيل خادم التوجيه لحظات. ويواصل Traefik خدمة آخر إعداد معروف في هذه الأثناء، فلا ينقطع الترافيك ولا تُمسّ حاويات التطبيقات.

تتحكم في التوجيه طبقتان من التسميات:

- **تسميات `rediacc.*`** تُحقن تلقائياً. الحاوية التي لا تحمل سواها تحصل على مسار تلقائي، `{service}.{repo}.{machine}.{baseDomain}`. وتحصل النسخة المتفرعة على `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` تحت شهادة النطاق العام للأصل، فلا تحتاج إلى شهادة جديدة.
- **تسميات `traefik.*`** تُكتب في ملف compose للنطاقات المخصصة وTLS ونقاط الدخول.

راجع [تسميات التوجيه](/ar/docs/networking-labels) للطبقتين.

## نشر تطبيق ويب

ينشر هذا تطبيقاً على `app.example.com` مع TLS. لا تحمل قاعدة البيانات تسميات Traefik وتبقى داخلية.

1. اضبط الجهاز مرة واحدة ([إعداد الجهاز](/ar/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

2. وجّه سجل A لـ `app.example.com` إلى عنوان IP العام للجهاز ([DNS والمنافذ](/ar/docs/networking-dns-ports)).
3. أضف التسميات إلى الخدمة في `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. شغّل المستودع من Rediaccfile تنفّذ `up()` فيه `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

في غضون ثوانٍ يُكتشف المسار وتُطلب شهادة، ويعمل `https://app.example.com`.

## استكشاف الأخطاء

شغّل الفحوص على الجهاز بـ `renet proxy status` و`renet proxy routes` و`renet proxy health`.

| المشكلة | السبب | الحل |
|---|---|---|
| الخدمة غائبة عن المسارات | الحاوية متوقفة أو التسميات مفقودة | افحص الحاوية على خدمة المستودع وتسمياتها |
| الشهادة لم تصدر | DNS لا يشير إلى الجهاز، أو رمز Cloudflare غير صالح | تحقق من حل DNS وصلاحيات الرمز |
| 502 Bad Gateway | التطبيق لا يستمع على `loadbalancer.server.port` | طابق المنفذ مع التطبيق |
| منفذ TCP لا يمكن الوصول إليه | المنفذ غير مسجّل | شغّل `rdc machine infra set <machine> --tcp-ports ...`، ثم `rdc machine infra push` |
| الترحيل (STUN/TURN) لا يمكن الوصول إليه | العناوين مخزّنة عند البدء | أعد إنشاء الخدمة بعد تغييرات DNS أو IP |

## ذات صلة

- [تسميات التوجيه](/ar/docs/networking-labels)
- [شهادات TLS](/ar/docs/networking-tls)
- [DNS والمنافذ](/ar/docs/networking-dns-ports)
- [الخدمات](/ar/docs/services)
- [إعداد الجهاز](/ar/docs/setup)
