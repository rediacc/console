---
title: "รีโพซิทอรี"
description: "สร้าง เมานต์ แสดงรายการ ฟอร์ก และลบรีโพซิทอรีที่เข้ารหัสบนเครื่องระยะไกล"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: th
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# รีโพซิทอรี

รีโพซิทอรีคือหน่วยที่เข้ารหัสและแยกอิสระบนเครื่องระยะไกล มีคีย์ของตัวเองซึ่งเก็บอยู่ในคอนฟิกของลูกค้า เมื่อเมานต์แล้วจะให้ระบบไฟล์แยกสำหรับข้อมูลแอปพลิเคชัน Docker daemon เฉพาะที่แยกจากของโฮสต์ และช่วงเครือข่ายส่วนตัวที่มีที่อยู่ของแต่ละบริการ

## สร้างรีโพซิทอรี

```bash
rdc repo create my-app -m server-1 --size 10G
```

ต้องระบุ `-m, --machine` และ `--size` (เช่น `5G` หรือ `50G`) คำสั่งจะสร้างค่าของรีโพซิทอรี รวมถึง

- **GUID ของรีโพซิทอรี**: ใช้ระบุรีโพซิทอรีบนเครื่อง
- **คีย์ดิสก์**: วลีรหัสผ่านที่เปิดดิสก์ของรีโพซิทอรีและข้อมูลสำรองของมัน เก็บอยู่ในคอนฟิกของลูกค้า ในฟิลด์ `credential` และไม่ได้เก็บไว้บนเครื่องปลายทาง

> **เก็บคีย์ดิสก์ไว้ให้ปลอดภัย** ถ้าคีย์ดิสก์หาย จะกู้คืนข้อมูลไม่ได้

## เมานต์และเลิกเมานต์

การเมานต์เป็นส่วนหนึ่งของการติดตั้งใช้งาน `rdc repo up` จะถอดรหัสและเมานต์รีโพซิทอรี แล้วรัน Rediaccfile ของรีโพซิทอรีนั้น ไม่มีคำสั่งเมานต์แยกต่างหาก

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

เวอร์ชันนี้ไม่รับ `--checkpoint` แอปจะเริ่มจากดิสก์ของตัวเอง การเริ่มและหยุดบริการดูที่[บริการ](/th/docs/services)

## ตรวจสถานะและแสดงรายการ

```bash
rdc repo status my-app
rdc repo list -m server-1
```

รายการมีคอลัมน์ `Type`

| ประเภท | ความหมาย |
|---|---|
| `grand` | รีโพซิทอรีระดับบนสุด |
| `fork` | ฟอร์กของรีโพซิทอรีอื่น |
| `unknown` | CLI จำแนกรีโพซิทอรีไม่ได้ มักเป็นสิ่งที่เหลือจากการดำเนินการที่ถูกขัดจังหวะ |

ล้างรายการ unknown ด้วย [`rdc machine prune --prune-unknown`](/th/docs/pruning#delete-unknown-images-with---prune-unknown)

## ฟอร์ก

ฟอร์กคือรีโพซิทอรีใหม่ที่เป็นอิสระ มี GUID และช่วงเครือข่ายของตัวเอง ใช้ข้อมูลที่ไม่เปลี่ยนร่วมกับต้นฉบับ จึงพร้อมใช้ในไม่กี่วินาทีไม่ว่าจะมีขนาดเท่าใด และใช้ดิสก์เพิ่มเฉพาะเมื่อมีการเปลี่ยนแปลง

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- ฟอร์กเริ่มต้นด้วยคีย์ดิสก์และข้อมูลของต้นฉบับ รวมถึงข้อมูลรับรองที่เก็บอยู่ในไฟล์ ดู[สิ่งที่ Rediacc ไม่ได้แยกออก](/th/docs/ai-agents-safety#what-rediacc-does-not-isolate)
- ข้อมูลลับ สิทธิ์ใช้ GPU และสิทธิ์พิเศษที่ให้ไว้จะไม่ถูกคัดลอก ฟอร์กเริ่มต้นโดยไม่มีสิ่งเหล่านี้ ดู[ข้อมูลลับของรีโพซิทอรี](/th/docs/repositories-secrets)
- เมื่อใช้ `--no-wait` คำสั่งจะจบทันทีที่คอนเทนเนอร์เริ่มแล้ว ติดตามความคืบหน้าด้วย `rdc machine status <machine> --containers`

ถ้าต้องการตรึง ตั้งชื่อ และรวมฟอร์กเหมือนคอมมิตของ git ดู[การแตกบรานช์แบบ Git](/th/docs/repo-branching)

## แก้ความเป็นเจ้าของไฟล์

ไฟล์ที่อัปโหลดจากเครื่องทำงานจะยังเป็นของผู้ใช้ในเครื่องเดิม ให้โอนไปเป็นของผู้ใช้กลาง `rediacc`

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` กำหนดเจ้าของเป็นคนอื่น `--root-owned` โอนไฟล์ที่ root เป็นเจ้าของให้เจ้าของดังกล่าว ใช้ `--dry-run` เพื่อดูตัวอย่าง และ `--undo` เพื่อย้อนกลับ [คู่มือการย้ายระบบ](/th/docs/migration) บอกว่าควรใช้เมื่อใด

## ตรวจสอบและใช้เทมเพลต

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` ตรวจความสมบูรณ์ของระบบไฟล์ `template list` แสดงเทมเพลตที่มีให้ใช้

## ลบ

```bash
rdc repo delete my-app
```

แอปจะถูกหยุด และเครื่องของแอปจะเก็บดิสก์ไว้อย่างน้อย 7 วัน ระหว่างนั้นแอปนำกลับมาได้พร้อมข้อมูล ข้อมูลลับ และข้อมูลสำรองบนคลาวด์:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

ฟอร์กจะถูกลบทันที และข้อมูลของฟอร์กนำกลับมาไม่ได้ คนสามารถลบแอปทันทีได้เช่นกัน ด้วย `--now` ที่เทอร์มินัล เอเจนต์ AI ทำไม่ได้

เพิ่ม `--dry-run` เพื่อดูตัวอย่าง เมื่อใช้ `--now` ให้เพิ่ม `--purge-backups` เพื่อให้ข้อมูลสำรองบนคลาวด์ถูกลบหลังพ้น[ช่วงเวลาหน่วงการลบ](/th/docs/backup-restore-retention#delayed-destruction) ซึ่งค่าเริ่มต้นคือ 7 วัน แทนการรอให้หมดอายุ

## ที่เกี่ยวข้อง

- [พื้นที่จัดเก็บข้อมูลและขนาดของรีโพซิทอรี](/th/docs/repositories-storage): ปรับขนาด trim และการขยายอัตโนมัติ
- [ขีดจำกัดทรัพยากรของรีโพซิทอรี](/th/docs/repositories-limits): หน่วยความจำ CPU I/O และโวลุ่มใน RAM
- [ข้อมูลลับของรีโพซิทอรี](/th/docs/repositories-secrets): ข้อมูลรับรองตอนติดตั้งใช้งาน
- [ย้ายรีโพซิทอรี](/th/docs/repositories-migrate): ขั้นตอนการย้าย และการล้างข้อมูลที่เหลือ
- [บริการ](/th/docs/services)
