---
title: "การกำหนดค่า Hub"
description: "กำหนดค่าสภาพแวดล้อมของ Hub ด้วยเลเบล ได้แก่เส้นทาง เทมเพลตคอนเทนเนอร์ Docker แยกต่อผู้ใช้ ขีดจำกัด ฮุก เช็กพอยต์ และโหมดชั่วคราว"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: th
sourceHash: "9f048aa92252b14f"
---

# การกำหนดค่า Hub

พฤติกรรมทั้งหมดของ Hub ตั้งด้วยเลเบลบนบริการ Hub ข้อมูลลับต้องอยู่ใน `hub/.env` เท่านั้น ห้ามใส่ในเลเบล สำหรับการติดตั้ง ดู [Hub](/th/docs/hub)

## เส้นทาง

`rediacc.hub.route.<prefix>=<port>` จับคู่ `<prefix>.<domain>` กับพอร์ตบนคอนเทนเนอร์ของผู้ใช้

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

แต่ละ prefix ยังต้องมีเราเตอร์ Traefik ที่ชี้ไปยังพอร์ตของ Hub ด้วย

## เทมเพลตคอนเทนเนอร์

| เลเบล | ความหมาย | ค่าเริ่มต้น |
|---|---|---|
| `rediacc.hub.image` | อิมเมจคอนเทนเนอร์ | แฟล็ก `--container-image` |
| `rediacc.hub.command` | คำสั่งเริ่มต้น ใช้กับ `bash -c` ได้ | ไม่มี |
| `rediacc.hub.user` | ผู้ใช้ในคอนเทนเนอร์ แนะนำให้ไม่ใช่ root | `vscode` |
| `rediacc.hub.workspace` | จุดเมานต์เวิร์กสเปซ | `/workspace` |
| `rediacc.hub.shm_size` | หน่วยความจำที่ใช้ร่วมกัน หน่วยเป็นไบต์ | 1 GB |
| `rediacc.hub.docker` | `per-user` ให้ผู้ใช้แต่ละคนมี Docker daemon เฉพาะของตัวเอง | ไม่มี |

คำสั่งใช้ `__SERVICE_IP__` (หรือ `${SERVICE_IP}`) แทนที่อยู่ของตัวคอนเทนเนอร์ได้ รูปแบบ `__` ช่วยป้องกันไม่ให้ compose ขยายค่าก่อนเวลา

## Docker แยกต่อผู้ใช้

เมื่อตั้ง `rediacc.hub.docker=per-user` ผู้ใช้แต่ละคนจะได้ `dockerd` เฉพาะของตัวเอง ใช้งานได้ที่ `/var/run/docker.sock` ในคอนเทนเนอร์ของตน ผู้ใช้รัน `docker build` และ `docker run` ได้โดยไม่ต้องใช้คอนเทนเนอร์แบบ privileged หรือ Docker-in-Docker และมองไม่เห็นคอนเทนเนอร์หรืออิมเมจของผู้ใช้อื่น data-root คงอยู่ข้ามเซสชัน อิมเมจที่แคชไว้จึงยังอยู่หลังการทำเช็กพอยต์ตอนไม่ได้ใช้งาน

## ขีดจำกัด

| เลเบล | ตัวอย่าง | ใช้กับ |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 คอร์) | คอนเทนเนอร์และ daemon ของผู้ใช้ |
| `rediacc.hub.limits.memory` | `8G` | คอนเทนเนอร์และ daemon ของผู้ใช้ |

## หลายเทมเพลต

ผู้ใช้เลือกเทมเพลตตอนลงชื่อเข้าใช้ด้วย `https://code.example.com/_hub/login?template=python` การเปลี่ยนเทมเพลตในการลงชื่อเข้าใช้ครั้งถัดไปจะสร้างคอนเทนเนอร์ใหม่ เทมเพลตกำหนดด้วย `rediacc.hub.templates.<name>.<field>` โดยฟิลด์ได้แก่ `image` `command` และ `user` ส่วน `rediacc.hub.template` ระบุเทมเพลตเริ่มต้น

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

เลเบลแบบแบน `rediacc.hub.image` และ `rediacc.hub.command` กำหนดเทมเพลตเริ่มต้นโดยนัย

## ฮุกตามวงจรการทำงาน

ฮุกรันในคอนเทนเนอร์ในฐานะผู้ใช้ของคอนเทนเนอร์

| เลเบล | รันเมื่อ |
|---|---|
| `rediacc.hub.hook.on_create` | หลังสร้างคอนเทนเนอร์ครั้งแรก |
| `rediacc.hub.hook.checkpoint.pre_dump` | ก่อนทำเช็กพอยต์ เพื่อหยุดโปรเซสที่ทำเช็กพอยต์ไม่ได้ (X server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | หลังกู้คืน เพื่อเริ่มโปรเซสเหล่านั้นใหม่ |

## เช็กพอยต์และการหมดเวลาเมื่อไม่ได้ใช้งาน

เริ่ม Hub ด้วย `--checkpoint` และ `--idle-timeout` ที่ไม่เป็นศูนย์ คอนเทนเนอร์ที่ไม่ได้ใช้งานจะถูกทำเช็กพอยต์ และ daemon ของผู้ใช้จะหยุด การลงชื่อเข้าใช้ครั้งถัดไปจะกู้คืนไฟล์ที่เปิดอยู่ โปรเซส และเซสชันเทอร์มินัลภายในไม่กี่วินาที หากการทำเช็กพอยต์ของผู้ใช้คนใดล้มเหลวติดต่อกันสามครั้ง Hub จะเปลี่ยนไปใช้วิธีหยุดและสร้างคอนเทนเนอร์ของผู้ใช้คนนั้นใหม่แทน `--idle-timeout=0` ให้คอนเทนเนอร์รันต่อไปโดยไม่จำกัดเวลา

## โหมดชั่วคราว

`rediacc.hub.mode=ephemeral` ให้สภาพแวดล้อมที่สะอาดทุกครั้งที่ลงชื่อเข้าใช้ เหมาะกับการสาธิต การฝึกอบรม หรือ CI เวิร์กสเปซอยู่บน RAM และคอนเทนเนอร์จะถูกนำออกเมื่อหยุด ค่าเริ่มต้นคือ `persistent` ซึ่งเก็บเวิร์กสเปซไว้

## ที่เกี่ยวข้อง

- [Hub](/th/docs/hub)
- [OAuth ของ Hub](/th/docs/hub-oauth)
- [การดูแลระบบ Hub](/th/docs/hub-operations)
