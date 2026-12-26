---
title: الصلاحيات والقدرات
description: ما الذي تستطيع دوال Rediaccfile فعله، وكيف يمنح المشغّل المزيد، وأي تسميات قدرات تستطيع الحاويات طلبها.
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: ar
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# الصلاحيات والقدرات

تعمل `up()` و`down()` بصفة المستخدم الشامل (`rediacc`)، لا الجذر، داخل صندوق رمل يحدّ أين تستطيعان القراءة والكتابة. تُبنى البيئة للدالة: المتغيرات المدرجة في [الخدمات](/ar/docs/services) وقيم `REDIACC_SECRET_*` للمستودع و`PATH` أدنى. و`sudo` غير متاح في كل الأحوال. الجهاز الذي تفتقد نواته صندوق الرمل يرفض `up()` و`down()` بدل تشغيلهما دون قيود.

## ما الذي يفشل وكيف يُصلح

عندما يحتاج سطر إلى أكثر من الافتراضي، يفشل بخطأ صندوق الرمل. يطبع السجل وCLI سطر Rediaccfile المطابق مع أمر المنحة.

| ما يفعله Rediaccfile | ما يراه | الحل |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | أسقط `sudo`. الخطوة إما لا تحتاج جذراً أو تحتاج منحة |
| `chown` أو `rm -rf` لمجلد تملكه حاوية | `Operation not permitted` | شغّل الخطوة في حاوية لمرة واحدة بصفة الجذر: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| يكتب `.env` أو ملفات أخرى في التركيب | يعمل، وتنتمي الملفات إلى المستخدم الشامل | لا شيء |
| يقرأ مسار نظام محمياً أو جهاز كتل | `Permission denied` | اطلب من مشغّل منحة مسار |
| يقرأ سر ملف مباشرة | `Permission denied` | استخدم `secrets:` في compose أو سر بوضع env |
| `nvidia-smi` بلا منحة جهاز | الجهاز مفقود | امنح الجهاز، راجع [وحدات GPU](/ar/docs/gpu) |
| `sysctl -w` | `Permission denied` | اضبطه مرة على الجهاز بصفة مسؤول |

## منح وصول أكثر

لا يمنح الوصول إلا المشغّل، من خارج المستودع:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- يضيف `--path` مساراً واحداً، للقراءة فقط ما لم يُعطَ `:rw`. يرفض الجهاز مساراً يصل إلى مستودع آخر أو مخزن البيانات أو إعدادات Rediacc نفسها.
- يشغّل `--root` الدوال بصفة الجذر دون إسقاط صلاحيات. ويرفض النسخ الاحتياطي البارد مستودعاً كهذا.
- لا يستطيع الوكيل منح `--root` ما لم يضبط المشغّل `REDIACC_ALLOW_GRAND_REPO` قبل بدء الوكيل.
- تبدأ النسخة المتفرعة بلا منحة.

## إعلان ما يحتاجه Rediaccfile

يذكر سطر تعليق متطلباً. هو طلب فقط ولا يمنح شيئاً:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

تقارن `up()` الإعلان بالمنح. وعندما تكون إحداها مفقودة، تُرفض `up()` قبل أن يعمل أي سطر وتطبع الرسالة أمر المنحة الدقيق. ولا تفحصه `down()` أبداً، فلا يستطيع تعليق معدَّل منع `repo down` من مشغّل. ويتخطى `machine converge` مستودعاً كهذا بالحالة `needs_lifecycle_grant`.

## تسميات القدرات

تبدأ الحاويات بمجموعة دنيا من قدرات Linux. وتطلب الخدمة المزيد بتسمية compose:

| التسمية | تمنح | تُستخدم لـ |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE` و`SYS_PTRACE` و`NET_ADMIN` | نقطة التفتيش والاستعادة بـ CRIU. `--checkpoint` غير مقبول في هذا الإصدار. راجع [قواعد الترحيل المباشر](/ar/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` و`/dev/net/tun` | عميل WireGuard داخل الحاوية |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

تستخدم كل خدمة شبكة المضيف، فاحصر نفق WireGuard في فضاء أسماء شبكة داخل الحاوية لتمنعه من تغيير توجيه المضيف. وخيارات مثل `privileged: true` و`pid: host` و`ipc: host` مرفوضة أياً كانت التسميات، وتجيب عليها خدمة Docker للمستودع بـ `403`.

## ذات صلة

- [الخدمات](/ar/docs/services)
- [وحدات GPU](/ar/docs/gpu)
- [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety)
