---
title: "การแก้ปัญหา: Docker"
description: "แก้คอนเทนเนอร์ที่อยู่ผิด Docker daemon คอนเทนเนอร์ที่ไม่มีเครือข่าย และ daemon ของรีโพซิทอรีที่ล้มเหลวหลังอัปเกรดเอเจนต์ Rediacc"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: th
sourceHash: "baaa161ad9ff5978"
---

# การแก้ปัญหา: Docker

รีโพซิทอรีแต่ละรายการรัน Docker daemon ของตัวเอง แยกจากโฮสต์และจากรีโพซิทอรีอื่น ปัญหาที่คาดไม่ถึงเกี่ยวกับ Docker ส่วนใหญ่เกิดจากการสั่งผิด daemon หรือจากการแยกนี้

## คำสั่ง Docker ใช้ daemon ผิด

รีโพซิทอรีแต่ละรายการมี Docker daemon ของตัวเอง ให้รันคำสั่ง Docker ผ่านเชลล์ของรีโพซิทอรี ซึ่งเลือก daemon ที่ถูกต้องให้

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

คอนเทนเนอร์ที่ปรากฏบน Docker ของโฮสต์มักเกิดจาก `sudo docker` ใน Rediaccfile `sudo` ทิ้งสภาพแวดล้อมที่ใช้เลือก daemon ของรีโพซิทอรี และ Rediacc บล็อกคำสั่งนี้ ให้ลบ `sudo` ออก เพราะฟังก์ชันใน Rediaccfile รันด้วยสิทธิ์ที่ต้องใช้อยู่แล้ว

## ไม่มีเครือข่ายภายใน `docker run`

คอนเทนเนอร์ที่เริ่มด้วย `docker run` ธรรมดาภายในเชลล์ของรีโพซิทอรีไม่มีเครือข่ายที่ส่งข้อมูลออกได้ `apt update`, `pip install` และ `curl` จึงล้มเหลวที่ DNS ระบบตั้งใจให้เป็นเช่นนี้ เพราะรีโพซิทอรีถูกแยกจากกัน และบริการที่เริ่มด้วย `renet compose` จะได้ที่อยู่ของตัวเอง สำหรับคอนเทนเนอร์ที่รันครั้งเดียว ให้เพิ่ม `--network host`

```bash
docker run --rm --network host -it ubuntu bash
```

สำหรับบริการในระบบจริง ให้ใช้ Rediaccfile ([บริการ](/th/docs/services))

## daemon ล้มเหลวหลังอัปเกรดเอเจนต์ Rediacc

การกำหนดค่า Docker ของรีโพซิทอรีถูกสร้างใหม่ทุกครั้งที่เริ่ม จึงไม่ต้องย้ายค่าใดๆ ให้รีสตาร์ต daemon ของรีโพซิทอรีมาใช้เวอร์ชันที่ติดตั้ง ทีละรีโพซิทอรี คำสั่งนี้จะรีสตาร์ตคอนเทนเนอร์ของแต่ละรีโพซิทอรี

```bash
rdc machine restart-services server-1 --include-docker
```

หากยังมีรีโพซิทอรีหนึ่งล้มเหลว ให้หยุดแล้วเริ่มใหม่ จากนั้นอ่านผลการตรวจของเครื่อง

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## ที่เกี่ยวข้อง

- [การแก้ปัญหา](/th/docs/troubleshooting)
- [บริการ](/th/docs/services)
