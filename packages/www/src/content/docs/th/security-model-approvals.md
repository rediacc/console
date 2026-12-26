---
title: "โมเดลความปลอดภัย: การอนุมัติ การเปลี่ยนคีย์ และการกู้คืน"
description: "บทบาทของพาสคีย์ การอนุมัติคำสั่งอันตราย สิ่งที่เกิดขึ้นเมื่อคีย์องค์กรเปลี่ยน และสิ่งที่กู้คืนได้"
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: th
sourceHash: "ed66a23f2d519ccb"
---

# โมเดลความปลอดภัย: การอนุมัติ การเปลี่ยนคีย์ และการกู้คืน

หน้านี้อธิบายพาสคีย์ที่ใช้ปลดล็อกและอนุมัติ โหมดการอนุมัติคำสั่งอันตราย การเปลี่ยนคีย์ และการกู้คืน โมเดลในภาพกว้างอยู่ใน [โมเดลความปลอดภัย](/th/docs/security-model)

## บทบาทของพาสคีย์

| บทบาท | พาสคีย์ | วัตถุประสงค์ |
|---|---|---|
| คีย์ปลดล็อก | พาสคีย์แบบ PRF: security key, โทรศัพท์, iCloud Keychain, Google Password Manager, 1Password | เปิดคอนฟิก |
| คีย์อนุมัติ | พาสคีย์ใดก็ได้ รวมถึง Bitwarden | ลงลายเซ็นการอนุมัติ เปิดคอนฟิกไม่ได้ |

โดยค่าเริ่มต้น พาสคีย์เดียวทำทั้งสองหน้าที่เมื่อใช้ปลดล็อกได้ สมาชิกหรือองค์กรกำหนดให้ต้องใช้คีย์อนุมัติแยกต่างหากได้ สมาชิกแต่ละคนเก็บรหัสกู้คืนและคีย์ปลดล็อกชุดที่สองไว้

## การอนุมัติ

- **โหมดปลอดภัย (ค่าเริ่มต้น)** แตะหนึ่งครั้งต่อคำสั่งอันตรายหนึ่งคำสั่ง การอนุมัติแต่ละครั้งลงลายเซ็นเฉพาะคำสั่งนั้นและใช้ได้ครั้งเดียว
- **Dangerously allow** องค์กรเป็นผู้เปิดใช้ (ปิดโดยค่าเริ่มต้น) สมาชิกเปิดได้ 15 นาทีถึง 8 ชั่วโมง มีแบนเนอร์แสดงขณะเปิดอยู่ และสิ้นสุดเมื่อคอนฟิกถูกล็อก
- **สิ่งที่ไม่ครอบคลุม** รีโพซิทอรี grand และการลบทั้งรีโพซิทอรียังถามแม้เปิด Dangerously allow อยู่ และ Dangerously allow ไม่ครอบคลุมคำสั่งที่ AI เสนอ AI จะถามสมาชิกก่อนบางขั้นตอน ส่วนขั้นตอนอื่นรันได้โดยไม่ถาม
- **งานตามกำหนดเวลา** การตรวจความปลอดภัย การสำรองข้อมูล และการตรวจสุขภาพ จะใช้เฉพาะประเภทการแก้ไขที่ผู้ดูแลระบบอนุมัติไว้ล่วงหน้า บนเครื่องและรีโพซิทอรีที่อนุมัติ เรื่องอื่นต้องรอให้คนตัดสินใจ

## คำสั่งใดบ้างที่ขอพาสคีย์

ในเว็บคอนโซล คำสั่งต่อไปนี้จะขอพาสคีย์ ส่วนคำสั่งอื่นทั้งหมดรันได้โดยไม่ต้องใช้ การแสดงตัวอย่าง (`--dry-run` หรือคำสั่งที่แสดงเพียงตัวอย่างจนกว่าจะระบุ `--apply`) ไม่เปลี่ยนแปลงสิ่งใดและไม่ต้องใช้พาสคีย์

