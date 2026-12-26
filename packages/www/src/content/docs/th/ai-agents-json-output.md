---
title: "ข้อมูลอ้างอิงเอาต์พุต JSON"
description: "ข้อมูลอ้างอิงของ envelope เอาต์พุต JSON ของ rdc ฟิลด์ข้อผิดพลาด คำแนะนำการทำขั้นต่อไป และเอาต์พุตแบบ dry run"
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: th
sourceHash: "baed6a002b65c46c"
---

ทุกคำสั่ง `rdc` แสดงผลเป็นโครงสร้าง JSON (envelope) หนึ่งชุดได้ สคริปต์หรือเอเจนต์ AI จึงอ่านรูปแบบที่ตายตัวแทนข้อความ เอาต์พุตจะเปลี่ยนเป็น JSON เองเมื่อ `rdc` รันโดยไม่มีเทอร์มินัล (ส่งต่อผ่าน pipe รันใน subshell หรือเอเจนต์เป็นผู้เรียก) เพิ่ม `--output json` (หรือ `-o json`) เพื่อบังคับใช้ JSON

## Envelope

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| ฟิลด์ | ชนิด | คำอธิบาย |
|-------|------|-------------|
| `success` | boolean | คำสั่งทำงานสำเร็จหรือไม่ |
| `command` | string | ชื่อคำสั่งแบบเต็ม เช่น `repo up` |
| `data` | object, array หรือ null | ข้อมูลผลลัพธ์เมื่อสำเร็จ เป็น `null` เมื่อเกิดข้อผิดพลาด |
| `errors` | array หรือ null | ออบเจกต์ข้อผิดพลาดเมื่อล้มเหลว เป็น `null` เมื่อสำเร็จ |
| `warnings` | string[] | คำเตือนที่ไม่ทำให้ล้มเหลว |
| `metrics` | object | ข้อมูลการทำงาน เช่น `duration_ms` |

หากต้องการใช้โทเค็นน้อยลง ให้จำกัดข้อมูลผลลัพธ์เฉพาะคีย์ที่เลือกด้วย `--fields`

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## ข้อผิดพลาด

คำสั่งที่ล้มเหลวจะคืน `success: false`, `data: null` และออบเจกต์ข้อผิดพลาดหนึ่งรายการขึ้นไป

| ฟิลด์ | ชนิด | คำอธิบาย |
|-------|------|-------------|
| `code` | string | รหัสคงที่ที่เครื่องอ่านได้ เช่น `NOT_FOUND` |
| `message` | string | คำอธิบายที่คนอ่านได้ |
| `retryable` | boolean | คำสั่งเดิมอาจสำเร็จเมื่อลองใหม่หรือไม่ |
| `guidance` | string | คำแนะนำเป็นข้อความอิสระ (แบบเก่า ควรใช้ `next`) |
| `next` | object | คำแนะนำขั้นต่อไปแบบมีโครงสร้าง มีเฉพาะข้อผิดพลาดที่มีวิธีแก้กำหนดไว้ |

มีเพียง `NETWORK_ERROR`, `RATE_LIMITED` และ `API_ERROR` ที่ลองใหม่ได้ รวมถึง `REDIACC_RATE_LIMITED` ของเซิร์ฟเวอร์ MCP ที่เราโฮสต์ หลังจากรอครบจำนวนวินาทีที่ข้อความระบุ ข้อผิดพลาดเรื่องการยืนยันตัวตน ไม่พบข้อมูล และอาร์กิวเมนต์ไม่ถูกต้อง ต้องแก้ก่อน

### รหัสจากการเรียกเครื่องมือ MCP

ผลลัพธ์ของเครื่องมือ MCP มีรหัสข้อผิดพลาดเดียวกันใน `structuredContent.code` นอกจากรหัสตามข้อตกลงของ CLI แล้ว ชั้น MCP ยังมีรหัสของตัวเองอีกห้ารหัส และเซิร์ฟเวอร์ที่เราโฮสต์เพิ่ม `REDIACC_RATE_LIMITED`

