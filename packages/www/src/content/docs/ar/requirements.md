---
title: المتطلبات
description: منصات محطات العمل والخوادم المدعومة لتشغيل Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: ar
sourceHash: "18420e7e33cfeb06"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# المتطلبات

يدخل جهازان: محطة عمل تشغّل `rdc` CLI وخادم واحد أو أكثر يستضيف المستودعات. تدير محطة العمل الخوادم عبر SSH، لذا تختلف المتطلبات على كل جانب.

## محطة العمل

| المنصة | الحد الأدنى |
|----------|---------|
| macOS | 12 (Monterey)، Intel أو Apple Silicon |
| Linux x86_64 | glibc 2.31 أو أحدث (Ubuntu 20.04 وDebian 11 وFedora 34 أو أحدث) |
| Windows | 10، عبر مثبّت PowerShell |

تحتاج محطة العمل أيضاً إلى زوج مفاتيح SSH ووصول شبكي إلى منفذ SSH لكل خادم (22 افتراضياً). يمكن لـ Alpine 3.19+ وArch Linux تثبيت CLI أيضاً، لكن ليس كخوادم. راجع [التثبيت](/ar/docs/installation).

## الخادم

يشغّل الخادم `renet` بصلاحيات الجذر. يدير صور الأقراص المشفّرة وخدمة Docker معزولة لكل مستودع. وللمفاضلة بين الملفين التنفيذيين، راجع [rdc مقابل renet](/ar/docs/rdc-vs-renet).

### أنظمة التشغيل المدعومة

تُختبر خمس توزيعات في كل طلب سحب وهي الوحيدة المدعومة. وكلها تعمل على `x86_64`.

| نظام التشغيل | الإصدار | النواة | التحكم الإلزامي في الوصول |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (موصى به) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor متاح |
| Fedora | 43 | 6.12 | SELinux مُفعَّل بالإنفاذ |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10، مع UEK | UEK | SELinux مُفعَّل بالإنفاذ |

قد تعمل توزيعات systemd أخرى مع Docker وcryptsetup، لكنها قد تتعطل عند الترقية دون إشعار.

يحتاج تخزين Rediacc المشفّر إلى وحدة النواة `btrfs`. نواة RHEL 10 الأصلية تُشحن بدونها، فلا يمكن لـ Rocky Linux 10 وAlmaLinux 10 وRHEL 10 أن تكون خوادم. ويمكن لـ Oracle Linux 10 ذلك، لأن نواة Unbreakable Enterprise Kernel (UEK) الخاصة به تتضمن btrfs.

### Oracle Linux 10: تفعيل Landlock

Landlock مدمج في UEK لكنه غائب عن قائمة الإقلاع الافتراضية، وتحتاج إليه أصداف المستودعات وعمليات النقل. أضفه ثم أعد التشغيل:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### سياسات الأمان

لا يثبّت الإعداد سياسة SELinux مخصصة ولا ملف AppArmor. تعمل حاويات المستودعات تحت سياسة الحاويات الافتراضية للمضيف على كل نظام تشغيل مدعوم. والاستثناء الوحيد حاوية موسومة لنقطة التفتيش والاستعادة، تعمل دون تقييد AppArmor. والمضيفات التي تحتاج إلى تقييد أشد للحاويات يجب أن تضبطه قبل النشر. راجع [قواعد Rediacc](/ar/docs/rules-of-rediacc) و[استكشاف الأخطاء](/ar/docs/troubleshooting) لحالات الرفض أثناء الإعداد.

### الحساب والموارد

- مستخدم بصلاحيات `sudo`، يُفضَّل دون كلمة مرور
- المفتاح العام لمحطة العمل في `~/.ssh/authorized_keys`
- 20 GB على الأقل من القرص الحر، وأكثر للأحمال الأكبر
- وصول إلى الإنترنت لسحب صور Docker، أو سجل خاص

### ما يثبّته الإعداد

يثبّت `rdc machine setup` كلاً من Docker وcontainerd وcryptsetup والملف التنفيذي `renet`. لا يحتاج أي منها إلى تثبيت يدوي. ومع `--offline`، يجب أن يكون Docker وأدواته موجودة أصلاً.

## الأجهزة الافتراضية المحلية

يحتاج اختبار عمليات النشر محلياً باستخدام `rdc ops` إلى KVM على Linux أو QEMU على macOS. راجع [الأجهزة الافتراضية التجريبية](/ar/docs/experimental-vms).

## ذات صلة

- [التثبيت](/ar/docs/installation)
- [إعداد الجهاز](/ar/docs/setup)
- [البدء السريع](/ar/docs/quick-start)
- [الحدود والحصص](/ar/docs/limits) و[الاشتراك والترخيص](/ar/docs/subscription-licensing) لحدود الأجهزة في الخطة
