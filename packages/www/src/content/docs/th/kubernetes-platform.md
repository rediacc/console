---
title: "แพลตฟอร์ม Kubernetes"
description: "พื้นที่จัดเก็บข้อมูล ดิสทริบิวชันที่รองรับ รีจิสทรีอิมเมจ URL ของบริการ และซอฟต์แวร์ของบุคคลที่สามที่มาพร้อมกับคลัสเตอร์ Rediacc"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: th
sourceHash: "f8ee1ecee4d4011b"
---

# แพลตฟอร์ม Kubernetes

หน้านี้อธิบายสิ่งที่คลัสเตอร์ Rediacc จัดเตรียมไว้ใต้เวิร์กโหลด ได้แก่พื้นที่จัดเก็บข้อมูล ดิสทริบิวชันของ Kubernetes การดึงอิมเมจ และ URL ของบริการ สำหรับคำสั่ง ดู [Kubernetes](/th/docs/kubernetes) และ[คลัสเตอร์ Kubernetes](/th/docs/kubernetes-clusters)

## พื้นที่จัดเก็บข้อมูล

persistent volume ของแต่ละรีโพซิทอรีฟอร์กได้อย่างเป็นอิสระจากกัน และฟอร์กใช้ข้อมูลที่ไม่เปลี่ยนร่วมกับต้นฉบับ จึงพร้อมใช้ภายในไม่กี่วินาที มีแบ็กเอนด์สองแบบ

- **Ceph** โวลุ่มเป็น block image ของ Ceph Rediacc จัดเตรียม Ceph pool ภายนอก Kubernetes และแต่ละคลัสเตอร์กับแต่ละฟอร์กได้ namespace ของตัวเองเพื่อแยกจากกัน Ceph ยังรองรับรีโพซิทอรี Docker ธรรมดาด้วย
- **ภายในเครื่อง** หากไม่มี Ceph แต่ละโวลุ่มจะอยู่ในดาต้าสโตร์ของเครื่อง

ดูคำสั่งของดาต้าสโตร์ได้ที่[ข้อมูลอ้างอิงเซิร์ฟเวอร์](/th/docs/server-reference-storage)

## ดิสทริบิวชัน

| ดิสทริบิวชัน | สถานะ |
|---|---|
| k3s | ค่าเริ่มต้น ฝังมาและติดตั้งโดย Rediacc โดย Traefik และ load balancer ที่มาพร้อมกันถูกปิดไว้เพื่อใช้พร็อกซีของ Rediacc แทน |
| ภายนอก | ใช้ kubeconfig ของคุณเอง การตรวจสุขภาพและการเข้าถึง kubeconfig ใช้งานได้ ส่วนคำสั่งจัดการวงจรชีวิตจะรายงานว่าใช้ไม่ได้ |

การฟอร์กและการย้ายคลัสเตอร์จะปฏิเสธการทำงานบนดิสทริบิวชันที่ฝังสถานะของตัวเองไม่ได้ พร้อมแจ้งข้อผิดพลาดที่ชัดเจน

## รีจิสทรีอิมเมจ

แคชแบบ pull-through ที่เลือกใช้ได้บนโหนดควบคุมช่วยเลี่ยงขีดจำกัดอัตราของต้นทางและการดึงที่ถูกปฏิเสธ แคชนี้เก็บ docker.io, ghcr.io และ quay.io ส่วน mirror แบบ peer-to-peer ช่วยให้โหนดแบ่งปันอิมเมจที่ดึงมาแล้วกันได้ เปิดใช้ด้วย `rdc cluster create --embedded-registry` รีจิสทรีเป็นเพียงแคชเท่านั้น การฟอร์กและการย้ายจะนำอิมเมจที่คลัสเตอร์มีอยู่แล้วไปด้วย

## URL ของบริการ

URL ของรีโพซิทอรี Kubernetes ใส่ namespace ไว้ในส่วนแรกทางซ้ายของชื่อโดเมน และใส่คลัสเตอร์ไว้ในส่วนที่สอง

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

namespace และฟอร์กสืบทอดใบรับรอง wildcard และระเบียน DNS ของต้นฉบับ URL ของฟอร์กจึงใช้งานได้ทันที เราเตอร์ค้นหาบริการที่มี annotation ค่า `rediacc.*` ซึ่งเทียบได้กับเลเบลของ Docker ดู[เครือข่าย](/th/docs/networking)

## ซอฟต์แวร์ของบุคคลที่สาม

Rediacc มาพร้อมไบนารีของบุคคลที่สามหลายรายการ รวมถึง k3s คุณแสดงเวอร์ชัน ใบอนุญาต และ URL ซอร์สโค้ดของซอฟต์แวร์เหล่านั้นได้

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## ที่เกี่ยวข้อง

- [Kubernetes](/th/docs/kubernetes)
- [คลัสเตอร์ Kubernetes](/th/docs/kubernetes-clusters)
- [สถาปัตยกรรม](/th/docs/architecture)
