---
title: تخزين المستودع وتحديد حجمه
description: غيّر حجم مستودع، وأعد المساحة المحرَّرة إلى المجمّع بالتقليم، ودع الجهاز يكبّر المستودعات ويقلّمها تلقائياً.
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: ar
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# تخزين المستودع وتحديد حجمه

حجم المستودع حد أقصى لا تخصيص: لا يستخدم المستودع من مساحة مخزن البيانات إلا ما يُكتب فعلاً من بيانات. تدير ثلاث أدوات ذلك: تغيير الحجم للحد الأقصى، والتقليم لإعادة الكتل المحرَّرة إلى المجمّع، وسياسة حجم تفعل الأمرين تلقائياً.

## تغيير الحجم

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

يعمل `repo expand` والمستودع مركَّب ولا يستطيع التصغير. ويحتاج `repo resize` إلى مستودع غير مركَّب أولاً (`rdc repo down my-app --unmount`).

## استرداد المساحة بالتقليم

حذف الملفات داخل مستودع يحرّر مساحة لذلك المستودع وحده. يعيد `repo trim` تلك الكتل إلى مجمّع مخزن البيانات المشترك، أثناء التشغيل ودون توقف.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- يُتخطى مستودع تحت نسخ احتياطي نشط ويُبلَّغ عنه، لأن النسخ الاحتياطي ما زال يشير إلى كتله.
- التقليم الثاني مباشرة بعد الأول يبلّغ بـ 0 بايت. وهذا متوقع.
- لا يزيل `--docker` الصور الموسومة أبداً. ويزيل `--docker-volumes` أيضاً الوحدات غير المستخدمة، وهذا يحذف بيانات، وهو متاح من CLI فقط. ويعمل `--docker` حتى أثناء نسخ احتياطي.

لتنظيف أعمق لتخزين Docker في مستودع، استخدم `rdc repo prune` (تشغيل تجريبي إلى أن يُمرَّر `--apply`).

## سياسة الحجم التلقائية

تفعّل السياسة التكبير التلقائي أثناء التشغيل والتقليم المجدول. يطبّق الجهاز السياسات كل بضع دقائق.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| الخيار | المعنى | الافتراضي |
|---|---|---|
| `--auto-grow` | يكبّر أثناء التشغيل عندما يتجاوز نظام الملفات العتبة | معطّل |
| `--max-quota` | سقف التكبير التلقائي. مطلوب مع `--auto-grow`: ضبطه موافقة على الحجز الزائد للمجمّع | لا شيء |
| `--grow-threshold` | نسبة امتلاء نظام الملفات التي تطلق التكبير | 85 |
| `--grow-step` | النمو في كل خطوة: مطلق (`10G`) أو نسبة (`20%`) | 20% |
| `--grow-when-free-bytes` | يكبّر أيضاً عندما تهبط المساحة الحرة دون هذا الحجم | معطّل |
| `--auto-trim` | يشغّل تقليماً مجدولاً | معطّل |
| `--trim-interval` | أدنى عدد ساعات بين تقليمين | 24 |

الضمانات:

- يرفض التكبير التلقائي عندما تهبط المساحة الحرة للمجمّع دون احتياطي.
- ينتظر التكبير التلقائي بين تكبيرين للمستودع نفسه ولا يتجاوز `--max-quota` أبداً.
- لا شيء يصغّر تلقائياً. يبقى خفض الحد الأقصى `repo resize` يدوياً والمستودع غير مُركَّب.
- يتقدم إعداد لكل مستودع على الافتراضي على مستوى الجهاز، ولا يغيّر تكرار `policy set` إلا الخيارات الممرَّرة.

يضبط الأمر نفسه [حدود الموارد](/ar/docs/repositories-limits).

## ذات صلة

- [المستودعات](/ar/docs/repositories)
- [التقليم](/ar/docs/pruning)
- [المراقبة](/ar/docs/monitoring)
