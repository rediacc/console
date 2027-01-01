---
title: "Delta push และ pull"
description: "ถ่ายโอนเฉพาะบล็อกที่เปลี่ยนของรีโพซิทอรีระหว่างเครื่อง โดยใช้ฐานที่แก้ไขไม่ได้ซึ่งมีอยู่ทั้งสองฝั่ง"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: th
sourceHash: "d8c930220364651e"
---

# Delta push และ pull

เมื่อสองเครื่องมีฐานที่แก้ไขไม่ได้ (immutable base) ชุดเดียวกัน `rdc repo push` และ `rdc repo pull` จะย้ายเฉพาะบล็อกที่เปลี่ยน แทนที่จะส่งอิมเมจเข้ารหัสทั้งก้อน รีโพซิทอรีขนาด 1 GB ที่มีบล็อกเปลี่ยนเพียงเล็กน้อยจะถ่ายโอนเพียงระดับเมกะไบต์

## Delta อัตโนมัติ

กรณีปกติไม่ต้องใช้แฟล็กใด หลังจาก push แบบเต็มแล้ว CLI จะเก็บอิมเมจที่ push ไว้เป็นฐานที่แก้ไขไม่ได้บนทั้งสองเครื่องและบันทึกไว้ การ push รีโพซิทอรีนั้นครั้งถัดไปจะส่งเฉพาะ delta

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

การ push ฟอร์กที่มีอยู่แล้วซ้ำแบบเต็มต้องใช้ `--force` เพราะจะแทนที่อิมเมจทั้งหมด

## กำหนดฐานเอง

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` ระบุคอมมิตที่แก้ไขไม่ได้ซึ่งมีอยู่บนทั้งสองเครื่อง ต้องเหมือนกันทั้งสองฝั่ง ซึ่งคอมมิตหรือฟอร์กแบบ `--immutable` รับประกันเรื่องนี้ได้
- `--strategy <auto|physical|shared>` ควบคุมวิธีตรวจหาบล็อกที่เปลี่ยน `auto` เหมาะกับแทบทุกกรณี
- `pull --force` เขียนทับรีโพซิทอรีที่มีอยู่ในเครื่อง

## ข้อจำกัด

- การถ่ายโอนแบบ delta ใช้ได้ระหว่างเครื่องเท่านั้น การ push ไปยังพื้นที่จัดเก็บข้อมูลแบบ object บนคลาวด์จะส่งอิมเมจเต็มเสมอ
- ฐานต้องมีอยู่และเหมือนกันทุกไบต์บนทั้งสองเครื่อง

ดูตัวอย่างการทำงานจริงได้ใน [บทช่วยสอนการรับส่งแบบเฉพาะส่วนต่าง](/th/docs/tutorial-delta-transfer)

## ที่เกี่ยวข้อง

- [การแตกบรานช์แบบ Git](/th/docs/repo-branching)
- [ย้ายรีโพซิทอรี](/th/docs/repositories-migrate)
