---
title: "مرجع الخادم: الأوامر"
description: "أوامر rdc للمستودعات وcompose والخدمات الخلفية والوكيل والحالة ونقاط التفتيش والصيانة على الخادم، والأوامر القليلة التي تعمل على الخادم نفسه."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ar
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# مرجع الخادم: الأوامر

لكل مهمة على الخادم أمر `rdc` يعمل من محطة العمل، ويعالج بيانات الاعتماد ويحدد الجهاز. وتعمل أوامر قليلة على الخادم نفسه، داخل Rediaccfile أو في صدفة جذر تُفتح بالأمر `rdc term connect`. شغّل أي أمر مع `--help` لكل الخيارات. ولسير العمل، راجع [مرجع الخادم](/ar/docs/server-reference).

## المستودعات

| المهمة | الأمر |
|---|---|
| السرد | `rdc repo list -m server-1` |
| التفاصيل | `rdc repo status my-app` |
| الإنشاء | `rdc repo create my-app -m server-1 --size 2G` |
| البدء (تركيب ثم `up()`) | `rdc repo up my-app` |
| الإيقاف (`down()`) | `rdc repo down my-app` |
| التفرّع (جاهز في ثوانٍ، أياً كان الحجم) | `rdc repo fork my-app --tag {tag}` |
| التكبير أثناء التشغيل | `rdc repo expand my-app --size 4G` |
| الحذف مع كل البيانات | `rdc repo delete my-app` |

## Compose وDocker

داخل Rediaccfile، تبدأ `up()` و`down()` الخدمات وتوقفها بالأمر `renet compose`، وهو أمر من أوامر وكيل Rediacc على الخادم:

```bash
renet compose -- up -d
renet compose -- down
```

ومن محطة العمل، اقرأ السجلات وشغّل الأوامر في حاوية بالأداة `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

شغّل compose من المجلد الذي يحتوي على `docker-compose.yml`.

## الحالة

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## الخدمات الخلفية

لكل مستودع خدمة Docker خاصة به، تبدأ وتتوقف مع المستودع:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## الوكيل

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

على الخادم، تبلّغ `sudo renet proxy status` و`sudo renet proxy routes` و`sudo renet proxy health` عن الوكيل ومساراته وصحتها. تأتي المسارات من تسميات الحاويات. راجع [الشبكات](/ar/docs/networking).

## نقاط التفتيش

تحفظ نقطة التفتيش حالة الحاويات العاملة، فتستطيع نسخة متفرعة أو عملية استعادة استئنافها من حيث كانت. التقط واحدة أثناء التفرّع:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

تستأنف النسخة المتفرعة العمليات المحفوظة عند أول `rdc repo up` لها. لا تُستعاد صورة الذاكرة إلا إذا لم يعمل أي شيء على القرص منذ أخذها. وإلا يبدأ التطبيق من قرصه، ويُبلغ rdc بذلك. راجع [قواعد الترحيل المباشر](/ar/docs/rules-of-rediacc-criu).

## النسخ الاحتياطية

استخدم `rdc backup snapshot` و`rdc repo push` أو `rdc repo pull`. فهي تعالج بيانات الاعتماد وتحديد الجهاز. راجع [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore).

## الصيانة

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## صندوق رمل نظام الملفات

جلسات الصدفة المفتوحة في مستودع، بالأمر `rdc term connect my-app` أو `rdc vscode connect my-app`، محصورة في ملفات ذلك المستودع. يطبّق الخادم هذا الحصر، دون أي ضبط.

## Hub

يثبّت `renet hub` بيئات المستخدمين على الخادم ويديرها. راجع [Hub](/ar/docs/hub).

## ذات صلة

- [مرجع الخادم](/ar/docs/server-reference)
- [مرجع الخادم: التخزين](/ar/docs/server-reference-storage)
- [واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent)
