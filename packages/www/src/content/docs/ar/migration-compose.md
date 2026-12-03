---
title: ترحيل ملفات Compose
description: "كيّف ملف docker-compose.yml لمستودع Rediacc: شبكات المضيف وأسماء الخدمات والربط التلقائي."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: ar
sourceHash: "fe55625706381a04"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# ترحيل ملفات Compose

يشغّل كل مستودع خدمة Docker خاصة به، وتتشارك خدماته فضاء أسماء شبكة المضيف مع عنوان loopback فريد لكل منها. يحتاج ملف compose المكتوب لـ Docker العادي إلى بعض الحذف قبل أن يعمل تحت `renet compose`. ولا حاجة إلى إضافة شيء.

## قبل وبعد

الملف التقليدي:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

ملف المستودع:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## ما الذي يتغير

1. **أزل تعيينات `ports:`.** تتجاهلها شبكة المضيف. لكشف خدمة عبر HTTP، أضف التسمية `rediacc.service_port`. ويستخدم تحويل TCP وUDP التسميتين `rediacc.tcp_ports` و`rediacc.udp_ports`.
2. **أزل `network_mode`.** يضبط `renet compose` شبكة المضيف على كل خدمة.
3. **أبقِ سياسات إعادة التشغيل.** تُعالج تلقائياً، ويستردّ مراقب الحاويات المتوقفة.
4. **اتصل باسم الخدمة.** يُحَل كل اسم خدمة إلى العنوان الصحيح داخل المستودع، مثل `postgres` أو `redis`. العناوين الخام في سلاسل الاتصال، خاصة المخزّنة في قواعد البيانات أو ملفات الإعدادات، تكسر عزل النسخ المتفرعة. أما الأسماء فتُحَل بشكل صحيح في كل نسخة متفرعة.
5. **اترك الربط كما هو.** تستطيع الخدمة الاستماع على `0.0.0.0` أو `localhost`؛ وتعيد النواة توجيه الربط إلى عنوان loopback الخاص بالخدمة. ولا تقع تعارضات منافذ بين المستودعات.

عنوان الخدمة متاح أيضاً باسم `{SERVICE}_IP`: اسم الخدمة بأحرف كبيرة، مع استبدال الشرطات بشرطات سفلية. الخدمة `listmonk-app` تصبح `LISTMONK_APP_IP`. والربط الصريح به اختياري.

## الإعدادات المحظورة

تُرفض `privileged: true` و`pid: host` و`ipc: host` وروابط تركيب المضيف إلى مسارات النظام. لا تضبط تسميات `rediacc.*` عدا تسميات المنافذ أعلاه، لأن الباقي يُحقن تلقائياً.

## فحص النتيجة

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

إذا تصرفت خدمة بشكل خاطئ، فتأكد من أنها بدأت عبر `renet compose` لا `docker compose`.

## ذات صلة

- [دليل الترحيل](/ar/docs/migration)
- [الخدمات](/ar/docs/services-networking) لتعيين العناوين
- [الشبكات](/ar/docs/networking) للمسارات والنطاقات
- [قواعد Rediacc](/ar/docs/rules-of-rediacc)