| หมวด | คำสั่ง |
|---|---|
| รีโพซิทอรี | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| ข้อมูลสำรอง | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| เครื่อง | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| คลัสเตอร์และดาต้าสโตร์ | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| คอนฟิกและห้องนิรภัย | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| อื่น ๆ | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

บางคำสั่งขอพาสคีย์เฉพาะในบางกรณี:

- **เมื่อรันกับรีโพซิทอรีต้นฉบับ ไม่ใช่สำเนา:** `repo merge` และ `repo pull`
- **เมื่อใช้ตัวเลือกที่ซื้อเครื่อง:** `repo push --provision` และ `repo migrate --provision`
- **เมื่อใช้ตัวเลือกที่ทิ้งข้อมูล:** `ops up --discard-snapshots` และ `ops up --discard-disks`
- **เมื่อใช้รหัสผ่านสำหรับการเข้าสู่เครื่องครั้งแรก:** `machine add --password`

รายการนี้บอกว่าคำสั่งได้รับการยืนยันอย่างไร ไม่ได้หมายความว่าทุกคำสั่งรันในเว็บคอนโซลได้

## การเปลี่ยนคีย์

การเปลี่ยนคีย์องค์กรมีผลสี่อย่าง:

1. สมาชิกปัจจุบันทุกคนที่ผู้ดูแลระบบเทียบรหัสแล้วจะได้รับคีย์ใหม่
2. คอนฟิกทุกชุดและประวัติถูกเข้ารหัสด้วยคีย์ใหม่
3. ข้อมูลลับของเซิร์ฟเวอร์เองถูกแทนที่
4. สมาชิกที่ถูกนำออกไม่ได้รับอะไรเลย

มีการเทียบรหัสสองรหัสทางโทรศัพท์หรือต่อหน้า: ผู้ดูแลระบบพิมพ์รหัสของสมาชิกแต่ละคน และสมาชิกแต่ละคนพิมพ์รหัสห้องนิรภัยก่อนใช้คีย์ใหม่ เซิร์ฟเวอร์ไม่แสดงทั้งสองรหัส หรือองค์กรจะเชิญสมาชิกทุกคนใหม่หลังเปลี่ยนคีย์ก็ได้

## สิ่งที่กู้คืนได้

![Unlock and recovery paths](/img/security-unlock-recovery.svg)

| สถานการณ์ | การกู้คืน |
|---|---|
| อุปกรณ์หาย | ปลดล็อกด้วยคีย์ปลดล็อกชุดที่สอง แล้วเพิ่มชุดทดแทน |
| คีย์ปลดล็อกหาย | ปลดล็อกด้วยชุดกู้คืน แล้วลงทะเบียนคีย์ปลดล็อกใหม่ |
| ชุดกู้คืนหาย | สร้างใหม่จากคีย์ปลดล็อกที่ใช้ได้ ฉบับพิมพ์เก่าจะใช้ไม่ได้อีก |
| หายทุกอย่าง | เจ้าของหรือผู้ดูแลระบบเพิ่มสมาชิกคนนั้นใหม่ |
| ผู้ถือคีย์คนสุดท้ายทำทุกอย่างหาย | กู้คืนไม่ได้ จึงมีการขอให้มีคีย์ปลดล็อกชุดที่สองและผู้ถือคีย์คนที่สอง |
| สมาชิกถูกนำออก | คีย์และโทเค็นของสมาชิกนั้นถูกยกเลิกทันที |

เซิร์ฟเวอร์จะปฏิเสธการลบคีย์ปลดล็อก การนำสมาชิกออก หรือการออกจากองค์กรของสมาชิก หากจะทำให้เหลือผู้ถือคีย์น้อยกว่าสองคนและไม่มีรหัสกู้คืน

## ที่เกี่ยวข้อง

- [โมเดลความปลอดภัย](/th/docs/security-model)
- [ประกาศความปลอดภัย](/th/docs/security-advisories#approvals)
- [ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)
