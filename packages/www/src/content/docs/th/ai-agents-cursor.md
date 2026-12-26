---
title: คู่มือตั้งค่า Cursor
description: ตั้งค่า Cursor IDE ให้ทำงานกับโครงสร้างพื้นฐานของ Rediacc ด้วย .cursorrules และการใช้งานร่วมกับเทอร์มินัล
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: th
sourceHash: "edd35d6dee0db98a"
---

สรุปสั้นๆ: `.cursorrules` โหลดบริบทของ Rediacc เข้าไปใน AI ของ Cursor ส่วนเทอร์มินัลทำให้ AI รันคำสั่ง `rdc` กับเครื่องจริงของคุณได้

## ตั้งค่าอย่างรวดเร็ว

1. ติดตั้ง CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. คัดลอก[เทมเพลต AGENTS.md](/th/docs/agents-md-template) ไปไว้ที่ไดเรกทอรีหลักของโปรเจกต์ในชื่อ `.cursorrules`
3. เปิดโปรเจกต์ใน Cursor

Cursor อ่าน `.cursorrules` ตอนเริ่มทำงาน ข้อควรรู้คือ context window มีขีดจำกัด จึงควรให้ไฟล์เน้นที่เครื่องและรีโพซิทอรีจริงของคุณ แทนข้อความสำเร็จรูปทั่วไป

## การกำหนดค่า .cursorrules

สร้าง `.cursorrules` ในไดเรกทอรีหลักของโปรเจกต์ พร้อมบริบทโครงสร้างพื้นฐานของ Rediacc ดูฉบับสมบูรณ์ได้ที่[เทมเพลต AGENTS.md](/th/docs/agents-md-template)

หัวข้อสำคัญที่ควรใส่:

- ชื่อเครื่องมือ CLI (`rdc`) และการติดตั้ง
- คำสั่งที่ใช้บ่อยพร้อมแฟล็ก `--output json`
- ภาพรวมสถาปัตยกรรม (การแยกรีโพซิทอรี, Docker daemon)

## การใช้งานร่วมกับเทอร์มินัล

Cursor รันคำสั่ง `rdc` ได้ผ่านเทอร์มินัลในตัว รูปแบบที่ใช้บ่อยมีดังนี้

### ตรวจสอบสถานะ

บอก Cursor ว่า: *"ตรวจสอบสถานะเซิร์ฟเวอร์ระบบจริงของฉัน"*

Cursor รันในเทอร์มินัล:
```bash
rdc machine status prod-1 -o json
```

### ติดตั้งใช้งานส่วนที่เปลี่ยน

บอก Cursor ว่า: *"ติดตั้งใช้งานคอนฟิก nextcloud ที่อัปเดตแล้ว"*

Cursor รันในเทอร์มินัล:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### ดูล็อก

บอก Cursor ว่า: *"ขอดูล็อกล่าสุดของคอนเทนเนอร์อีเมล"*

Cursor รันในเทอร์มินัล:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## การตั้งค่าเวิร์กสเปซ

สำหรับโปรเจกต์ของทีม ให้เพิ่มการตั้งค่า Cursor สำหรับ Rediacc ลงใน `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## เคล็ดลับ

- โหมด Composer ของ Cursor เหมาะกับงานโครงสร้างพื้นฐานที่มีหลายขั้นตอน
- ใช้ `@terminal` ในแชตของ Cursor เพื่ออ้างถึงผลลัพธ์ล่าสุดในเทอร์มินัล
- คำสั่ง `rdc --help-all` ให้ข้อมูลอ้างอิงคำสั่งทั้งหมดแก่ Cursor
- ใช้ `.cursorrules` ร่วมกับไฟล์ `CLAUDE.md` เพื่อให้เข้ากันได้กับเครื่องมือ AI ต่างๆ มากที่สุด
