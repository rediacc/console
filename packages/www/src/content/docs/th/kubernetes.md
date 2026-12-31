---
title: "Kubernetes"
description: "รัน Kubernetes ด้วยรูปแบบรีโพซิทอรีเดียวกับ Docker: รีโพซิทอรีคือ namespace และฟอร์กหรือย้ายคลัสเตอร์ที่กำลังทำงานพร้อมข้อมูลได้"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: th
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

คลัสเตอร์ Kubernetes ใช้รูปแบบเดียวกับรีโพซิทอรี Docker คลัสเตอร์คือชุดเครื่องที่ตั้งชื่อไว้ รีโพซิทอรีคือ namespace ภายในคลัสเตอร์ และการฟอร์กคัดลอกข้อมูลได้ทันที คุณฟอร์กคลัสเตอร์ที่กำลังทำงานพร้อมข้อมูลได้ หรือย้ายคลัสเตอร์ไปยังอีกเครื่องบนพื้นที่จัดเก็บข้อมูล Ceph เดียวกันโดยสลับระบบช่วงสั้นๆ เวิร์กโหลดจะเริ่มใหม่ที่ปลายทาง จึงเป็นการสลับระบบที่วัดเวลาได้ ไม่ใช่การย้ายที่ระบบไม่หยุดเลย การย้ายไปยังคลัสเตอร์บนพื้นที่จัดเก็บข้อมูล Ceph อื่นยังเป็นขั้นทดลอง คำสั่งรองรับ แต่ยังไม่ได้ทดสอบครบตั้งแต่ต้นจนจบ

คลัสเตอร์รัน [k3s](https://k3s.io/) ซึ่ง Rediacc ติดตั้งและจัดการให้

## แนวคิด

| แนวคิด | รีโพซิทอรี Docker | รีโพซิทอรี Kubernetes |
|---|---|---|
| ที่ที่รันไทม์ทำงาน | Docker daemon แยกต่างหาก | namespace ในคลัสเตอร์ |
| ตัวแปรสภาพแวดล้อม | `DOCKER_HOST` | `KUBECONFIG` |
| ติดตั้งใช้งานโดย | `renet compose` ใน Rediaccfile | ไฟล์ใน `manifests/` ซึ่ง `rdc repo up` เป็นผู้นำไปใช้ |
| ฟอร์ก | สำเนาของรีโพซิทอรี | สำเนาของ namespace และโวลุ่ม |
| การคัดลอกทั้งคลัสเตอร์ | ไม่มี | `rdc cluster fork`, `rdc cluster migrate` |

โหนดของคลัสเตอร์ลงทะเบียนเป็นเครื่องธรรมดาชื่อ `<cluster>-<pool>-<n>` คำสั่งดูสถานะและเทอร์มินัลใช้กับโหนดได้เหมือนเดิม การสำรองข้อมูลไปยังที่เก็บครอบคลุมเฉพาะรีโพซิทอรี Docker เท่านั้น ไม่รวมรีโพซิทอรีในคลัสเตอร์

## สร้างรีโพซิทอรีในคลัสเตอร์

ตำแหน่งของรีโพซิทอรีเป็นตัวกำหนดรันไทม์ ไม่มีแฟล็กระบุชนิด

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

คำสั่งรีโพซิทอรีส่วนใหญ่รับรีโพซิทอรี Kubernetes และหาตำแหน่งให้เอง ได้แก่ `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` และคำสั่งอื่นๆ หากต้องการใช้ `kubectl` โดยตรง

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## ติดตั้งใช้งานบนคลัสเตอร์

`rdc repo up` นำทุกไฟล์ในโฟลเดอร์ `manifests/` ของรีโพซิทอรีไปใช้กับ namespace ของรีโพซิทอรี แล้วจึงรัน `up()` ของ Rediaccfile โดยไม่อ่านโฟลเดอร์ย่อย Rediaccfile ไม่ต้องมีคำสั่งใดสำหรับ manifest:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` ถูกตั้งค่าในทั้งสองฟังก์ชัน ส่วน `DOCKER_HOST` ไม่ถูกตั้งค่า Rediaccfile ที่มี `renet compose` จะถูกปฏิเสธบนคลัสเตอร์ Rediaccfile เดียวจึงใช้กับทั้งเครื่องและคลัสเตอร์ไม่ได้ Rediacc ไม่แปลงไฟล์ compose เป็น manifest

## ฟอร์กรีโพซิทอรี

```bash
rdc repo fork orders --tag joseph
```

คำสั่งนี้สร้าง namespace `orders-joseph` ในคลัสเตอร์เดียวกัน คัดลอกโวลุ่มทุกตัว และติดตั้งใช้งานเวิร์กโหลด เมื่อมีโทเค็น Cloudflare URL ของฟอร์กจะใช้งานได้ทันทีภายใต้ใบรับรองแบบ wildcard ของต้นฉบับ ฟอร์กคัดลอกข้อมูลเสมอและใช้เวลาเป็นวินาที ไม่ว่าข้อมูลจะใหญ่เท่าใด ดูเรื่อง URL ได้ที่ [เครือข่าย](/th/docs/networking)

## ฟอร์กหรือย้ายทั้งคลัสเตอร์

การทำงานระดับคลัสเตอร์มีผลกับทั้งคลัสเตอร์พร้อมรีโพซิทอรีทั้งหมด

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

สำเนาที่ได้สอดคล้องระดับ crash-consistent เหมือนสภาพหลังตัดไฟแล้วเปิดเครื่องใหม่ ตามค่าเริ่มต้น การฟอร์กคลัสเตอร์จะเก็บการเขียนไว้ใน overlay ชั่วคราว (`--writes local`) ใช้ `--writes ceph` หากต้องการโคลนที่คงอยู่ถาวร ปลายทางของการฟอร์กต้องเป็นคลัสเตอร์อื่น เพราะสองคลัสเตอร์ใช้โฮสต์เดียวกันไม่ได้

## ที่เกี่ยวข้อง

- [คลัสเตอร์ Kubernetes](/th/docs/kubernetes-clusters): ประกาศ จัดเตรียม ปรับขนาด และทำสแนปช็อต
- [แพลตฟอร์ม Kubernetes](/th/docs/kubernetes-platform): พื้นที่จัดเก็บข้อมูล ดิสทริบิวชัน รีจิสทรี และ URL
- [เครือข่าย](/th/docs/networking)
- [สถาปัตยกรรม](/th/docs/architecture)
