---
title: الاشتراك والترخيص
description: كيف تتكامل الخطط وخانات الأجهزة وتراخيص المستودعات، وكيف تفحص الترخيص وتحدّثه من CLI.
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: ar
sourceHash: "a4e208d74742c94e"
sourceCommit: "9206c4678dc9eaeed514a0cf23cf301d219aa300"
---

# الاشتراك والترخيص

يحدد الترخيص عدد الأجهزة التي يغطيها اشتراك وهل يجوز إنشاء مستودع أو تغيير حجمه أو نسخه احتياطياً. تتعاون ثلاثة أجزاء. يوقّع خادم الحسابات التراخيص ويتتبع الاستخدام. ويطلب `rdc` على محطة العمل التراخيص ويثبّتها على الأجهزة عبر SSH. ويتحقق Renet Agent على كل جهاز من الترخيص المثبّت محلياً، دون استدعاء خادم الحسابات.

## نوعان من الحدود

- **التراخيص العائمة** تعدّ الأجهزة. يحمل كل جهاز خانة ما دام قيد الاستخدام. راجع [خانات الأجهزة والعناقيد](/ar/docs/subscription-licensing-slots).
- **تراخيص المستودعات** ملفات موقّعة تخوّل مستودعاً واحداً على جهاز واحد. تحمل حدود الخطة وتاريخ انتهاء. راجع [ما تحتاجه كل عملية](/ar/docs/subscription-licensing-operations).

تأتي حدود الخطط من جدول واحد في الحزمة المشتركة، ويضمن اختبارٌ أن خلايا التراخيص العائمة والفرق في [صفحة الأسعار](/ar/pricing) تطابق الجدول نفسه. كل ترخيص عائم يفعّل جهازاً واحداً.

| الخطة | التراخيص العائمة | الأجهزة لكل ترخيص | حجم المستودع (GB) | عمليات الإعداد شهريًا | المستخدمون | المستودعات | المعالجات لكل جهاز | السعر الشهري لكل ترخيص (USD) |
|---|---|---|---|---|---|---|---|---|
| ترخيص مجاني | 1 | 1 | 3 | 0 | 1 | 1 | 16 | مجانًا |
| مجاني | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | مجانًا |
| Professional | من 1 إلى {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | من 1 إلى {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | غير محدود | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} فأكثر | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | غير محدود | غير محدود | غير محدود | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

## كيف يُرخَّص أمر مستودع

1. سجّل الدخول بـ `rdc auth login`.
2. شغّل أمر مستودع مثل `rdc repo create` أو `rdc repo up`.
3. إذا كان الترخيص المطلوب مفقوداً أو منتهياً، يطلب `rdc` ترخيصاً جديداً من خادم الحسابات.
4. يكتب `rdc` الترخيص الموقّع إلى الجهاز، الذي يتحقق منه محلياً قبل أن تتابع العملية.

أول عملية مرخَّصة لا تجد ترخيصاً تبدأ تسليم تفويض في طرفية تفاعلية: يطبع CLI عنواناً ويحاول فتح المتصفح ويعيد المحاولة مرة بعد الموافقة. والبيئات غير التفاعلية لا تنتظر متصفحاً أبداً. تحتاج بدلاً من ذلك إلى رمز محدد النطاق:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

كما يعمل ضبط `REDIACC_TOKEN` و`REDIACC_ACCOUNT_SERVER` في البيئة. حدّد نطاق الرمز بالعمليات التي تحتاجها الأتمتة. راجع [rdc مقابل renet](/ar/docs/rdc-vs-renet) لتقسيم محطة العمل والخادم.

## التجربة والرجوع إلى الخطة المجانية

يبدأ المسجَّلون الجدد تجربة مجانية لمدة 14 يوماً على Professional أو Business. تُؤخذ بطاقة ائتمان عند التسجيل، ولا يقع أول خصم إلا عند انتهاء التجربة، فالإلغاء قبل ذلك لا يكلّف شيئاً. تتوفر تجربة واحدة لكل عميل.

الخطة المجانية (حساب مسجَّل بلا رسوم) هي الحد الأدنى الدائم ولا تُعرض خياراً عند التسجيل. يصل الحساب إليها عندما ينتهي اشتراك: تجربة ملغاة أو خطة مدفوعة ملغاة أو دفعة فاشلة. وتحتفظ الحسابات المنشأة قبل نموذج التجربة بوصولها إلى الخطة المجانية. وتواصل المستودعات العاملة عملها بعد انتهاء الاشتراك. راجع [ما تحتاجه كل عملية](/ar/docs/subscription-licensing-operations) لمعرفة ما يتوقف ومتى.

تعمل الحسابات على قناة Edge على الخطة المجانية بحدود مضاعفة ولا تستطيع شراء خطط مدفوعة. راجع [قنوات الإصدار](/ar/docs/release-channels).

## فحص التراخيص وتحديثها

اعرض حالة الاشتراك، أو حالة جهاز واحد:

```bash
rdc plan status
rdc plan status -m <machine>
```

حدّث ترخيص مستودع واحد على جهاز:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

يجب أن يُحَل مرجع `--repo` في إعدادات `rdc` المحلية. والمستودع الموجود على الجهاز لكنه مفقود من الإعدادات يُبلَّغ عنه كإخفاق. ولتفاصيل الترخيص المثبّت، بما فيها حالة التجديد، شغّل `rdc machine status <machine> --licenses`.

## تراخيص التقييم

يسرد تبويب Trials في إعدادات الحساب (**/account/eval-licenses**) تراخيص التقييم الصادرة للمؤسسة، عادةً من شريك لـ Rediacc يجري إثبات مفهوم. يعرض كل صف الإصدار وتاريخ الإصدار والانتهاء مع الأيام المتبقية والحالة. يحفظ **Download** ملف ترخيص تقييم نشط ويُعطَّل بعد الانتهاء. الانتهاء توقف نهائي. وتتبع تنبيهات البريد تفضيل انتهاء التقييم في [إشعارات البوابة والبريد الإلكتروني](/ar/docs/portal-notifications).

## ذات صلة

- [خانات الأجهزة والعناقيد](/ar/docs/subscription-licensing-slots)
- [ما تحتاجه كل عملية](/ar/docs/subscription-licensing-operations)
- [تجديد التراخيص على الأجهزة](/ar/docs/subscription-licensing-renewal)
- [سلسلة التراخيص والتفويض](/ar/docs/license-chain)
- [التثبيت المحلي](/ar/docs/on-premise)
