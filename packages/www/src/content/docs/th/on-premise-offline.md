---
title: "การติดตั้งในองค์กรแบบออฟไลน์และ CLI"
description: "ติดตั้งเซิร์ฟเวอร์บนเครื่องที่ตัดขาดจากเครือข่าย และติดตั้งและอัปเดต CLI จากเซิร์ฟเวอร์ในองค์กร"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: th
sourceHash: "80255c0fef27d0d8"
---

# การติดตั้งในองค์กรแบบออฟไลน์และ CLI

เครื่องที่ตัดขาดจากเครือข่ายติดตั้งจากชุดติดตั้งลงลายเซ็นที่สร้างจากที่อื่น เมื่อเซิร์ฟเวอร์ทำงานแล้ว จะติดตั้ง CLI จากเซิร์ฟเวอร์นี้ได้ และกำหนดให้อัปเดตจากที่นี่ได้ สำหรับการติดตั้งแบบปกติ ดู[การติดตั้งในองค์กร](/th/docs/on-premise)

## ติดตั้งบนเครื่องที่ตัดขาดจากเครือข่าย

1. บนเครื่องที่เข้าอินเทอร์เน็ตได้ สร้างชุดติดตั้ง:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   คำสั่งจะแสดงลายนิ้วมือของผู้ลงลายเซ็น นำไปยังฝั่งที่ตัดขาดจากเครือข่ายด้วยช่องทางอื่นที่ไม่ใช่ตัวชุดติดตั้ง

2. ย้ายชุดติดตั้งไปยังเครื่องทำงานที่เข้าถึงเครื่องเป้าหมายได้ แล้วเริ่มติดตั้ง:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   การติดตั้งจะตรวจยืนยันชุดติดตั้ง ไม่เรียกบริการภายนอกใดๆ และหยุดที่ขั้นตอนใบอนุญาตใช้งาน โดยเขียนไฟล์คำขอใบรับรองไว้ แบบออฟไลน์ใช้ได้เฉพาะ `--tls byo`

3. บนเครื่องที่ออนไลน์และลงชื่อเข้าใช้แล้ว ออกใบรับรอง:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. รันการติดตั้งจากขั้นตอนที่ 2 อีกครั้งพร้อม `--cert cert.json`

อัปเกรดด้วยวิธีเดียวกัน โดยใช้ `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`

## ติดตั้ง CLI จากเซิร์ฟเวอร์

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

สคริปต์ดาวน์โหลด CLI จากเซิร์ฟเวอร์ อ่านช่องทางการอัปเดตจากเซิร์ฟเวอร์ และเขียนคอนฟิกเริ่มต้นที่ชี้มาที่เซิร์ฟเวอร์ จากนั้น `rdc update` จะตรวจกับเซิร์ฟเวอร์นี้ ไม่ต้องตั้งตัวแปรช่องทาง

หากไม่มีอินเทอร์เน็ต ให้ตั้งตำแหน่งของรุ่นที่เผยแพร่ด้วย เพื่อให้อัปเดตมาจากเซิร์ฟเวอร์ ไม่ใช่ CDN สาธารณะ:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## ใช้หลายเซิร์ฟเวอร์

คอนฟิกแบบตั้งชื่อช่วยแยกสภาพแวดล้อมออกจากกัน แต่ละคอนฟิกเก็บ URL ของเซิร์ฟเวอร์บัญชีและโทเค็น API ของตัวเอง การสลับคอนฟิกจึงสลับบริบททั้งหมด

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## ตัวแปร

| ตัวแปร | ใช้โดย | วัตถุประสงค์ |
|---|---|---|
| `REDIACC_SERVER_URL` | สคริปต์ติดตั้ง | URL ของเซิร์ฟเวอร์บัญชี |
| `REDIACC_RELEASES_URL` | สคริปต์ติดตั้ง, ตัวอัปเดต | เอนด์พอยต์ของรุ่นที่เผยแพร่ ค่าเริ่มต้น: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | สคริปต์ติดตั้ง | ใช้แทนช่องทางอัปเดตที่ตรวจพบจากเซิร์ฟเวอร์ |
| `REDIACC_ACCOUNT_SERVER` | CLI | ใช้แทนเซิร์ฟเวอร์บัญชีสำหรับทุกคำสั่ง |
| `REDIACC_UPDATE_CHANNEL` | CLI | ใช้แทนช่องทางของ `rdc update` |

CLI รับคีย์สาธารณะสำหรับเข้ารหัส เวอร์ชัน CLI ต่ำสุดที่รองรับ และช่องทางอัปเดตจากเซิร์ฟเวอร์เอง จึงต้องระบุเพียง URL ของเซิร์ฟเวอร์

## ที่เกี่ยวข้อง

- [การติดตั้งในองค์กร](/th/docs/on-premise)
- [ใบอนุญาตใช้งานสำหรับการติดตั้งในองค์กร](/th/docs/on-premise-licensing)
- [ช่องทางการเผยแพร่](/th/docs/release-channels)
