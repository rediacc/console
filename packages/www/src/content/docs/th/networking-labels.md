---
title: "เลเบลกำหนดเส้นทาง"
description: "ส่งทราฟฟิกไปยังคอนเทนเนอร์ด้วยเลเบล rediacc อัตโนมัติ โดเมนที่กำหนดเอง เลเบล Traefik และมิดเดิลแวร์"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: th
sourceHash: "9f0afa574613391c"
---

# เลเบลกำหนดเส้นทาง

เลเบล Docker ใน `docker-compose.yml` บอกพร็อกซีว่าจะส่งทราฟฟิกไปยังคอนเทนเนอร์อย่างไร เลเบล `rediacc.*` ถูกใส่ให้อัตโนมัติ ส่วนเลเบล `traefik.*` ต้องเพิ่มด้วยมือสำหรับโดเมนที่กำหนดเอง TLS และมิดเดิลแวร์ โมเดลการกำหนดเส้นทางดูที่ [เครือข่าย](/th/docs/networking)

## เลเบลอัตโนมัติ

`renet compose` ใส่เลเบลเหล่านี้ให้ ไม่ต้องเขียนด้วยมือ

| เลเบล | ความหมาย |
|---|---|
| `rediacc.service_name` | ตัวระบุบริการ |
| `rediacc.service_ip` | ที่อยู่ของบริการที่กำหนดให้ |
| `rediacc.network_id` | ตัวระบุสภาพแวดล้อมของรีโพซิทอรี |
| `rediacc.repo_name` | ชื่อรีโพซิทอรี |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | พอร์ตที่บริการรับฟังอยู่ |

คอนเทนเนอร์ที่มีเฉพาะเลเบลเหล่านี้จะไม่มีเส้นทางจากอินเทอร์เน็ต บริการภายในอย่างฐานข้อมูลและแคชควรอยู่ในสถานะนี้ หากต้องการให้บริการมีเส้นทาง HTTPS อัตโนมัติ ให้เพิ่มเลเบล `rediacc.service_port` พร้อมพอร์ต HTTP ของบริการ

## โดเมนที่กำหนดเองด้วยเลเบลเดียว

`rediacc.domain` กำหนดโดเมนโดยไม่ต้องเขียนกฎ Traefik ค่าที่ไม่มีจุดคือชื่อย่อ ซึ่งจะต่อท้ายด้วยโดเมนหลักของเครื่อง ค่าที่มีจุดจะใช้ตามที่เขียน

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

เมื่อกำหนดชื่อเครื่องแล้ว บริการจะได้สองเส้นทาง คือ `cloud.example.com` และ `cloud.server-1.example.com`

## เลเบล Traefik

`traefik.enable=true` บอกพร็อกซีให้ใช้กฎของคอนเทนเนอร์เองแทนเส้นทางอัตโนมัติ ไวยากรณ์เป็นแบบมาตรฐานของ [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/)

| เลเบล | วัตถุประสงค์ |
|---|---|
| `traefik.http.routers.<name>.rule` | กฎกำหนดเส้นทาง โดยทั่วไปคือ ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS ผ่าน IPv4) และ `websecure-v6` (HTTPS ผ่าน IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` สำหรับใบรับรองอัตโนมัติ |
| `traefik.http.services.<name>.loadbalancer.server.port` | พอร์ตที่แอปพลิเคชันรับฟังภายในคอนเทนเนอร์ |

`<name>` เป็นตัวระบุใดก็ได้ แต่ต้องตรงกันในทุกเลเบลของเส้นทางเดียว

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

เส้นทาง HTTPS สาธารณะต้องตั้งค่าโครงสร้างพื้นฐานของเครื่องก่อน ดู [ใบรับรอง TLS](/th/docs/networking-tls) และ [DNS และพอร์ต](/th/docs/networking-dns-ports)

## มิดเดิลแวร์

มิดเดิลแวร์เปลี่ยนแปลงคำขอและคำตอบ ประกาศด้วยเลเบลแล้วผูกกับ router

เปิด HSTS

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

อนุญาตการอัปโหลดขนาดใหญ่ (ในตัวอย่างคือ 512 MB)

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

ใช้มิดเดิลแวร์หลายตัวต่อกันโดยคั่นด้วยจุลภาค เช่น `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering` รายการที่เหลือดูที่ [เอกสารอ้างอิงมิดเดิลแวร์ของ Traefik](https://doc.traefik.io/traefik/middlewares/overview/)

## ที่เกี่ยวข้อง

- [เครือข่าย](/th/docs/networking)
- [ใบรับรอง TLS](/th/docs/networking-tls)
- [DNS และพอร์ต](/th/docs/networking-dns-ports)
