---
title: عمليات Hub
description: راقب بيئات Hub بلوحة المعلومات وسجل التدقيق، ونظّف بيانات المستخدمين المهجورة.
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ar
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# عمليات Hub

تغطي هذه الصفحة مهام اليوم الثاني لـ Hub قيد التشغيل: لوحة المعلومات وسجل التدقيق وتنظيف بيانات المستخدمين المهجورة. وللتثبيت، راجع [Hub](/ar/docs/hub).

## لوحة المعلومات

لكل مستخدم لوحة معلومات على `/_hub/dashboard` في نطاق Hub. تعرض البيئات العاملة مع حالتها وقالبها، وروابط بنقرة واحدة إلى كل مسار، ومؤقتات الخمول، واستخدام القرص وعدد الحاويات والصور لكل مستخدم. تتحدث الإحصاءات كل 30 ثانية تقريباً.

## سجل التدقيق

يُلحق كل حدث حاوية أو صورة يبدأه المستخدم على خدمة لكل مستخدم (إنشاء، بدء، إيقاف، تدمير، قتل، سحب، دفع) كسطر JSON واحد إلى `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

يستمر السجل عند إزالة حاوية وإنشاء حاوية جديدة. حدّد حجمه بـ `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## تنظيف البيانات المهجورة

تتراكم جذور بيانات المستخدمين على المضيفين طويلي التشغيل. عاين ثم أزل تلك التي اختفت خدمتها والأقدم من العتبة (30 يوماً افتراضياً). وتُحذف الصور الموجودة فيها أيضاً:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

لتشغيله يومياً، جدول الأمر الثاني بمجدول المضيف، مثل cron. يقبل `--max-age` ساعات أو أياماً أو أسابيع، مثل `12h` أو `30d` أو `2w`، لكنه لا يقبل `0`.

## إيقاف بيئة مستخدم

في [لوحة المعلومات](#dashboard) زر **Stop** على كل بيئة. يوقف المستخدمون بيئاتهم الخاصة. ويرى المسؤول كل البيئات ويستطيع إيقاف أي منها. ينهي الإيقاف العمليات الجارية. وتبقى مساحة العمل والمجلد الرئيسي، إلا في [الوضع المؤقت](/ar/docs/hub-configuration#ephemeral-mode).

لتعيين المسؤولين، اضبط `HUB_ADMIN_USERS` في `hub/.env` على أسماء المستخدمين الخاصة بهم، مفصولة بفواصل، ثم أعد تشغيل Hub على الجهاز:

```bash
sudo systemctl restart rediacc-hub
```

لا توقف إعادة التشغيل البيئات، ويبقى المستخدمون مسجّلين الدخول.

ويستطيع root أيضاً العمل على جهاز Hub، دون تسجيل دخول. وعندما يستمع Hub على منفذ غير 7112، أضف `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

تسري إزالة مستخدم لدى المزوّد عند تسجيل الدخول التالي. أما `signout` فينهي الوصول فوراً ويغلق الطرفيات المفتوحة، لكن البيئة تظل تعمل حتى `stop` أو انتهاء مهلة الخمول. سجّل خروج المستخدم قبل الإيقاف، لأن الطلب التالي من مستخدم مسجّل الدخول يشغّل البيئة من جديد.

يتطلب `HUB_ADMIN_USERS` والأوامر الثلاثة و`--max-age` بالأيام أو الأسابيع وكيل Rediacc أحدث من 4.0.1. ويحدّثه الأمر `rdc machine setup <machine>`.

## ذات صلة

- [Hub](/ar/docs/hub)
- [إعداد Hub](/ar/docs/hub-configuration)
- [Hub OAuth](/ar/docs/hub-oauth)
- [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore)
