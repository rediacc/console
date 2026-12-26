---
title: DNS والمنافذ
description: أنشئ سجلات DNS لجهاز، وحوّل منافذ TCP وUDP للبريد وقواعد البيانات وغيرها من الخدمات غير HTTP.
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: ar
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS والمنافذ

يُوجَّه ترافيك HTTP وHTTPS بحسب اسم المضيف، لذا يجب أن يشير DNS إلى الجهاز. وتستخدم البروتوكولات الأخرى نقاط دخول TCP أو UDP تُسجَّل لكل جهاز. تغطي هذه الصفحة الأمرين.

## سجلات DNS

مع ضبط `--cf-dns-token`، ينشئ `rdc machine infra push` سجلات الجهاز في Cloudflare، وينشئ `rdc repo up` النطاق العام لكل مستودع. تُحدَّث السجلات الموجودة عندما يتغير IP.

| السجل | ينشئه | يخدم |
|---|---|---|
| `server-1.example.com` و`*.server-1.example.com` | `rdc machine infra push` | مسارات النطاقات المخصصة |
| `*.marketing.server-1.example.com` | `rdc repo up` | المسارات التلقائية لمستودع واحد |

نطاق القاعدة العام `*.example.com`، المطلوب لتسميات مثل `rediacc.domain=erp`، يُنشأ يدوياً دائماً.

بدون Cloudflare، أنشئ السجلات نفسها يدوياً من نوع A (IPv4) وAAAA (IPv6). يحصل كل جهاز على سجلاته الخاصة التي تشير إلى عنوان IP الخاص به.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## تحويل منافذ TCP وUDP

1. سجّل المنافذ، ثم ادفع:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   يصبح كل منفذ نقطة دخول باسم `tcp-<port>` أو `udp-<port>`. ادفع مجدداً بعد كل تغيير في القائمة.

2. أضف تسميات `traefik.tcp.*` أو `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` يطابق أي اسم مضيف، للبروتوكولات التي لا ترسل SNI. ويمرّر `tls.passthrough=true` اتصال TLS الخام دون فك تشفيره.

كشف قاعدة بيانات إلى الإنترنت مخاطرة. فضّل إبقاءها داخلية والاتصال بها عبر التطبيق.

## المنافذ المهيّأة مسبقاً

توجد نقاط الدخول هذه دون `--tcp-ports`. تحتاج نقاط دخول IPv4 إلى `--public-ipv4` ونقاط دخول IPv6 إلى `--public-ipv6`.

| المنفذ | الاستخدام |
|---|---|
| 80 و443 | HTTP (يُحوَّل إلى HTTPS) وHTTPS |
| 3306 و5432 و6379 و27017 و11211 | MySQL/MariaDB وPostgreSQL وRedis وMongoDB وMemcached |
| 5672 و9092 | RabbitMQ وKafka |
| 53 (UDP) | DNS |
| 10000-10010 | نطاق ديناميكي للتخصيص التلقائي |

## ذات صلة

- [الشبكات](/ar/docs/networking)
- [تسميات التوجيه](/ar/docs/networking-labels)
- [شهادات TLS](/ar/docs/networking-tls)
