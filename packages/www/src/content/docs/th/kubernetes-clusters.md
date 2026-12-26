---
title: "คลัสเตอร์ Kubernetes"
description: "ประกาศ จัดเตรียม ปรับขนาด ทำสแนปช็อต และลบคลัสเตอร์ด้วย rdc cluster"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: th
sourceHash: "cb5828c9e951fc17"
---

# คลัสเตอร์ Kubernetes

คลัสเตอร์คือชุดของ node pool ที่มีชื่อและอยู่บนเครือข่ายส่วนตัว ขั้นแรกประกาศคลัสเตอร์ในคอนฟิก แล้วจึงจัดเตรียมเครื่องภายหลัง หน้านี้อธิบายคำสั่งตลอดวงจรการใช้งาน เรื่องโมเดลและฟอร์กดูที่ [Kubernetes](/th/docs/kubernetes)

## สร้างคลัสเตอร์

1. ประกาศคลัสเตอร์และ pool ของคลัสเตอร์ ขั้นนี้ยังไม่จัดเตรียมสิ่งใด:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   ข้อกำหนดของ pool เขียนเป็น `name:role:count[:size]` บทบาทมี `ceph`, `k8s-server`, `k8s-agent` และ `hyperconverged` คลัสเตอร์หนึ่งมีเซิร์ฟเวอร์ควบคุมเครื่องเดียว หากประกาศไว้หลายเครื่อง จะติดตั้งเฉพาะเครื่องแรก โหนดแบบ hyperconverged รันพื้นที่จัดเก็บข้อมูลและ Kubernetes ร่วมกัน ต้องเลือกใช้อย่างชัดเจน เพราะทั้งสองส่วนแย่งหน่วยความจำกัน

2. จัดเตรียมเครื่อง ติดตั้งเอเจนต์ Rediacc บนแต่ละเครื่อง แล้วติดตั้งส่วนประกอบต่างๆ โดยเริ่มจาก Ceph:

   ```bash
   rdc cluster create prod
   ```

ผู้ให้บริการคลาวด์จัดเตรียมผ่าน OpenTofu เช่นเดียวกับ `rdc machine provision` ส่วน `--provider kvm` สร้างคลัสเตอร์ทดสอบบนคอมพิวเตอร์ของคุณ (ดู [VM ทดลอง](/th/docs/experimental-vms))

## ตรวจดูและเปลี่ยนแปลงคลัสเตอร์

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

pool แบบ `k8s-agent` ปรับขนาดได้ทันทีโดยไม่ต้องสร้างใหม่ การเพิ่มขนาด pool ด้วยวิธีนี้ตอนนี้ใช้ได้เฉพาะกับ `--provider kvm` สำหรับผู้ให้บริการคลาวด์ ให้สร้างเครื่องก่อน แล้วเพิ่มด้วย `rdc cluster join` การเพิ่มขนาด pool แบบ `ceph` ทำด้วย cephadm โดยตรง

## รับ kubeconfig

```bash
rdc cluster kubeconfig prod
```

kubeconfig จะถูกดึงผ่าน SSH เมื่อต้องใช้ และแคชไว้บนคอมพิวเตอร์ของคุณโดยให้สิทธิ์เฉพาะเจ้าของ ไม่ถูกเก็บในไฟล์คอนฟิก

## ทำสแนปช็อตคลัสเตอร์

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

สแนปช็อตครอบคลุมดาต้าสโตร์ที่ใช้ Ceph ทั้งหมด ณ ขณะเดียวกัน และไม่หยุดอะไรเลย ความสอดคล้องเป็นแบบ crash-consistent หากต้องการให้การเขียนข้อมูลรายการใดรวมอยู่ด้วย ให้ sync รายการนั้นก่อน ดาต้าสโตร์บนแบ็กเอนด์แบบ local จะแสดงในรายการว่าอยู่นอกสแนปช็อต

## ที่เกี่ยวข้อง

- [Kubernetes](/th/docs/kubernetes)
- [แพลตฟอร์ม Kubernetes](/th/docs/kubernetes-platform)
- [การตั้งค่าเครื่อง](/th/docs/setup)
