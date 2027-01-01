---
title: وحدات GPU
description: "امنح مستودعاً وصولاً إلى GPU عبر منحة جهاز CDI: اسرد وحدات GPU في الجهاز، وامنح الأجهزة وأبطل المنح، واحجز بطاقة حصرياً، وشغّل على WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: ar
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# وحدات GPU

لا يصل المستودع إلى GPU إلا عبر **منحة جهاز**. ينشر الجهاز وحدات GPU الخاصة به كأجهزة مسمّاة، ويمنح المشغّل المستودع الأسماء التي يجوز له استخدامها. المستودع بلا منحة لا يحصل على GPU، و[النسخة المتفرعة](/ar/docs/repositories) تبدأ بلا منحة حتى لو كان لأصلها واحدة.

تتبع أسماء الأجهزة واجهة Container Device Interface (CDI) التي يستخدمها Docker 25 وما بعده، بالصيغة `<vendor>/<class>=<device>`، مثل `nvidia.com/gpu=all`.

## كيف تعمل المنحة

يشغّل كل مستودع خدمة Docker خاصة به، ترفض كل طريقة لإلحاق العتاد بحاوية، فلا تصل خيارات `docker run` إلى GPU. والمنحة هي الباب الوحيد.

- تسمّي المنحة جهازاً واحداً بالضبط: `nvidia.com/gpu=all` يسمح بذلك الاسم لا بـ `nvidia.com/gpu=0`.
- تسري عند طلب Docker التالي، دون إعادة تشغيل الخدمة.
- يُرفض اسم مكتوب خطأً عند كتابة المنحة.
- تحتاج النسخ المتفرعة والنسخ إلى منحة خاصة بها.

## إعداد الجهاز

يكتشف `rdc machine setup <machine>` وحدات GPU في الجهاز. وعند وجود GPU من NVIDIA، يثبّت الإعداد أيضاً NVIDIA Container Toolkit وينشر أجهزته، ويجدّدها في كل إعداد لتتبع تغييرات برنامج التشغيل.

أسماء الأجهزة:

- NVIDIA: `nvidia.com/gpu=all` واسم لكل بطاقة.
- أي عقدة عرض، بلا برمجيات مورّد على المضيف: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` لكل بطاقة، أو `all`. يحتاج حساب AMD إلى مكتبات ROCm داخل صورة الحاوية.

## السرد والمنح والإبطال

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

يعرض `gpu list` كل GPU باسمه وإصدار برنامج التشغيل والذاكرة والمنصة (أصلية أو WSL)، وكل اسم جهاز يمكن منحه، والمستودعات التي تحمل كل واحد. أضف `-o json` للجرد الكامل. ويمكن تكرار `grant` و`revoke` بقيم `--device` مختلفة.

بعد المنحة، يعمل `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` في ذلك المستودع. وبدونها يُرفض وتسمّي الرسالة المنحة المفقودة. يبقى الجهاز المُبطَل مع الحاويات التي تحمله أصلاً إلى أن تُعاد.

## المنح الحصرية

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

تحجز المنحة الحصرية جهازاً لمستودع واحد: تُرفض عندما يحمل مستودع آخر الاسم، وتُرفض المنح اللاحقة لذلك الاسم ما دامت قائمة. إنها حجز وليست مجدول مهام، فتظل الحاويات داخل المستودع الممنوح تتشارك البطاقة.

## أدوات المضيف في Rediaccfile

أداة مضيف مثل `nvidia-smi` تُستدعى من `up()` أو `down()` تستخدم المنحة نفسها. وبدونها تفشل الأداة بسبب غياب الجهاز، ويسمّي السجل أمر المنحة. الأداة التي تحتاج أكثر من الجهاز تحتاج منحة مسار، راجع [الصلاحيات](/ar/docs/services-privileges).

## الصيغ التي تبقى مرفوضة

يُرفض كل من `docker run --gpus all` و`runtime: nvidia` و`gpus: all` و`deploy.resources.reservations.devices` وأجهزة `/dev/dri` أو `/dev/kfd` الخام وروابط التركيب تحت `/dev` وقواعد cgroup للأجهزة، سواء مُنحت أم لا. استخدم اسم CDI بدلاً منها (`--device nvidia.com/gpu=all`، أو `devices:` في compose، أو `rediacc.io/dri=renderD128`). يُقبل `group_add` مع `video` أو `render` لكنه لا يمنح شيئاً.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

على WSL2 يوفّر برنامج تشغيل Windows وحدة GPU. يبلّغ الجهاز عن منصته بأنها `wsl`، وينشر الإعداد أجهزة NVIDIA بصيغة WSL. يُلتقط تحديث برنامج التشغيل على Windows في المرة التالية التي يعمل فيها `rdc machine setup`. وتعمل المنحة والسرد والإبطال كما على جهاز أصلي.

## ذات صلة

- [الصلاحيات والقدرات](/ar/docs/services-privileges)
- [الخدمات](/ar/docs/services)
- [المستودعات](/ar/docs/repositories)
