---
title: شهادات TLS
description: "شهادات Let's Encrypt التلقائية وتغطية النطاق العام وتصدير الشهادات إلى مستودع ومزامنة ذاكرة العميل المؤقتة."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: ar
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# شهادات TLS

تُصدر الشهادات تلقائياً عبر Let's Encrypt. مع رمز Cloudflare تكون شهادات نطاق عام، تُصدر بتحدي DNS-01. وبدونه يحصل كل عنوان على شهادة خاصة به. تُضبط بيانات الاعتماد مرة واحدة لكل إعداد وتتشاركها كل الأجهزة. يجري التجديد على الجهاز قبل نحو 30 يوماً من الانتهاء دون أي إجراء.

## ضبط الإصدار

1. أنشئ رمز Cloudflare API بصلاحيتي `Zone:Zone:Read` و`Zone:DNS:Edit` على النطاقات المراد تأمينها.
2. خزّنه وادفع الإعداد:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

بدون الرمز، يعمل HTTPS لكل عنوان يشير إلى الجهاز، ما دامت Let's Encrypt تستطيع الوصول إلى المنفذ 443 فيه. لا يمكن إصدار شهادات النطاق العام، لذا يطلب كل عنوان جديد شهادة خاصة به، وتطلب النسخة المتفرعة شهادة لكل خدمة ويب. تسمح Let's Encrypt بـ [50 لكل نطاق في الأسبوع](/ar/docs/limits-networking#https-routes-and-certificates).

## ما يحصل عليه كل مسار

مع الرمز:

- **المسارات التلقائية** تستخدم شهادة نطاق عام لكل مستودع، `*.marketing.server-1.example.com`، تُطلب عند أول `rdc repo up`.
- **النسخ المتفرعة** تعيد استخدام شهادة الأصل ولا تطلق طلباً جديداً أبداً.
- **مسارات النطاقات المخصصة** (`rediacc.domain`) تستخدم شهادة النطاق العام للنطاق الأساسي، `*.example.com`. أما عنوانها الثاني تحت الجهاز فيستخدم `*.server-1.example.com`.
- **المسارات التي فيها `tls.certresolver=letsencrypt`** تحصل على أسماء عامة مضافة من اسم مضيف المسار. واسم المضيف الذي يقع خارج النطاق الأساسي يحصل على شهادة لذلك الاسم وحده.

## استخدام شهادة داخل حاوية

الخدمة التي تقرأ ملفات الشهادات بنفسها، مثل خادم البريد، تشترك بالتسمية `rediacc.cert_export=true` على حاويتها الموجَّهة. عندئذٍ يكتب الجهاز الشهادات للمضيفين المسمّين في قواعد Traefik لذلك المستودع إلى تركيب المستودع:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

لا يُصدَّر إلا مضيفو المستودع نفسه، فلا يستطيع أي مستودع تلقي شهادة مستودع آخر. تتجدد الملفات كل بضع دقائق وكلما تغيرت المسارات. ركّب المجلد للقراءة فقط من ملف compose. يصل ملف compose في مجلد فرعي مثل `mail/` إليه عبر المجلد الأعلى:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

إذا بقي `data/tls/<domain>/` فارغاً، فتحقق من ثلاثة أمور:

1. تحمل الحاوية الموجَّهة `rediacc.cert_export=true`.
2. يظهر النطاق في إحدى قواعد Traefik `Host` أو `HostSNI` لديها، وله شهادة صادرة.
3. التصدير مثبّت. يثبّته `rdc machine infra push <machine>` مع الوكيل العكسي؛ وأعد تشغيل الأمر عند الشك.

## ذاكرة الشهادات المؤقتة لدى العميل

يحتفظ CLI بنسخة مضغوطة من الشهادات الصادرة في الإعدادات، مفهرسة بنطاق القاعدة. تتيح لعدة أجهزة تشارك الشهادات، وتعمل كجرد دون اتصال.

| الإجراء | الأمر |
|---|---|
| السحب من جهاز | `rdc machine infra tls pull <machine>` |
| الدفع إلى جهاز | `rdc machine infra tls push <machine>` |
| السحب أثناء فحص الحالة | `rdc machine status <machine> --sync-certs` |
| عرض الذاكرة المؤقتة | `rdc machine infra tls status` |
| إزالة المدخلات القديمة | `rdc config prune --certs-only` |

يسحب `rdc repo up` تلقائياً عندما تكون النسخة المخزّنة لنطاق القاعدة أقدم من 6 ساعات. ويرسل `rdc machine infra push` الذاكرة المؤقتة إلى الجهاز، وتفوز الشهادة ذات الانتهاء الأبعد. ويقلّم كل سحب مدخلات المسارات التلقائية القديمة والشهادات المنتهية منذ أكثر من 7 أيام.

## ذات صلة

- [الشبكات](/ar/docs/networking)
- [تسميات التوجيه](/ar/docs/networking-labels)
- [DNS والمنافذ](/ar/docs/networking-dns-ports)
- [إعداد الجهاز](/ar/docs/setup#infrastructure-configuration)
