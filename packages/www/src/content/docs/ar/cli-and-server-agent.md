---
title: "واجهة سطر الأوامر ووكيل الخادم"
description: "ما الذي يعمل على محطة العمل، وما الذي يعمل على الخادم، ولماذا لا يحتاج العمل اليومي إلا إلى rdc."
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: ar
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# واجهة سطر الأوامر ووكيل الخادم

يتكوّن Rediacc من جزأين. تعمل أداة `rdc` CLI على محطة العمل، ويعمل وكيل Rediacc على كل خادم. لا يُثبَّت يدوياً إلا `rdc`. وتبدأ كل مهمة من `rdc`.

| | rdc | وكيل Rediacc |
|---|-----|-------|
| **يعمل على** | محطة العمل | كل خادم |
| **يتصل عبر** | SSH | يتلقى العمل من `rdc` |
| **يستخدمه** | الجميع | يقوده `rdc`، ولا شيء يُشغَّل فيه يدوياً |
| **التثبيت** | يُثبَّت يدوياً | يثبّته `rdc` ويُبقيه محدَّثاً |

> يجري العمل اليومي بالكامل في `rdc`.

## كيف يعملان معًا

ينجز كل أمر `rdc` المهمة كاملة من محطة العمل:

1. يقرأ الإعداد المحلي (`~/.config/rediacc/rediacc.json`)
2. يتصل بالخادم عبر SSH
3. يحدّث وكيل Rediacc على الخادم إذا لزم إصدار أحدث
4. ينفّذ العملية على الخادم
5. يعيد النتيجة إلى الطرفية

لا تتضمن طريقة العمل جلسة SSH يدوية ولا خطوة تثبيت على الخادم.

## استخدم `rdc` للعمل العادي

جميع المهام الشائعة تمر عبر `rdc` على محطة العمل:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

راجع [البدء السريع](/ar/docs/quick-start) للاطلاع على شرح تفصيلي كامل.

لفتح صدفة تفاعلية على خادم، استخدم `rdc term connect server-1`. وتجد في [مرجع الخادم](/ar/docs/server-reference) مجموعة صغيرة من الأوامر للعمل مباشرة على الخادم، مثل الاسترداد الطارئ عندما يتعذر على محطة العمل الاتصال. وهي تتطلب صلاحيات الجذر (`sudo`).

## تجريبي: `rdc ops` (أجهزة افتراضية محلية)

يدير `rdc ops` عنقوداً من الأجهزة الافتراضية المحلية على محطة العمل:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> يعمل عبر المحوّل المحلي.

تعمل هذه الأوامر محلياً، وليس عبر SSH. راجع [الأجهزة الافتراضية التجريبية](/ar/docs/experimental-vms) للاطلاع على التوثيق الكامل.

## ملاحظة حول Rediaccfile

يبدأ ملف `Rediaccfile` خدماته ويوقفها بالأمر `renet compose -- ...`، وهو أمر من أوامر وكيل Rediacc. تعمل دوال Rediaccfile على الخادم، حيث يكون الوكيل مثبّتاً بالفعل، لذا يعمل الملف نفسه على كل جهاز.

من محطة العمل، شغّل أحمال العمل وأوقفها باستخدام `rdc repo up` و`rdc repo down`.
