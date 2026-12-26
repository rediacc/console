---
title: "ข้อมูลอ้างอิงเซิร์ฟเวอร์: คำสั่ง"
description: "คำสั่ง rdc สำหรับรีโพซิทอรี compose daemon พร็อกซี สถานะ เช็กพอยต์ และการบำรุงรักษาบนเซิร์ฟเวอร์ รวมถึงคำสั่งไม่กี่คำสั่งที่รันบนตัวเซิร์ฟเวอร์เอง"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: th
sourceHash: "7cddf6671a5237c9"
---

# ข้อมูลอ้างอิงเซิร์ฟเวอร์: คำสั่ง

งานบนเซิร์ฟเวอร์ทุกอย่างมีคำสั่ง `rdc` ที่รันจากเครื่องของคุณ จัดการข้อมูลรับรอง และหาเครื่องเป้าหมายให้เอง มีไม่กี่คำสั่งที่รันบนตัวเซิร์ฟเวอร์ ภายใน Rediaccfile หรือใน shell ของ root ที่เปิดด้วย `rdc term connect` รันคำสั่งใดก็ได้พร้อม `--help` เพื่อดูแฟล็กทั้งหมด ดูขั้นตอนการทำงานได้ที่ [ข้อมูลอ้างอิงเซิร์ฟเวอร์](/th/docs/server-reference)

## รีโพซิทอรี

| งาน | คำสั่ง |
|---|---|
| แสดงรายการ | `rdc repo list -m server-1` |
| รายละเอียด | `rdc repo status my-app` |
| สร้าง | `rdc repo create my-app -m server-1 --size 2G` |
| เริ่ม (เมานต์ แล้วรัน `up()`) | `rdc repo up my-app` |
| หยุด (`down()`) | `rdc repo down my-app` |
| ฟอร์ก (พร้อมในไม่กี่วินาที ไม่ว่าขนาดเท่าใด) | `rdc repo fork my-app --tag {tag}` |
| ขยายขณะทำงาน | `rdc repo expand my-app --size 4G` |
| ลบพร้อมข้อมูลทั้งหมด | `rdc repo delete my-app` |

## Compose และ Docker

ภายใน Rediaccfile `up()` และ `down()` เริ่มและหยุดบริการด้วย `renet compose` ซึ่งเป็นคำสั่งของเอเจนต์ Rediacc บนเซิร์ฟเวอร์:

```bash
renet compose -- up -d
renet compose -- down
```

จากเครื่องของคุณ อ่าน log และรันคำสั่งในคอนเทนเนอร์ได้ด้วย `rdc`

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

รัน compose จากไดเรกทอรีที่มี `docker-compose.yml`

## สถานะ

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon

รีโพซิทอรีแต่ละรายการมี Docker daemon ของตัวเอง ซึ่งเริ่มและหยุดพร้อมกับรีโพซิทอรี

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## พร็อกซี

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

บนเซิร์ฟเวอร์ `sudo renet proxy status`, `sudo renet proxy routes` และ `sudo renet proxy health` รายงานพร็อกซี เส้นทาง และสุขภาพของเส้นทาง เส้นทางมาจากเลเบลของคอนเทนเนอร์ ดู [เครือข่าย](/th/docs/networking)

## เช็กพอยต์

เช็กพอยต์บันทึกสถานะของคอนเทนเนอร์ที่กำลังทำงาน เพื่อให้ฟอร์กหรือการกู้คืนทำงานต่อจากจุดเดิมได้ สร้างเช็กพอยต์ขณะฟอร์กได้ดังนี้

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

ฟอร์กจะทำงานต่อจากโปรเซสที่บันทึกไว้เมื่อรัน `rdc repo up` ครั้งแรก อิมเมจหน่วยความจำจะถูกนำกลับมาใช้ก็ต่อเมื่อไม่มีสิ่งใดทำงานบนดิสก์เลยนับตั้งแต่บันทึกอิมเมจนั้น มิฉะนั้นแอปจะเริ่มจากดิสก์ของตัวเอง และ rdc จะแจ้งให้ทราบ ดู [กฎการย้ายระบบขณะทำงาน](/th/docs/rules-of-rediacc-criu)

## การสำรองข้อมูล

ใช้ `rdc backup snapshot` และ `rdc repo push` หรือ `rdc repo pull` คำสั่งเหล่านี้จัดการข้อมูลรับรองและหาเครื่องให้เอง ดู [การสำรองและกู้คืนข้อมูล](/th/docs/backup-restore)

## การบำรุงรักษา

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## แซนด์บ็อกซ์ของระบบไฟล์

เซสชัน shell ที่เปิดเข้าไปในรีโพซิทอรีด้วย `rdc term connect my-app` หรือ `rdc vscode connect my-app` จะถูกจำกัดให้อยู่ในไฟล์ของรีโพซิทอรีนั้น เซิร์ฟเวอร์บังคับการจำกัดนี้เอง ไม่ต้องตั้งค่าอะไร

## Hub

`renet hub` ติดตั้งและจัดการสภาพแวดล้อมรายผู้ใช้บนเซิร์ฟเวอร์ ดู [Hub](/th/docs/hub)

## ที่เกี่ยวข้อง

- [ข้อมูลอ้างอิงเซิร์ฟเวอร์](/th/docs/server-reference)
- [ข้อมูลอ้างอิงเซิร์ฟเวอร์: พื้นที่จัดเก็บข้อมูล](/th/docs/server-reference-storage)
- [CLI และเอเจนต์บนเซิร์ฟเวอร์](/th/docs/cli-and-server-agent)
