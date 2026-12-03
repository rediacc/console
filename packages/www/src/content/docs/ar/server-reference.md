---
title: مرجع الخادم
description: تخطيط المجلدات وخدمات systemd وسير العمل اليومي للعمل مباشرة على خادم Rediacc.
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ar
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# مرجع الخادم

تصف هذه الصفحة شكل خادم Rediacc عبر SSH: أين تعيش الملفات وأي الخدمات تعمل وكيف تُنجز المهام الشائعة. يُنجز معظم العمل من محطة عمل بـ `rdc`. والوصول المباشر إلى الخادم لتصحيح الأخطاء. للبنية، راجع [البنية](/ar/docs/architecture)، وللفرق بين الأداتين، [rdc مقابل renet](/ar/docs/rdc-vs-renet).

## تخطيط المجلدات

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` هو معرّف شبكة المستودع، يعرضه `renet list repositories`.

## خدمات systemd

لكل مستودع هذه الوحدات:

| الوحدة | الغرض |
|---|---|
| `rediacc-docker-{id}.service` و`.socket` | خدمة Docker المعزولة ومقبسها |
| `rediacc-loopback-{id}.service` | أسماء مستعارة لعناوين loopback |
| `rediacc-k3s-{id}.service` | عقدة عنقود (مضيفو العناقيد فقط) |

مشتركة بين كل المستودعات:

| الوحدة | الغرض |
|---|---|
| `rediacc-router.service` | اكتشاف المسارات |
| `rediacc-autostart.service` | يركّب المستودعات عند الإقلاع |
| `rediacc-autostart-reconcile.timer` | كل بضع دقائق، يعيد تشغيل مستودعات التشغيل التلقائي التي توقفت |

## المهام الشائعة

تحتاج كل أوامر `renet` إلى صلاحيات الجذر. ويحتاج `renet compose` و`renet docker` إلى `--` قبل الوسائط الممرَّرة.

### تشغيل أمر في حاوية

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### إعادة إنشاء الخدمات بعد تغيير في الإعدادات

شغّل من المجلد الذي يحتوي على `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

تُعاد إنشاء الحاويات المتغيرة.

### معرفة أي خدمة تشغّل حاوية

```bash
renet list containers
```

يمكن الوصول إلى مقبس Docker نفسه مباشرة بالأمر `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### إنشاء مستودع وتشغيله

1. أنشئه. المستودعات مشفّرة افتراضياً:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. أضف `docker-compose.yml` و`Rediaccfile` و`.rediacc.json` إلى التركيب.
3. شغّله:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## نصائح

- شغّل compose من المجلد الذي يحتوي `docker-compose.yml`.
- لا تغيّر تعيينات خانات `.rediacc.json` بعد النشر أبداً.
- استخدم مسارات المقابس `/run/rediacc/...`، لا مسارات `/var/run/` القديمة.
- شغّل `renet prune --dry-run` بين حين وآخر للعثور على الشبكات وعناوين IP اليتيمة.
- خذ لقطة نسخ احتياطي قبل التغييرات المحفوفة بالمخاطر (`rdc backup snapshot`).
- فقدان كلمة مرور مستودع يعني فقدان بياناته.

## ذات صلة

- [مرجع الخادم: الأوامر](/ar/docs/server-reference-commands)
- [مرجع الخادم: التخزين](/ar/docs/server-reference-storage)
- [الشبكات](/ar/docs/networking)
- [Hub](/ar/docs/hub)
