---
title: "การย้ายไฟล์ Compose"
description: "ปรับ docker-compose.yml ให้ใช้กับรีโพซิทอรีของ Rediacc: เครือข่ายของโฮสต์ ชื่อบริการ และการ bind อัตโนมัติ"
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: th
sourceHash: "c83e1490d45712ec"
---

# การย้ายไฟล์ Compose

ทุกรีโพซิทอรีรัน Docker daemon ของตัวเอง และบริการแต่ละตัวได้ที่อยู่ของตัวเอง ไฟล์ compose ที่เขียนสำหรับ Docker ทั่วไปต้องลบบางส่วนออกก่อนจึงจะรันได้ภายใต้ `renet compose` ซึ่งเป็นคำสั่งของเอเจนต์ Rediacc ที่ใช้เริ่มบริการ ไม่ต้องเพิ่มอะไร

`rdc repo import-check` แสดงรายการสิ่งที่ต้องเปลี่ยนในไฟล์ compose โดยตรวจเทียบกับกฎที่รีโพซิทอรีใช้ ดู[ตรวจแอปก่อน](/th/docs/migration#check-the-app-first)

## ก่อนและหลัง

ไฟล์แบบเดิม

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

ไฟล์ของรีโพซิทอรี

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## สิ่งที่เปลี่ยน

1. **ลบการแมป `ports:`** เครือข่ายของโฮสต์ไม่สนใจการแมปนี้ หากต้องการเปิดบริการผ่าน HTTP ให้เพิ่มเลเบล `rediacc.service_port` ส่วนการส่งต่อ TCP และ UDP ใช้ `rediacc.tcp_ports` และ `rediacc.udp_ports`
2. **ลบ `network_mode`** `renet compose` ตั้งเครือข่ายของโฮสต์ให้ทุกบริการ
3. **เก็บนโยบายการรีสตาร์ตไว้** ระบบจัดการให้อัตโนมัติ และ watchdog จะกู้คอนเทนเนอร์ที่หยุดไป
4. **เชื่อมต่อด้วยชื่อบริการ** ชื่อบริการแต่ละชื่อจะชี้ไปยังที่อยู่ที่ถูกต้องภายในรีโพซิทอรี เช่น `postgres` หรือ `redis` การใส่ IP ตรงๆ ในสตริงการเชื่อมต่อ โดยเฉพาะที่เก็บไว้ในฐานข้อมูลหรือไฟล์กำหนดค่า จะทำให้ฟอร์กไม่แยกจากต้นฉบับ ส่วนชื่อจะชี้ถูกต้องในทุกฟอร์ก
5. **ไม่ต้องแก้การ bind** บริการจะฟังที่ `0.0.0.0` หรือ `localhost` ก็ยังได้ที่อยู่ของตัวเอง จึงไม่เกิดพอร์ตชนกันระหว่างรีโพซิทอรี

ที่อยู่ของบริการใช้งานได้ผ่าน `{SERVICE}_IP` ด้วย คือชื่อบริการเป็นตัวพิมพ์ใหญ่และเปลี่ยนขีดกลางเป็นขีดล่าง เช่น บริการ `listmonk-app` จะเป็น `LISTMONK_APP_IP` การ bind กับที่อยู่นี้โดยตรงเป็นทางเลือก

## การตั้งค่าที่ถูกบล็อก

`privileged: true`, `pid: host`, `ipc: host` และการ bind mount จากโฮสต์ไปยังพาธของระบบจะถูกปฏิเสธ อย่าตั้งเลเบลที่ `renet compose` ใส่ให้ เช่น `rediacc.service_ip` เลเบลที่ต้องตั้งด้วยมือมีรายการอยู่ใน [เลเบลกำหนดเส้นทาง](/th/docs/networking-labels)

## ตรวจผลลัพธ์

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

หากบริการทำงานผิดปกติ ให้ตรวจว่าบริการเริ่มผ่าน `renet compose` ไม่ใช่ `docker compose`

## ที่เกี่ยวข้อง

- [คู่มือการย้ายระบบ](/th/docs/migration)
- [บริการ](/th/docs/services-networking) สำหรับการกำหนดที่อยู่
- [เครือข่าย](/th/docs/networking) สำหรับเส้นทางและโดเมน
- [กฎของ Rediacc](/th/docs/rules-of-rediacc)
