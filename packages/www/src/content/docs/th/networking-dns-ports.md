---
title: "DNS และพอร์ต"
description: "สร้างระเบียน DNS ให้เครื่อง และส่งต่อพอร์ต TCP กับ UDP สำหรับอีเมล ฐานข้อมูล และบริการอื่นที่ไม่ใช่ HTTP"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: th
sourceHash: "0a67d9157e3a0917"
---

# DNS และพอร์ต

ทราฟฟิก HTTP และ HTTPS ถูกกำหนดเส้นทางตามชื่อโฮสต์ DNS จึงต้องชี้มาที่เครื่อง โปรโตคอลอื่นใช้ entrypoint แบบ TCP หรือ UDP ที่ลงทะเบียนรายเครื่อง หน้านี้อธิบายทั้งสองแบบ

## ระเบียน DNS

เมื่อตั้งค่า `--cf-dns-token` แล้ว `rdc machine infra push` จะสร้างระเบียนของเครื่องใน Cloudflare และ `rdc repo up` จะสร้าง wildcard รายรีโพซิทอรี ระเบียนที่มีอยู่จะถูกอัปเดตเมื่อ IP เปลี่ยน

| ระเบียน | สร้างโดย | ใช้กับ |
|---|---|---|
| `server-1.example.com` และ `*.server-1.example.com` | `rdc machine infra push` | เส้นทางโดเมนที่กำหนดเอง |
| `*.marketing.server-1.example.com` | `rdc repo up` | เส้นทางอัตโนมัติของรีโพซิทอรีเดียว |

wildcard ของโดเมนหลัก `*.example.com` ซึ่งเลเบลอย่าง `rediacc.domain=erp` ต้องใช้ ต้องสร้างด้วยมือเสมอ

หากไม่ใช้ Cloudflare ให้สร้างระเบียนเดียวกันด้วยมือเป็น A (IPv4) และ AAAA (IPv6) แต่ละเครื่องมีระเบียนของตัวเองที่ชี้ไปยัง IP ของตัวเอง

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## ส่งต่อพอร์ต TCP และ UDP

1. ลงทะเบียนพอร์ตแล้ว push

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   แต่ละพอร์ตจะเป็น entrypoint ชื่อ `tcp-<port>` หรือ `udp-<port>` ให้ push อีกครั้งหลังแก้ไขรายการทุกครั้ง

2. เพิ่มเลเบล `traefik.tcp.*` หรือ `traefik.udp.*`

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

``HostSNI(`*`)`` ตรงกับชื่อโฮสต์ใดก็ได้ ใช้กับโปรโตคอลที่ไม่ส่ง SNI `tls.passthrough=true` ส่งต่อการเชื่อมต่อ TLS ดิบโดยไม่ถอดรหัส

การเปิดฐานข้อมูลสู่อินเทอร์เน็ตมีความเสี่ยง ควรให้อยู่ภายในและเชื่อมต่อผ่านแอปพลิเคชัน

## พอร์ตที่ตั้งค่าไว้แล้ว

entrypoint เหล่านี้มีอยู่โดยไม่ต้องใช้ `--tcp-ports` entrypoint แบบ IPv4 ต้องมี `--public-ipv4` และแบบ IPv6 ต้องมี `--public-ipv6`

| พอร์ต | การใช้งาน |
|---|---|
| 80, 443 | HTTP (เปลี่ยนเส้นทางไป HTTPS) และ HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | ช่วงพอร์ตแบบไดนามิกสำหรับจัดสรรอัตโนมัติ |

## ที่เกี่ยวข้อง

- [เครือข่าย](/th/docs/networking)
- [เลเบลกำหนดเส้นทาง](/th/docs/networking-labels)
- [ใบรับรอง TLS](/th/docs/networking-tls)
