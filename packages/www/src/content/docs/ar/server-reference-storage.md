---
title: "مرجع الخادم: التخزين"
description: "واجهات مخزن البيانات الخلفية على الخادم: القرص المحلي أو Ceph، وكلفة النسخ المتفرعة على كل منهما، وأمر النشر لعقد العنقود."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ar
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# مرجع الخادم: التخزين

يحتفظ مخزن البيانات بمستودعات الجهاز. وهو إما محلي، على قرص الجهاز نفسه وهو الافتراضي، أو مدعوم بعنقود Ceph خارجي. تُختار الواجهة الخلفية عند إنشاء مخزن البيانات. وتتصرف أوامر المستودعات بالطريقة نفسها على كليهما. ولنظرة عامة على الأوامر، راجع [مرجع الخادم: الأوامر](/ar/docs/server-reference-commands).

## تهيئة مخزن بيانات

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

الخيارات وأوامر النقل والإيقاف النهائي موجودة في [إعداد الجهاز: مخزن البيانات](/ar/docs/setup-datastore).

## كيف تختلف النسخ المتفرعة

- **Local:** يتفرع كل مستودع وحده بالأمر `rdc repo fork`.
- **Ceph:** تتفرع المستودعات بالطريقة نفسها، ويمكن أيضاً تفريع مخزن بيانات كامل دفعة واحدة بالأمر `rdc datastore fork {datastore} --tag {tag}`.

في الحالتين، تتشارك النسخة المتفرعة البيانات غير المتغيرة مع مصدرها، فتكون جاهزة في ثوانٍ أياً كان الحجم، ولا تستهلك قرصاً إضافياً إلا بقدر ما تتغير. راجع [البنية](/ar/docs/architecture) للنموذج.

في الواجهتين كلتيهما، كل مستودع مشفّر بمفتاحه الخاص. ولا يُشفَّر حجم Ceph الذي تحتها مرة ثانية. وتتبع ذاكرة العقدة في واجهة Ceph الخلفية ضبط عنقود Ceph نفسه. يستطيع جهاز ثانٍ إرفاق مخزن البيانات نفسه للقراءة فقط، وهذا يلائم التوسّع الأفقي لأحمال القراءة الغالبة.

## حزم Ceph على openSUSE Leap

على openSUSE Leap 16.0، يثبّت Rediacc بناءً مثبّتاً من `ceph-common` و`cephadm` من مستودع OBS الأصلي. يحتفظ OBS بأحدث بناء فقط، فيختفي المثبَّت عندما يعيد OBS البناء. للتثبيت من نسخة، ضع عنواناً واحداً في السطر الأول من `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

يجب أن تخدم المرآة مستودع OBS دون تعديل، لأن فحوص التوقيع تبقى مفعّلة. ويُرفض مستودع أُعيد توقيعه. يتجاوز متغير البيئة `REDIACC_CEPH_ZYPPER_MIRROR` الملف، وتُتجاهل القيمة غير الصالحة مع سطر في السجل.

## عقد العنقود

لا يلزم كتابة أي شيء على عقدة العنقود. يطبّق `rdc repo up` الملفات الموجودة في مجلد `manifests/` الخاص بالمستودع على فضاء أسمائه. ولاستخدام `kubectl`، شغّله على محطة العمل مع ملف kubeconfig الخاص بالعنقود:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

سير عمل المستخدم في [Kubernetes](/ar/docs/kubernetes)، يقوده `rdc cluster` وأوامر المستودعات.

## ذات صلة

- [مرجع الخادم](/ar/docs/server-reference)
- [منصة Kubernetes](/ar/docs/kubernetes-platform)
- [إعداد الجهاز](/ar/docs/setup)
