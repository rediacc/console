---
title: ورقة مرجعية لـ RDC CLI
description: مرجع سريع لأوامر rdc المستخدمة في كل نشر. أضف --help إلى أي أمر لمجموعة الخيارات الكاملة.
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: ar
sourceHash: "8ad1b19a5069fd5c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

# ورقة مرجعية لـ RDC CLI

الأوامر التي تظهر في كل نشر، مجمّعة بحسب المهمة. يُسمّى المستودع بمرجع: `name` أو `name:tag` لنسخة متفرعة، واختيارياً `name@machine`. أوامر النسخ الاحتياطي والترحيل في [الورقة المرجعية للنسخ الاحتياطي](/ar/docs/rdc-cheat-sheet-backup). شغّل أي أمر مع `--help` لعرض كل الخيارات.

## دورة حياة المستودع

| الأمر | الوصف |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | ينشئ مستودعاً |
| `rdc repo up <repo>` | يركّب مستودعاً وينشره |
| `rdc repo down <repo>` | يوقف مستودعاً؛ ويقفله أيضاً `--unmount` |
| `rdc repo list [-m <machine>]` | يسرد المستودعات |
| `rdc repo fork <repo> --tag <tag>` | نسخة متفرعة شبه فورية تتشارك البيانات غير المتغيرة؛ ويشغّلها `--up` |
| `rdc repo promote <repo>:<tag>` | يرقّي نسخة متفرعة تم التحقق منها إلى الإنتاج |
| `rdc repo resize <repo> --size <size>` | يغيّر حجم مستودع متوقف؛ ويكبّر `repo expand` مستودعاً قيد التشغيل |
| `rdc repo delete <repo>` | يحذف مستودعاً |

## أسرار كل مستودع

بيانات اعتماد وقت النشر للكتابة فقط. يعيد `get` تجزئة ولا يعيد القيمة أبداً. لا ترث النسخ المتفرعة أسراراً، فاضبطها على النسخة المتفرعة صراحةً. راجع [المستودعات](/ar/docs/repositories-secrets).

| الأمر | الوصف |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | ينشئ سراً، بقيمة تُقرأ من stdin؛ ويختار `--mode env\|file` طريقة التسليم |
| `rdc repo secret unset <repo> --key <KEY> --current -` | يزيل سراً، وتُقدَّم قيمته عبر stdin إثباتاً؛ وبعد ذلك عيّن القيمة الجديدة. ويتخطى `--rotate-secret` الفحص ويُدقَّق |
| `rdc repo secret list <repo>` | الأسماء وطرق التسليم |
| `rdc repo secret get <repo> --key <KEY>` | التجزئة والطريقة |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | يحذف سراً |

## الأجهزة

| الأمر | الوصف |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | يسجّل جهازاً |
| `rdc machine setup <machine>` | يوفّر جهازاً |
| `rdc machine status <machine>` | الحالة الكاملة؛ وللتضييق أضف `--system` أو `--containers` أو `--repositories` أو `--services` أو `--network` أو `--block-devices` |
| `rdc machine prune <machine>` | يزيل الموارد اليتيمة؛ ويعاين `--dry-run` |
| `rdc machine deprovision <machine>` | يدمّر جهازاً وُفّر في السحابة |

## الطرفية والحاويات والمزامنة

| الأمر | الوصف |
|---------|-------------|
| `rdc term connect <machine\|repo>` | صدفة على جهاز، أو داخل مستودع |
| `rdc term connect <repo> -c "<command>"` | يشغّل أمراً واحداً ثم يخرج |
| `rdc repo sync upload <repo> --local <paths...>` | يرفع ملفات أو مجلدات |
| `rdc repo sync download <repo> --local <dir>` | ينزّل مجلداً |
| `rdc repo logs <repo> -c <container> --follow` | يبثّ سجلات الحاوية |
| `rdc repo exec <repo> -c <container> -- <command>` | يشغّل أمراً في حاوية؛ و`-i` لصدفة |
| `rdc repo tunnel <repo> -c <container> --port <port>` | يحوّل منفذ حاوية |
| `rdc vscode connect <repo>` | جلسة SSH بعيدة؛ ويقدّم `--browser` المحرر في متصفح |

## الإعدادات

| الأمر | الوصف |
|---------|-------------|
| `rdc config init <name>` | ينشئ إعداداً مسمّى |
| `rdc config list` | يسرد الإعدادات؛ ويفحص `show` و`current` |
| `rdc --config <name> <command>` | يشغّل بإعداد مسمّى |
| `rdc doctor` | يفحص سلسلة الأدوات والإعداد |

## الملاحظات

| الأمر | الوصف |
|---------|-------------|
| `rdc feedback report --last` | يعاين تقريراً من أحدث أمر فاشل؛ ويرسله `--yes` |
| `rdc feedback list` | يتتبع التقارير |

## ذات صلة

- [الورقة المرجعية للنسخ الاحتياطي](/ar/docs/rdc-cheat-sheet-backup)
- [مرجع CLI](/ar/docs/cli-application)
- [الأدوات](/ar/docs/tools)
- [استكشاف الأخطاء](/ar/docs/troubleshooting)
