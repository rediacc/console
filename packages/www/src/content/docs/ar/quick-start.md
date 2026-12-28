---
title: البدء السريع
description: ثبّت rdc، وأضف خادماً، وشغّل خدمة حاويات في مستودع مشفّر.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: ar
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# البدء السريع

يشغّل Rediacc بيئات حاويات مشفّرة ومعزولة على خوادم يملكها العميل. المستودع ملف مشفّر واحد على القرص؛ وعند تركيبه يصبح مجلداً بخدمة Docker وبيانات تطبيق خاصة به. تنتقل هذه الصفحة من محطة عمل جديدة إلى خدمة تعمل ونسخة متفرعة منها.

تدخل أداتان. `rdc` هو CLI على محطة العمل. ووكيل Rediacc يعمل على الخادم ويثبّته `rdc machine setup`، فلا يُثبَّت شيء على الخادم يدوياً.

## تثبيت CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

يفحص `rdc doctor` سلسلة الأدوات ومفتاح SSH. يغطي [التثبيت](/ar/docs/installation) نظام Windows ومديري الحزم وDocker؛ ومتطلبات الخادم في [المتطلبات](/ar/docs/requirements).

## امنح rdc مفتاح SSH

يجب أن يثق الخادم بالمفتاح العام لمحطة العمل.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## إضافة الخادم وإعداده

إذا كان لديك حساب، فشغّل `rdc auth login` ثم [`rdc vault enable`](/ar/docs/config-storage-sync) قبل إضافة خادم. بعدها تعرض بوابة الحساب خوادم هذا الحاسوب وتطبيقاته.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

يفحص الإعداد مفاتيح المضيف ويثبّت وكيل Rediacc وينشئ مخزن البيانات المشفّر. الخيارات في [إعداد الجهاز](/ar/docs/setup).

## إنشاء مستودع وتشغيله

1. أنشئ مستودعاً بحجم 2 GB. يُركَّب وتبدأ خدمة Docker الخاصة به:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. اسرد القوالب وطبّق واحداً. يحتاج المستودع إلى `docker-compose.yml` و`Rediaccfile` قبل أن يبدأ أي شيء:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. شغّل الخدمات، ثم افحص الحالة:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

يركّب `repo up` المستودع عند الحاجة.

## العمل داخل المستودع

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

يفتح VS Code والطرفية داخل صندوق رمل المستودع، حيث يسرد `docker ps` حاويات هذا المستودع فقط. وينقل النفق منفذ حاوية إلى `localhost`. نقل الملفات والمزيد من الخيارات في [الأدوات](/ar/docs/tools).

## تفرّع المستودع

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

النسخة المتفرعة نسخة معزولة تتشارك البيانات غير المتغيرة مع الأصل، فتكون جاهزة في ثوانٍ مهما كان حجم المستودع. وهي مكان آمن لاختبار ترحيل أو ترقية. وحذفها يترك الأصل دون مساس.

## النسخ الاحتياطي والنقل

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

تذهب اللقطات إلى مخزن الأجزاء وتحتاج إلى خادم حسابات ومستودع مرخّص. وينسخ `repo push` مستودعاً إلى جهاز آخر. راجع [النسخ الاحتياطي والاستعادة](/ar/docs/backup-restore) للجداول والاحتفاظ والاستعادة.

## ذات صلة

- [المستودعات](/ar/docs/repositories) لتغيير الحجم والتفرّع والترقية
- [الخدمات](/ar/docs/services) لـ Rediaccfile
- [الشبكات](/ar/docs/networking) للنطاقات وTLS
- [البنية](/ar/docs/architecture) لنموذج العزل
- [دليل الترحيل](/ar/docs/migration) لجلب مشروع قائم
- [قواعد Rediacc](/ar/docs/rules-of-rediacc) قبل أول نشر إنتاجي
- [استكشاف الأخطاء](/ar/docs/troubleshooting)
