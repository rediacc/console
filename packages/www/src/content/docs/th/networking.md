---
title: "เครือข่าย"
description: "บริการในรีโพซิทอรีที่แยกจากกันเข้าถึงได้อย่างไร: การแยกเครือข่ายระดับ kernel, reverse proxy, เส้นทางอัตโนมัติ และตัวอย่างการติดตั้งใช้งาน"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: th
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# เครือข่าย

ทุกรีโพซิทอรีรันใน Docker daemon ของตัวเองที่แยกออกมา พร้อมช่วงที่อยู่ส่วนตัวของตัวเอง reverse proxy บนเครื่องค้นพบคอนเทนเนอร์ที่กำลังรันจากเลเบล และส่งทราฟฟิกจากอินเทอร์เน็ตไปให้ รวมถึง TLS และการส่งต่อ TCP/UDP หน้านี้อธิบายโมเดลและตัวอย่างการติดตั้งใช้งานตั้งแต่ต้นจนจบ รายละเอียดอยู่ในหน้าย่อย

วิธีที่บริการได้ที่อยู่และระบบ slot ของ `.rediacc.json` ดูที่[เครือข่ายของบริการ](/th/docs/services-networking)

## การแยกเครือข่าย

การแยกเกิดขึ้นโดยอัตโนมัติ และต้องใช้ Linux kernel 6.1 ขึ้นไป

- บริการ bind กับ `0.0.0.0` หรือ `127.0.0.1` ได้ตามปกติ แต่ละตัวก็ยังอยู่บนที่อยู่ที่กำหนดให้ตัวเอง
- รีโพซิทอรีหนึ่งเข้าถึงบริการของรีโพซิทอรีอื่นไม่ได้ ฟอร์กก็จัดการแบบเดียวกัน การเชื่อมต่อที่ฟอร์กทำไปยังที่อยู่ของรีโพซิทอรีต้นฉบับจะไปถึงบริการของฟอร์กเอง ฟอร์กจึงไม่แตะต้นฉบับเลย (ดู[ขีดจำกัดและโควตา](/th/docs/limits))

## การกำหนดเส้นทางทำงานอย่างไร

Traefik reverse proxy บนแต่ละเครื่องรับรู้คอนเทนเนอร์ที่กำลังรันจากทุกรีโพซิทอรีภายในไม่กี่วินาที อ่านเลเบล แล้วนำผลไปใช้ ได้แก่ การกำหนดเส้นทาง HTTP/HTTPS การถอดรหัส TLS (termination) และการส่งต่อ TCP/UDP

คอนเทนเนอร์ที่มีเลเบล `rediacc.service_port` และเริ่มด้วย `renet compose` จะกำหนดเส้นทางได้โดยไม่ต้องตั้งค่าพร็อกซีเอง การอัปเดตเอเจนต์ Rediacc บนเครื่องไม่ทำให้ทราฟฟิกสะดุด พร็อกซียังให้บริการตามการกำหนดค่าล่าสุดที่รู้ และคอนเทนเนอร์ของแอปพลิเคชันไม่ถูกแตะต้อง

เลเบลสองระดับควบคุมการกำหนดเส้นทาง

- **เลเบล `rediacc.*`** ถูกใส่ให้อัตโนมัติ บริการที่ตั้ง `rediacc.service_port` ด้วยจะได้เส้นทางอัตโนมัติ `{service}.{repo}.{machine}.{baseDomain}` ส่วนฟอร์กได้ `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` เมื่อมีโทเค็น Cloudflare ฟอร์กจะใช้ใบรับรอง wildcard ของต้นฉบับ หากไม่มี ที่อยู่แต่ละรายการจะได้[ใบรับรองของตัวเอง](/th/docs/networking-tls)
- **เลเบล `traefik.*`** เขียนไว้ในไฟล์ compose สำหรับโดเมนที่กำหนดเอง TLS และ entrypoint

ดูทั้งสองระดับที่[เลเบลกำหนดเส้นทาง](/th/docs/networking-labels)

## ติดตั้งใช้งานเว็บแอปพลิเคชัน

ตัวอย่างนี้ติดตั้งใช้งานแอปที่ `app.example.com` พร้อม TLS ฐานข้อมูลไม่มีเลเบล Traefik จึงอยู่ภายในเท่านั้น

1. กำหนดค่าเครื่องหนึ่งครั้ง ([การตั้งค่าเครื่อง](/th/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. ชี้ระเบียน A ของ `app.example.com` ไปที่ IP สาธารณะของเครื่อง ([DNS และพอร์ต](/th/docs/networking-dns-ports))
3. เพิ่มเลเบลให้บริการใน `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. เริ่มรีโพซิทอรีจาก Rediaccfile ที่ฟังก์ชัน `up()` รัน `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

ภายในไม่กี่วินาที ระบบจะค้นพบเส้นทางและขอใบรับรอง แล้ว `https://app.example.com` ก็ใช้งานได้

## การแก้ปัญหา

เอเจนต์ Rediacc บนเครื่องรายงานสถานะของพร็อกซี เส้นทาง และสุขภาพของเส้นทางเหล่านั้น จากเครื่องทำงาน:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| ปัญหา | สาเหตุ | วิธีแก้ |
|---|---|---|
| ไม่มีบริการในเส้นทาง | คอนเทนเนอร์หยุดอยู่หรือไม่มีเลเบล | ตรวจคอนเทนเนอร์บน daemon ของรีโพซิทอรี และตรวจเลเบลของคอนเทนเนอร์ |
| ไม่มีการออกใบรับรอง | DNS ไม่ได้ชี้มาที่เครื่อง หรือโทเค็น Cloudflare ไม่ถูกต้อง | ตรวจการแปลงชื่อ DNS และสิทธิ์ของโทเค็น |
| 502 Bad Gateway | แอปพลิเคชันไม่ได้รับฟังที่ `loadbalancer.server.port` | ตั้งพอร์ตให้ตรงกับแอปพลิเคชัน |
| เข้าถึงพอร์ต TCP ไม่ได้ | ไม่ได้ลงทะเบียนพอร์ต | รัน `rdc machine infra set <machine> --tcp-ports ...` แล้วรัน `rdc machine infra push` |
| เข้าถึง relay (STUN/TURN) ไม่ได้ | ที่อยู่ถูกแคชไว้ตอนเริ่มต้น | สร้างบริการใหม่หลังจาก DNS หรือ IP เปลี่ยน |

## ที่เกี่ยวข้อง

- [เลเบลกำหนดเส้นทาง](/th/docs/networking-labels)
- [ใบรับรอง TLS](/th/docs/networking-tls)
- [DNS และพอร์ต](/th/docs/networking-dns-ports)
- [บริการ](/th/docs/services)
- [การตั้งค่าเครื่อง](/th/docs/setup)
