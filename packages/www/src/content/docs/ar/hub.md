---
title: Hub
description: امنح كل مستخدم بيئة حاويات مصادَقاً عليها ومعزولة بخدمة Docker خاصة به، تبدأ عند الطلب وتُزال عند الخمول، بينما تبقى مساحة العمل.
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ar
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

يوفّر Hub بيئات حاويات لكل مستخدم خلف تسجيل دخول OAuth2. يفتح المستخدمون عنواناً واحداً، ويصادقون عبر أي مزوّد OAuth2، ويصلون إلى حاوية شخصية. تبدأ الحاويات عند الطلب، ويحصل كل مستخدم على خدمة Docker معزولة، وتُزال الحاوية الخاملة بينما تبقى مساحة عملها.

يُضبط Hub بالكامل عبر تسميات على خدمة واحدة في `docker-compose.yml` الخاص بالمستودع. ويعمل كخدمة على المضيف، تُثبَّت على الجهاز بالأمر `sudo renet hub install`، وهو أمر من أوامر وكيل Rediacc على الجهاز.

## كيف يعمل

1. يفتح المستخدم `code.example.com` أو أي بادئة أخرى مضبوطة.
2. بلا ملف تعريف ارتباط للجلسة، يحوّل Hub إلى مزوّد OAuth2.
3. بعد تسجيل الدخول، يجد Hub حاوية المستخدم. وإن لم توجد، ينشئ خدمة Docker مخصصة ويشغّل الحاوية.
4. تُمرَّر الطلبات عبر وكيل إلى تلك الحاوية.
5. بعد مهلة الخمول، تُزال الحاوية وتتوقف خدمة المستخدم لتحرير الذاكرة. وتبقى مساحة العمل والمجلد الرئيسي. وتُنشئ الزيارة التالية حاوية جديدة. الملفات الموجودة في مساحة العمل وفي المجلد الرئيسي تظل موجودة. أما البرامج التي كانت تعمل وجلسات الطرفية وكل ما ثُبّت في مكان آخر داخل الحاوية فلا.

## إعداد Hub

1. أضف خدمة Hub إلى `docker-compose.yml` الخاص بالمستودع. تشغّلها التسمية `rediacc.install_as=systemd` كخدمة على المضيف، وهو ما تتطلبه خدمات المستخدمين:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   يحتاج كل مسار إلى موجّه Traefik خاص به يشير إلى منفذ Hub، وهو 7112.

2. ضع إعدادات OAuth2 و`HUB_DOMAIN` في `hub/.env` (راجع [Hub OAuth](/ar/docs/hub-oauth)). واضبط فيه أيضاً `HUB_ALLOWED_GROUPS` على المجموعات التي يجوز لأعضائها تسجيل الدخول، مفصولة بفواصل: فبدونه يرفض Hub كل تسجيل دخول.
3. شغّل المستودع مرة واحدة بالأمر `rdc repo up`. ثم ثبّت خدمة المضيف على الجهاز بصفة الجذر. شغّل الأمر في مجلد ملف compose، لأنه يقرأ إعدادات المستودع من هناك:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   ينقل `sudo env` معه الإعدادات الموجودة فعلاً في الصدفة، لأن `sudo` وحده يسقطها. وعند غياب إعداد لا يستطيع Hub أن يبدأ بدونه، يذكره الأمر ولا يكتب شيئاً. وإلا فإنه يشغّل Hub أيضاً.

## الأوامر

| الأمر | الغرض |
|---|---|
| `sudo renet hub install <compose-file>` | ينشئ خدمة المضيف لخدمات `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | يزيل الخدمة. تُحفظ جذور بيانات المستخدمين. |
| `sudo renet hub gc <workspace-dir>` | يزيل جذور بيانات المستخدمين المهجورة (`--max-age`، `--dry-run`) |
| `sudo renet hub status` | حالة JSON لكل الحاويات |
| `sudo renet hub stop <username>` | يوقف حاوية مستخدم واحد |
| `sudo renet hub signout <username>` | يسجّل خروج مستخدم واحد فوراً. واستخدام `--all` بدلاً من اسم المستخدم يسجّل خروج جميع المستخدمين. |

## خيارات البدء

| الخيار | الافتراضي | المعنى |
|---|---|---|
| `--idle-timeout` | `30m` | يزيل الحاويات الخاملة أكثر من هذه المدة. وتبقى مساحة عملها ومجلدها الرئيسي. |
| `--max-containers` | `30` | الحد الأقصى للحاويات المتزامنة |
| `--checkpoint` | معطّل | لا تأثير له في هذا الإصدار: تُزال الحاوية الخاملة وتبقى مساحة عملها |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | الصورة المستخدمة عندما لا تحدد تسمية واحدة |
| `--port` | `7112` | منفذ استماع Hub |

## ذات صلة

- [إعداد Hub](/ar/docs/hub-configuration): القوالب والحدود والخطّافات والأوضاع
- [Hub OAuth](/ar/docs/hub-oauth): إعداد المزوّد
- [عمليات Hub](/ar/docs/hub-operations): لوحة المعلومات وسجل التدقيق والتنظيف
- [الشبكات](/ar/docs/networking)
- [بيئات التطوير](/ar/docs/development-environments)
