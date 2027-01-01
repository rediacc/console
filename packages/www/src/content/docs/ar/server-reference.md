---
title: مرجع الخادم
description: أين توجد ملفات المستودعات، وأي خدمات الخلفية تُبقي المستودعات عاملة، والمهام اليومية على خادم Rediacc.
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ar
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# مرجع الخادم

تغطي هذه الصفحة ما يقدّمه خادم Rediacc عندما تحتاج مهمة إلى أكثر من أوامر `rdc` اليومية: أين توجد ملفات المستودعات، وما الذي يُبقي المستودعات عاملة، وكيف تُنجز المهام الشائعة. يُنجز معظم العمل من محطة عمل بـ `rdc`. للتصميم العام، راجع [البنية](/ar/docs/architecture)، ولجزأي Rediacc، [واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent).

## تخطيط المجلدات

يحتفظ مخزن البيانات بكل مستودع على الجهاز، في `/mnt/rediacc` افتراضياً. لا يمكن قراءة ملفات المستودع إلا وهو مُركَّب، والصدفة التي تُفتح بالأمر `rdc term connect my-app` تبدأ داخله. لكل خدمة مجلدها الخاص:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

تُخزَّن صور Docker ووحداته التخزينية وبيانات الحاويات داخل المستودع أيضاً، فتُشفَّر معه وتنتقل معه في النسخ الاحتياطية والنسخ المتفرعة.

## خدمات systemd

يعمل وكيل Rediacc كخدمات في الخلفية على الجهاز ولا يحتاج إلى أي متابعة في التشغيل العادي. وهي:

- تشغّل خدمة Docker معزولة واحدة لكل مستودع مُركَّب.
- تُبقي مسارات الوكيل العكسي متزامنة مع الحاويات العاملة.
- تركّب مستودعات التشغيل التلقائي عند الإقلاع، وتعيد كل بضع دقائق تشغيل أي مستودع تشغيل تلقائي توقف.

يعرضها `rdc machine status server-1`، ويبلّغ `rdc machine health server-1` عن أي خدمة لا تعمل. وبعد الترقية، ينقلها `rdc machine restart-services server-1` إلى الإصدار الجديد. راجع [التشغيل التلقائي](/ar/docs/services-autostart).

## المهام الشائعة

### تشغيل أمر في حاوية

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### إعادة إنشاء الخدمات بعد تغيير في الإعدادات

شغّل `rdc repo up` مجدداً من محطة العمل:

```bash
rdc repo up my-app
```

تُعاد إنشاء الحاويات المتغيرة. وداخل صدفة مستودع، يفعل `renet compose -- up -d`، عند تشغيله من المجلد الذي يحتوي على `docker-compose.yml`، الشيء نفسه لخدمة واحدة.

### معرفة أي خدمة تشغّل حاوية

```bash
rdc machine status server-1
```

يسرد التقرير كل مستودع مع حاوياته. ويحصره `rdc repo status my-app` في مستودع واحد.

### إنشاء مستودع وتشغيله

1. أنشئه. المستودعات مشفّرة افتراضياً:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. أضف `docker-compose.yml` و`Rediaccfile` إلى المستودع.
3. شغّله:

   ```bash
   rdc repo up my-app
   ```

## نصائح

- شغّل compose من المجلد الذي يحتوي `docker-compose.yml`.
- لا تغيّر خانة عنوان أي خدمة في `.rediacc.json` بعد النشر أبداً.
- شغّل `rdc machine prune server-1 --dry-run` بين حين وآخر للعثور على الموارد المتبقية.
- خذ لقطة نسخ احتياطي قبل التغييرات المحفوفة بالمخاطر (`rdc backup snapshot`).
- فقدان كلمة مرور مستودع يعني فقدان بياناته.

## ذات صلة

- [مرجع الخادم: الأوامر](/ar/docs/server-reference-commands)
- [مرجع الخادم: التخزين](/ar/docs/server-reference-storage)
- [الشبكات](/ar/docs/networking)
- [Hub](/ar/docs/hub)
