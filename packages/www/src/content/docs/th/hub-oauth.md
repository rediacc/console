---
title: "OAuth ของ Hub"
description: "เชื่อมต่อ Hub กับผู้ให้บริการ OAuth2 เช่น Nextcloud, Keycloak หรือ GitHub"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: th
sourceHash: "442892003ed3dd89"
---

# OAuth ของ Hub

Hub ทำงานกับผู้ให้บริการ OAuth2 มาตรฐานได้ทุกราย การตั้งค่าเป็นตัวแปรสภาพแวดล้อมใน `hub/.env` ซึ่งอยู่ข้างบริการ Hub วิธีติดตั้งดูที่ [Hub](/th/docs/hub)

## ตัวแปร

| ตัวแปร | ความหมาย | จำเป็น |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | client ID ของ OAuth2 | ใช่ |
| `HUB_OAUTH_CLIENT_SECRET` | client secret ของ OAuth2 | ใช่ |
| `HUB_OAUTH_AUTHORIZE_URL` | เอนด์พอยต์ authorize ของผู้ให้บริการ | ใช่ |
| `HUB_OAUTH_TOKEN_URL` | เอนด์พอยต์ token ของผู้ให้บริการ | ใช่ |
| `HUB_OAUTH_USERINFO_URL` | เอนด์พอยต์ userinfo ของผู้ให้บริการ | ใช่ |
| `HUB_OAUTH_USERINFO_PATH` | เส้นทางแบบจุดไปยังชื่อผู้ใช้ใน JSON ของ userinfo | ใช่ |
| `HUB_OAUTH_REDIRECT_URI` | กำหนด URL สำหรับเรียกกลับเอง ถ้าว่างจะคำนวณให้ | ไม่ |
| `HUB_OAUTH_SCOPES` | scope เพิ่มเติม คั่นด้วยช่องว่าง | ไม่ |
| `HUB_SESSION_SECRET` | สตริงเลขฐานสิบหกสำหรับลงลายเซ็นคุกกี้เซสชัน ยาว 32 ไบต์ขึ้นไป | แนะนำ |
| `HUB_ALLOWED_GROUPS` | กลุ่มที่สมาชิกลงชื่อเข้าใช้ได้ คั่นด้วยจุลภาค ใช้ `*` เพียงค่าเดียวสำหรับทุกคน | ใช่ |
| `HUB_OAUTH_GROUPS_PATH` | เส้นทางแบบจุดไปยังกลุ่มใน JSON ของ userinfo ค่าเริ่มต้นคือ `groups` ที่อยู่ข้างชื่อผู้ใช้ | ไม่ |
| `HUB_ADMIN_USERS` | ชื่อผู้ใช้ของผู้ดูแลระบบ คั่นด้วยจุลภาค | ไม่ |

เส้นทาง userinfo คือเส้นทางคั่นด้วยจุดเข้าไปในคำตอบ JSON สำหรับ `{"ocs":{"data":{"id":"alice"}}}` ให้ใช้ `ocs.data.id`

## การตั้งค่าของผู้ให้บริการ

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

การลงชื่อเข้าใช้กับผู้ให้บริการเพียงอย่างเดียวยังไม่พอ Hub ให้ผู้ใช้เข้าได้เฉพาะเมื่อกลุ่มใดกลุ่มหนึ่งของผู้ใช้อยู่ใน `HUB_ALLOWED_GROUPS` โดยอ่านกลุ่มจากการตอบกลับของ userinfo ซึ่งค่าเริ่มต้นคือฟิลด์ `groups` ที่อยู่ข้างชื่อผู้ใช้ หากไม่มี `HUB_ALLOWED_GROUPS` การลงชื่อเข้าใช้ทุกครั้งจะถูกปฏิเสธ ค่า `*` เพียงค่าเดียวจะให้ทุกคนที่ลงชื่อเข้าใช้กับผู้ให้บริการได้เข้า Hub ได้

GitHub ไม่ส่งกลุ่มมาในการตอบกลับนี้ ชื่อกลุ่มจึงใช้กับ GitHub ไม่ได้ และ `*` จะให้บัญชี GitHub ทุกบัญชีเข้าได้ เมื่อต้องจำกัดการเข้าถึง ให้ใช้ผู้ให้บริการที่ส่งกลุ่มมาด้วย

การลงชื่อเข้าใช้มีอายุไม่เกิน 24 ชั่วโมง และจะสิ้นสุดเร็วกว่านั้นเมื่อลงชื่อออก เมื่อใช้ `sudo renet hub signout <username>` หรือ `--all` หรือเมื่อ Hub รีสตาร์ตโดยมีการตั้งค่าการลงชื่อเข้าใช้ที่เปลี่ยนไป การรีสตาร์ตแบบอื่นไม่ทำให้ใครถูกลงชื่อออก

การลบผู้ใช้ออกจากผู้ให้บริการจะมีผลเมื่อผู้ใช้นั้นลงชื่อเข้าใช้ครั้งถัดไป [การดูแลระบบ Hub](/th/docs/hub-operations) แสดงวิธีสิ้นสุดการเข้าถึงทันที

ตั้งค่า `HUB_ALLOWED_GROUPS` ใน `hub/.env` ก่อน จากนั้นอัปเดตเอเจนต์ด้วย `rdc machine setup <machine>`

## ที่เกี่ยวข้อง

- [Hub](/th/docs/hub)
- [การกำหนดค่า Hub](/th/docs/hub-configuration)
- [การดูแลระบบ Hub](/th/docs/hub-operations)
