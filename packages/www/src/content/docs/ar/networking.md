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
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# الشبكات

يعمل كل مستودع في خدمة Docker معزولة خاصة به ونطاق عناوين خاص به. يكتشف وكيل عكسي على الجهاز الحاويات العاملة من تسمياتها ويوجّه إليها ترافيك الإنترنت، بما فيه TLS وتحويل TCP/UDP. تغطي هذه الصفحة النموذج ونشراً كاملاً. وتوجد التفاصيل في الصفحات الفرعية.

لمعرفة كيف تحصل الخدمات على عناوينها ونظام الخانات `.rediacc.json`، راجع [الخدمات](/ar/docs/services-networking).

## عزل الشبكة

العزل تلقائي ويحتاج إلى نواة Linux 6.1 أو أحدث.

- تربط الخدمات بـ `0.0.0.0` أو `127.0.0.1` كالمعتاد. وتنتهي كل منها مع ذلك على عنوانها المخصص.
- لا يستطيع مستودع الوصول إلى خدمات مستودع آخر. والنسخ المتفرعة تُعامَل بالطريقة نفسها: الاتصال الذي تجريه نسخة متفرعة بعناوين أصلها يصل إلى خدمات النسخة المتفرعة نفسها، فلا تمسّ النسخة المتفرعة الأصل أبداً (راجع [الحدود](/ar/docs/limits)).

## كيف يعمل التوجيه

يلتقط وكيل Traefik العكسي على كل جهاز الحاويات العاملة من جميع المستودعات خلال ثوانٍ، ويقرأ تسمياتها ويطبّق النتيجة: توجيه HTTP/HTTPS وإنهاء TLS وتحويل TCP/UDP.

تصبح الحاوية التي تحمل تسمية `rediacc.service_port` وتبدأ بـ `renet compose` قابلة للتوجيه دون ضبط يدوي للوكيل. تحديث وكيل Rediacc على جهاز لا يقطع الترافيك: يواصل الوكيل العكسي خدمة آخر إعداد معروف ولا تُمسّ حاويات التطبيقات.

تتحكم في التوجيه طبقتان من التسميات:

- **تسميات `rediacc.*`** تُحقن تلقائياً. الخدمة التي تضبط أيضاً `rediacc.service_port` تحصل على مسار تلقائي، `{service}.{repo}.{machine}.{baseDomain}`. وتحصل النسخة المتفرعة على `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. مع رمز Cloudflare تستخدم شهادة النطاق العام للأصل. وبدونه يحصل كل عنوان على [شهادة خاصة به](/ar/docs/networking-tls).
- **تسميات `traefik.*`** تُكتب في ملف compose للنطاقات المخصصة وTLS ونقاط الدخول.

راجع [تسميات التوجيه](/ar/docs/networking-labels) للطبقتين.

## نشر تطبيق ويب

ينشر هذا تطبيقاً على `app.example.com` مع TLS. لا تحمل قاعدة البيانات تسميات Traefik وتبقى داخلية.

1. اضبط الجهاز مرة واحدة ([إعداد الجهاز](/ar/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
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

يُبلغ وكيل Rediacc على الجهاز عن حالة الوكيل العكسي ومساراته وصحتها. من محطة العمل:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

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
