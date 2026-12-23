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
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

تتبع عناقيد Kubernetes نموذج مستودعات Docker نفسه. العنقود مجموعة مسمّاة من الأجهزة، والمستودع فضاء أسماء داخله، وتنسخ النسخ المتفرعة البيانات فوراً. يمكن تفرّع عنقود قيد التشغيل، بما فيه بياناته، أو نقله إلى جهاز آخر على تخزين Ceph نفسه بتحويل قصير. تُعاد أحمال العمل عند الوجهة، فهذا تحويل مقيس وليس انعدام توقف. أما النقل إلى عنقود على تخزين Ceph آخر فتجريبي: الأمر يدعمه، لكنه لم يثبت من البداية إلى النهاية.

يشغّل العنقود [k3s](https://k3s.io/)، الذي يثبّته Rediacc ويديره.

## المفاهيم

| المفهوم | مستودع Docker | مستودع Kubernetes |
|---|---|---|
| بيئة التشغيل | خدمة Docker معزولة | فضاء أسماء في عنقود |
| متغير البيئة | `DOCKER_HOST` | `KUBECONFIG` |
| غلاف النشر | `renet compose` | `renet kube` |
| التفرّع | نسخة من المستودع | نسخة من فضاء الأسماء ووحداته |
| نسخ المكان بأكمله | لا ينطبق | `rdc cluster fork` و`rdc cluster migrate` |

تُسجَّل عقد العنقود أجهزةً عادية باسم `<cluster>-<pool>-<n>`. وتعمل عليها أوامر الحالة والطرفية والنسخ الاحتياطي دون تغيير.

## إنشاء مستودع في عنقود

يحدد موطن المستودع بيئة تشغيله. لا يوجد خيار للنوع.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

تقبل معظم أوامر المستودعات مستودع Kubernetes وتحلّ موضعه بنفسها: `fork` و`push` و`pull` و`up` و`down` و`resize` و`sync` وغيرها. لاستخدام `kubectl` مباشرة:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## دعم بيئتي التشغيل في Rediaccfile

يعتمد نقل مستودع بين Docker وKubernetes على اصطلاح لا على تحويل الملفات التعريفية. المستودع الذي يوفّر المسارين ضمن `up()` و`down()` ينتقل بحرية في الاتجاهين. يُضبط `KUBECONFIG` عند هدف عنقود، و`DOCKER_HOST` عند هدف جهاز.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

المستودع الذي تفتقد بيئة تشغيل الوجهة يُرفض بعد نقل البيانات، مع رسالة تسمّي المسار المفقود. ولا يتلف شيء.

## تفرّع مستودع

```bash
rdc repo fork shop --tag joseph
```

ينشئ هذا فضاء الأسماء `shop-joseph` في العنقود نفسه، وينسخ كل وحدة، وينشر أحمال العمل. يعمل عنوان النسخة المتفرعة فوراً تحت شهادة النطاق العام للأصل. تنسخ النسخ المتفرعة البيانات دائماً وتستغرق ثواني، أياً كان حجم البيانات. راجع [الشبكات](/ar/docs/networking) للعناوين.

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
