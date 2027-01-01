---
title: คู่มือตั้งค่า Claude Code
description: คู่มือทีละขั้นสำหรับกำหนดค่า Claude Code ให้จัดการโครงสร้างพื้นฐาน Rediacc ได้ด้วยตัวเอง
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: th
sourceHash: "3202010b720b586d"
---

Claude Code ทำงานกับ Rediacc ผ่าน CLI `rdc` คุณใส่คำสั่งและกฎไว้ในไฟล์ของโปรเจกต์เพียงครั้งเดียว และ CLI จะรู้ว่า Claude Code เป็นเอเจนต์แล้วใช้[กรอบควบคุมสำหรับเอเจนต์](/th/docs/ai-agents-safety) คือการเปลี่ยนแปลงที่ละเอียดอ่อนต้องมี `--current` คำสั่ง `rdc config edit` จะถูกปฏิเสธ และรีโพซิทอรี grand จะปิดอยู่จนกว่าคนจะอนุญาต

## ตั้งค่า

1. ติดตั้ง CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. คัดลอก[เทมเพลต AGENTS.md](/th/docs/agents-md-template) ไปไว้ที่ไดเรกทอรีหลักของโปรเจกต์ในชื่อ `CLAUDE.md`
3. เริ่ม Claude Code ในไดเรกทอรีของโปรเจกต์ Claude Code จะอ่าน `CLAUDE.md` ตอนเริ่มทำงานและเก็บไว้เป็นบริบท

`CLAUDE.md` แบบสั้นที่สุดต้องมีคำสั่งที่ใช้บ่อยและกฎสามข้อ:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## อนุญาตคำสั่งแบบอ่านอย่างเดียวไว้ล่วงหน้า

Claude Code จะขออนุญาตก่อนรัน `rdc` หากไม่ต้องการให้ถามเมื่อเป็นการตรวจสอบแบบอ่านอย่างเดียว ให้อนุญาตรูปแบบเหล่านี้ในการตั้งค่าของ Claude Code

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

อย่าใส่ `rdc repo up` และ `rdc repo delete` ในรายการ เพื่อให้ Claude Code ถามทุกครั้ง

## ตัวอย่างงาน

ตรวจสอบเครื่อง: ขอสถานะของ `prod-1` แล้ว Claude Code จะรัน `rdc machine status prod-1 -o json` และอ่านข้อมูลเครื่อง รีโพซิทอรี คอนเทนเนอร์ และบริการ

ติดตั้งใช้งานรีโพซิทอรี

1. ขอให้ติดตั้งใช้งาน `mail` ไปที่ `prod-1`
2. Claude Code แสดงตัวอย่างด้วย `rdc repo up mail@prod-1 --dry-run -o json`
3. เมื่อได้รับอนุมัติแล้ว จะรัน `rdc repo up mail@prod-1 --yes`

วินิจฉัยคอนเทนเนอร์ที่ผิดปกติ

1. Claude Code แสดงรายการสถานะคอนเทนเนอร์ด้วย `rdc machine status prod-1 --containers -o json --fields name,status,repository`
2. อ่านล็อกล่าสุดด้วย `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`

ซิงค์ไฟล์: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` แสดงตัวอย่าง และคำสั่งเดียวกันที่ไม่มี `--dry-run` จะส่งไฟล์จริง

## เคล็ดลับ

- Claude Code ทำงานโดยไม่มีเทอร์มินัล เอาต์พุตจึงเป็น JSON อยู่แล้ว และ `-o json` จะใส่หรือไม่ก็ได้
- `rdc --help-all` ทำให้ Claude Code ค้นพบคำสั่งทั้งหมด
- `--fields` ช่วยให้ใช้บริบทน้อยเมื่อต้องการเพียงบางคีย์
- เมื่อเงื่อนไขก่อนทำงานไม่ผ่าน Claude Code จะส่งคำสั่งในฟิลด์ `next.options[].run` ของข้อผิดพลาดต่อให้ผู้ใช้

## ที่เกี่ยวข้อง

- [ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)
- [การตั้งค่าเซิร์ฟเวอร์ MCP](/th/docs/ai-agents-mcp)
- [ข้อมูลอ้างอิงเอาต์พุต JSON](/th/docs/ai-agents-json-output)
