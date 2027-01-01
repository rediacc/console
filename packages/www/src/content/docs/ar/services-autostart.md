---
title: التشغيل التلقائي عند الإقلاع
description: ركّب المستودعات وشغّل خدماتها تلقائياً عند إقلاع الجهاز.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: ar
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# التشغيل التلقائي عند الإقلاع

بدون التشغيل التلقائي، يجب تركيب المستودعات وتشغيلها يدوياً بعد إعادة تشغيل الجهاز. ومع تفعيله، يركّب الجهاز المستودع ويشغّل خدمة Docker الخاصة به وينفّذ `up()` عند الإقلاع. وعند الإيقاف ينفّذ `down()` ويوقف الخدمات الخلفية ويغلق الأحجام المشفّرة.

يخزّن تفعيل التشغيل التلقائي ملف مفتاح للمستودع على قرص الجهاز. عندها يستطيع أي شخص يملك صلاحيات الجذر على الجهاز تركيب المستودع دون مفتاح القرص. وازن ذلك مع نموذج التهديد أولاً.

## التفعيل والتعطيل

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

يظل مفتاح القرص يعمل ما دام التشغيل التلقائي مفعّلاً. ويزيل التعطيل المفتاح المخزَّن.

## بعد النقل بين الأجهزة

بعد `repo push` أو `repo pull` أو ترحيل، لا يطابق ملف المفتاح على الجهاز الجديد ما كان. وعند تفعيل التشغيل التلقائي، يكتشف `rdc repo up` ذلك ويعيد توليد ملف المفتاح، ويطبع `Refreshing keyfile credential for <guid>`. ولا يتغير مفتاح القرص أبداً. وعند تعطيل التشغيل التلقائي يُتخطى الفحص، ولا يمنع الفشل النشر.

## الاسترداد بعد الإقلاع

يستردّ مُوفِّق دوري المستودعات التي تتوقف بعد الإقلاع. راجع [التشغيل التلقائي والاسترداد](/ar/docs/autostart-recovery).

## ذات صلة

- [الخدمات](/ar/docs/services)
- [التشغيل التلقائي والاسترداد](/ar/docs/autostart-recovery)
- [المستودعات](/ar/docs/repositories)
