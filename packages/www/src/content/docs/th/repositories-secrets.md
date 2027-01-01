---
title: "ข้อมูลลับของรีโพซิทอรี"
description: "ส่งข้อมูลรับรองที่ใช้ตอนติดตั้งใช้งานเข้าคอนเทนเนอร์โดยไม่เขียนลงอิมเมจของรีโพซิทอรี และไม่ให้ติดไปกับฟอร์ก"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: th
sourceHash: "f0f7cffdf2673779"
---

# ข้อมูลลับของรีโพซิทอรี

ข้อมูลลับรายรีโพซิทอรีคือข้อมูลรับรองที่ใช้ตอนติดตั้งใช้งาน ซึ่งส่งเข้าคอนเทนเนอร์โดยไม่เขียนลงอิมเมจรีโพซิทอรีที่เข้ารหัส ข้อมูลเหล่านี้อยู่แยกจากข้อมูลของรีโพซิทอรี ฟอร์กจึงไม่ได้รับสืบทอด ฟอร์กเริ่มต้นด้วยรายการข้อมูลลับว่างเปล่า และใช้ตัวตนของระบบจริงกับบริการภายนอกไม่ได้

ข้อมูลลับเขียนได้อย่างเดียว `get` คืนเฉพาะ digest แบบ SHA-256 ไม่เคยคืนค่าจริง ทั้งกับคนและเอเจนต์ หากลืมค่า ให้ค้นในโปรแกรมจัดการรหัสผ่านแล้วเปลี่ยนค่าใหม่

คำแนะนำทีละขั้นตั้งแต่ตั้งค่า ติดตั้งใช้งาน ตรวจสอบ จนถึงเปลี่ยนค่า ดูที่[บทช่วยสอนการจัดการข้อมูลลับ](/th/docs/tutorial-managing-secrets)

## จัดการข้อมูลลับ

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **ตั้งค่า** คีย์ใหม่ด้วย `--current ""`
2. **ยกเลิกค่า** ของคีย์ที่มีอยู่ด้วย `--current -` โดยส่งค่าปัจจุบันทาง stdin เพื่อพิสูจน์ว่าคุณรู้ค่านั้น หากต้องการ **เขียนทับ** คีย์ ให้ยกเลิกค่าก่อน แล้วจึงตั้งค่าใหม่
3. **เปลี่ยนค่า** โดยไม่ต้องรู้ค่าเดิม ให้ส่ง `--rotate-secret` แทน ซึ่งบันทึกการตรวจสอบจะระบุว่าเป็นการเปลี่ยนค่า `--current` และ `--rotate-secret` ใช้พร้อมกันไม่ได้

`-` อ่านค่าจาก stdin ค่าจึงไม่ติดอยู่ในประวัติเชลล์และรายการโปรเซส การเรียกหนึ่งครั้งอ่านค่าได้หนึ่งค่า การเขียนทับจึงต้องใช้สองคำสั่ง ข้อมูลลับต้องไม่อยู่บนบรรทัดคำสั่ง `DB_HOST` ด้านบนเป็นที่อยู่ ไม่ใช่ข้อมูลลับ ค่าของมันจึงอยู่ตรงนั้นได้

## รูปแบบการส่ง

| โหมด | วิธีส่ง | ใช้สำหรับ |
|---|---|---|
| `env` | ส่งออกเป็น `REDIACC_SECRET_<KEY>` อ้างอิงใน compose เป็น `${REDIACC_SECRET_<KEY>}` | สตริงการเชื่อมต่อที่แอปพลิเคชันอ่านจากตัวแปรสภาพแวดล้อมอยู่แล้ว |
| `file` | เขียนลงไฟล์ที่อยู่ในหน่วยความจำบนโฮสต์ เมานต์ผ่าน `secrets:` ของ compose และอ่านที่ `/run/secrets/<name>` | ข้อมูลละเอียดอ่อนทุกชนิด ค่าจะไม่ปรากฏใน `docker inspect` หรือสภาพแวดล้อมของโปรเซส |

ไฟล์ compose ที่ใช้ทั้งสองแบบ:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

ชื่อตัวพิมพ์เล็ก (`stripe_live_key`) คือชื่อไฟล์ภายในคอนเทนเนอร์ ส่วนท้ายตัวพิมพ์ใหญ่ของพาธบนโฮสต์ตรงกับ `--key` ที่ให้กับ `secret set` `renet compose` จะเติมค่า `${REDIACC_NETWORK_ID}` ให้

## กฎการแยกส่วน

- พาธของ `secrets:`, `configs:` หรือ `env_file:` ใน compose ที่ชี้ไปยังไดเรกทอรีข้อมูลลับของรีโพซิทอรีอื่นจะถูกปฏิเสธ และ `--unsafe` ก็ข้ามข้อนี้ไม่ได้
- แซนด์บ็อกซ์ของ Rediaccfile อ่านได้เฉพาะข้อมูลลับของรีโพซิทอรีตัวเอง
- `rdc repo fork` ไม่คัดลอกข้อมูลลับ ให้รัน `rdc repo secret set` บนฟอร์กเพื่อกำหนดข้อมูลลับของฟอร์กเอง

## เอเจนต์

`repo secret list` และ `repo secret get` ใช้ได้กับเอเจนต์ AI ในรูปเครื่องมือ MCP และคืนเฉพาะชื่อกับ digest ส่วน `set` และ `unset` อยู่ใน CLI ซึ่งเอเจนต์ต้องผ่านด่าน `--current` เดียวกับคน เมื่อด่านปฏิเสธ ข้อผิดพลาดแบบ JSON จะมีคำสั่งใน `errors[].next.options[].run` ซึ่งเอเจนต์ส่งต่อให้ผู้ใช้ตามตัวอักษร ดู[ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)

## ที่เกี่ยวข้อง

- [รีโพซิทอรี](/th/docs/repositories)
- [บริการ](/th/docs/services)
- [สรุปคำสั่ง](/th/docs/rdc-cheat-sheet#per-repo-secrets)
