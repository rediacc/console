---
title: إعداد الجهاز
description: أنشئ إعداداً، وسجّل خادماً، وجهّزه للمستودعات المشفّرة.
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: ar
sourceHash: "e48efb31c3dc2ea7"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# إعداد الجهاز

الجهاز هو خادم يستضيف المستودعات. يتطلب إعداد واحد ثلاثة أوامر: أنشئ إعداداً، وسجّل الخادم، وجهّزه. الترافيك العام وواجهات التخزين الخلفية والتوفير السحابي اختيارية ولها صفحاتها الخاصة.

## إنشاء إعداد

الإعداد ملف مسمّى يحمل إعدادات SSH والأجهزة وتعيينات المستودعات. يُخزَّن في `~/.config/rediacc/<name>.json`؛ والإعداد الافتراضي هو `rediacc.json` ويُنشأ تلقائياً عند أول استخدام.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

يتجاوز `--renet-path <path>` مكان الملف التنفيذي renet على الأجهزة البعيدة. ولتبديل المفتاح لاحقاً، شغّل `rdc config ssh set --key <path>`.

## إضافة جهاز

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| الخيار | الوصف |
|--------|-------------|
| `--ip <address>` | عنوان IP أو اسم مضيف الخادم |
| `--user <username>` | مستخدم SSH، الذي يحتاج إلى صلاحيات `sudo` |
| `--port <port>` | منفذ SSH، و`22` افتراضياً |

يجلب الأمر مفاتيح مضيف SSH للخادم. بعد إعادة تثبيت خادم، جدّدها بالأمر `rdc machine scan-keys server-1`. واسرد الأجهزة المسجَّلة بـ `rdc machine list`.

## تجهيز الجهاز

```bash
rdc machine setup server-1
```

يثبّت الأمر الملف التنفيذي renet المطابق وDocker وcontainerd وcryptsetup، وينشئ مستخدم النظام `rediacc`، ويجهّز مخزن البيانات الذي يحتفظ بالمستودعات المشفّرة. ومن الآمن تشغيله مجدداً.

| الخيار | الوصف |
|--------|-------------|
| `--datastore-path <path>` | مجلد مخزن البيانات على الخادم، و`/mnt/rediacc` افتراضياً |
| `--datastore-size <size>` | حصة القرص المراد تخصيصها، و`95%` افتراضياً؛ ويقبل `50G` أو `1T` |
| `--offline` | إعداد معزول: لا استدعاءات لمدير الحزم، فيجب أن يكون Docker وأدواته مثبّتة أصلاً |
| `--no-converge` | يتخطى إعادة تشغيل خدمات المستودعات التي تعمل بتخطيط تشغيل أقدم |
| `--debug` | مخرجات مفصّلة |

واجهات مخزن البيانات الخلفية وتغيير الحجم في [مخازن البيانات](/ar/docs/setup-datastore).

## التحقق من الاتصال

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

يشغّل الأمر الأول أمراً واحداً عبر SSH. ويفحص `rdc doctor` سلسلة الأدوات المحلية ومفتاح SSH والإعدادات. وتُشرح الإخفاقات في [استكشاف الأخطاء](/ar/docs/troubleshooting).

## ضبط البنية التحتية

الجهاز الذي يخدم ترافيكاً عاماً يحتاج إلى نطاق قاعدة وعناوين عامة وجهة اتصال TLS. تُضبط هذه بـ `rdc machine infra set` وتُدفع بـ `rdc machine infra push`. الخيارات وسلوك DNS في [إعداد الترافيك العام](/ar/docs/setup-infrastructure).

## عدة إعدادات

احتفظ بإعداد واحد لكل بيئة واختره في أي أمر بـ `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

يطبع `rdc config current` الإعداد النشط. ويختار متغير البيئة `REDIACC_CONFIG` واحداً لصدفة كاملة.

## ذات صلة

- [مخازن البيانات](/ar/docs/setup-datastore) للتخزين المحلي وCeph
- [إعداد الترافيك العام](/ar/docs/setup-infrastructure) للنطاقات وTLS وDNS
- [التوفير السحابي](/ar/docs/setup-cloud-provisioning) لإنشاء الخوادم من مزوّد
- [المتطلبات](/ar/docs/requirements) لأنظمة تشغيل الخوادم المدعومة
- [المستودعات](/ar/docs/repositories) للخطوة التالية
