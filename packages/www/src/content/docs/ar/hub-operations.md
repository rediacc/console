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
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

يستمر السجل عبر نقطة التفتيش والاستعادة. حدّد حجمه بـ `logrotate`:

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

تتراكم جذور بيانات المستخدمين على المضيفين طويلي التشغيل. عاين ثم أزل تلك التي اختفت خدمتها والأقدم من العتبة (30 يوماً افتراضياً):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

لتشغيله يومياً، جدول الأمر بمؤقت systemd (`OnCalendar=daily` و`Persistent=true`) تشغّل خدمته الأمر الثاني.

## إيقاف بيئة مستخدم

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## ذات صلة

- [Hub](/ar/docs/hub)
- [إعداد Hub](/ar/docs/hub-configuration)
- [Hub OAuth](/ar/docs/hub-oauth)
- [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore)
