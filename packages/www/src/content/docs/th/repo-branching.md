---
title: "การแตกบรานช์แบบ Git"
description: "ใช้ฟอร์กเป็นคอมมิตแบบ git: ตรึงฟอร์กเป็นคอมมิตที่เปลี่ยนไม่ได้ ตั้งชื่อบรานช์ เช็กเอาต์คอมมิตเป็นฟอร์กที่เขียนได้ และไล่ดูประวัติ"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: th
sourceHash: "bc3cbc366cf18cbc"
---

# การแตกบรานช์แบบ Git

Rediacc เปลี่ยนฟอร์กที่สร้างได้ทันทีให้เป็นประวัติแบบ git **คอมมิต** คือฟอร์กที่ถูกตรึง คงที่ทุกไบต์ และปฏิเสธการเมานต์ **บรานช์** คือชื่อที่ชี้ไปยังคอมมิต `rdc repo checkout` เปลี่ยนคอมมิตกลับเป็นฟอร์กที่เขียนได้ และ `rdc repo merge` รวมประวัติสองสายเข้าด้วยกัน

เครื่องเก็บคอมมิต ส่วนคอนฟิก CLI ในเครื่องของคุณเก็บชื่อบรานช์, `HEAD` และ reflog ซึ่งแบ่งแบบเดียวกับที่ git แบ่งระหว่าง object กับ ref

## ใช้เมื่อใด

- ตรึงฟอร์กที่ควรเก็บไว้ เช่น ผลการรันของเอเจนต์ AI ในฟอร์กของระบบจริง แล้วตั้งชื่อ
- คอมมิตก่อน migration ที่เสี่ยง เพื่อให้มีจุดย้อนกลับที่เปลี่ยนไม่ได้
- เปรียบเทียบคอมมิตสองรายการใดก็ได้ด้วย [`rdc repo diff`](/th/docs/repo-diff)
- รวมสายงานที่ตรวจแล้วกลับด้วย [`rdc repo merge`](/th/docs/repo-branching-merge)

สำหรับสำเนาใช้แล้วทิ้ง `rdc repo fork` ธรรมดาก็พอ คอมมิตคุ้มเมื่อสถานะนั้นควรตั้งชื่อหรือส่งต่อ

## คอมมิต

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

ฟอร์กต้องเมานต์อยู่ คอมมิตบันทึกข้อความ ผู้เขียน เวลา และคอมมิตก่อนหน้า ส่วนฟอร์กที่ใช้ทำงานใช้งานต่อได้เหมือนเดิม การคอมมิตรีโพซิทอรีที่เปลี่ยนไม่ได้จะถูกปฏิเสธ: ให้เช็กเอาต์เป็นฟอร์กที่เขียนได้ก่อน

## บรานช์

```bash
rdc repo branch my-app:work --branch staging
```

คำสั่งนี้บันทึกเพียงชื่อในคอนฟิกในเครื่อง ฟอร์กต้องมีคอมมิตอย่างน้อยหนึ่งรายการ

## เช็กเอาต์

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

รูปแบบแรกเช็กเอาต์คอมมิตด้วย GUID เต็ม ซึ่ง `rdc repo commit` พิมพ์ให้ GUID ที่ย่อจะหาไม่พบ เมื่อใช้ `--from` อาร์กิวเมนต์แรกคือชื่อบรานช์บนฟอร์กที่ใช้ทำงานนั้น การเช็กเอาต์แทบจะทันทีไม่ว่ารีโพซิทอรีขนาดเท่าใด

## ไล่ดูประวัติ

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` อ่านลำดับคอมมิตก่อนหน้า (parent) ที่บันทึกไว้ตอนคอมมิตโดยไม่เมานต์อะไร เรียงจากใหม่สุด ผลแบบ JSON มี `success`, `start` และอาร์เรย์ `entries` แต่ละรายการมี `guid`, `parent`, `immutable` และเมื่อมีการกำหนดไว้ จะมี `message`, `author` และ `committed_at`

## ฟอร์กที่เปลี่ยนไม่ได้

`rdc repo fork --immutable` สร้างฟอร์กที่ถูกตรึงในขั้นตอนเดียว โดยไม่ต้องคอมมิตแยก มีประโยชน์เป็นฐานที่ต้องเหมือนกันบนสองเครื่องสำหรับ[การรับส่งแบบเฉพาะส่วนต่าง](/th/docs/repo-branching-delta)

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## ข้อจำกัด

- ชื่อบรานช์, `HEAD` และ reflog อยู่ในคอนฟิกในเครื่องของคุณ ไม่ได้อยู่บนเครื่องเซิร์ฟเวอร์ การ push คอมมิตจะส่งคอมมิตไป ไม่ได้ส่งชื่อบรานช์
- คอมมิตเมานต์ไม่ได้ ให้เช็กเอาต์เพื่อรันหรือแก้ไข
- ประวัติเป็นลำดับคอมมิตก่อนหน้า (parent) เพียงสายเดียว `log` จะหยุดที่คอมมิตซึ่งข้อมูลเมตาหายไปบนเครื่องที่เรียกดู

## ที่เกี่ยวข้อง

- [Merge และจัดระเบียบคอมมิต](/th/docs/repo-branching-merge)
- [Delta push และ pull](/th/docs/repo-branching-delta)
- [rdc repo diff](/th/docs/repo-diff)
- [รีโพซิทอรี](/th/docs/repositories)
- [บทช่วยสอนการแตกบรานช์](/th/docs/tutorial-branching)
