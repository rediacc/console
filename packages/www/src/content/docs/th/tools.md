---
title: "เครื่องมือ"
description: "ซิงค์ไฟล์ เปิดเทอร์มินัล ส่งต่อพอร์ต และเชื่อม VS Code กับเครื่องและรีโพซิทอรีผ่าน SSH"
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: th
sourceHash: "ed4f3cb2dd242aa0"
---

# เครื่องมือ

คำสั่งเหล่านี้ครอบคลุมงานประจำวันบนเครื่องและรีโพซิทอรี: `repo sync` ย้ายไฟล์ `term` เปิดเชลล์ `repo logs` กับ `repo exec` เข้าถึงคอนเทนเนอร์ และ `vscode` เปิดเอดิเตอร์ ทุกคำสั่งทำงานผ่าน SSH การอัปเดตตัว CLI ดูที่[การติดตั้ง](/th/docs/installation)

## ซิงค์ไฟล์

`repo sync` ใช้ rsync ผ่าน SSH พาธปลายทางเป็นพาธสัมพัทธ์กับจุดเมานต์ของรีโพซิทอรี

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` รับได้หลายพาธเมื่ออัปโหลด `--remote` และ `--remote-file` ใช้พร้อมกันไม่ได้ และ `--remote-file` รับไฟล์ในเครื่องได้เพียงไฟล์เดียว

| ตัวเลือก | คำอธิบาย |
|--------|-------------|
| `--dry-run` | ดูตัวอย่างการเปลี่ยนแปลงโดยไม่ส่งไฟล์ |
| `--mirror` | ลบไฟล์ส่วนเกินที่ปลายทาง ใช้ได้เมื่อต้นทางเป็นไดเรกทอรีเท่านั้น |
| `--verify` | ตรวจ checksum หลังส่ง |
| `--exclude <patterns...>` | ข้ามพาธที่ตรงกับรูปแบบ |

## เปิดเทอร์มินัล

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

หากระบุชื่อเครื่อง จะเปิดเชลล์บนเซิร์ฟเวอร์ หากระบุชื่อรีโพซิทอรี จะเปิดเชลล์ภายในแซนด์บ็อกซ์ของรีโพซิทอรี โดยตั้ง `DOCKER_HOST` เป็น daemon ของรีโพซิทอรีเอง `docker ps` จึงแสดงเฉพาะคอนเทนเนอร์ของรีโพซิทอรีนั้น `-c` รันคำสั่งเดียวแล้วออก

## เข้าถึงคอนเทนเนอร์

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

ทั้งสองคำสั่งระบุคอนเทนเนอร์ด้วย `-c` `repo logs` รับ `--lines <n>` และ `--timestamps` ด้วย ส่วน `repo exec` รับ `-i` เพื่อเปิด stdin ค้างไว้ ซึ่งเชลล์ต้องใช้ และรับ `-u <user>`

สถานะคอนเทนเนอร์ทั้งเครื่องดูได้จาก `rdc machine status server-1 --containers`

## ส่งต่อพอร์ต

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

tunnel เปิดพอร์ตในเครื่องที่เชื่อมไปถึงคอนเทนเนอร์ หากไม่ใส่ `--port` คำสั่งจะตรวจหาพอร์ตของคอนเทนเนอร์ที่รันอยู่เพียงตัวเดียว

## ใช้ VS Code

ติดตั้งส่วนขยาย [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) แล้วรัน:

```bash
rdc vscode connect my-app
```

คำสั่งนี้ค้นหา VS Code เขียนการตั้งค่า SSH และเปิดหน้าต่าง Remote SSH ที่พาธของรีโพซิทอรี คำสั่งที่เกี่ยวข้อง:

`rdc vscode list` แสดงการเชื่อมต่อที่สร้างไว้ `rdc vscode cleanup` ลบการเชื่อมต่อเหล่านั้น (`--all` สำหรับทั้งหมด) และ `rdc vscode check` ตรวจ VS Code และส่วนขยาย

### VS Code ในเบราว์เซอร์

หากไม่มี VS Code ในเครื่อง ให้รันเอดิเตอร์จากภายในแซนด์บ็อกซ์ของรีโพซิทอรี แล้วเปิดในเบราว์เซอร์ใดก็ได้:

```bash
rdc vscode connect my-app --browser
```

เซิร์ฟเวอร์เอดิเตอร์ติดตั้งบนเครื่องครั้งเดียวและรันภายในแซนด์บ็อกซ์ โครงสร้างไฟล์และเทอร์มินัลจึงเห็นตรงกับที่รีโพซิทอรีเห็น เบราว์เซอร์เปิดผ่าน SSH tunnel และ URL เฉพาะของแต่ละเซสชัน เซิร์ฟเวอร์ยังรันต่อหลังปิด tunnel การเชื่อมต่อใหม่จึงใช้ซ้ำได้ จัดการด้วย `rdc vscode serve status my-app` และ `rdc vscode serve stop my-app`

| ตัวเลือก | คำอธิบาย |
|--------|-------------|
| `--no-open` | พิมพ์ URL แทนการเปิดเบราว์เซอร์ |
| `--url-only` | พิมพ์ URL หนึ่งบรรทัดสำหรับสคริปต์ และเปิด tunnel ค้างไว้ |
| `--server-provider <id>` | `openvscode` (ค่าเริ่มต้น) หรือ `code-server` |
| `--server-archive <file>` | ติดตั้งจาก tarball ที่อยู่บนเครื่องแล้ว โดยไม่ต้องใช้อินเทอร์เน็ต |

## ที่เกี่ยวข้อง

- [รีโพซิทอรี](/th/docs/repositories)
- [CLI และเอเจนต์บนเซิร์ฟเวอร์](/th/docs/cli-and-server-agent)
- [สรุปคำสั่ง RDC CLI](/th/docs/rdc-cheat-sheet)
- [การแก้ปัญหา](/th/docs/troubleshooting)
