---
title: المتطلبات
description: منصات محطات العمل والخوادم المدعومة لتشغيل Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: ar
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

يشغّل الخادم وكيل Rediacc بصلاحيات الجذر. يُبقي كل مستودع مشفّراً ويمنح كلاً منها خدمة Docker معزولة خاصة به. ولمعرفة أي أداة تعمل وأين، راجع [واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent).

### أنظمة التشغيل المدعومة

تُختبر خمس توزيعات في كل طلب سحب وهي الوحيدة المدعومة. وكلها تعمل على `x86_64`.

| نظام التشغيل | الإصدار | النواة | التحكم الإلزامي في الوصول |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (موصى به) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor متاح |
| Fedora | 43 | 6.12 | SELinux مُفعَّل بالإنفاذ |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10، مع UEK | UEK | SELinux مُفعَّل بالإنفاذ |

قد تعمل توزيعات systemd أخرى مع Docker، لكنها قد تتعطل عند الترقية دون إشعار.

يحتاج تخزين Rediacc المشفّر إلى وحدة تخزين في النواة لا تشحنها نواة RHEL 10 الأصلية، فلا يمكن لـ Rocky Linux 10 وAlmaLinux 10 وRHEL 10 أن تكون خوادم. ويمكن لـ Oracle Linux 10 ذلك، لأن نواة Unbreakable Enterprise Kernel (UEK) الخاصة به تتضمنها.

### Oracle Linux 10: تفعيل Landlock

Landlock مدمج في UEK لكنه غائب عن قائمة الإقلاع الافتراضية، وتحتاج إليه أصداف المستودعات وعمليات النقل. أضفه ثم أعد التشغيل:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### سياسات الأمان

لا يثبّت الإعداد سياسة SELinux مخصصة ولا ملف AppArmor. تعمل حاويات المستودعات تحت سياسة الحاويات الافتراضية للمضيف على كل نظام تشغيل مدعوم. ولا تخرج خدمة من ملف AppArmor إلا عندما يذكر ملف compose الخاص بها `security_opt: [apparmor=unconfined]`. والمضيفات التي تحتاج إلى تقييد أشد للحاويات يجب أن تضبطه قبل النشر. راجع [قواعد Rediacc](/ar/docs/rules-of-rediacc) و[استكشاف الأخطاء](/ar/docs/troubleshooting) لحالات الرفض أثناء الإعداد.

### الحساب والموارد

- مستخدم بصلاحيات `sudo`، يُفضَّل دون كلمة مرور
- المفتاح العام لمحطة العمل في `~/.ssh/authorized_keys`
- 20 GB على الأقل من القرص الحر، وأكثر للأحمال الأكبر
- وصول إلى الإنترنت لسحب صور Docker، أو سجل خاص

### ما يثبّته الإعداد

يثبّت `rdc machine setup` كلاً من Docker وcontainerd وأدوات تشفير القرص ووكيل Rediacc. لا يحتاج أي منها إلى تثبيت يدوي. ومع `--offline`، يجب أن يكون Docker وأدواته موجودة أصلاً.

**أكثر من جهاز واحد.** يكفي خادم واحد للبدء. والتوسع بعده يمر بما يصل إلى أربع خطوات، كل منها اختيارية:

1. **خادم واحد.** ينشئ `rdc machine setup` مخزن بيانات محلياً على قرص الخادم نفسه. راجع [مخازن البيانات](/ar/docs/setup-datastore).
2. **عدة خوادم.** ينسخ `rdc repo push <repo> --to <machine>` مستودعاً إلى خادم آخر، وينقله `rdc repo migrate <repo> --to <machine>` إلى هناك مع توقف قصير فقط. راجع [النسخ من جهاز إلى جهاز](/ar/docs/backup-restore-machine-copy) و[ترحيل مستودع](/ar/docs/repositories-migrate).
3. **تخزين مشترك.** يوزع مخزن البيانات على عنقود Ceph خارجي بياناته على أقراص وأجهزة كثيرة. يحمله جهاز واحد في كل مرة، وينقله `rdc datastore attach <datastore> --to <machine>` إلى جهاز آخر، فيمكن لجهاز آخر أن يتولى تخزين جهاز تعطل (ويعزل `--force` الحامل الذي لم يتخلَّ عنه بشكل سليم). راجع [استخدام Ceph لتخزين مشترك](/ar/docs/setup-datastore#use-ceph-for-shared-storage).
4. **العناقيد.** ينشئ `rdc cluster create` عنقود Kubernetes (k3s). ومع وجود وحدات تخزينه على Ceph، ينسخ `rdc cluster fork` و`rdc cluster migrate` عنقوداً كاملاً يعمل أو ينقلانه إلى أجهزة أخرى على تخزين Ceph نفسه. راجع [Kubernetes](/ar/docs/kubernetes) و[عناقيد Kubernetes](/ar/docs/kubernetes-clusters).

تُحتسب كل عقدة في العنقود جهازاً واحداً. راجع [الأجهزة والعناقيد](/ar/docs/subscription-licensing-slots#clusters).

## الأجهزة الافتراضية المحلية

يحتاج اختبار عمليات النشر محلياً باستخدام `rdc ops` إلى KVM على Linux أو QEMU على macOS. راجع [الأجهزة الافتراضية التجريبية](/ar/docs/experimental-vms).

## ذات صلة

- [التثبيت](/ar/docs/installation)
- [إعداد الجهاز](/ar/docs/setup)
- [البدء السريع](/ar/docs/quick-start)
- [الحدود والحصص](/ar/docs/limits) و[الاشتراك والترخيص](/ar/docs/subscription-licensing) لحدود الأجهزة في الخطة
