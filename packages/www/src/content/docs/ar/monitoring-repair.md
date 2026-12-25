---
title: "المراقبة: الإصلاح"
description: طبّق الإصلاحات الآمنة لنتائج صحة الأجهزة والمستودعات، وحدّد نافذة صيانة، وعالج تعارضات تحدي ACME.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: ar
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# المراقبة: الإصلاح

يبلّغ `rdc machine health` فقط. أما `rdc machine repair` فيعمل على النتائج التي لها إصلاح آمن، ثم يعيد فحص الجهاز. يتأكد كل إصلاح أولاً من أن نتيجته ما زالت موجودة، فيبلّغ التشغيل الثاني بأن لا شيء يُفعَل.

## تشغيل إصلاح

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. شغّل مع `--dry-run` لسرد ما سيُنفَّذ.
2. شغّل بدونه لتطبيق الإصلاحات المسموحة افتراضياً.
3. اقرأ إعادة الفحص في النهاية. رمز الخروج `0` عندما لا يتبقى شيء، و`1` عندما تتبقى تحذيرات أو بنود للمشغّل فقط، و`2` عندما تتبقى نتيجة خطأ أو حرجة أو يفشل إصلاح. لا ينتهي الإصلاح بالرمز `3` أبداً.

يُكتب كل إجراء في سجل الجهاز تحت الوسم `rediacc-repair` ويُسرد في المصفوفة `actions` في `--output json`.

## فئات الإصلاح

| الفئة | السلوك |
|---|---|
| `auto-safe` | يعمل افتراضياً |
| `auto-with-backup` | يعمل فقط مع `--with-backup`، بعد لقطة ناجحة؛ وتلغي اللقطة الفاشلة الإصلاح |
| `operator-only` | لا يعمل أبداً. يطبع الأمر ما ينبغي تشغيله يدوياً |

أي شيء يحذف بيانات مسمّاة أو ينفق مالاً هو `operator-only`.

| النتيجة | الإصلاح |
|---|---|
| `datastore.usage.high` و`repo.disk.high` | قلّم، ثم أزل الحاويات المتوقفة والوحدات المعلّقة والصور غير المستخدمة |
| `container.unhealthy` و`container.restart-loop` | أعد تشغيل الحاوية |
| إحدى خدمات Rediacc لا تزال تشغّل إصداراً جرى استبداله (ينتهي الرمز بـ `.binary.replaced`) | أعد تشغيل خدمات المستودع المتأثرة (في نافذة الصيانة فقط) |
| `cert.expiry.near` | أعد تشغيل الوكيل ليعيد محاولة التجديد |
| `acme.challenge.cname-shared` | أضف سجل مرساة ACME (أدناه) |
| `repo.health.warning` و`repo.health.error` | شغّل `repair()` الخاصة بالمستودع |
| `repo.unmounted` و`service.failed` و`service.restart-loop` و`backup.*` و`license.*` | تُطبع كأمر يُشغَّل |

النتائج التي لا إصلاح لها، مثل أعطال SMART والحرارة والذاكرة وفشل تحقق نسخة احتياطية، يُبلَّغ عنها فقط. ولا يمسّ التقليم أبداً مجلدات المستخدمين الرئيسية في Hub.

## نافذة الصيانة

تعمل بعض الإصلاحات داخل نافذة صيانة الجهاز فقط، تُكتب `HH:MM-HH:MM` بتوقيت UTC (وقد تتجاوز منتصف الليل). الجهاز بلا نافذة لا يشغّلها من تلقاء نفسه أبداً.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

يشغّل `--window-override` الإصلاحات الخاصة بالنافذة يدوياً.

## إصلاح المستودع

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

يشغّل الأمر دوال `repair()` التي يعلنها Rediaccfile ([الخدمات](/ar/docs/services))، بالفئات نفسها. الدالة `repair()` بلا إعلان هي `operator-only` وتعمل فقط بعد مطالبة أو مع `--yes`. تُفحص الصحة مجدداً بعد ذلك، ويتبع رمز الخروج المستوى النهائي: `0` سليم أو بلا فحص، و`1` تحذير، و`2` خطأ أو إصلاح فاشل.

## تعارضات تحدي ACME

سجل DNS للنطاق العام من نوع CNAME يجعل كل اسم `_acme-challenge.<host>` يتبعه، فتتعارض عمليات تجديد الشهادات. يضيف الإصلاح سجل TXT بالقيمة `rediacc-acme-anchor` عند كل اسم متعارض، باستخدام رمز Cloudflare الخاص بالوكيل، ثم يعيد تشغيل الوكيل. لا تتغير السجلات الموجودة أبداً. ويعمل أيضاً أثناء `rdc machine infra push`.

للتفويض المتعمد، مثل `_acme-challenge.mail.example.com` الذي يشير إلى نطاق آخر، أدرج اسم الشهادة في `ACME_DELEGATED_NAMES` في `config.env` الخاص بالوكيل. لا تُثبَّت الأسماء المدرجة بمرساة ولا يُبلَّغ عنها. وبلا رمز Cloudflare صالح، يترك التفويض النتيجة `operator-only`. وعندما لا يستطيع الفحص حل اسم، يبلّغ `acme.challenge.unknown` كتحذير.

## ذات صلة

- [المراقبة](/ar/docs/monitoring)
- [الخدمات](/ar/docs/services)
- [المستودعات](/ar/docs/repositories)
