---
title: "การกำหนดค่า Hub"
description: "กำหนดค่าสภาพแวดล้อมของ Hub ด้วยเลเบล ได้แก่เส้นทาง เทมเพลตคอนเทนเนอร์ Docker แยกต่อผู้ใช้ ขีดจำกัด ฮุก การหมดเวลาเมื่อไม่ได้ใช้งาน และโหมดชั่วคราว"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: th
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

เมื่อตั้ง `rediacc.hub.docker=per-user` ผู้ใช้แต่ละคนจะได้ `dockerd` เฉพาะของตัวเอง ใช้งานได้ที่ `/var/run/docker.sock` ในคอนเทนเนอร์ของตน ผู้ใช้รัน `docker build` และ `docker run` ได้โดยไม่ต้องใช้คอนเทนเนอร์แบบ privileged หรือ Docker-in-Docker และมองไม่เห็นคอนเทนเนอร์หรืออิมเมจของผู้ใช้อื่น data-root คงอยู่ข้ามเซสชัน อิมเมจที่แคชไว้จึงยังอยู่หลังหมดเวลาเมื่อไม่ได้ใช้งาน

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
| `rediacc.hub.hook.on_create` | หลังสร้างคอนเทนเนอร์ รวมถึงหลังหมดเวลาเมื่อไม่ได้ใช้งาน |
| `rediacc.hub.hook.checkpoint.pre_dump` | ไม่ถูกเรียกในเวอร์ชันนี้ |
| `rediacc.hub.hook.checkpoint.post_restore` | ไม่ถูกเรียกในเวอร์ชันนี้ |

## การหมดเวลาเมื่อไม่ได้ใช้งาน

เมื่อคอนเทนเนอร์ไม่ได้ใช้งานนานกว่า `--idle-timeout` Hub จะนำคอนเทนเนอร์นั้นออกและหยุด daemon ของผู้ใช้ เวิร์กสเปซและโฟลเดอร์โฮมยังคงอยู่ ยกเว้นในโหมดชั่วคราว การเข้าใช้งานครั้งถัดไปจะสร้างคอนเทนเนอร์ใหม่ ไฟล์ในเวิร์กสเปซและในโฟลเดอร์โฮมยังอยู่ครบ แต่โปรแกรมที่กำลังรัน เซสชันเทอร์มินัล และสิ่งใดก็ตามที่ติดตั้งไว้ที่อื่นในคอนเทนเนอร์จะไม่มีแล้ว `--idle-timeout=0` ให้คอนเทนเนอร์รันต่อไปโดยไม่จำกัดเวลา

`--checkpoint` และเลเบล `rediacc.hub.checkpoint` ไม่มีผลในเวอร์ชันนี้

## โหมดชั่วคราว

`rediacc.hub.mode=ephemeral` ให้สภาพแวดล้อมที่สะอาดกับคอนเทนเนอร์ใหม่ทุกครั้ง เหมาะกับการสาธิต การฝึกอบรม หรือ CI เวิร์กสเปซอยู่บน RAM ไม่มีโฟลเดอร์โฮมที่คงอยู่ถาวร และไฟล์ทั้งหมดจะหายไปพร้อมกับคอนเทนเนอร์ ค่าเริ่มต้นคือ `persistent` ซึ่งเก็บเวิร์กสเปซและโฟลเดอร์โฮมไว้

## ที่เกี่ยวข้อง

- [Hub](/th/docs/hub)
- [OAuth ของ Hub](/th/docs/hub-oauth)
- [การดูแลระบบ Hub](/th/docs/hub-operations)
