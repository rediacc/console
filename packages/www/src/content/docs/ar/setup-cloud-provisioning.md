---
title: التوفير السحابي
description: أنشئ الخوادم لدى مزوّد سحابة وأزلها من rdc CLI، مع الإعداد وضبط الوكيل.
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: ar
sourceHash: "b3fed9e851b36c99"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# التوفير السحابي

بدل إنشاء خادم يدوياً، سجّل مزوّد سحابة مرة واحدة ودع `rdc machine provision` ينشئ الجهاز الافتراضي ويسجّله ويعدّه. يجري التوفير عبر [OpenTofu](https://opentofu.org/)، الذي يجب أن يكون مثبّتاً على محطة العمل.

## التحضير

1. ثبّت OpenTofu من [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. سجّل مفتاح SSH في الإعدادات، لتثق به الخوادم الجديدة:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. صدّر رمز API الخاص بالمزوّد في متغير بيئة. لا يُمرَّر الرمز في سطر الأوامر أبداً.

## إضافة مزوّد

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| الخيار | الوصف |
|--------|-------------|
| `--provider <source>` | مزوّد معروف مثل `linode/linode` أو `hetznercloud/hcloud` |
| `--source <source>` | مصدر OpenTofu لمزوّد مخصص، مع `--resource` و`--ipv4-output` و`--ssh-key-attr` لربطه |
| `--token-env <var>` | متغير البيئة الذي يحمل رمز API |
| `--region <region>` و`--type <type>` و`--image <image>` | قيم افتراضية للأجهزة الجديدة |
| `--ssh-user <user>` | مستخدم SSH، و`root` افتراضياً |

أحد `--provider` أو `--source` مطلوب. يعرض `rdc provider list` المزوّدين المسجّلين، ويحذف `rdc provider remove <name>` واحداً.

## توفير جهاز

```bash
rdc machine provision prod-2 --provider my-linode
```

يقوم الأمر بما يلي:

1. ينشئ الجهاز الافتراضي.
2. ينتظر SSH.
3. يسجّل الجهاز في الإعدادات.
4. يثبّت وكيل Rediacc واعتمادياته.
5. يضبط الوكيل وDNS، آخذاً نطاق القاعدة من الأجهزة الشقيقة ما لم يُمرَّر `--base-domain`.

تتجاوز `--region` و`--type` و`--image` القيم الافتراضية للمزوّد لجهاز واحد. ويتخطى `--no-infra` خطوة الوكيل وDNS، ويطبع `--debug` مخرجات مفصّلة.

## إلغاء توفير جهاز

```bash
rdc machine deprovision prod-2
```

يدمّر الأمر الجهاز الافتراضي ويزيله من الإعدادات. ويطلب تأكيداً ما لم يُمرَّر `--force`، ولا يعمل إلا للأجهزة المنشأة بـ `machine provision`. يؤرشف `--archive-repos` مدخلات الإعدادات للمستودعات الموضوعة على الجهاز، مع حفظ بيانات الاعتماد وإمكان استعادتها.

## ذات صلة

- [إعداد الجهاز](/ar/docs/setup) للخوادم المنشأة يدوياً
- [إعداد الترافيك العام](/ar/docs/setup-infrastructure) لخطوة الوكيل وDNS
- [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore) لحماية المستودعات قبل إلغاء التوفير
