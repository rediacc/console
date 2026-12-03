---
title: دورة حياة Rediaccfile
description: فحوص الصحة وفئات الإصلاح والمهل وترتيب الإيقاف لدوال Rediaccfile.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: ar
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# دورة حياة Rediaccfile

إلى جانب `up()` و`down()`، يستطيع Rediaccfile الإبلاغ عن صحة المستودع وإصلاحه. لكل دالة حد زمني، وتحصل `down()` دائماً على فرصة الانتهاء قبل أن تتوقف الحاويات. الأساسيات في [الخدمات](/ar/docs/services).

## الصحة

تبلّغ `health()` عن حالة المستودع نفسه عبر رمز خروجها: `0` سليم و`1` تحذير و`2` خطأ و`75` ما زال يسخن (تحذير). تعمل عند `rdc repo health` و`rdc machine health` وفي بوابة صحة النشر.

- تعمل `health()` في كل Rediaccfile ويُحتسب أسوأ مستوى.
- المستودع الذي لا يعرّف أي Rediaccfile فيه `health()` يبلّغ بلا فحص، ولا يُعد سليماً أبداً.
- انتهاء المهلة خطأ في `rdc repo health` و`rdc machine health`. وتقرأه بوابة صحة النشر على أنه ما زال يسخن وتعيد المحاولة.

## الإصلاح

تعمل `repair()` عند `rdc repo repair`، وعند `rdc machine repair` لمستودع لا تكون `health()` فيه سليمة. وتعمل فقط عندما لا تكون `health()` في ملفها نفسه سليمة، وتعمل `health()` مجدداً بعد ذلك. و`repair()` الفاشلة أو المنتهية المهلة خطأ. والمستودع الذي ما زال يسخن ينبغي تركه.

تتلقى `repair()` المتغيرين `REDIACC_HEALTH_LEVEL` (`warning` أو `error`) و`REDIACC_HEALTH_OUTPUT` (ذيل مخرجات `health()`). يعلن سطر تعليق مدى أمان الدالة:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| الفئة | من يشغّلها |
|---|---|
| `auto-safe` | يشغّلها `rdc machine repair` و`rdc repo repair` من تلقاء نفسيهما |
| `auto-with-backup` | تعمل فقط مع `--with-backup`، بعد لقطة ناجحة |
| `operator-only` | لا تعمل من تلقاء نفسها أبداً. يسأل `rdc repo repair` أولاً أو يقبل `--yes`، ولا يشغّلها `rdc machine repair` أبداً |

`repair()` بلا إعلان هي `operator-only`. ويقصر `window=only` التشغيل على نافذة صيانة الجهاز (راجع [المراقبة](/ar/docs/monitoring#repair)) ما لم يُمرَّر `--window-override`. وعندما تعلن عدة أسطر فئة، تُحتسب الأشد تقييداً.

## المهل

تحصل `up()` و`down()` على 10 دقائق لكل منهما. غيّر ذلك بـ `--up-timeout` و`--down-timeout`، أو بـ `RENET_UP_TIMEOUT` و`RENET_DOWN_TIMEOUT` و`RENET_HEALTH_TIMEOUT` و`RENET_REPAIR_TIMEOUT` على الجهاز. ويستطيع Rediaccfile رفع حد بسطر تعليق:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| المفتاح | الافتراضي | السقف |
|---|---|---|
| `up` | 10 دقائق | 60 دقيقة |
| `down` | 10 دقائق | 15 دقيقة |
| `backup` | 30 ثانية | 300 ثانية |
| `health` | 30 ثانية | 300 ثانية |
| `repair` | 5 دقائق | 30 دقيقة |

التوجيه يرفع الحد فقط ويُقيَّد بسقفه، فلا يستطيع مستودع تقصير `down()` إلى قتل. وتُتجاهل المفاتيح المجهولة مع تحذير. عند انتهاء المهلة تُطلب من الدالة التوقف، ثم تُقتل بعد 10 ثوانٍ.

## ترتيب الإيقاف

لا تتوقف حاويات المستودع إلى أن تنتهي `down()` الخاصة به. ويشمل ذلك `rdc repo down --unmount` و`machine converge` وإعادة تشغيل خدمة Docker للمستودع وإيقاف المضيف، وتعمل `down()` مرة واحدة لكل إيقاف.

- عندما تنتهي مهلة `down()` في مسار يحتاج إليها أولاً، مثل `repo down --unmount`، تبقى الحاويات تعمل. ويتابع `--force` رغم ذلك.
- عندما تنتهي مهلة `down()` أثناء إيقاف المضيف أو إعادة تشغيل خدمة، تُقتل ويتواصل الإيقاف.
- انهيار خدمة Docker أو المضيف، أو فقدان الطاقة، يتخطى `down()`.

## ذات صلة

- [الخدمات](/ar/docs/services)
- [التشغيل التلقائي والاسترداد](/ar/docs/autostart-recovery)
- [المراقبة](/ar/docs/monitoring)
