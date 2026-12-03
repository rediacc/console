---
title: "مرجع الخادم: الأوامر"
description: أوامر renet للمستودعات وcompose والخدمات الخلفية والوكيل والحالة ونقاط التفتيش والصيانة على الخادم.
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ar
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# مرجع الخادم: الأوامر

`renet` هو الملف التنفيذي على جانب الخادم ويحتاج إلى صلاحيات الجذر (`sudo`). لمعظم المهام مقابل في `rdc` يعالج بيانات الاعتماد وحل الأجهزة، وهو المفضّل من محطة العمل. شغّل `renet <command> --help` لكل الخيارات. وللتخطيط وسير العمل، راجع [مرجع الخادم](/ar/docs/server-reference).

## المستودعات

| المهمة | الأمر |
|---|---|
| السرد | `renet repository list` |
| التفاصيل | `renet repository status --name {uuid}` |
| الإنشاء | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| البدء (تركيب ثم `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| الإيقاف (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| التفرّع (فوري، نسخ عند الكتابة) | `renet repository fork --name {uuid} --tag {tag}` |
| التكبير أثناء التشغيل | `renet repository expand --name {uuid} --size 4G` |
| الحذف مع كل البيانات | `renet repository delete --name {uuid} --network-id {id}` |

## Compose وDocker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

شغّل compose من المجلد الذي يحتوي على `docker-compose.yml`.

## الحالة

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## الخدمات الخلفية

لكل مستودع خدمة Docker خاصة به:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## الوكيل

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

تأتي المسارات من تسميات الحاويات. راجع [الشبكات](/ar/docs/networking).

## نقاط التفتيش

تحفظ نقاط التفتيش حالة الحاويات العاملة (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## النسخ الاحتياطية

استخدم `rdc backup snapshot` و`rdc repo push` أو `rdc repo pull` بدلاً من أوامر `renet backup`، لأنها تعالج بيانات الاعتماد وحل الأجهزة. راجع [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore).

## الصيانة

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## صندوق رمل نظام الملفات

تعمل جلسات SSH إلى مستودع داخل صندوق رمل لنظام الملفات Landlock. يبلّغ `renet sandbox-exec --detect` عما إذا كانت النواة تدعمه.

## Hub

يثبّت `renet hub` بيئات المستخدمين ويديرها. راجع [Hub](/ar/docs/hub).

## ذات صلة

- [مرجع الخادم](/ar/docs/server-reference)
- [مرجع الخادم: التخزين](/ar/docs/server-reference-storage)
- [rdc مقابل renet](/ar/docs/rdc-vs-renet)
