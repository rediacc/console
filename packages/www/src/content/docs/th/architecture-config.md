---
title: โครงสร้างคอนฟิก
description: ไฟล์คอนฟิกของ CLI แต่ละส่วนเก็บอะไร และวิธีแก้ไขอย่างปลอดภัย
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: th
sourceHash: "498de775a1d24bed"
---

# โครงสร้างคอนฟิก

คอนฟิกแต่ละชุดคือไฟล์ JSON หนึ่งไฟล์ใน `~/.config/rediacc/` ค่าเริ่มต้นคือ `rediacc.json` และคอนฟิกที่ตั้งชื่อจะใช้ชื่อนั้นเป็นชื่อไฟล์ (`production.json`) ฟิลด์ต่างๆ จัดกลุ่มตามหน้าที่ และ `schemaVersion` ระดับบนสุด (ปัจจุบันคือ `3`) ทำให้ CLI ปฏิเสธไฟล์ที่ตนไม่เข้าใจได้

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## ส่วนต่างๆ

| ส่วน | เนื้อหา |
|---|---|
| `id`, `version` | UUID คงที่และตัวนับที่เพิ่มขึ้นทุกครั้งที่เปลี่ยน ใช้ตรวจจับการแก้ไขพร้อมกันบนพื้นที่เก็บคอนฟิก |
| `defaults` | ค่าเริ่มต้นที่ไม่ใช่ข้อมูลละเอียดอ่อน เช่น `machine`, `language` และ `universalUser` |
| `credentials` | คู่คีย์ SSH และ known hosts และโทเค็น API ของ DNS |
| `resources.machines` | รายละเอียดการเชื่อมต่อ SSH ของแต่ละเครื่อง |
| `resources.repositories` | GUID และคีย์ดิสก์ของแต่ละรีโพซิทอรี |
| `resources.backupStrategies` | กำหนดเวลา โหมด การเก็บรักษา และปลายทาง |
| `infra` | การตั้งค่าใบรับรองและ DNS |
| `encryption.mode` | `plaintext` (ค่าเริ่มต้น) หรือ `master-password` |
| `remote` | มีเฉพาะเมื่อคอนฟิกซิงค์กับ[พื้นที่เก็บคอนฟิกแบบเข้ารหัส](/th/docs/config-storage) |

เมื่อใช้ `master-password` ข้อมูลลับแต่ละรายการจะถูกเข้ารหัสแยกกัน และจะมีพรอมต์ถามเฉพาะเมื่อคำสั่งต้องอ่านข้อมูลลับ `rdc machine list` จึงไม่ถามเลย

## แก้ไขอย่างปลอดภัย

ควรใช้ CLI แทนโปรแกรมแก้ไขข้อความ

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` เปลี่ยนค่าหนึ่งค่า ฟิลด์ละเอียดอ่อนต้องใช้ `--current` ซึ่งพิสูจน์ว่าทราบค่าเดิม
- ข้อมูลลับต้องไม่อยู่บนบรรทัดคำสั่ง `-` อ่านข้อมูลลับจาก stdin ค่าจึงไม่ไปอยู่ในประวัติเชลล์และรายการโปรเซส การเรียกหนึ่งครั้งอ่านค่าได้หนึ่งค่า ดังนั้น `config field unset` จึงเอาค่าเก่าออกก่อน แล้ว `--current null` จึงบอกว่าไม่มีค่าอยู่ ค่าที่ไม่ใช่ข้อมูลลับ เช่น พอร์ต อยู่บนบรรทัดคำสั่งได้
- `config edit` เปิดโปรแกรมแก้ไขที่ปิดบังค่าไว้สำหรับคน `--dump` พิมพ์สำเนาแบบอ่านอย่างเดียวที่ปลอดภัยสำหรับสคริปต์และเอเจนต์
- `config audit` แสดงทุกการเปลี่ยนแปลง การปฏิเสธ และการเปิดเผยค่า

ไฟล์นี้เก็บคีย์ SSH คีย์ดิสก์ และโทเค็น จึงเขียนด้วยสิทธิ์ `0600` อย่าแชร์หรือคอมมิตไฟล์นี้ ฟิลด์ละเอียดอ่อน[ถูกปิดบังค่าโดยค่าเริ่มต้น](/th/docs/ai-agents-safety) และแสดงเป็นข้อความธรรมดาเฉพาะเมื่อใช้ `--reveal` บนเทอร์มินัลแบบโต้ตอบ

## คอนฟิกที่ซิงค์

คอนฟิกที่ซิงค์จะส่งเฉพาะเนื้อหาที่เข้ารหัสแล้ว และเซิร์ฟเวอร์จะปฏิเสธการเขียนที่พยายามเปลี่ยนค่าละเอียดอ่อนโดยไม่พิสูจน์ค่าเดิม หรือที่ทำให้ฟิลด์ที่ได้รับการปกป้องหายไป ดู[ความปลอดภัยของพื้นที่เก็บคอนฟิก](/th/docs/config-storage-security) และ[โมเดลความปลอดภัย](/th/docs/security-model)

## ที่เกี่ยวข้อง

- [สถาปัตยกรรม](/th/docs/architecture)
- [พื้นที่เก็บคอนฟิก](/th/docs/config-storage)
- [การลงทะเบียนและซิงค์พื้นที่เก็บคอนฟิก](/th/docs/config-storage-sync)
