---
title: الأجهزة الافتراضية التجريبية
description: أنشئ عنقوداً محلياً من الأجهزة الافتراضية للتطوير والاختبار باستخدام rdc ops.
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: ar
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# الأجهزة الافتراضية التجريبية

ينشئ `rdc ops` عنقوداً صغيراً من الأجهزة الافتراضية على محطة عمل. لا يحتاج إلى مزوّد سحابة ويستخدم البنية التحتية نفسها لاختبارات التكامل في CI. من الاستخدامات المعتادة تجربة المنصة بمعزل، وتصحيح إعدادات المستودعات، وتشغيل الاختبارات محلياً.

## دعم المنصات

| المنصة | الواجهة الخلفية | الحالة |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | مختبرة في CI |
| macOS Intel | QEMU مع HVF | مختبرة في CI |
| Linux ARM64 | KVM (libvirt) | مدعومة، غير مختبرة في CI |
| macOS Apple Silicon | QEMU مع HVF | مدعومة، غير مختبرة في CI |
| Windows | Hyper-V | مخطط لها |

تستخدم أجهزة KVM الافتراضية شبكة جسرية وتحصل على عناوين IP مباشرة على `192.168.111.x`. وفي macOS يستخدم QEMU الشبكات بوضع المستخدم، ويمر SSH عبر منافذ localhost المُعاد توجيهها.

## الإعداد

1. ثبّت المتطلبات، أو اتبع الخطوات اليدوية أدناه:

   ```bash
   rdc ops setup
   ```

   يدوياً، على Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`، ثم `sudo systemctl enable --now libvirtd`. وعلى macOS: `brew install qemu cdrtools`.

2. تحقق منها. يبلّغ الأمر بالنجاح أو الفشل لكل متطلب:

   ```bash
   rdc ops check
   ```

## إنشاء عنقود واستخدامه

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

ينشئ `rdc ops up` الكامل الجسر (المعرّف 1) وعاملين (المعرّفان 11 و12). ينشئ `--basic` الجسر والعامل الأول فقط.

## خيارات `rdc ops up`

| الخيار | الأثر |
|---|---|
| `--basic` | الجسر وعامل واحد |
| `--lite` | يتخطى توفير الأجهزة الافتراضية، ويُعدّ مفاتيح SSH فقط |
| `--force` | يعيد إنشاء الأجهزة الافتراضية الموجودة |
| `--parallel` | يوفّر الأجهزة الافتراضية بالتوازي |
| `--skip-orchestration` | الأجهزة الافتراضية فقط، دون خدمات Rediacc |
| `--backend <kvm\|qemu>` | يتجاوز الواجهة الخلفية المكتشفة |
| `--os <name>` | صورة نظام التشغيل، الافتراضي `ubuntu-24.04` |
| `--debug` | مخرجات مفصّلة |

## حجم الجهاز الافتراضي

للجسر وحدة معالجة واحدة و1024 MB من الذاكرة وقرص 8 GB. وللعاملين افتراضياً وحدتا معالجة و4096 MB وقرص 16 GB. تتجاوز هذه المتغيرات حجم العامل:

| المتغير | الافتراضي | المعنى |
|---|---|---|
| `VM_CPU` | 2 | أنوية المعالج لكل عامل |
| `VM_RAM` | 4096 | الذاكرة بوحدة MB لكل عامل |
| `VM_DSK` | 16 | القرص بوحدة GB لكل عامل |
| `VM_NET_BASE` | `192.168.111` | بادئة الشبكة (KVM فقط) |
| `RENET_DATA_DIR` | مجلد مخفي في المجلد الرئيسي | موقع أقراص الأجهزة الافتراضية وإعداداتها |

## استكشاف الأخطاء

أضف `--debug` إلى أي أمر لمخرجات مفصّلة.

- **KVM غير متاح:** تأكد من وجود `/dev/kvm`، وفعّل المحاكاة الافتراضية في البرنامج الثابت، وحمّل `kvm_intel` أو `kvm_amd` بـ `modprobe`.
- **libvirtd لا يعمل:** `sudo systemctl enable --now libvirtd`.
- **QEMU مفقود على macOS:** `brew install qemu cdrtools`.
- **الأجهزة الافتراضية لا تبدأ:** تحقق من المساحة الحرة على القرص الذي يضم أقراص الأجهزة الافتراضية (وهو افتراضياً قرص المجلد الرئيسي)، وشغّل `rdc ops check`، ثم `rdc ops down` و`rdc ops up --force`.

## ذات صلة

- [المتطلبات](/ar/docs/requirements)
- [واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent)
- [عناقيد Kubernetes](/ar/docs/kubernetes-clusters)
