---
title: การเชื่อมต่อกับ SIEM
description: ส่งเหตุการณ์ตรวจสอบของ Rediacc ไปยัง Splunk, OpenSearch, Sentinel หรือ SIEM ใดก็ได้ที่รองรับ OpenTelemetry และอ่านเหตุการณ์เดียวกันในพอร์ทัล
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: th
sourceHash: "5dfa78d5ae8a4ca6"
---

# การเชื่อมต่อกับ SIEM

ทุกเหตุการณ์ระดับบัญชี (การลงชื่อเข้าใช้ พื้นที่เก็บคอนฟิก ใบอนุญาตใช้งาน) และทุกการทำงานของ CLI ระดับเครื่อง (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) จะถูกเก็บในบันทึกการตรวจสอบของเซิร์ฟเวอร์บัญชี และส่งออกเป็นระเบียนล็อกของ OpenTelemetry ด้วย OpenTelemetry Collector ที่ตั้งให้รับจากเซิร์ฟเวอร์บัญชีจะส่งต่อระเบียนเหล่านั้นไปยัง Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch หรือ SIEM อื่นใด

ตัวอย่างการติดตั้งใช้งาน collector อยู่ในรีโพซิทอรีสาธารณะที่ [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector)

## แอตทริบิวต์ของระเบียน

ประเภทเหตุการณ์เป็นรายการปิด การเพิ่มประเภทต้องแก้โค้ดและผ่านด่านตรวจของ CI ผู้เขียนกฎจึงใช้ชื่อประเภทชุดนี้ได้อย่างมั่นใจ

| แอตทริบิวต์ | ความหมาย |
|---|---|
| `event.domain` | เป็น `rediacc.audit` เสมอ กรองด้วยค่านี้เพื่อข้ามล็อกอื่น |
| `event.name` | ประเภทเหตุการณ์ เช่น `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` และอื่นๆ |
| `enduser.id` | ผู้ใช้ที่เป็นผู้เริ่ม |
| `organization.id`, `team.id` | ขอบเขตองค์กรและทีม |
| `audit.data.*` | รายละเอียดการทำงานที่แตกเป็นฟิลด์ |

## ตั้งค่าไปป์ไลน์

1. ติดตั้ง collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   collector ฟังที่ `:4318` (OTLP ผ่าน HTTP) และโดยค่าเริ่มต้นจะพิมพ์ระเบียนออกที่เอาต์พุตของตัวเอง ซึ่งช่วยให้ตรวจไปป์ไลน์ได้ก่อน

2. ชี้เซิร์ฟเวอร์บัญชีมาที่ collector ด้วยตัวแปรสภาพแวดล้อม แล้วรีสตาร์ตเซิร์ฟเวอร์ เซิร์ฟเวอร์ที่ติดตั้งในองค์กรตั้งค่านี้ในสภาพแวดล้อมของโปรเซส

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. ใน `config.yaml` ให้เอาคอมเมนต์ของ exporter หนึ่งตัวออก แล้วใช้แทน `debug` ในไปป์ไลน์ `logs` จากนั้นรีสตาร์ต collector ไฟล์มีตัวอย่างสำหรับ OpenSearch, Splunk HEC, AWS CloudWatch Logs และ Microsoft Sentinel (ผ่าน exporter ของ Azure Monitor) [contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) ใดๆ ที่รับล็อกได้ก็ใช้ได้เช่นกัน

คีย์ละเอียดอ่อน เช่น รหัสผ่าน โทเค็น และข้อมูลลับ จะถูกปิดบังค่าใน collector ก่อนส่งออก

## กฎตรวจจับ

เหตุการณ์ใช้กับกฎ [Sigma](https://sigmahq.io) ได้ ซึ่ง `sigma-cli` แปลงเป็นคิวรีของ SIEM แต่ละตัว กฎนี้จับการฟอร์กรีโพซิทอรีที่ล้มเหลว:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## ความน่าเชื่อถือ

การส่งเหตุการณ์เป็นแบบส่งแล้วไม่รอผล หาก collector ล่ม คำขอของ Rediacc จะไม่ติดขัดหรือล้มเหลว และทุกเหตุการณ์ยังถูกเก็บในบันทึกการตรวจสอบ การรวมชุดและการลองใหม่ใน collector รองรับการล่มช่วงสั้น

## การปฏิบัติตามข้อกำหนด

ไปป์ไลน์การตรวจสอบเป็นข้อมูลป้อนให้มาตรการบันทึกการเข้าถึงและการเฝ้าติดตาม เช่น GDPR Art. 30, SOC 2 CC6.1 และ CC7.2, PCI DSS Req 10 และ NIS2 Art. 21 ลำดับเวลาของเหตุการณ์ นาฬิกาจับเวลา และรายงานตามขั้นตอนเป็นฟีเจอร์แยกต่างหาก ([การรับมือเหตุการณ์](/th/docs/incident-response))

## การตรวจสอบคอนโซล

**/account/console/audit** คือมุมมองในพอร์ทัลของการกระทำที่ทำผ่านเว็บคอนโซล สำหรับเจ้าของและผู้ดูแลระบบ ตอบคำถามว่าใครรันอะไร และเป็นวิธีตรวจที่เร็วที่สุดก่อนต่อ SIEM

1. อ่านระเบียน: การรันคำสั่ง การบันทึกคอนฟิกและนโยบาย การยืนยันเพิ่มเติม และการเปิดเผยค่า เรียงจากใหม่สุด พร้อมเวลา ประเภท ผู้กระทำ เป้าหมาย และรายละเอียด ผู้กระทำที่เป็นเอเจนต์และฝ่ายสนับสนุนมีเครื่องหมายกำกับ
2. กรองตามประเภทเหตุการณ์หรือ ID ผู้ใช้ของผู้กระทำ และเลือก **โหลดเพิ่ม** เพื่อดูระเบียนเก่ากว่า
3. ตรวจห่วงโซ่แฮช แต่ละวันจะแสดงว่า สมบูรณ์ เสียหาย หรือ ยังไม่ได้บีบอัด และนับระเบียนที่อ่านไม่ได้

องค์กรที่ใช้แพ็กเกจซึ่งไม่มีการตรวจสอบจะเห็นตัวอย่างจำนวนระเบียนรายวันและลิงก์ไปยังหน้าแพ็กเกจ

## ที่เกี่ยวข้อง

- [การเฝ้าติดตาม](/th/docs/monitoring)
- [นิติวิทยาศาสตร์ดิจิทัล](/th/docs/forensics)
- [โมเดลความปลอดภัย](/th/docs/security-model)
