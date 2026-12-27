---
title: "Hub"
description: "ให้ผู้ใช้แต่ละคนมีสภาพแวดล้อมคอนเทนเนอร์ที่ยืนยันตัวตนและแยกจากกัน พร้อม Docker daemon ของตัวเอง เริ่มเมื่อต้องการและนำออกเมื่อไม่ใช้งาน โดยเวิร์กสเปซยังคงอยู่"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: th
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub ให้สภาพแวดล้อมแบบคอนเทนเนอร์แยกรายผู้ใช้หลังการลงชื่อเข้าใช้ด้วย OAuth2 ผู้ใช้เปิด URL เดียว ยืนยันตัวตนกับผู้ให้บริการ OAuth2 ใดก็ได้ แล้วเข้าสู่คอนเทนเนอร์ส่วนตัว คอนเทนเนอร์เริ่มเมื่อต้องการ ผู้ใช้แต่ละคนได้ Docker daemon ที่แยกจากกัน และคอนเทนเนอร์ที่ไม่ใช้งานจะถูกนำออก ส่วนเวิร์กสเปซของคอนเทนเนอร์นั้นยังคงอยู่

Hub กำหนดค่าทั้งหมดผ่านเลเบลบนบริการหนึ่งใน `docker-compose.yml` ของรีโพซิทอรี และทำงานเป็นบริการบนโฮสต์ ติดตั้งบนเครื่องด้วย `sudo renet hub install` ซึ่งเป็นคำสั่งของเอเจนต์ Rediacc บนเครื่อง

## วิธีทำงาน

1. ผู้ใช้เปิด `code.example.com` หรือคำนำหน้าอื่นใดที่กำหนดไว้
2. หากไม่มีคุกกี้เซสชัน Hub จะส่งต่อไปยังผู้ให้บริการ OAuth2
3. หลังลงชื่อเข้าใช้ Hub จะหาคอนเทนเนอร์ของผู้ใช้ หากยังไม่มี จะสร้าง Docker daemon เฉพาะและเริ่มคอนเทนเนอร์
4. คำขอจะถูกส่งผ่านพร็อกซีไปยังคอนเทนเนอร์นั้น
5. เมื่อพ้นเวลาที่ไม่ใช้งาน คอนเทนเนอร์จะถูกนำออกและ daemon ของผู้ใช้จะหยุดเพื่อคืนหน่วยความจำ เวิร์กสเปซและโฟลเดอร์โฮมยังคงอยู่ การเข้าใช้งานครั้งถัดไปจะสร้างคอนเทนเนอร์ใหม่ ไฟล์ในเวิร์กสเปซและในโฟลเดอร์โฮมยังอยู่ครบ แต่โปรแกรมที่กำลังรัน เซสชันเทอร์มินัล และสิ่งใดก็ตามที่ติดตั้งไว้ที่อื่นในคอนเทนเนอร์จะไม่มีแล้ว

## ตั้งค่า Hub

1. เพิ่มบริการ Hub ลงใน `docker-compose.yml` ของรีโพซิทอรี เลเบล `rediacc.install_as=systemd` ทำให้รันเป็นบริการบนโฮสต์ ซึ่ง daemon รายผู้ใช้ต้องการ:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   แต่ละเส้นทางต้องมี Traefik router ของตัวเองที่ชี้ไปยังพอร์ตของ Hub คือ 7112

2. ใส่การตั้งค่า OAuth2 และ `HUB_DOMAIN` ลงใน `hub/.env` (ดู [OAuth ของ Hub](/th/docs/hub-oauth)) ตั้ง `HUB_ALLOWED_GROUPS` ในไฟล์เดียวกันเป็นกลุ่มที่สมาชิกลงชื่อเข้าใช้ได้ คั่นด้วยจุลภาค หากไม่ตั้ง Hub จะปฏิเสธการลงชื่อเข้าใช้ทุกครั้ง
3. เริ่มรีโพซิทอรีหนึ่งครั้งด้วย `rdc repo up` จากนั้นติดตั้งบริการบนโฮสต์บนเครื่องในฐานะ root ให้รันคำสั่งในโฟลเดอร์ของไฟล์ compose เพราะคำสั่งอ่านการตั้งค่าของรีโพซิทอรีจากที่นั่น:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` นำการตั้งค่าที่เชลล์มีอยู่แล้วไปด้วย เพราะ `sudo` อย่างเดียวจะทิ้งค่าเหล่านั้น เมื่อขาดการตั้งค่าที่ Hub จำเป็นต้องมีจึงจะเริ่มได้ คำสั่งจะระบุชื่อการตั้งค่านั้นและไม่เขียนอะไรเลย มิฉะนั้นคำสั่งจะเริ่ม Hub ด้วย

## คำสั่ง

| คำสั่ง | วัตถุประสงค์ |
|---|---|
| `sudo renet hub install <compose-file>` | สร้างบริการบนโฮสต์สำหรับบริการที่เป็น `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | ลบบริการ data-root ของผู้ใช้ยังถูกเก็บไว้ |
| `sudo renet hub gc <workspace-dir>` | ลบ data-root รายผู้ใช้ที่ถูกทิ้งไว้ (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | สถานะแบบ JSON ของคอนเทนเนอร์ทั้งหมด |
| `sudo renet hub stop <username>` | หยุดคอนเทนเนอร์ของผู้ใช้หนึ่งคน |
| `sudo renet hub signout <username>` | สิ้นสุดการลงชื่อเข้าใช้ของผู้ใช้หนึ่งคนทันที ใช้ `--all` แทนชื่อผู้ใช้เพื่อสิ้นสุดการลงชื่อเข้าใช้ทั้งหมด |

## แฟล็กตอนเริ่ม

| แฟล็ก | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `--idle-timeout` | `30m` | นำคอนเทนเนอร์ที่ไม่ใช้งานนานกว่านี้ออก เวิร์กสเปซและโฟลเดอร์โฮมยังคงอยู่ |
| `--max-containers` | `30` | จำนวนคอนเทนเนอร์พร้อมกันสูงสุด |
| `--checkpoint` | ปิด | ไม่มีผลในเวอร์ชันนี้ คอนเทนเนอร์ที่ไม่ใช้งานจะถูกนำออก และเวิร์กสเปซยังคงอยู่ |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | อิมเมจที่ใช้เมื่อไม่มีเลเบลกำหนด |
| `--port` | `7112` | พอร์ตที่ Hub ฟัง |

## ที่เกี่ยวข้อง

- [การกำหนดค่า Hub](/th/docs/hub-configuration): เทมเพลต ขีดจำกัด ฮุก และโหมด
- [OAuth ของ Hub](/th/docs/hub-oauth): การตั้งค่าผู้ให้บริการ
- [การดูแลระบบ Hub](/th/docs/hub-operations): แดชบอร์ด บันทึกการตรวจสอบ และการล้างข้อมูล
- [เครือข่าย](/th/docs/networking)
- [สภาพแวดล้อมสำหรับพัฒนา](/th/docs/development-environments)
