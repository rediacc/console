---
title: الخدمات
description: "انشر خدمات الحاويات وأدرها بـ Rediaccfile: البدء والإيقاف والعمليات المجمّعة وقواعد compose التي تتبعها كل خدمة."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: ar
sourceHash: "ee71dee22ddce784"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# الخدمات

الخدمات هي الحاويات التي يشغّلها المستودع. يحدد **Rediaccfile**، وهو سكربت Bash داخل المستودع، كيف تبدأ وتتوقف، ويشغّلها `renet compose`، وهو أمر وكيل Rediacc على الجهاز، على خدمة Docker الخاصة بالمستودع.

## Rediaccfile

يُسمّى Rediaccfile باسم `Rediaccfile` أو `rediaccfile` ويقع في جذر المستودع أو في مجلد فرعي من المستوى الأول. تُتخطى المجلدات المخفية. يُستورَد الملف بـ source، فتتشارك دوالّه صدفة واحدة وترى البيئة المصدَّرة.

| الدالة | تعمل عندما | عند الفشل |
|---|---|---|
| `up()` | يبدأ المستودع | الفشل في الجذر يوقف كل شيء. والفشل في مجلد فرعي يُسجَّل ويتابع الباقي |
| `down()` | يتوقف المستودع | بأفضل جهد: تُجرَّب كل ملفات Rediaccfile |
| `health()` | يعمل فحص صحة | الخروج `0` سليم و`1` تحذير و`2` خطأ و`75` ما زال يسخن |
| `repair()` | `rdc repo repair` | تصلح ما أبلغت عنه `health()` الخاصة بملفها |

كل دالة اختيارية. ملف أدنى:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

استخدم `renet compose --` بدل `docker compose`: فهو يطبّق شبكة المضيف ويعيّن عناوين IP ويضيف التسميات التي يحتاجها الوكيل، ويُرفض `docker compose` العادي. ولا تستخدم `sudo docker`: فـ`sudo` يُسقط `DOCKER_HOST`، ويمنعه Rediacc.

### الترتيب والتخطيط

تشغّل `up` الجذر أولاً، ثم المجلدات الفرعية من A إلى Z. وتشغّل `down` المجلدات الفرعية من Z إلى A، ثم الجذر. تحصل كل مجموعة خدمات مستقلة على مجلد فرعي بـ Rediaccfile وملف compose خاصين بها.

### البيئة

| المتغير | الوصف |
|---|---|
| `REDIACC_WORKING_DIR` | مسار تركيب المستودع |
| `REDIACC_REPOSITORY` | معرّف GUID للمستودع |
| `REDIACC_NETWORK_ID` | معرّف البيئة المعزولة للمستودع |
| `DOCKER_HOST` | خدمة Docker الخاصة بالمستودع |
| `{SERVICE}_IP` | عنوان كل خدمة، مثل `POSTGRES_IP` |

الصحة والإصلاح والمهل وسلوك الإيقاف في [دورة حياة Rediaccfile](/ar/docs/services-lifecycle).

## البدء والإيقاف

```bash
rdc repo up my-app
rdc repo down my-app
```

يركّب `repo up` المستودع عند الحاجة، ويبدأ خدمة Docker الخاصة به، ويولّد خريطة الخدمات من ملفات compose، وينفّذ `up()` في كل Rediaccfile. ثم يسرد المخرج مسارات الوكيل لكل خدمة، وتظهر النطاقات المخصصة كعنوان رئيسي.

| الخيار | ينطبق على | الوصف |
|---|---|---|
| `--no-start` | `up` | يركّب ويجهّز دون تنفيذ `up()` |
| `--no-wait` | `up` | يعود بعد أن تبدأ الحاويات. وتنتهي فحوص الصحة في الخلفية |
| `--unmount` | `down` | يوقف خدمة Docker ويلغي تركيب المستودع أيضاً |
| `--skip-router-restart` | كلاهما | لا يحدّث مسارات الوكيل العكسي |

بعد `up()`، تُفحص كل خدمة HTTP إلى أن تقبل الاتصالات، فلا يصطدم أول طلب بخطأ 502 من الوكيل. يتوقف الفحص بعد 15 ثانية، ويتخطاه `--no-wait`.

## العمليات المجمّعة

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

| الخيار | الوصف |
|---|---|
| `--include-forks` | يشمل المستودعات المتفرعة |
| `--dry-run` | يعرض ما سيحدث |
| `--parallel` | يشغّل العمليات بالتوازي |
| `--concurrency <n>` | الحد الأقصى للعمليات المتزامنة (الافتراضي 3) |

## الأسرار في compose

أبقِ بيانات الاعتماد الحقيقية خارج ملفات compose وملفات `.env` في المستودع، لأن النسخ المتفرعة ترثها. تُحقن [أسرار المستودع](/ar/docs/repositories-secrets) وقت النشر ولا تُنسخ إلى النسخ المتفرعة.

## ذات صلة

- [دورة حياة Rediaccfile](/ar/docs/services-lifecycle): الصحة والإصلاح والمهل
- [الصلاحيات والقدرات](/ar/docs/services-privileges)
- [شبكات الخدمات](/ar/docs/services-networking)
- [التشغيل التلقائي عند الإقلاع](/ar/docs/services-autostart)
- [الشبكات](/ar/docs/networking) و[واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent)