| รหัส | ความหมาย |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | สิทธิ์ที่ให้ไว้หมดอายุแล้ว ผลลัพธ์มี `reauthUrl` สำหรับขอใหม่ |
| `REDIACC_GRANT_REVOKED` | สิทธิ์ที่ให้ไว้ถูกเพิกถอนในบัญชี |
| `REDIACC_KEY_ROTATED` | คีย์คอนฟิกถูกเปลี่ยนหลังจากให้สิทธิ์ จึงต้องอนุญาตสิทธิ์ใหม่ |
| `POLICY_DENIED` | การเลือกเปิดใช้หรือเพดานนโยบายขององค์กรไม่อนุญาตให้ใช้เครื่องมือนี้ |
| `NEEDS_CONFIRMATION` | การเรียกนี้ต้องให้ผู้ใช้ยืนยันก่อนจึงจะทำงาน |
| `REDIACC_RATE_LIMITED` | เรียกเกิน 60 ครั้งในหนึ่งนาที หรือเกิน 5 ครั้งพร้อมกัน ต่อสิทธิ์หนึ่งรายการ ข้อความจะบอกจำนวนวินาทีที่ต้องรอ |

ตัวรันคำสั่งที่รันคำสั่งเปลี่ยนคอนฟิกอาจตอบ `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` หรือ `AUDIT_UNAVAILABLE` ด้วย และเซสชันที่ตัวรันคำสั่งไม่รู้จักแล้วจะตอบ `EXECUTOR_SESSION_UNKNOWN` ดู [พร็อกซีและตัวรันคำสั่ง](/th/docs/proxy-and-executor)

### คำแนะนำขั้นต่อไปแบบมีโครงสร้าง

สำหรับข้อผิดพลาดอย่าง `PRECONDITION_MISMATCH` ฟิลด์ `next` จะแสดงคำสั่งที่ต้องเสนอให้ผู้ใช้แบบตรงตัว เอเจนต์ต้องส่งต่อ `next.options[].run` ตามตัวอักษร และห้ามแต่งคำสั่งเอง

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` สรุปเรื่องที่ต้องตัดสินใจในหนึ่งบรรทัด `next.options[]` เก็บทางเลือก และแต่ละทางเลือกมี `description` กับคำสั่ง `run`

### คำแนะนำเมื่อล้มเหลวและการส่งคำติชม

หลังคำสั่งล้มเหลว (ออกด้วยรหัสที่ไม่ใช่ศูนย์ ยกเว้นข้อผิดพลาดในการใช้คำสั่ง) `rdc` จะพิมพ์ `Unexpected? rdc feedback report --last` ไปที่ stderr ในเอาต์พุต JSON คำแนะนำเดียวกันจะรวมอยู่ใน `next.options[]` คำแนะนำนี้จะไม่แสดงเมื่อเป็นข้อผิดพลาดในการใช้คำสั่ง และเมื่อคำสั่ง `rdc feedback` ล้มเหลว ตั้ง `REDIACC_FEEDBACK_HINT=0` เพื่อปิด

`rdc feedback report` จะพิมพ์สิ่งที่จะถูกส่งให้เห็นทั้งหมด จะไม่มีอะไรถูกส่งจนกว่าจะใส่ `--yes` หรือมีคนยืนยัน

## Dry run

คำสั่งเหล่านี้รับ `--dry-run` และรายงานว่าจะเกิดอะไรขึ้น โดยมี `"dryRun": true` ใน `data` ได้แก่ `repo up`, `repo down`, `repo delete`, `repo sync upload` และ `repo sync download` คำสั่งอื่นที่รับแฟล็กนี้แสดงอยู่ใน `rdc <command> --help`

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## การอ่าน envelope

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## ที่เกี่ยวข้อง

- [ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)
- [เทมเพลต AGENTS.md](/th/docs/agents-md-template)
- [การตั้งค่าเซิร์ฟเวอร์ MCP](/th/docs/ai-agents-mcp)
- [เซิร์ฟเวอร์ MCP ระยะไกล](/th/docs/ai-agents-mcp-remote)
