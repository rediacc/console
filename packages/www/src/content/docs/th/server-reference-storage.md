---
title: "ข้อมูลอ้างอิงเซิร์ฟเวอร์: พื้นที่จัดเก็บข้อมูล"
description: "แบ็กเอนด์ของดาต้าสโตร์บนเซิร์ฟเวอร์: ดิสก์ในเครื่องหรือ Ceph ต้นทุนของฟอร์กในแต่ละแบบ และคำสั่งติดตั้งใช้งานสำหรับโหนดของคลัสเตอร์"
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: th
sourceHash: "fbbb0debae14fc8c"
---

# ข้อมูลอ้างอิงเซิร์ฟเวอร์: พื้นที่จัดเก็บข้อมูล

ดาต้าสโตร์เก็บรีโพซิทอรีของเครื่อง อาจเป็นแบบในเครื่อง คืออยู่บนดิสก์ของเครื่องเองซึ่งเป็นค่าเริ่มต้น หรือใช้คลัสเตอร์ Ceph ภายนอกเป็นแบ็กเอนด์ เลือกแบ็กเอนด์ตอนสร้างดาต้าสโตร์ คำสั่งรีโพซิทอรีทำงานเหมือนกันทั้งสองแบบ ภาพรวมคำสั่งดู[ข้อมูลอ้างอิงเซิร์ฟเวอร์: คำสั่ง](/th/docs/server-reference-commands)

## สร้างดาต้าสโตร์

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

ตัวเลือกและคำสั่งย้ายกับเลิกใช้อยู่ใน[ดาต้าสโตร์](/th/docs/setup-datastore)

## ฟอร์กต่างกันอย่างไร

- **ในเครื่อง:** แต่ละรีโพซิทอรีฟอร์กแยกกันด้วย `rdc repo fork`
- **Ceph:** รีโพซิทอรีฟอร์กแบบเดียวกัน และยังฟอร์กดาต้าสโตร์ทั้งหมดในคราวเดียวได้ด้วย `rdc datastore fork {datastore} --tag {tag}`

ทั้งสองแบบ ฟอร์กใช้ข้อมูลที่ไม่เปลี่ยนร่วมกับต้นฉบับ จึงพร้อมใช้ในไม่กี่วินาทีไม่ว่าจะมีขนาดเท่าใด และใช้ดิสก์เพิ่มเฉพาะเมื่อมีการเปลี่ยนแปลง ดูหลักการได้ที่[สถาปัตยกรรม](/th/docs/architecture)

ทั้งสองแบ็กเอนด์ ทุกรีโพซิทอรีถูกเข้ารหัสด้วยคีย์ของตัวเอง โวลุ่ม Ceph ที่อยู่ข้างใต้ไม่ได้ถูกเข้ารหัสซ้ำอีกชั้น หน่วยความจำของโหนดบนแบ็กเอนด์ Ceph เป็นไปตามการปรับแต่งของคลัสเตอร์ Ceph เอง เครื่องที่สองแนบดาต้าสโตร์เดียวกันแบบอ่านอย่างเดียวได้ ซึ่งเหมาะกับการขยายที่เน้นการอ่าน

## แพ็กเกจ Ceph บน openSUSE Leap

บน openSUSE Leap 16.0 Rediacc ติดตั้งบิลด์ `ceph-common` และ `cephadm` ที่ตรึงเวอร์ชันไว้จากคลัง OBS ต้นทาง OBS เก็บเฉพาะบิลด์ล่าสุด บิลด์ที่ตรึงไว้จึงหายไปเมื่อ OBS บิลด์ใหม่ หากต้องการติดตั้งจากสำเนา ให้ใส่ URL หนึ่งรายการในบรรทัดแรกของ `/etc/rediacc/ceph-zypper-mirror`

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

มิเรอร์ต้องให้บริการคลัง OBS โดยไม่ดัดแปลง เพราะการตรวจลายเซ็นยังเปิดอยู่ คลังที่ลงลายเซ็นใหม่จะถูกปฏิเสธ ตัวแปรสภาพแวดล้อม `REDIACC_CEPH_ZYPPER_MIRROR` ใช้แทนค่าในไฟล์ และค่าที่ไม่ถูกต้องจะถูกละเว้นโดยมีบรรทัดในล็อก

## โหนดของคลัสเตอร์

ไม่ต้องพิมพ์สิ่งใดบนโหนดของคลัสเตอร์ `rdc repo up` นำไฟล์ในโฟลเดอร์ `manifests/` ของรีโพซิทอรีไปใช้กับ namespace ของรีโพซิทอรี หากต้องการใช้ `kubectl` ให้รันบนเครื่องทำงานด้วย kubeconfig ของคลัสเตอร์:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

ขั้นตอนการทำงานของผู้ใช้อยู่ใน [Kubernetes](/th/docs/kubernetes) ซึ่งสั่งด้วย `rdc cluster` และคำสั่งรีโพซิทอรี

## ที่เกี่ยวข้อง

- [ข้อมูลอ้างอิงเซิร์ฟเวอร์](/th/docs/server-reference)
- [แพลตฟอร์ม Kubernetes](/th/docs/kubernetes-platform)
- [การตั้งค่าเครื่อง](/th/docs/setup)
