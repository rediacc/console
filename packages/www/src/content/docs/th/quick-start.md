---
title: เริ่มต้นอย่างรวดเร็ว
description: ติดตั้ง rdc เพิ่มเซิร์ฟเวอร์ และรันบริการแบบคอนเทนเนอร์ในรีโพซิทอรีที่เข้ารหัส
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: th
sourceHash: "221846a8e7bff970"
---

# เริ่มต้นอย่างรวดเร็ว

Rediacc รันสภาพแวดล้อมคอนเทนเนอร์ที่เข้ารหัสและแยกจากกันบนเซิร์ฟเวอร์ของลูกค้าเอง รีโพซิทอรีคือไฟล์เข้ารหัสหนึ่งไฟล์บนดิสก์ เมื่อเมานต์แล้วจะเป็นโฟลเดอร์ที่มี Docker daemon และข้อมูลแอปของตัวเอง หน้านี้พาคุณเริ่มจากเครื่องทำงานที่ยังไม่ได้ติดตั้งอะไร ไปจนถึงบริการที่กำลังรันและฟอร์กของบริการนั้น

มีเครื่องมือสองอย่าง `rdc` คือ CLI บนเครื่องทำงาน ส่วนเอเจนต์ Rediacc รันบนเซิร์ฟเวอร์ และ `rdc machine setup` เป็นผู้ติดตั้งให้ จึงไม่ต้องติดตั้งสิ่งใดบนเซิร์ฟเวอร์ด้วยมือ

## ติดตั้ง CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` ตรวจสอบชุดเครื่องมือและคีย์ SSH เรื่องการติดตั้งบน Windows การใช้ตัวจัดการแพ็กเกจ และ Docker อยู่ใน[การติดตั้ง](/th/docs/installation) ส่วนข้อกำหนดของเซิร์ฟเวอร์อยู่ใน[ข้อกำหนดของระบบ](/th/docs/requirements)

## ให้คีย์ SSH แก่ rdc

เซิร์ฟเวอร์ต้องเชื่อถือคีย์สาธารณะของเครื่องทำงาน

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## เพิ่มและตั้งค่าเซิร์ฟเวอร์

หากมีบัญชี ให้รัน `rdc auth login` แล้วรัน [`rdc vault enable`](/th/docs/config-storage-sync) ก่อนเพิ่มเซิร์ฟเวอร์ จากนั้นพอร์ทัลบัญชีจะแสดงรายการเซิร์ฟเวอร์และแอปของคอมพิวเตอร์เครื่องนี้

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

การตั้งค่าจะสแกนคีย์โฮสต์ ติดตั้งเอเจนต์ Rediacc และสร้างดาต้าสโตร์ที่เข้ารหัส ตัวเลือกต่างๆ อยู่ใน[การตั้งค่าเครื่อง](/th/docs/setup)

## สร้างและเริ่มรีโพซิทอรี

1. สร้างรีโพซิทอรีขนาด 2 GB ระบบจะเมานต์รีโพซิทอรีและเริ่ม Docker daemon ของรีโพซิทอรีนั้นให้

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. ดูรายการเทมเพลตแล้วนำมาใช้หนึ่งรายการ รีโพซิทอรีต้องมี `docker-compose.yml` และ `Rediaccfile` ก่อนจึงจะเริ่มอะไรได้

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. เริ่มบริการ แล้วตรวจสถานะ

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` จะเมานต์รีโพซิทอรีให้เมื่อจำเป็น

## ทำงานภายในรีโพซิทอรี

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code และเทอร์มินัลจะเปิดภายในแซนด์บ็อกซ์ของรีโพซิทอรี ซึ่ง `docker ps` แสดงเฉพาะคอนเทนเนอร์ของรีโพซิทอรีนี้ คำสั่ง tunnel ส่งต่อพอร์ตของคอนเทนเนอร์มาที่ `localhost` การรับส่งไฟล์และตัวเลือกอื่นอยู่ใน[เครื่องมือ](/th/docs/tools)

## ฟอร์กรีโพซิทอรี

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

ฟอร์กคือสำเนาที่แยกเป็นอิสระ แต่ใช้ข้อมูลที่ไม่เปลี่ยนแปลงร่วมกับต้นฉบับ จึงพร้อมใช้ในไม่กี่วินาทีไม่ว่ารีโพซิทอรีจะใหญ่เท่าใด เหมาะสำหรับทดสอบการย้ายข้อมูลหรือการอัปเกรดอย่างปลอดภัย การลบฟอร์กไม่กระทบต้นฉบับ

## สำรองข้อมูลและย้าย

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

สแนปช็อตถูกส่งไปยัง chunk store จึงต้องมีเซิร์ฟเวอร์บัญชีและรีโพซิทอรีที่มีใบอนุญาตใช้งาน `repo push` คัดลอกรีโพซิทอรีไปยังอีกเครื่อง กำหนดเวลา การเก็บรักษา และการกู้คืนดูที่ [การสำรองและกู้คืนข้อมูล](/th/docs/backup-restore)

## ที่เกี่ยวข้อง

- [รีโพซิทอรี](/th/docs/repositories) สำหรับการปรับขนาด การฟอร์ก และการเลื่อนระดับ
- [บริการ](/th/docs/services) สำหรับ Rediaccfile
- [เครือข่าย](/th/docs/networking) สำหรับโดเมนและ TLS
- [สถาปัตยกรรม](/th/docs/architecture) สำหรับโมเดลการแยกส่วน
- [คู่มือการย้ายระบบ](/th/docs/migration) สำหรับนำโปรเจกต์ที่มีอยู่เข้ามา
- [กฎของ Rediacc](/th/docs/rules-of-rediacc) ก่อนติดตั้งใช้งานจริงครั้งแรก
- [การแก้ปัญหา](/th/docs/troubleshooting)
