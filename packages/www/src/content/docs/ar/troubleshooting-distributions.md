---
title: "استكشاف الأخطاء: التوزيعات"
description: عالج حالات رفض SELinux وAppArmor وأخطاء مدير الحزم ووحدة النواة المفقودة على أنظمة تشغيل الخوادم المدعومة.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ar
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

الخدمة التي يحجبها ملف AppArmor يمكنها أن تذكر `security_opt: [apparmor=unconfined]` في ملف compose الخاص بها. وعندئذ تعمل دون هذه الحماية، فلا تفعل ذلك إلا حيث لا ينفع شيء آخر. راجع [قواعد Rediacc](/ar/docs/rules-of-rediacc).

## أخطاء مدير الحزم

| نظام التشغيل | الخطأ | الحل |
|---|---|---|
| Ubuntu وDebian | `File has unexpected size ... Mirror sync in progress?` | ذاكرة مؤقتة متأخرة لوقت قصير. أعد `apt-get update` بعد نحو 15 ثانية |
| Fedora وOracle Linux | `nothing provides rediacc-cli` | بيانات المستودع الوصفية قديمة. شغّل `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | شغّل `sudo zypper refresh rediacc` مرة |

## وحدة من وحدات النواة مفقودة

على RHEL 10 وRocky Linux 10 وAlmaLinux 10، يتوقف `rdc machine setup` برسالة تحتوي على `failed to load` و`module`. إنها وحدة نواة مفقودة يحتاج إليها Rediacc للتخزين.

تُشحن نواة RHEL 10 الأصلية بدون هذه الوحدة، وهذا قرار توزيعة لا خطأ من Rediacc. استخدم Oracle Linux 10 بدلاً من ذلك: تتضمنها نواته الافتراضية Unbreakable Enterprise Kernel. راجع [المتطلبات](/ar/docs/requirements).

## ذات صلة

- [استكشاف الأخطاء](/ar/docs/troubleshooting)
- [المتطلبات](/ar/docs/requirements)
