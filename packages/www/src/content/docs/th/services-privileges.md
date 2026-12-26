---
title: "สิทธิ์และ capability"
description: "ฟังก์ชันใน Rediaccfile ทำอะไรได้ ผู้ดำเนินงานให้สิทธิ์เพิ่มได้อย่างไร และคอนเทนเนอร์ขอเลเบล capability ใดได้บ้าง"
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: th
sourceHash: "cdaecf96720e54a1"
---

# สิทธิ์และ capability

`up()` และ `down()` รันในฐานะผู้ใช้สากล (`rediacc`) ไม่ใช่ root ภายในแซนด์บ็อกซ์ที่จำกัดตำแหน่งที่อ่านและเขียนได้ สภาพแวดล้อมจัดเตรียมมาสำหรับฟังก์ชันโดยเฉพาะ ได้แก่ตัวแปรที่ระบุใน[บริการ](/th/docs/services) ค่า `REDIACC_SECRET_*` ของรีโพซิทอรี และ `PATH` ขั้นต่ำ ใช้ `sudo` ไม่ได้ในทุกกรณี เครื่องที่เคอร์เนลไม่มีแซนด์บ็อกซ์จะปฏิเสธการรัน `up()` และ `down()` และจะไม่รันแบบไม่มีการจำกัด

## สิ่งที่ล้มเหลวและวิธีแก้

เมื่อบรรทัดใดต้องการสิทธิ์มากกว่าค่าเริ่มต้น บรรทัดนั้นจะล้มเหลวพร้อมข้อผิดพลาดของแซนด์บ็อกซ์ journal และ CLI จะแสดงบรรทัดใน Rediaccfile ที่ตรงกันพร้อมคำสั่งให้สิทธิ์

| สิ่งที่ Rediaccfile ทำ | สิ่งที่เห็น | วิธีแก้ |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | ตัด `sudo` ออก ขั้นตอนนั้นไม่ต้องใช้ root อยู่แล้ว หรือไม่ก็ต้องได้รับสิทธิ์เพิ่ม |
| `chown` หรือ `rm -rf` ไดเรกทอรีที่คอนเทนเนอร์เป็นเจ้าของ | `Operation not permitted` | รันขั้นตอนนั้นในคอนเทนเนอร์ใช้ครั้งเดียวในฐานะ root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| เขียน `.env` หรือไฟล์อื่นในจุดเมานต์ | ทำได้ ไฟล์เป็นของผู้ใช้สากล | ไม่ต้องทำอะไร |
| อ่านพาธระบบที่ได้รับการป้องกันหรืออุปกรณ์แบบบล็อก | `Permission denied` | ขอให้ผู้ดำเนินงานให้สิทธิ์พาธ |
| อ่านข้อมูลลับแบบไฟล์โดยตรง | `Permission denied` | ใช้ `secrets:` ของ compose หรือข้อมูลลับแบบ env |
| `nvidia-smi` โดยไม่ได้รับสิทธิ์อุปกรณ์ | ไม่พบอุปกรณ์ | ให้สิทธิ์อุปกรณ์ ดู [GPU](/th/docs/gpu) |
| `sysctl -w` | `Permission denied` | ให้ผู้ดูแลระบบตั้งค่าบนเครื่องครั้งเดียว |

## ให้สิทธิ์เพิ่ม

มีเพียงผู้ดำเนินงานที่ให้สิทธิ์ได้ โดยทำจากภายนอกรีโพซิทอรี

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` เพิ่มหนึ่งพาธ เป็นแบบอ่านอย่างเดียว เว้นแต่ระบุ `:rw` เครื่องจะปฏิเสธพาธที่เข้าถึงรีโพซิทอรีอื่น ดาต้าสโตร์ หรือคอนฟิกของ Rediacc เอง
- `--root` รันฟังก์ชันในฐานะ root โดยไม่ลดสิทธิ์ การสำรองแบบ cold จะปฏิเสธรีโพซิทอรีลักษณะนี้
- เอเจนต์ให้ `--root` ไม่ได้ เว้นแต่ผู้ดำเนินงานตั้ง `REDIACC_ALLOW_GRAND_REPO` ไว้ก่อนเอเจนต์เริ่มทำงาน
- ฟอร์กเริ่มต้นโดยไม่มีสิทธิ์ใดที่ให้ไว้

## ประกาศสิ่งที่ Rediaccfile ต้องใช้

บรรทัดคอมเมนต์ใช้ระบุข้อกำหนด เป็นเพียงคำขอเท่านั้นและไม่ให้สิทธิ์ใด

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` เปรียบเทียบสิ่งที่ประกาศกับสิทธิ์ที่ให้ไว้ หากขาดรายการใด `up()` จะถูกปฏิเสธก่อนรันบรรทัดใดๆ และข้อความจะแสดงคำสั่งให้สิทธิ์ที่ต้องใช้ `down()` ไม่ตรวจสอบเรื่องนี้ การแก้คอมเมนต์จึงขวาง `repo down` ของผู้ดำเนินงานไม่ได้ `machine converge` จะข้ามรีโพซิทอรีลักษณะนี้ด้วยสถานะ `needs_lifecycle_grant`

## เลเบล capability

คอนเทนเนอร์เริ่มต้นด้วยชุด Linux capability ขั้นต่ำ บริการขอเพิ่มได้ด้วยเลเบลของ compose

| เลเบล | สิ่งที่ให้ | ใช้สำหรับ |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | การทำเช็กพอยต์และกู้คืนด้วย CRIU เวอร์ชันนี้ไม่รับ `--checkpoint` ดู [กฎการย้ายระบบขณะทำงาน](/th/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` และ `/dev/net/tun` | ไคลเอนต์ WireGuard ภายในคอนเทนเนอร์ |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

ทุกบริการใช้เครือข่ายของโฮสต์ จึงควรจำกัดอุโมงค์ WireGuard ไว้ใน network namespace ภายในคอนเทนเนอร์ เพื่อไม่ให้เปลี่ยนการกำหนดเส้นทางของโฮสต์ ตัวเลือกอย่าง `privileged: true` `pid: host` และ `ipc: host` จะถูกปฏิเสธไม่ว่าเลเบลจะระบุอย่างไร และ Docker daemon ของรีโพซิทอรีจะตอบด้วย `403`

## ที่เกี่ยวข้อง

- [บริการ](/th/docs/services)
- [GPU](/th/docs/gpu)
- [ความปลอดภัยของเอเจนต์ AI](/th/docs/ai-agents-safety)
