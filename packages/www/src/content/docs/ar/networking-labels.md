---
title: تسميات التوجيه
description: وجّه الترافيك إلى الحاويات بتسميات rediacc التلقائية والنطاقات المخصصة وتسميات Traefik والبرمجيات الوسيطة.
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: ar
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# تسميات التوجيه

تخبر تسميات Docker في `docker-compose.yml` الوكيل كيف يوجّه إلى حاوية. تُحقن تسميات `rediacc.*` تلقائياً، وتُضاف تسميات `traefik.*` يدوياً للنطاقات المخصصة وTLS والبرمجيات الوسيطة. ولنموذج التوجيه، راجع [الشبكات](/ar/docs/networking).

## التسميات التلقائية

يحقن `renet compose` هذه التسميات. ولا تُكتب يدوياً أبداً.

| التسمية | المعنى |
|---|---|
| `rediacc.service_name` | هوية الخدمة |
| `rediacc.service_ip` | عنوان الخدمة المخصص |
| `rediacc.network_id` | معرّف بيئة المستودع |
| `rediacc.repo_name` | اسم المستودع |
| `rediacc.tcp_ports` و`rediacc.udp_ports` | المنافذ التي تستمع عليها الخدمة |

الحاوية التي تحمل هذه التسميات فقط لا تحصل على أي مسار من الإنترنت. وينبغي أن تبقى الخدمات الداخلية مثل قواعد البيانات والذاكرات المؤقتة على هذه الحالة. ولمنح خدمة مساراً تلقائياً عبر HTTPS، أضف تسمية `rediacc.service_port` مع منفذ HTTP الخاص بها.

## نطاق مخصص بتسمية واحدة

يضبط `rediacc.domain` نطاقاً دون كتابة قواعد Traefik. القيمة بلا نقاط اسم قصير، ويُلحق به نطاق القاعدة للجهاز. أما القيمة التي فيها نقاط فتُستخدم كما هي.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

مع ضبط اسم جهاز، تحصل الخدمة على مسارين: `cloud.example.com` و`cloud.server-1.example.com`.

## تسميات Traefik

يخبر `traefik.enable=true` الوكيل العكسي باستخدام قواعد الحاوية نفسها بدل المسار التلقائي. الصيغة هي [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/) القياسية.

| التسمية | الغرض |
|---|---|
| `traefik.http.routers.<name>.rule` | قاعدة التوجيه، عادةً ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS عبر IPv4) و`websecure-v6` (HTTPS عبر IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` للشهادات التلقائية |
| `traefik.http.services.<name>.loadbalancer.server.port` | المنفذ الذي يستمع عليه التطبيق داخل الحاوية |

`<name>` معرّف اختياري، يتسق عبر تسميات المسار الواحد.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

تحتاج مسارات HTTPS العامة إلى ضبط بنية الجهاز التحتية أولاً. راجع [شهادات TLS](/ar/docs/networking-tls) و[DNS والمنافذ](/ar/docs/networking-dns-ports).

## البرمجيات الوسيطة

تغيّر البرمجيات الوسيطة الطلبات والاستجابات. عرّف واحدة بالتسميات وألحقها بالموجّه.

تفعيل HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

السماح برفع الملفات الكبيرة (هنا 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

تُسلسَل عدة برمجيات وسيطة بفواصل: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. ويسرد [مرجع البرمجيات الوسيطة في Traefik](https://doc.traefik.io/traefik/middlewares/overview/) الباقي.

## ذات صلة

- [الشبكات](/ar/docs/networking)
- [شهادات TLS](/ar/docs/networking-tls)
- [DNS والمنافذ](/ar/docs/networking-dns-ports)
