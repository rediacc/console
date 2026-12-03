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
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# منصة Kubernetes

تصف هذه الصفحة ما يوفره عنقود Rediacc تحت أحمال العمل: التخزين وتوزيعة Kubernetes وسحب الصور وعناوين الخدمات. وللأوامر، راجع [Kubernetes](/ar/docs/kubernetes) و[عناقيد Kubernetes](/ar/docs/kubernetes-clusters).

## التخزين

الوحدات الدائمة وحدات مستقلة بنمط النسخ عند الكتابة، فيتفرع كل مستودع بمعزل عن غيره. توجد واجهتان خلفيتان:

- **Ceph.** الوحدات صور كتل Ceph. يوفّر renet مجمّع Ceph خارج Kubernetes، ويحصل كل عنقود وكل نسخة متفرعة على فضاء أسماء خاص به للعزل. ويدعم Ceph أيضاً مستودعات Docker العادية، وتستنسخ النسخة المتفرعة للعنقود الصور تحت Kubernetes.
- **Local.** بدون Ceph، تكون كل وحدة ملف صورة صغيراً بنمط النسخ عند الكتابة في مخزن بيانات الجهاز، يُستنسخ عند التفرّع.

راجع [مرجع الخادم](/ar/docs/server-reference-storage) لأوامر مخزن البيانات.

## التوزيعة

| التوزيعة | الحالة |
|---|---|
| k3s | الافتراضية، مضمَّنة ويثبّتها renet. يُعطَّل Traefik وموازن الحمل المضمَّنان فيها لصالح وكيل Rediacc. |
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

ترث فضاءات الأسماء والنسخ المتفرعة شهادة النطاق العام وسجل DNS للأصل، فتعمل عناوين النسخ المتفرعة فوراً. يكتشف الموجّه الخدمات الموسومة بقيم `rediacc.*`، وهي المقابل في Kubernetes لتسميات Docker. راجع [الشبكات](/ar/docs/networking).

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
