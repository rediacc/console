---
title: สรุปคำสั่งสำรองข้อมูล
description: "สรุปอ้างอิงคำสั่ง rdc สำหรับการสำรองข้อมูล การกู้คืน การเก็บรักษา กำหนดเวลา และการย้าย"
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: th
sourceHash: "22a622101e3c983b"
---

# สรุปคำสั่งสำรองข้อมูล

คำสั่งสำหรับสแนปช็อต การกู้คืน การเก็บรักษา กำหนดเวลา และการย้ายรีโพซิทอรีระหว่างเครื่อง สแนปช็อตจะไปยัง chunk store ซึ่งต้องมีเซิร์ฟเวอร์บัญชีและรีโพซิทอรีที่มีใบอนุญาตใช้งาน รันคำสั่งใดก็ได้พร้อม `--help` เพื่อดูตัวเลือกทั้งหมด คำสั่งทั่วไปอยู่ใน[สรุปคำสั่ง RDC CLI](/th/docs/rdc-cheat-sheet)

## สแนปช็อตและการกู้คืน

| คำสั่ง | คำอธิบาย |
|---------|-------------|
| `rdc backup snapshot <repo>` | อัปโหลดสแนปช็อต: ครั้งแรกเป็นรายการทั้งหมด หลังจากนั้นเฉพาะข้อมูลที่เปลี่ยน |
| `rdc backup snapshot <repo> --dry-run` | รายงานว่าจะอัปโหลดอะไร |
| `rdc backup manifests <repo> -o json` | แสดงรายการสแนปช็อตที่เก็บไว้ พร้อมรีโพซิทอรีและเครื่อง |
| `rdc backup browse <repo>` | แสดงรายการไฟล์ในรีโพซิทอรี |
| `rdc backup verify <repo>` | ตรวจสอบข้อมูลสำรองกับ chunk store |
| `rdc backup usage` | จำนวนไบต์ที่จัดเก็บเทียบกับโควตา |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | กู้คืนสแนปช็อตเป็นชื่อใหม่แล้วเริ่มทำงาน |
| `rdc backup snapshots delete <repo> <snapshot-id>` | ลบสแนปช็อตหนึ่งรายการ การเก็บกวาดข้อมูลรอบถัดไปจะคืนพื้นที่ของข้อมูลนั้น |

## การเก็บรักษา

| คำสั่ง | คำอธิบาย |
|---------|-------------|
| `rdc backup retention <repo>` | แสดงนโยบายที่บังคับใช้กับสายข้อมูล (lineage) ของรีโพซิทอรี |
| `rdc backup retention preview <repo>` | แสดงว่าการกวาดครั้งถัดไปจะลบอะไร |
| `rdc backup retention set <repo> --keep-daily 7` | กำหนดนโยบาย ใช้ `--stream <id>` เพื่อจำกัดเฉพาะสตรีมเดียว |
| `rdc backup retention clear <repo>` | ลบนโยบายออก สแนปช็อตทุกรายการจึงถูกเก็บไว้ |

## กลยุทธ์และกำหนดเวลา

กลยุทธ์ผูกปลายทาง กำหนดเวลา และโหมดเข้าด้วยกัน `backup schedule` ติดตั้งใช้งานกลยุทธ์ที่ผูกไว้บนเครื่องเป็นตัวจับเวลา

| คำสั่ง | คำอธิบาย |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | สร้างหรืออัปเดตกลยุทธ์ |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | ตรวจสอบหรือลบกลยุทธ์ |
| `rdc backup schedule -m <machine>` | ติดตั้งใช้งานกลยุทธ์ ใช้ `--dry-run` เพื่อดูตัวอย่างตัวจับเวลา |
| `rdc backup run [<name>] -m <machine>` | รันกลยุทธ์ทันที |
| `rdc backup status [<name>] -m <machine>` | สถานะตัวจับเวลา ผลล่าสุด และรีโพซิทอรีที่การสำรองข้อมูลหยุดไป |
| `rdc backup cancel [<name>] -m <machine>` | ยกเลิกการสำรองข้อมูลที่กำลังรัน |

## ย้ายรีโพซิทอรีระหว่างเครื่อง

| คำสั่ง | คำอธิบาย |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | คัดลอกไปยังเครื่องอื่นในรูปไฟล์ข้อมูลสำรอง (backup artifact) |
| `rdc repo pull <repo>@<machine> --from <machine>` | ดึงจากเครื่องอื่น ใช้ `--up` เพื่อเริ่มทำงาน |
| `rdc repo migrate <repo> --to <machine>` | ย้ายรีโพซิทอรีและอัปเดต DNS |
| `--checkpoint` | ใช้กับ push, pull หรือ migrate: เก็บสถานะหน่วยความจำของโปรเซสไว้ |
| `--provision <provider>` | สร้างเครื่องปลายทางที่ผู้ให้บริการคลาวด์ |
| `--bwlimit <limit>` | จำกัดแบนด์วิดท์การถ่ายโอน เช่น `10M` |
| `--skip-dns` | ใช้กับ migrate: ไม่เปลี่ยน DNS |

สำเนาที่ push ไปเป็นไฟล์ข้อมูลสำรอง (backup artifact) ให้เริ่มทำงานด้วย `rdc backup restore`

## ที่เกี่ยวข้อง

- [การสำรองและกู้คืนข้อมูล](/th/docs/backup-restore)
- [ปลายทางการสำรองข้อมูล](/th/docs/backup-destinations)
- [สรุปคำสั่ง RDC CLI](/th/docs/rdc-cheat-sheet)
