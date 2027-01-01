---
title: تكامل SIEM
description: وجّه أحداث تدقيق Rediacc إلى Splunk أو OpenSearch أو Sentinel أو أي SIEM متوافق مع OpenTelemetry، واقرأ الأحداث نفسها في البوابة.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: ar
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# تكامل SIEM

كل حدث على مستوى الحساب (تسجيل الدخول وتخزين الإعدادات والتراخيص) وكل عملية CLI على مستوى الجهاز (`cli.repo.up` و`cli.repo.fork` و`cli.backup.push` و`cli.term.session`) يُخزَّن في سجل تدقيق خادم الحسابات ويُصدَّر أيضاً كسجل OpenTelemetry. يعيد OpenTelemetry Collector المشار به إلى خادم الحسابات توجيه تلك السجلات إلى Splunk أو OpenSearch أو Microsoft Sentinel أو AWS CloudWatch أو أي SIEM آخر.

نشر المرجع للـ collector موجود في المستودع العام تحت [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## سمات السجل

أنواع الأحداث قائمة مغلقة، وإضافة نوع تحتاج إلى تغيير في الشيفرة يتحكم به CI، فيستطيع كاتبو القواعد الاعتماد على المفردات.

| السمة | المعنى |
|---|---|
| `event.domain` | دائماً `rediacc.audit`؛ رشّح عليها لتجاهل السجلات الأخرى |
| `event.name` | نوع الحدث، مثل `cli.repo.up` |
| `event.source` | `cli` أو `api` أو `system` وهكذا |
| `enduser.id` | المستخدم الذي بدأ العملية |
| `organization.id` و`team.id` | نطاق المنظمة والفريق |
| `audit.data.*` | تفاصيل العملية المسطّحة |

## إعداد خط المعالجة

1. انشر الـ collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   يستمع على `:4318` (OTLP عبر HTTP) ويطبع السجلات افتراضياً إلى مخرجاته الخاصة، وهذا مفيد لفحص خط المعالجة أولاً.

2. وجّه خادم الحسابات إليه بمتغير بيئة، ثم أعد تشغيل الخادم. يضبطه الخادم المحلي في بيئة عمليته.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. في `config.yaml`، ألغِ تعليق مُصدِّر واحد واستخدمه بدلاً من `debug` في خط معالجة `logs`، ثم أعد تشغيل الـ collector. يحمل الملف أمثلة لـ OpenSearch وSplunk HEC وAWS CloudWatch Logs وMicrosoft Sentinel (عبر مُصدِّر Azure Monitor). ويعمل أيضاً أي [مُصدِّر contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) يقبل السجلات.

تُحجب المفاتيح الحساسة مثل كلمات المرور والرموز والأسرار في الـ collector قبل التصدير.

## قواعد الكشف

تلائم الأحداث قواعد [Sigma](https://sigmahq.io)، التي يحوّلها `sigma-cli` إلى استعلامات أصلية لكل SIEM. تطابق هذه القاعدة تفرّع مستودع فاشلاً:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## الموثوقية

الإصدار بنمط أطلق وانسَ. انقطاع الـ collector لا يمنع طلب Rediacc ولا يفشله أبداً، ويبقى كل حدث محفوظاً في سجل التدقيق. وتغطي التجميعة وإعادة المحاولة في الـ collector الانقطاعات القصيرة.

## الامتثال

خط معالجة التدقيق مدخل لضوابط تسجيل الوصول والمراقبة مثل المادة 30 من GDPR وSOC 2 CC6.1 وCC7.2 والمتطلب 10 في PCI DSS والمادة 21 من NIS2. أما خطوط زمن الحوادث والمؤقتات والتقارير المرحلية فميزات منفصلة ([الاستجابة للحوادث](/ar/docs/incident-response)).

## تدقيق وحدة التحكم

**/account/console/audit** هو العرض داخل البوابة للإجراءات المنفَّذة عبر وحدة تحكم الويب، للمالكين والمسؤولين. يجيب عن من شغّل ماذا، وهو أسرع فحص قبل ربط SIEM.

1. اقرأ السجلات: تشغيل الأوامر وحفظ الإعدادات والسياسات ورفع المستوى والكشف، الأحدث أولاً، مع الوقت والنوع والفاعل والهدف والتفصيل. يُعلَّم فاعلو الوكلاء والدعم.
2. رشّح بنوع الحدث أو معرّف مستخدم الفاعل، واختر **تحميل المزيد** للسجلات الأقدم.
3. افحص سلسلة التجزئة. يعرض كل يوم سليماً أو مكسوراً أو لم يُضغط بعد، وتُحتسب السجلات غير المقروءة.

المنظمة على خطة بلا تدقيق ترى معاينة لأعداد السجلات اليومية ورابطاً إلى صفحة الاشتراك.

## ذات صلة

- [المراقبة](/ar/docs/monitoring)
- [التحليل الجنائي](/ar/docs/forensics)
- [نموذج الأمان](/ar/docs/security-model)
