---
title: ورقة مرجعية للنسخ الاحتياطي
description: مرجع سريع لأوامر rdc للنسخ الاحتياطي والاستعادة والاحتفاظ والجدولة والترحيل.
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: ar
sourceHash: "22a622101e3c983b"
sourceCommit: "f54dc894fbcf5e4c3056cb49550bef1cf1d3ba51"
---

# ورقة مرجعية للنسخ الاحتياطي

أوامر اللقطات والاستعادة والاحتفاظ والجداول ونقل المستودعات بين الأجهزة. تذهب اللقطات إلى مخزن الأجزاء، الذي يحتاج إلى خادم حسابات ومستودع مرخّص. شغّل أي أمر مع `--help` لعرض كل الخيارات. الأوامر العامة في [الورقة المرجعية لـ RDC CLI](/ar/docs/rdc-cheat-sheet).

## اللقطات والاستعادة

| الأمر | الوصف |
|---------|-------------|
| `rdc backup snapshot <repo>` | يرفع لقطة: الجرد الكامل أولاً ثم البيانات المتغيرة |
| `rdc backup snapshot <repo> --dry-run` | يبلّغ بما سيُرفع |
| `rdc backup manifests <repo> -o json` | يسرد اللقطات المخزّنة مع مستودعها وجهازها |
| `rdc backup browse <repo>` | يسرد الملفات التي يحتويها المستودع |
| `rdc backup verify <repo>` | يتحقق من النسخة الاحتياطية مقابل مخزن الأجزاء |
| `rdc backup usage` | البايتات المخزّنة مقابل الحصة |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | يستعيد لقطة باسم جديد ويشغّلها |
| `rdc backup snapshots delete <repo> <snapshot-id>` | يحذف لقطة واحدة؛ ويحرّر جمع المهملات التالي بياناتها |

## الاحتفاظ

| الأمر | الوصف |
|---------|-------------|
| `rdc backup retention <repo>` | يعرض السياسة المفروضة لسلسلة مستودع |
| `rdc backup retention preview <repo>` | يعرض ما ستحذفه الكنسة التالية |
| `rdc backup retention set <repo> --keep-daily 7` | يحدد سياسة؛ ويقصرها `--stream <id>` على مسار واحد |
| `rdc backup retention clear <repo>` | يزيل السياسة، فتُحفظ كل اللقطات |

## الاستراتيجيات والجداول

تربط الاستراتيجية وجهة وجدولاً ووضعاً. وينشر `backup schedule` الاستراتيجيات المربوطة على جهاز كمؤقتات.

| الأمر | الوصف |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | ينشئ استراتيجية أو يحدّثها |
| `rdc backup strategy list` و`show <name>` و`remove <name>` | يفحص الاستراتيجيات أو يحذفها |
| `rdc backup schedule -m <machine>` | ينشر الاستراتيجيات؛ ويعاين `--dry-run` المؤقتات |
| `rdc backup run [<name>] -m <machine>` | يشغّل الاستراتيجيات الآن |
| `rdc backup status [<name>] -m <machine>` | حالة المؤقت وآخر النتائج والمستودعات التي توقف نسخها الاحتياطي |
| `rdc backup cancel [<name>] -m <machine>` | يلغي النسخ الاحتياطية الجارية |

## نقل المستودعات بين الأجهزة

| الأمر | الوصف |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | ينسخ إلى جهاز آخر كناتج نسخ احتياطي |
| `rdc repo pull <repo>@<machine> --from <machine>` | يسحب من جهاز آخر؛ ويشغّله `--up` |
| `rdc repo migrate <repo> --to <machine>` | ينقل مستودعاً ويحدّث DNS |
| `--checkpoint` | عند الدفع أو السحب أو الترحيل: يحتفظ بحالة ذاكرة العمليات |
| `--provision <provider>` | ينشئ الوجهة لدى مزوّد سحابة |
| `--bwlimit <limit>` | يحدّ عرض نطاق النقل، مثل `10M` |
| `--skip-dns` | عند الترحيل: يترك DNS دون تغيير |

النسخة المدفوعة ناتج نسخ احتياطي. شغّلها بالأمر `rdc backup restore`.

## ذات صلة

- [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore)
- [وجهات النسخ الاحتياطي](/ar/docs/backup-destinations)
- [الورقة المرجعية لـ RDC CLI](/ar/docs/rdc-cheat-sheet)
