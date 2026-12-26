---
title: "การแก้ปัญหา: ดิสทริบิวชัน"
description: "แก้การปฏิเสธของ SELinux และ AppArmor ข้อผิดพลาดของตัวจัดการแพ็กเกจ และโมดูลเคอร์เนลที่ขาดบนระบบปฏิบัติการเซิร์ฟเวอร์ที่รองรับ"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: th
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# การแก้ปัญหา: ดิสทริบิวชัน

ระบบปฏิบัติการเซิร์ฟเวอร์ที่รองรับคือ Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 และ Oracle Linux 10 ([ข้อกำหนดของระบบ](/th/docs/requirements)) แต่ละระบบต่างกันที่นโยบายความปลอดภัยและตัวจัดการแพ็กเกจ การตั้งค่าส่วนใหญ่ใช้ได้โดยไม่ต้องแก้อะไร กรณีด้านล่างเป็นข้อยกเว้น

## การปฏิเสธของ SELinux

Fedora 43 และ Oracle Linux 10 รัน SELinux ในโหมด enforcing การตั้งค่าเครื่องไม่ได้ติดตั้งนโยบายแบบกำหนดเอง เมื่อการตั้งค่าเครื่องล้มเหลวเพราะถูกปฏิเสธการเข้าถึง ให้ค้นหารายการในบันทึกการตรวจสอบ

```bash
sudo ausearch -m AVC -ts recent | head -40
```

หากการปฏิเสธระบุพาธของไฟล์ ให้ติดเลเบลใหม่ด้วย `restorecon -v /path` แทนการปิด SELinux หากต้องการตรวจชั่วคราวว่า SELinux เป็นสาเหตุหรือไม่ ให้รัน `sudo setenforce 0` แล้วรัน `sudo setenforce 1` เมื่อการติดเลเบลใหม่ได้ผลแล้ว

## การปฏิเสธของ AppArmor

Ubuntu 24.04 และ openSUSE Leap 16.0 รัน AppArmor เมื่อคอนเทนเนอร์ถูกบล็อก ให้ค้นหาการปฏิเสธ

```bash
dmesg | grep -i apparmor
sudo aa-status
```

บริการที่ถูกโปรไฟล์นี้บล็อกสามารถระบุ `security_opt: [apparmor=unconfined]` ในไฟล์ compose ของตัวเองได้ จากนั้นบริการจะรันโดยไม่มีการป้องกันนี้ จึงควรทำเฉพาะเมื่อไม่มีวิธีอื่นช่วยได้ ดู[กฎของ Rediacc](/th/docs/rules-of-rediacc)

## ข้อผิดพลาดของตัวจัดการแพ็กเกจ

| ระบบปฏิบัติการ | ข้อผิดพลาด | วิธีแก้ |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | แคชล้าหลังชั่วครู่ ลอง `apt-get update` ใหม่หลังประมาณ 15 วินาที |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | ข้อมูลเมตาของคลังแพ็กเกจล้าสมัย รัน `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | รัน `sudo zypper refresh rediacc` หนึ่งครั้ง |

## ไม่มีโมดูลเคอร์เนลที่ต้องใช้

บน RHEL 10, Rocky Linux 10 และ AlmaLinux 10 `rdc machine setup` จะหยุดพร้อมข้อความที่มีคำว่า `failed to load` และ `module` แสดงว่าไม่มีโมดูลเคอร์เนลที่ Rediacc ต้องใช้สำหรับพื้นที่จัดเก็บ

เคอร์เนลมาตรฐานของ RHEL 10 ไม่มีโมดูลนี้ ซึ่งเป็นการตัดสินใจของดิสทริบิวชัน ไม่ใช่ข้อบกพร่องของ Rediacc ให้ใช้ Oracle Linux 10 แทน เพราะ Unbreakable Enterprise Kernel ซึ่งเป็นเคอร์เนลเริ่มต้นมีโมดูลนี้ ดู[ข้อกำหนดของระบบ](/th/docs/requirements)

## ที่เกี่ยวข้อง

- [การแก้ปัญหา](/th/docs/troubleshooting)
- [ข้อกำหนดของระบบ](/th/docs/requirements)
