---
title: إعداد Hub
description: "اضبط بيئات Hub بالتسميات: المسارات وقوالب الحاويات وDocker لكل مستخدم والحدود والخطّافات ومهلة الخمول والوضع المؤقت."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ar
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# إعداد Hub

يُضبط كل سلوك Hub بتسميات على خدمة Hub. تنتمي الأسرار إلى `hub/.env`، ولا تُوضع في التسميات أبداً. وللتثبيت، راجع [Hub](/ar/docs/hub).

## المسارات

يربط `rediacc.hub.route.<prefix>=<port>` النطاق `<prefix>.<domain>` بمنفذ في حاوية المستخدم.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

يحتاج كل بادئة أيضاً إلى موجّه Traefik يشير إلى منفذ Hub.

## قالب الحاوية

| التسمية | المعنى | الافتراضي |
|---|---|---|
| `rediacc.hub.image` | صورة الحاوية | الخيار `--container-image` |
| `rediacc.hub.command` | أمر البدء، متوافق مع `bash -c` | لا شيء |
| `rediacc.hub.user` | مستخدم الحاوية، يُنصح بغير الجذر | `vscode` |
| `rediacc.hub.workspace` | نقطة تركيب مساحة العمل | `/workspace` |
| `rediacc.hub.shm_size` | الذاكرة المشتركة بالبايت | 1 GB |
| `rediacc.hub.docker` | `per-user` يمنح كل مستخدم خدمة Docker مخصصة | لا شيء |

يجوز أن يستخدم الأمر `__SERVICE_IP__` (أو `${SERVICE_IP}`) للعنوان الخاص بالحاوية. تتفادى الصيغة ذات `__` التوسعة المبكرة من compose.

## Docker لكل مستخدم

مع `rediacc.hub.docker=per-user`، يحصل كل مستخدم على `dockerd` مخصص، متاح باسم `/var/run/docker.sock` في حاويته. يشغّل المستخدمون `docker build` و`docker run` دون حاويات ممتازة أو Docker داخل Docker، ولا يرون حاويات الآخرين ولا صورهم. يبقى جذر البيانات بين الجلسات، فتظل الصور المخزّنة مؤقتاً موجودة بعد مهلة الخمول.

## الحدود

| التسمية | مثال | تنطبق على |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (نواتان) | الحاوية وخدمة المستخدم |
| `rediacc.hub.limits.memory` | `8G` | الحاوية وخدمة المستخدم |

## قوالب متعددة

يختار المستخدمون قالباً عند تسجيل الدخول عبر `https://code.example.com/_hub/login?template=python`. تغيير القالب في تسجيل دخول لاحق يعيد بناء الحاوية. تُعرَّف القوالب بـ `rediacc.hub.templates.<name>.<field>`، والحقول هي `image` و`command` و`user`. ويسمّي `rediacc.hub.template` القالب الافتراضي.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

تعرّف التسميتان المسطّحتان `rediacc.hub.image` و`rediacc.hub.command` القالب الافتراضي الضمني.

## خطّافات دورة الحياة

تعمل الخطّافات في الحاوية بصفة مستخدم الحاوية.

| التسمية | تعمل |
|---|---|
| `rediacc.hub.hook.on_create` | بعد إنشاء حاوية، وكذلك بعد مهلة الخمول |
| `rediacc.hub.hook.checkpoint.pre_dump` | لا يُستدعى في هذا الإصدار |
| `rediacc.hub.hook.checkpoint.post_restore` | لا يُستدعى في هذا الإصدار |

## مهلة الخمول

عندما تظل حاوية خاملة مدة أطول من `--idle-timeout`، يزيلها Hub ويوقف خدمة المستخدم. وتبقى مساحة العمل والمجلد الرئيسي، إلا في الوضع المؤقت. وتُنشئ الزيارة التالية حاوية جديدة. الملفات الموجودة في مساحة العمل وفي المجلد الرئيسي تظل موجودة. أما البرامج التي كانت تعمل وجلسات الطرفية وكل ما ثُبّت في مكان آخر داخل الحاوية فلا. ويُبقي `--idle-timeout=0` الحاويات تعمل إلى أجل غير مسمّى.

لا تأثير لـ `--checkpoint` ولا للتسمية `rediacc.hub.checkpoint` في هذا الإصدار.

## الوضع المؤقت

يمنح `rediacc.hub.mode=ephemeral` بيئة نظيفة مع كل حاوية جديدة، للعروض التوضيحية أو التدريب أو CI. مساحة العمل مدعومة بالذاكرة، ولا يوجد مجلد رئيسي دائم، وتزول كل الملفات مع الحاوية. والافتراضي `persistent` يحتفظ بمساحة العمل والمجلد الرئيسي.

## ذات صلة

- [Hub](/ar/docs/hub)
- [Hub OAuth](/ar/docs/hub-oauth)
- [عمليات Hub](/ar/docs/hub-operations)
