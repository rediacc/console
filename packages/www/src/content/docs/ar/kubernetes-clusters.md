---
title: عناقيد Kubernetes
description: صرّح بالعناقيد ووفّرها وغيّر حجمها والتقط لقطاتها وأزلها باستخدام rdc cluster.
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: ar
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# عناقيد Kubernetes

العنقود مجموعة مسمّاة من مجمّعات العقد على شبكة خاصة. يُصرَّح به في الإعدادات أولاً ثم يُوفَّر. تغطي هذه الصفحة أوامر دورة الحياة. وللنموذج والنسخ المتفرعة، راجع [Kubernetes](/ar/docs/kubernetes).

## إنشاء عنقود

1. صرّح بالعنقود ومجمّعاته. لا يُوفَّر شيء بعد:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   مواصفة المجمّع هي `name:role:count[:size]`. الأدوار هي `ceph` و`k8s-server` و`k8s-agent` و`hyperconverged`. وللعنقود خادم تحكم واحد: فإذا أُعلن عن عدة خوادم تحكم، لا يُثبَّت إلا الأول. تشغّل العقد المتقاربة التخزين وKubernetes معاً، وهي اختيار صريح، لأن الاثنين يتنافسان على الذاكرة.

2. وفّر الأجهزة، وأعدّ وكيل Rediacc على كل منها وثبّت المكوّنات، وCeph أولاً:

   ```bash
   rdc cluster create prod
   ```

يوفّر مزوّدو السحابة عبر OpenTofu، كما يفعل `rdc machine provision`. وينشئ `--provider kvm` عنقود اختبار محلياً (راجع [الأجهزة الافتراضية التجريبية](/ar/docs/experimental-vms)).

## فحص العنقود وتغييره

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

تتغير أحجام مجمّعات `k8s-agent` في مكانها. ولا يعمل توسيع المجمّع بهذه الطريقة إلا مع `--provider kvm` حتى الآن. ولدى مزوّد سحابي، أنشئ الجهاز أولًا ثم أضفه باستخدام `rdc cluster join`. وتوسيع مجمّع `ceph` يتم باستخدام cephadm مباشرة.

## الحصول على kubeconfig

```bash
rdc cluster kubeconfig prod
```

يُجلب kubeconfig عبر SSH عند الطلب ويُخزَّن محلياً بصلاحيات للمالك فقط. ولا يُخزَّن في ملف الإعدادات أبداً.

## التقاط لقطة لعنقود

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

تغطي اللقطة كل مخازن البيانات المدعومة بـ Ceph في لحظة واحدة ولا توقف شيئاً. وهي متسقة مع الانهيار: زامن كتابة محددة أولاً إن وجب تضمينها. وتُسرد مخازن البيانات على الواجهة المحلية بأنها خارج اللقطة.

## ذات صلة

- [Kubernetes](/ar/docs/kubernetes)
- [منصة Kubernetes](/ar/docs/kubernetes-platform)
- [إعداد الجهاز](/ar/docs/setup)
