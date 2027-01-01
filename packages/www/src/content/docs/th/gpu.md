---
title: "GPU"
description: "ให้รีโพซิทอรีเข้าถึง GPU ผ่านสิทธิ์อุปกรณ์แบบ CDI: แสดงรายการ GPU ของเครื่อง ให้และเพิกถอนสิทธิ์อุปกรณ์ จองการ์ดให้รีโพซิทอรีเดียว และใช้งานบน WSL"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: th
sourceHash: "caa11265c095095e"
---

# GPU

รีโพซิทอรีเข้าถึง GPU ได้ผ่าน **สิทธิ์อุปกรณ์** เท่านั้น เครื่องเผยแพร่ GPU ของตนเป็นอุปกรณ์ที่มีชื่อ และผู้ดูแลให้สิทธิ์แก่รีโพซิทอรีตามชื่ออุปกรณ์ที่อนุญาตให้ใช้ รีโพซิทอรีที่ไม่มีสิทธิ์จะไม่ได้ GPU และ[ฟอร์ก](/th/docs/repositories) เริ่มต้นโดยไม่มีสิทธิ์ แม้ต้นฉบับจะมีก็ตาม

ชื่ออุปกรณ์เป็นไปตาม Container Device Interface (CDI) ที่ใช้ใน Docker 25 ขึ้นไป ในรูปแบบ `<vendor>/<class>=<device>` เช่น `nvidia.com/gpu=all`

## สิทธิ์ทำงานอย่างไร

รีโพซิทอรีแต่ละรายการรัน Docker daemon ของตัวเอง ซึ่งปฏิเสธทุกวิธีในการแนบฮาร์ดแวร์เข้ากับคอนเทนเนอร์ แฟล็กของ `docker run` จึงเข้าถึง GPU ไม่ได้ สิทธิ์อุปกรณ์คือช่องทางเดียว

- สิทธิ์หนึ่งรายการระบุอุปกรณ์เดียวอย่างเจาะจง: `nvidia.com/gpu=all` อนุญาตชื่อนั้น ไม่ใช่ `nvidia.com/gpu=0`
- มีผลกับคำขอ Docker ครั้งถัดไป โดยไม่ต้องรีสตาร์ต daemon
- ชื่อที่สะกดผิดจะถูกปฏิเสธตอนเขียนสิทธิ์
- ฟอร์กและสำเนาต้องมีสิทธิ์ของตัวเอง

## ตั้งค่าเครื่อง

`rdc machine setup <machine>` ตรวจหา GPU ของเครื่อง เมื่อมี GPU ของ NVIDIA การตั้งค่าจะติดตั้ง NVIDIA Container Toolkit และเผยแพร่อุปกรณ์ด้วย และรีเฟรชทุกครั้งที่ตั้งค่า จึงตามการเปลี่ยนไดรเวอร์ทัน

ชื่ออุปกรณ์:

- NVIDIA: `nvidia.com/gpu=all` และชื่อหนึ่งต่อการ์ด
- render node ใดก็ได้ โดยไม่ต้องมีซอฟต์แวร์ของผู้ผลิตบนโฮสต์: `rediacc.io/dri=renderD128`
- AMD: `rediacc.io/amd=gpu0` ต่อการ์ด หรือ `all` การประมวลผลของ AMD ต้องมีไลบรารี ROCm ในอิมเมจคอนเทนเนอร์

## แสดงรายการ ให้สิทธิ์ และเพิกถอน

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` แสดง GPU แต่ละตัวพร้อมชื่อ เวอร์ชันไดรเวอร์ หน่วยความจำ และแพลตฟอร์ม (native หรือ WSL) ชื่ออุปกรณ์ทุกชื่อที่ให้สิทธิ์ได้ และรีโพซิทอรีที่ถือแต่ละชื่อ เพิ่ม `-o json` เพื่อดูข้อมูลครบทั้งหมด ทั้ง `grant` และ `revoke` ใส่ `--device` ค่าต่างกันซ้ำได้

หลังให้สิทธิ์แล้ว `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` จะทำงานในรีโพซิทอรีนั้น หากไม่มีสิทธิ์จะถูกปฏิเสธ และข้อความจะระบุสิทธิ์ที่ขาด อุปกรณ์ที่ถูกเพิกถอนยังอยู่กับคอนเทนเนอร์ที่ถือไว้แล้วจนกว่าจะรีสตาร์ต

## สิทธิ์แต่เพียงผู้เดียว

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

สิทธิ์แต่เพียงผู้เดียวจองอุปกรณ์ให้รีโพซิทอรีเดียว: จะถูกปฏิเสธเมื่อมีรีโพซิทอรีอื่นถือชื่อนั้นอยู่ และการให้สิทธิ์ชื่อนั้นภายหลังจะถูกปฏิเสธตราบที่สิทธิ์นี้ยังอยู่ เป็นการจอง ไม่ใช่ตัวจัดตารางงาน คอนเทนเนอร์ภายในรีโพซิทอรีที่ได้สิทธิ์จึงยังใช้การ์ดร่วมกัน

## เครื่องมือบนโฮสต์ใน Rediaccfile

เครื่องมือบนโฮสต์ เช่น `nvidia-smi` ที่เรียกจาก `up()` หรือ `down()` ใช้สิทธิ์เดียวกัน หากไม่มีสิทธิ์ เครื่องมือจะล้มเหลวเพราะไม่มีอุปกรณ์ และ journal จะระบุคำสั่งให้สิทธิ์ เครื่องมือที่ต้องการมากกว่าตัวอุปกรณ์ต้องใช้สิทธิ์พาธ ดู [สิทธิ์และ capability](/th/docs/services-privileges)

## รูปแบบที่ยังถูกปฏิเสธ

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, อุปกรณ์ดิบ `/dev/dri` หรือ `/dev/kfd`, การ bind ใต้ `/dev` และกฎ device cgroup จะถูกปฏิเสธทั้งหมด ไม่ว่าจะมีสิทธิ์หรือไม่ ให้ใช้ชื่อ CDI แทน (`--device nvidia.com/gpu=all` หรือ `devices:` ใน compose หรือ `rediacc.io/dri=renderD128`) `group_add` ที่ใช้ `video` หรือ `render` จะรับไว้แต่ไม่ให้สิทธิ์ใดๆ

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

บน WSL2 ไดรเวอร์ของ Windows เป็นผู้ให้ GPU เครื่องรายงานแพลตฟอร์มเป็น `wsl` และการตั้งค่าจะเผยแพร่อุปกรณ์ NVIDIA ในรูปแบบของ WSL การอัปเดตไดรเวอร์บน Windows จะมีผลเมื่อรัน `rdc machine setup` ครั้งถัดไป การให้สิทธิ์ การแสดงรายการ และการเพิกถอนทำงานเหมือนบนเครื่อง native

## ที่เกี่ยวข้อง

- [สิทธิ์และ capability](/th/docs/services-privileges)
- [บริการ](/th/docs/services)
- [รีโพซิทอรี](/th/docs/repositories)
