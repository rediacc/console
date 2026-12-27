---
title: الأدوات
description: زامن الملفات وافتح الطرفيات وحوّل المنافذ واربط VS Code بالأجهزة والمستودعات عبر SSH.
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: ar
sourceHash: "968cd9b127ce6f47"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# الأدوات

تغطي هذه الأوامر العمل اليومي على الأجهزة والمستودعات: ينقل `repo sync` الملفات، ويفتح `term` الصدفات، ويصل `repo logs` و`repo exec` إلى الحاويات، ويفتح `vscode` محرراً. وكلها تعمل عبر SSH. التحديثات الذاتية لـ CLI في [التثبيت](/ar/docs/installation).

## مزامنة الملفات

يستخدم `repo sync` الأداة rsync عبر SSH. المسارات البعيدة نسبية إلى تركيب المستودع.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

يقبل `--local` عدة مسارات عند الرفع. و`--remote` و`--remote-file` متنافيان، ويقبل `--remote-file` ملفاً محلياً واحداً بالضبط.

| الخيار | الوصف |
|--------|-------------|
| `--dry-run` | يعاين التغييرات دون نقل |
| `--mirror` | يحذف الملفات الزائدة في الوجهة؛ لمصادر المجلدات فقط |
| `--verify` | يتحقق من المجاميع الاختبارية بعد النقل |
| `--exclude <patterns...>` | يتخطى المسارات المطابقة |

## فتح طرفية

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

يفتح اسم الجهاز صدفة على الخادم. ويفتح اسم المستودع صدفة داخل صندوق رمل المستودع، مع `DOCKER_HOST` مضبوطاً على خدمة المستودع نفسه، فلا يسرد `docker ps` إلا حاوياته. ويشغّل `-c` أمراً واحداً ثم يخرج.

## الوصول إلى الحاويات

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

كلا الأمرين يسمّي الحاوية بـ `-c`. ويقبل `repo logs` أيضاً `--lines <n>` و`--timestamps`. ويقبل `repo exec` الخيار `-i` لإبقاء stdin مفتوحاً، وهو ما تحتاجه الصدفة، و`-u <user>`.

حالة الحاويات عبر جهاز تأتي من `rdc machine status server-1 --containers`.

## تحويل منفذ

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

يفتح النفق منفذاً محلياً يصل إلى الحاوية. وبدون `--port`، يكتشف الأمر منفذ حاوية واحدة عاملة.

## استخدام VS Code

ثبّت إضافة [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh)، ثم:

```bash
rdc vscode connect my-app
```

يجد الأمر VS Code ويكتب إعداد SSH ويفتح نافذة Remote SSH على مسار المستودع. الأوامر المرتبطة:

يعرض `rdc vscode list` الاتصالات التي أنشأها، ويزيلها كلها `rdc vscode cleanup --all`، ويزيل `-c <name>` واحداً منها، ويتحقق `rdc vscode check` من VS Code والإضافة.

### VS Code في المتصفح

بدون VS Code محلي، قدّم المحرر من داخل صندوق رمل المستودع وافتحه في أي متصفح:

```bash
rdc vscode connect my-app --browser
```

يُثبَّت خادم المحرر على الجهاز مرة واحدة ويعمل داخل صندوق الرمل، فترى شجرة الملفات والطرفية بالضبط ما يراه المستودع. ويفتح نفق SSH وعنوان لكل جلسة المتصفح. يواصل الخادم العمل بعد إغلاق النفق، فتعيد إعادة الاتصال استخدامه. أدره بـ `rdc vscode serve status my-app` و`rdc vscode serve stop my-app`.

| الخيار | الوصف |
|--------|-------------|
| `--no-open` | يطبع العنوان بدل فتح المتصفح |
| `--url-only` | يطبع سطر عنوان واحداً للسكربتات ويُبقي النفق |
| `--server-provider <id>` | `openvscode` (الافتراضي) أو `code-server` |
| `--server-archive <file>` | يثبّت من أرشيف tar موجود أصلاً على الجهاز، دون إنترنت |

## ذات صلة

- [المستودعات](/ar/docs/repositories)
- [واجهة سطر الأوامر ووكيل الخادم](/ar/docs/cli-and-server-agent)
- [الورقة المرجعية](/ar/docs/rdc-cheat-sheet)
- [استكشاف الأخطاء](/ar/docs/troubleshooting)
