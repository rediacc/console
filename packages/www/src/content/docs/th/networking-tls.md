---
title: "ใบรับรอง TLS"
description: "ใบรับรอง Let's Encrypt อัตโนมัติ การครอบคลุมแบบ wildcard การส่งออกใบรับรองเข้าไปในรีโพซิทอรี และการซิงค์แคชฝั่งไคลเอนต์"
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: th
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# ใบรับรอง TLS

ใบรับรองออกให้โดยอัตโนมัติผ่าน Let's Encrypt เมื่อมีโทเค็น Cloudflare จะเป็นใบรับรองแบบ wildcard ซึ่งออกด้วย DNS-01 challenge หากไม่มี ที่อยู่แต่ละรายการจะได้ใบรับรองของตัวเอง ข้อมูลรับรองตั้งครั้งเดียวต่อคอนฟิกและใช้ร่วมกันทุกเครื่อง การต่ออายุเกิดขึ้นบนเครื่องประมาณ 30 วันก่อนหมดอายุ โดยไม่ต้องทำอะไร

## ตั้งค่าการออกใบรับรอง

1. สร้างโทเค็น API ของ Cloudflare ที่มีสิทธิ์ `Zone:Zone:Read` และ `Zone:DNS:Edit` บนโดเมนที่จะใช้ใบรับรอง
2. บันทึกโทเค็นและ push การกำหนดค่า:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

หากไม่มีโทเค็น HTTPS ก็ใช้งานได้กับทุกที่อยู่ที่ชี้มาที่เครื่อง ตราบใดที่ Let's Encrypt เข้าถึงพอร์ต 443 ของเครื่องได้ แต่จะออกใบรับรองแบบ wildcard ไม่ได้ ที่อยู่ใหม่แต่ละรายการจึงขอใบรับรองของตัวเอง และฟอร์กขอหนึ่งใบต่อบริการเว็บหนึ่งบริการ Let's Encrypt ออกให้ได้ [50 ใบต่อโดเมนต่อสัปดาห์](/th/docs/limits-networking#https-routes-and-certificates)

## แต่ละเส้นทางได้อะไร

เมื่อมีโทเค็น:

- **เส้นทางอัตโนมัติ** ใช้ wildcard หนึ่งใบต่อรีโพซิทอรี `*.marketing.server-1.example.com` ซึ่งขอเมื่อรัน `rdc repo up` ครั้งแรก
- **ฟอร์ก** ใช้ wildcard ของรีโพซิทอรีต้นฉบับซ้ำ และไม่ทำให้เกิดคำขอใหม่
- **เส้นทางโดเมนที่กำหนดเอง** (`rediacc.domain`) ใช้ wildcard ของโดเมนหลัก `*.example.com` ส่วนที่อยู่ที่สองภายใต้เครื่องใช้ `*.server-1.example.com`
- **เส้นทางที่มี `tls.certresolver=letsencrypt`** จะได้ชื่อ wildcard เพิ่มตาม hostname ของเส้นทาง hostname ที่อยู่นอกโดเมนหลักจะได้ใบรับรองสำหรับชื่อนั้นชื่อเดียว

## ใช้ใบรับรองภายในคอนเทนเนอร์

บริการที่อ่านไฟล์ใบรับรองเอง เช่น เมลเซิร์ฟเวอร์ เลือกใช้ได้ด้วยเลเบล `rediacc.cert_export=true` บนคอนเทนเนอร์ที่มีเส้นทาง จากนั้นเครื่องจะเขียนใบรับรองของโฮสต์ที่ระบุในกฎ Traefik ของรีโพซิทอรีนั้นลงในจุดเมานต์ของรีโพซิทอรี:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

ส่งออกเฉพาะโฮสต์ของรีโพซิทอรีนั้นเอง จึงไม่มีรีโพซิทอรีใดได้รับใบรับรองของรีโพซิทอรีอื่น ไฟล์จะรีเฟรชทุกๆ ไม่กี่นาทีและเมื่อเส้นทางเปลี่ยน ให้เมานต์ไดเรกทอรีแบบอ่านอย่างเดียวจากไฟล์ compose ไฟล์ compose ในไดเรกทอรีย่อย เช่น `mail/` เข้าถึงได้ผ่านไดเรกทอรีแม่:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

หาก `data/tls/<domain>/` ยังว่างอยู่ ให้ตรวจสามข้อ

1. คอนเทนเนอร์ที่มีเส้นทางมี `rediacc.cert_export=true`
2. โดเมนปรากฏในกฎ `Host` หรือ `HostSNI` ของ Traefik ข้อใดข้อหนึ่ง และมีใบรับรองที่ออกแล้ว
3. ติดตั้งตัวส่งออกไว้แล้ว `rdc machine infra push <machine>` จะติดตั้งให้พร้อมกับพร็อกซี หากไม่แน่ใจ ให้รันอีกครั้ง

## แคชใบรับรองฝั่งไคลเอนต์

CLI เก็บสำเนาแบบบีบอัดของใบรับรองที่ออกแล้วไว้ในคอนฟิก โดยจัดตามโดเมนหลัก ช่วยให้หลายเครื่องใช้ใบรับรองร่วมกันได้ และใช้ดูรายการใบรับรองแบบออฟไลน์ได้

| การดำเนินการ | คำสั่ง |
|---|---|
| ดึงจากเครื่อง | `rdc machine infra tls pull <machine>` |
| ส่งไปยังเครื่อง | `rdc machine infra tls push <machine>` |
| ดึงระหว่างตรวจสถานะ | `rdc machine status <machine> --sync-certs` |
| แสดงแคช | `rdc machine infra tls status` |
| ลบรายการที่ล้าสมัย | `rdc config prune --certs-only` |

`rdc repo up` ดึงโดยอัตโนมัติเมื่อสำเนาที่แคชไว้ของโดเมนหลักเก่ากว่า 6 ชั่วโมง `rdc machine infra push` ส่งแคชไปยังเครื่อง และใบรับรองที่หมดอายุช้ากว่าจะถูกใช้ การดึงทุกครั้งจะลบรายการเส้นทางอัตโนมัติที่ล้าสมัยและใบรับรองที่หมดอายุมาแล้วเกิน 7 วัน

## ที่เกี่ยวข้อง

- [เครือข่าย](/th/docs/networking)
- [เลเบลกำหนดเส้นทาง](/th/docs/networking-labels)
- [DNS และพอร์ต](/th/docs/networking-dns-ports)
- [การตั้งค่าเครื่อง](/th/docs/setup#infrastructure-configuration)
