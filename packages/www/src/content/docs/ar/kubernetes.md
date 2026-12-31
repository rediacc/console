---
title: Kubernetes
description: "شغّل Kubernetes بنموذج المستودعات نفسه كما في Docker: المستودع فضاء أسماء، ويمكن تفرّع عنقود قيد التشغيل أو نقله مع بياناته."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: ar
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

تتبع عناقيد Kubernetes نموذج مستودعات Docker نفسه. العنقود مجموعة مسمّاة من الأجهزة، والمستودع فضاء أسماء داخله، وتنسخ النسخ المتفرعة البيانات فوراً. يمكن تفرّع عنقود قيد التشغيل، بما فيه بياناته، أو نقله إلى جهاز آخر على تخزين Ceph نفسه بتحويل قصير. تُعاد أحمال العمل عند الوجهة، فهذا تحويل مقيس وليس انعدام توقف. أما النقل إلى عنقود على تخزين Ceph آخر فتجريبي: الأمر يدعمه، لكنه لم يثبت من البداية إلى النهاية.

يشغّل العنقود [k3s](https://k3s.io/)، الذي يثبّته Rediacc ويديره.

## المفاهيم

| المفهوم | مستودع Docker | مستودع Kubernetes |
|---|---|---|
| بيئة التشغيل | خدمة Docker معزولة | فضاء أسماء في عنقود |
| متغير البيئة | `DOCKER_HOST` | `KUBECONFIG` |
| يُنشر بواسطة | `renet compose` في Rediaccfile | الملفات في `manifests/`، ويطبّقها `rdc repo up` |
| التفرّع | نسخة من المستودع | نسخة من فضاء الأسماء ووحداته |
| نسخ المكان بأكمله | لا ينطبق | `rdc cluster fork` و`rdc cluster migrate` |

تُسجَّل عقد العنقود أجهزةً عادية باسم `<cluster>-<pool>-<n>`. وتعمل عليها أوامر الحالة والطرفية دون تغيير. والنسخ الاحتياطية إلى مخزن تشمل مستودعات Docker فقط: أما المستودعات الموجودة في عنقود فغير مشمولة.

## إنشاء مستودع في عنقود

يحدد موطن المستودع بيئة تشغيله. لا يوجد خيار للنوع.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

تقبل معظم أوامر المستودعات مستودع Kubernetes وتحلّ موضعه بنفسها: `fork` و`push` و`pull` و`up` و`down` و`resize` و`sync` وغيرها. لاستخدام `kubectl` مباشرة:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## النشر على عنقود

يطبّق `rdc repo up` كل ملف في مجلد `manifests/` الخاص بالمستودع على فضاء أسمائه، ثم يشغّل `up()` من Rediaccfile. ولا تُقرأ المجلدات الفرعية. ولا يحتاج Rediaccfile إلى أي أمر للملفات التعريفية:

```bash
up() { :; }
down() { :; }
```

يُضبط `KUBECONFIG` في الدالتين، ولا يُضبط `DOCKER_HOST`. ويُرفض على العنقود أي Rediaccfile يحتوي على `renet compose`، فلا يمكن لملف Rediaccfile واحد أن يخدم جهازاً وعنقوداً معاً. ولا يحوّل Rediacc ملف compose إلى ملفات تعريفية.

## تفرّع مستودع

```bash
rdc repo fork orders --tag joseph
```

ينشئ هذا فضاء الأسماء `orders-joseph` في العنقود نفسه، وينسخ كل وحدة، وينشر أحمال العمل. مع رمز Cloudflare، يعمل عنوان النسخة المتفرعة فوراً تحت شهادة النطاق العام للأصل. تنسخ النسخ المتفرعة البيانات دائماً وتستغرق ثواني، أياً كان حجم البيانات. راجع [الشبكات](/ar/docs/networking) للعناوين.

## تفرّع عنقود كامل أو نقله

تعمل عمليات العنقود الكامل على المكان بأكمله بكل مستودعاته:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

النسخة متسقة مع الانهيار، كما في دورة تشغيل للطاقة. افتراضياً يُبقي تفرّع العنقود الكتابات في طبقة مؤقتة (`--writes local`). مرّر `--writes ceph` لاستنساخ دائم. يجب أن تكون وجهة التفرّع عنقوداً مختلفاً، لأن عنقودين لا يتشاركان مضيفاً واحداً.

## ذات صلة

- [عناقيد Kubernetes](/ar/docs/kubernetes-clusters): التصريح والتوفير وتغيير الحجم واللقطات
- [منصة Kubernetes](/ar/docs/kubernetes-platform): التخزين والتوزيعة والسجل والعناوين
- [الشبكات](/ar/docs/networking)
- [البنية](/ar/docs/architecture)
