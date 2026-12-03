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
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# التشغيل التلقائي عند الإقلاع

بدون التشغيل التلقائي، يجب تركيب المستودعات وتشغيلها يدوياً بعد إعادة تشغيل الجهاز. ومع تفعيله، يركّب الجهاز المستودع ويشغّل خدمة Docker الخاصة به وينفّذ `up()` عند الإقلاع. وعند الإيقاف ينفّذ `down()` ويوقف الخدمات الخلفية ويغلق الأحجام المشفّرة.

يخزّن تفعيل التشغيل التلقائي ملف مفتاح للمستودع على قرص الجهاز. عندها يستطيع أي شخص يملك صلاحيات الجذر على الجهاز تركيب المستودع دون عبارة المرور. وازن ذلك مع نموذج التهديد أولاً.

## التفعيل والتعطيل

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

تظل عبارة المرور تعمل ما دام التشغيل التلقائي مفعّلاً. ويزيل التعطيل المفتاح المخزَّن.

## بعد النقل بين الأجهزة

بعد `repo push` أو `repo pull` أو ترحيل، لا يطابق ملف المفتاح على الجهاز الجديد ما كان. وعند تفعيل التشغيل التلقائي، يكتشف `rdc repo up` ذلك ويعيد توليد ملف المفتاح، ويطبع `Refreshing keyfile credential for <guid>`. ولا تتغير عبارة المرور أبداً. وعند تعطيل التشغيل التلقائي يُتخطى الفحص، ولا يمنع الفشل النشر.

## الاسترداد بعد الإقلاع

يستردّ مُوفِّق دوري المستودعات التي تتوقف بعد الإقلاع. راجع [التشغيل التلقائي والاسترداد](/ar/docs/autostart-recovery).

## ذات صلة

- [الخدمات](/ar/docs/services)
- [التشغيل التلقائي والاسترداد](/ar/docs/autostart-recovery)
- [المستودعات](/ar/docs/repositories)
