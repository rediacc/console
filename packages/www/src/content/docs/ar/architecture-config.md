---
title: بنية الإعدادات
description: ملف إعدادات CLI وما يضمه كل قسم وكيفية تعديله بأمان
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: ar
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# بنية الإعدادات

كل إعداد هو ملف JSON واحد في `~/.config/rediacc/`. الملف الافتراضي هو `rediacc.json`، ويستخدم الإعداد المسمّى اسمه اسماً للملف (`production.json`). تُجمَّع الحقول بحسب الغرض، ويتيح الحقل `schemaVersion` في المستوى الأعلى (وقيمته الحالية `3`) أن يرفض CLI الملفات التي لا يفهمها.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## الأقسام

| القسم | المحتويات |
|---|---|
| `id` و`version` | معرّف UUID ثابت وعدّاد يزداد مع كل تغيير، يُستخدم لاكتشاف التعديلات المتزامنة على مخزن الإعدادات |
| `defaults` | قيم افتراضية غير حساسة مثل `machine` و`language` و`universalUser` |
| `credentials` | زوج مفاتيح SSH والمضيفون المعروفون ورمز DNS API |
| `resources.machines` | تفاصيل اتصال SSH لكل جهاز |
| `resources.repositories` | معرّف GUID لكل مستودع ومفتاح القرص الخاص به |
| `resources.backupStrategies` | الجدول والوضع والاحتفاظ والوجهات |
| `infra` | إعدادات الشهادات وDNS |
| `encryption.mode` | `plaintext` (الافتراضي) أو `master-password` |
| `remote` | يوجد فقط عندما يُزامَن الإعداد مع [مخزن الإعدادات المشفّر](/ar/docs/config-storage) |

مع `master-password` يُشفَّر كل سر على حدة، ولا تظهر مطالبة إلا عندما يقرأ أمر سراً، فلا يسأل `rdc machine list` أبداً.

## التعديل بأمان

فضّل CLI على محرر النصوص.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- يغيّر `config field set` قيمة واحدة. تحتاج الحقول الحساسة إلى `--current` الذي يثبت معرفة القيمة القديمة.
- لا يُكتب السر أبدًا في سطر الأوامر. يقرأ `-` القيمة من stdin، فلا تظهر في سجل الصدفة ولا في قائمة العمليات. ويقرأ الاستدعاء الواحد قيمة واحدة، لذا يزيل `config field unset` القيمة القديمة أولاً، ثم يفيد `--current null` بأنه لا توجد قيمة. أما القيمة التي ليست سرًا، مثل رقم المنفذ، فيمكن أن تبقى في سطر الأوامر.
- يفتح `config edit` محرراً معتّم القيم للبشر. ويطبع `--dump` نسخة للقراءة فقط آمنة للسكربتات والوكلاء.
- يسرد `config audit` كل تغيير ورفض وكشف.

يحتوي الملف على مفاتيح SSH ومفاتيح أقراص المستودعات والرموز، لذلك يُكتب بصلاحيات `0600`. لا تشاركه ولا تضعه في نظام إدارة الإصدارات. تُعتَّم الحقول الحساسة [افتراضياً](/ar/docs/ai-agents-safety) ولا تظهر نصاً صريحاً إلا مع `--reveal` في طرفية تفاعلية.

## الإعدادات المتزامنة

لا يرسل الإعداد المتزامن إلا محتوى مشفّراً، ويرفض الخادم كتابة تحاول تغيير قيمة حساسة دون إثبات القيمة القديمة، أو تُسقط حقلاً محمياً. راجع [أمان تخزين الإعدادات](/ar/docs/config-storage-security) و[نموذج الأمان](/ar/docs/security-model).

## ذات صلة

- [البنية](/ar/docs/architecture)
- [تخزين الإعدادات](/ar/docs/config-storage)
- [التسجيل والمزامنة](/ar/docs/config-storage-sync)
