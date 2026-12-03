---
title: "مرجع الخادم: التخزين"
description: "واجهات مخزن البيانات الخلفية على الخادم: BTRFS المحلي أو Ceph RBD، وكيف تعمل النسخ المتفرعة على كل منهما، وrenet kube لعقد العنقود."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ar
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# مرجع الخادم: التخزين

يحتفظ مخزن البيانات بمستودعات الجهاز. وهو إما محلي، نظام ملفات BTRFS على قرص الجهاز وهو الافتراضي، أو مدعوم بعنقود Ceph خارجي عبر صورة RBD. تُختار الواجهة الخلفية عند تهيئة مخزن البيانات. وتتصرف أوامر المستودعات بالطريقة نفسها على كليهما. ولنظرة عامة على الأوامر، راجع [مرجع الخادم: الأوامر](/ar/docs/server-reference-commands).

## تهيئة مخزن بيانات

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## كيف تختلف النسخ المتفرعة

- **Local:** النسخة المتفرعة reflink في BTRFS لصورة المستودع.
- **Ceph:** النسخة المتفرعة لقطة RBD، محمية ومستنسخة. أنشئ واحدة على مستوى مخزن البيانات بـ `renet datastore fork --parent {image} --tag {tag}`.

كلتاهما بنمط النسخ عند الكتابة وفي زمن ثابت بصرف النظر عن حجم البيانات. راجع [البنية](/ar/docs/architecture) للنموذج.

في واجهة Ceph الخلفية لا توجد طبقة تشفير لكل صورة، فتتبع ذاكرة العقدة ضبط خدمة Ceph الخلفية. يستطيع عميل ثانٍ ربط الصورة نفسها للقراءة فقط مع طبقة نسخ عند الكتابة محلية، وهذا يلائم التوسّع الأفقي لأحمال القراءة الغالبة.

## حزم Ceph على openSUSE Leap

على openSUSE Leap 16.0، يثبّت `renet ceph install` بناءً مثبّتاً من `ceph-common` و`cephadm` من مستودع OBS الأصلي. يحتفظ OBS بأحدث بناء فقط، فيختفي المثبَّت عندما يعيد OBS البناء. للتثبيت من نسخة، ضع عنواناً واحداً في السطر الأول من `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

يجب أن تخدم المرآة مستودع OBS دون تعديل، لأن فحوص التوقيع تبقى مفعّلة. ويُرفض مستودع أُعيد توقيعه. يتجاوز متغير البيئة `REDIACC_CEPH_ZYPPER_MIRROR` الملف، وتُتجاهل القيمة غير الصالحة مع سطر في السجل.

## عقد العنقود

على عقدة عنقود، `renet kube` هو مقابل `renet compose`. يضبط `KUBECONFIG` ويطبّق ملفات تعريفية أو مخططات Helm من `up()` في Rediaccfile:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

سير عمل المستخدم في [Kubernetes](/ar/docs/kubernetes)، يقوده `rdc cluster` وأوامر المستودعات.

## ذات صلة

- [مرجع الخادم](/ar/docs/server-reference)
- [منصة Kubernetes](/ar/docs/kubernetes-platform)
- [إعداد الجهاز](/ar/docs/setup)
