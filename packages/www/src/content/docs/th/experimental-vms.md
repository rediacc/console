---
title: "VM ทดลอง"
description: "สร้างคลัสเตอร์ VM ในเครื่องสำหรับพัฒนาและทดสอบด้วย rdc ops"
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: th
sourceHash: "5b77a05c88b42191"
---

# VM ทดลอง

`rdc ops` สร้างคลัสเตอร์ขนาดเล็กของเครื่องเสมือนบนเครื่องทำงานของคุณ ไม่ต้องใช้ผู้ให้บริการคลาวด์ และใช้โครงสร้างพื้นฐานเดียวกับการทดสอบรวมระบบใน CI การใช้งานทั่วไปคือ ทดลองแพลตฟอร์มในสภาพแวดล้อมแยก ดีบักการกำหนดค่ารีโพซิทอรี และรันการทดสอบในเครื่อง

## แพลตฟอร์มที่รองรับ

| แพลตฟอร์ม | แบ็กเอนด์ | สถานะ |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | ทดสอบใน CI |
| macOS Intel | QEMU ร่วมกับ HVF | ทดสอบใน CI |
| Linux ARM64 | KVM (libvirt) | รองรับ แต่ไม่ได้ทดสอบใน CI |
| macOS Apple Silicon | QEMU ร่วมกับ HVF | รองรับ แต่ไม่ได้ทดสอบใน CI |
| Windows | Hyper-V | อยู่ในแผน |

VM แบบ KVM ใช้เครือข่ายแบบบริดจ์และได้ IP โดยตรงในช่วง `192.168.111.x` บน macOS QEMU ใช้เครือข่ายแบบ user-mode และ SSH เชื่อมต่อผ่านพอร์ตของ localhost ที่ส่งต่อไว้

## การติดตั้ง

1. ติดตั้งสิ่งที่ต้องมีก่อน หรือทำตามขั้นตอนด้วยตนเองด้านล่าง

   ```bash
   rdc ops setup
   ```

   ติดตั้งเองบน Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io` แล้วตามด้วย `sudo systemctl enable --now libvirtd` บน macOS: `brew install qemu cdrtools`

2. ตรวจสอบสิ่งที่ติดตั้ง คำสั่งจะรายงานว่าผ่านหรือไม่ผ่านสำหรับแต่ละรายการ

   ```bash
   rdc ops check
   ```

## สร้างและใช้คลัสเตอร์

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

`rdc ops up` แบบเต็มจะสร้างบริดจ์ (ID 1) และ worker สองเครื่อง (ID 11 และ 12) ส่วน `--basic` สร้างเฉพาะบริดจ์และ worker เครื่องแรก

## ตัวเลือกของ `rdc ops up`

| ตัวเลือก | ผล |
|---|---|
| `--basic` | บริดจ์และ worker หนึ่งเครื่อง |
| `--lite` | ข้ามการสร้าง VM ตั้งค่าเฉพาะคีย์ SSH |
| `--force` | สร้าง VM ที่มีอยู่ใหม่ |
| `--parallel` | สร้าง VM พร้อมกัน |
| `--skip-orchestration` | สร้างเฉพาะ VM ไม่มีบริการของ Rediacc |
| `--backend <kvm\|qemu>` | กำหนดแบ็กเอนด์เองแทนค่าที่ตรวจพบ |
| `--os <name>` | อิมเมจระบบปฏิบัติการ ค่าเริ่มต้น `ubuntu-24.04` |
| `--debug` | แสดงเอาต์พุตแบบละเอียด |

## ขนาด VM

บริดจ์มี 1 CPU, RAM 1024 MB และดิสก์ 8 GB ส่วน worker มีค่าเริ่มต้น 2 CPU, 4096 MB และ 16 GB ตัวแปรต่อไปนี้ใช้กำหนดขนาด worker เอง

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `VM_CPU` | 2 | จำนวนคอร์ CPU ต่อ worker |
| `VM_RAM` | 4096 | RAM หน่วย MB ต่อ worker |
| `VM_DSK` | 16 | ดิสก์หน่วย GB ต่อ worker |
| `VM_NET_BASE` | `192.168.111` | คำนำหน้าเครือข่าย (เฉพาะ KVM) |
| `RENET_DATA_DIR` | โฟลเดอร์ที่ซ่อนอยู่ในโฮมไดเรกทอรี | ตำแหน่งของดิสก์และการกำหนดค่าของ VM |

## การแก้ปัญหา

เพิ่ม `--debug` ในคำสั่งใดก็ได้เพื่อดูเอาต์พุตแบบละเอียด

- **ใช้ KVM ไม่ได้:** ตรวจว่ามี `/dev/kvm` เปิดใช้ virtualization ในเฟิร์มแวร์ และโหลด `kvm_intel` หรือ `kvm_amd` ด้วย `modprobe`
- **libvirtd ไม่ทำงาน:** `sudo systemctl enable --now libvirtd`
- **ไม่มี QEMU บน macOS:** `brew install qemu cdrtools`
- **VM ไม่เริ่มทำงาน:** ตรวจพื้นที่ว่างบนดิสก์ที่เก็บดิสก์ของ VM (ค่าเริ่มต้นคือดิสก์ของโฮมไดเรกทอรี) รัน `rdc ops check` จากนั้น `rdc ops down` และ `rdc ops up --force`

## ที่เกี่ยวข้อง

- [ข้อกำหนดของระบบ](/th/docs/requirements)
- [CLI และเอเจนต์บนเซิร์ฟเวอร์](/th/docs/cli-and-server-agent)
- [คลัสเตอร์ Kubernetes](/th/docs/kubernetes-clusters)
