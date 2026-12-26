---
title: التثبيت المحلي دون اتصال وCLI
description: ثبّت الخادم على جهاز معزول، وثبّت CLI وحدّثه من الخادم المحلي.
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: ar
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# التثبيت المحلي دون اتصال وCLI

تُثبَّت الأجهزة المعزولة من حزمة موقّعة تُبنى في مكان آخر. وبعد أن يعمل الخادم، يمكن تثبيت CLI منه وإعداده للتحديث منه. وللتثبيت القياسي، راجع [التثبيت المحلي](/ar/docs/on-premise).

## التثبيت على جهاز معزول

1. على جهاز له وصول إلى الإنترنت، ابنِ الحزمة:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   يطبع الأمر بصمة الموقّع. انقلها إلى الجانب المعزول بطريق غير الحزمة نفسها.

2. انقل الحزمة إلى محطة العمل التي تصل إلى الجهاز، وابدأ التثبيت:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   يتحقق التثبيت من الحزمة، ولا يستدعي شيئاً من المنبع، ويتوقف عند خطوة الترخيص. ويكتب ملف طلب شهادة. لا يعمل دون اتصال إلا `--tls byo`.

3. على جهاز متصل ومسجَّل دخوله، أصدر الشهادة:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. أعد تشغيل التثبيت من الخطوة 2 مع `--cert cert.json`.

رقِّ بالطريقة نفسها، بالأمر `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## تثبيت CLI من الخادم

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

ينزّل السكربت CLI من الخادم، ويقرأ قناة التحديث من الخادم، ويكتب إعداداً افتراضياً يشير إليه. بعد ذلك يفحص `rdc update` الخادم. ولا حاجة إلى متغير للقناة.

دون إنترنت، اضبط أيضاً موقع الإصدارات ليأتي التحديث من الخادم لا من شبكة CDN العامة:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## استخدام عدة خوادم

تفصل الإعدادات المسمّاة البيئات بعضها عن بعض. يخزّن كل منها عنوان خادم الحسابات ورمز API الخاص به، فيغيّر التبديل بين الإعدادات السياق كله.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## المتغيرات

| المتغير | يستخدمه | الغرض |
|---|---|---|
| `REDIACC_SERVER_URL` | سكربت التثبيت | عنوان خادم الحسابات |
| `REDIACC_RELEASES_URL` | سكربت التثبيت والمحدّث | نقطة نهاية الإصدارات. الافتراضي: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | سكربت التثبيت | يتجاوز قناة التحديث المكتشفة من الخادم |
| `REDIACC_ACCOUNT_SERVER` | CLI | يتجاوز خادم الحسابات لكل الأوامر |
| `REDIACC_UPDATE_CHANNEL` | CLI | يتجاوز القناة لـ `rdc update` |

يتعلم CLI المفتاح العام للتشفير لدى الخادم وأدنى إصدار مدعوم من CLI وقناة التحديث من الخادم نفسه، فيكفي عنوان الخادم وحده.

## ذات صلة

- [التثبيت المحلي](/ar/docs/on-premise)
- [الترخيص في التثبيت المحلي](/ar/docs/on-premise-licensing)
- [قنوات الإصدار](/ar/docs/release-channels)
