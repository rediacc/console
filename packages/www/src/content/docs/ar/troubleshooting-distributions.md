---
title: "استكشاف الأخطاء: التوزيعات"
description: عالج حالات رفض SELinux وAppArmor وأخطاء مدير الحزم ووحدة btrfs المفقودة على أنظمة تشغيل الخوادم المدعومة.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ar
sourceHash: "26191e73191bd3e8"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# استكشاف الأخطاء: التوزيعات

أنظمة تشغيل الخوادم المدعومة هي Ubuntu 24.04 وDebian 13 وFedora 43 وopenSUSE Leap 16.0 وOracle Linux 10 ([المتطلبات](/ar/docs/requirements)). تختلف في سياسة الأمان ومدير الحزم. تعمل معظم عمليات الإعداد دون تغيير؛ وتغطي الحالات أدناه الاستثناءات.

## حالات رفض SELinux

يشغّل Fedora 43 وOracle Linux 10 نظام SELinux بوضع الإنفاذ. لا يثبّت الإعداد سياسة مخصصة. عندما يفشل الإعداد برفض وصول، ابحث عنه في سجل التدقيق:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

إذا سمّى الرفض مسار ملف، فأعد وسمه بـ `restorecon -v /path` بدل تعطيل SELinux. ولاستبعاد SELinux أو إثباته مؤقتاً، شغّل `sudo setenforce 0`، ثم `sudo setenforce 1` بعد أن يثبت إعادة الوسم.

## حالات رفض AppArmor

يشغّل Ubuntu 24.04 وopenSUSE Leap 16.0 نظام AppArmor. عندما تُحجب حاوية، ابحث عن الرفض:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

نقطة التفتيش والاستعادة هي الحالة المعروفة: الحاويات الموسومة `rediacc.checkpoint=true` تعمل دون تقييد تلقائياً. ولا حاجة إلى إعداد ملف آخر. راجع [قواعد Rediacc](/ar/docs/rules-of-rediacc).

## أخطاء مدير الحزم

| نظام التشغيل | الخطأ | الحل |
|---|---|---|
| Ubuntu وDebian | `File has unexpected size ... Mirror sync in progress?` | ذاكرة مؤقتة متأخرة لوقت قصير. أعد `apt-get update` بعد نحو 15 ثانية |
| Fedora وOracle Linux | `nothing provides rediacc-cli` | بيانات المستودع الوصفية قديمة. شغّل `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | شغّل `sudo zypper refresh rediacc` مرة |

## الوحدة btrfs غير موجودة

على RHEL 10 وRocky Linux 10 وAlmaLinux 10، يفشل `rdc machine setup` بالرسالة:

```
Module btrfs not found
```

تُشحن نواة RHEL 10 الأصلية بدون btrfs، وهذا قرار توزيعة لا خطأ من Rediacc. استخدم Oracle Linux 10 بدلاً من ذلك: تحتفظ نواته الافتراضية Unbreakable Enterprise Kernel بـ btrfs. راجع [المتطلبات](/ar/docs/requirements).

## ذات صلة

- [استكشاف الأخطاء](/ar/docs/troubleshooting)
- [المتطلبات](/ar/docs/requirements)
