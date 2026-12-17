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
sourceHash: "155c44d3026e15c4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# عناقيد Kubernetes

العنقود مجموعة مسمّاة من مجمّعات العقد على شبكة خاصة. يُصرَّح به في الإعدادات أولاً ثم يُوفَّر. تغطي هذه الصفحة أوامر دورة الحياة. وللنموذج والنسخ المتفرعة، راجع [Kubernetes](/ar/docs/kubernetes).

## إنشاء عنقود

1. صرّح بالعنقود ومجمّعاته. لا يُوفَّر شيء بعد:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:3
   ```

   مواصفة المجمّع هي `name:role:count[:size]`. الأدوار هي `ceph` و`k8s-server` و`k8s-agent` و`hyperconverged`. تشغّل العقد المتقاربة التخزين وKubernetes معاً، وهي اختيار صريح، لأن الاثنين يتنافسان على الذاكرة.

2. وفّر الأجهزة، وأعدّ وكيل Rediacc على كل منها وثبّت المكوّنات، وCeph أولاً:

   ```bash
   rdc cluster create prod
   ```

يوفّر مزوّدو السحابة عبر OpenTofu، كما يفعل `rdc machine provision`. وينشئ `--provider kvm` عنقود اختبار محلياً (راجع [الأجهزة الافتراضية التجريبية](/ar/docs/experimental-vms)).

## فحص العنقود وتغييره

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool k8s --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

تتغير أحجام مجمّعات `k8s-agent` في مكانها. وتوسيع مجمّع `ceph` يتم باستخدام cephadm مباشرة.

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
