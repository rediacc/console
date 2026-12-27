---
title: منصة Kubernetes
description: التخزين والتوزيعات المدعومة وسجل الصور وعناوين الخدمات والبرمجيات الخارجية المضمَّنة في عناقيد Rediacc.
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: ar
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# منصة Kubernetes

تصف هذه الصفحة ما يوفره عنقود Rediacc تحت أحمال العمل: التخزين وتوزيعة Kubernetes وسحب الصور وعناوين الخدمات. وللأوامر، راجع [Kubernetes](/ar/docs/kubernetes) و[عناقيد Kubernetes](/ar/docs/kubernetes-clusters).

## التخزين

تتفرع الوحدات الدائمة لكل مستودع بمعزل عن غيرها، وتتشارك النسخة المتفرعة البيانات غير المتغيرة مع مصدرها، فتكون جاهزة في ثوانٍ. توجد واجهتان خلفيتان:

- **Ceph.** الوحدات صور كتل Ceph. يوفّر Rediacc مجمّع Ceph خارج Kubernetes، ويحصل كل عنقود وكل نسخة متفرعة على فضاء أسماء خاص به للعزل. ويدعم Ceph أيضاً مستودعات Docker العادية.
- **Local.** بدون Ceph، توجد كل وحدة في مخزن بيانات الجهاز.

راجع [مرجع الخادم](/ar/docs/server-reference-storage) لأوامر مخزن البيانات.

## التوزيعة

| التوزيعة | الحالة |
|---|---|
| k3s | الافتراضية، مضمَّنة ويثبّتها Rediacc. يُعطَّل Traefik وموازن الحمل المضمَّنان فيها لصالح وكيل Rediacc. |
| External | أحضر kubeconfig. تعمل فحوص الصحة والوصول إلى kubeconfig، وتبلّغ أوامر دورة الحياة بأنها لا تنطبق. |

يرفض التفرّع والترحيل للعنقود العمل على توزيعة لا تستطيع تضمين حالتها، مع خطأ واضح.

## سجل الصور

ذاكرة تمرير اختيارية على عقد التحكم تتفادى حدود المصدر الأصلي وعمليات السحب المرفوضة. تخزّن docker.io وghcr.io وquay.io. وتتيح مرآة من نظير إلى نظير للعقد مشاركة الصور المسحوبة أصلاً، وتُفعَّل بالأمر `rdc cluster create --embedded-registry`. السجل ذاكرة مؤقتة فقط، وتحمل النسخ المتفرعة وعمليات النقل الصور التي يحتفظ بها العنقود أصلاً.

## عناوين الخدمات

تضع عناوين مستودعات Kubernetes فضاء الأسماء في التسمية الأولى من اليسار والعنقود في الثانية:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

مع رمز Cloudflare، تغطي العنقود شهادة نطاق عام واحدة وسجل DNS واحد. ترث فضاءات الأسماء والنسخ المتفرعة شهادة النطاق العام وسجل DNS للأصل، فتعمل عناوين النسخ المتفرعة فوراً. وبدون الرمز يحصل كل عنوان على [شهادة خاصة به](/ar/docs/networking-tls). يكتشف الموجّه الخدمات الموسومة بقيم `rediacc.*`، وهي المقابل في Kubernetes لتسميات Docker. راجع [الشبكات](/ar/docs/networking).

## البرمجيات الخارجية

يشحن Rediacc عدة ملفات تنفيذية لأطراف ثالثة، منها k3s. اطبع إصداراتها وتراخيصها وعناوين مصادرها:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## ذات صلة

- [Kubernetes](/ar/docs/kubernetes)
- [عناقيد Kubernetes](/ar/docs/kubernetes-clusters)
- [البنية](/ar/docs/architecture)
