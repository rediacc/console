---
title: rdc repo diff
description: اعرض فرقاً على مستوى الملفات بأسلوب git بين مستودعين متفرعين بنمط النسخ عند الكتابة دون تركيب الشجرتين أو السير عليهما يدوياً.
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: ar
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

يسرد `rdc repo diff` الملفات التي تغيّرت بين مستودعين مترابطين: نسخة متفرعة وأصلها، أو أي مستودعين يتشاركان جداً بنمط النسخ عند الكتابة. الأمر للقراءة فقط. يعمل على الجهاز، وتتبع كلفته عدد الكتل المتغيرة لا حجم المستودع، فيستغرق مستودع بحجم 1 GB وآخر بحجم 100 GB بالتعديلات نفسها الوقت نفسه.

## متى تستخدمه

- اعرف أي الملفات لمسها وكيل ذكاء اصطناعي في نسخة متفرعة من الإنتاج قبل دمج التغيير مجدداً.
- بعد استعادة، تأكد من عودة مجموعة الملفات المتوقعة وأن شيئاً آخر لم ينحرف.
- افحص الانحراف المتراكم لنسخة متفرعة طويلة العمر.

يجب أن يتشارك الطرفان جداً بنمط النسخ عند الكتابة، فلا يمكن مقارنة مستودعات غير مترابطة.

## تشغيل المقارنة

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

المرجع الموضعي هو الهدف (الجانب الجديد). و`--base` الجانب القديم، وافتراضه الأصل المسجَّل في الإعدادات المحلية.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` مضاف و`M` معدَّل و`D` محذوف و`R` مُعاد تسميته.

## الخيارات

| الخيار | الوصف |
|---|---|
| `--base <ref>` | المستودع المراد المقارنة معه |
| `--name-only` | مسار واحد في كل سطر، دون حرف حالة |
| `--stat` | تغيّر البايتات والكتل لكل ملف، مع المجموع |
| `--content [path]` | فرق موحّد لملف نصي واحد. تبلّغ الملفات الثنائية بـ `Binary files differ` |
| `--fast` | يتخطى تأكيد المحتوى. أسرع، لكن قد يُبلَّغ عن ملف بأنه معدَّل بالزيادة |
| `-o json` | مخرجات منظَّمة للسكربتات والوكلاء |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## مخرجات JSON

النتيجة في `data` من الغلاف القياسي ([مرجع مخرجات JSON](/ar/docs/ai-agents-json-output)): الأعداد `added` و`modified` و`deleted` و`renamed` و`total_bytes_changed` ومصفوفة `entries`. ويذهب التقدم إلى stderr، فيبقى stdout نظيفاً لـ `jq`.

| حقل المدخل | الوصف |
|---|---|
| `status` | `A` أو `M` أو `D` أو `R` |
| `path` و`old_path` | المسار على جانب الهدف. يظهر `old_path` عند إعادة التسمية |
| `type` | `file` أو `dir` أو `symlink` أو `other` |
| `old_size` و`size` | الحجم بالبايت على كل جانب |
| `bytes_changed` و`blocks_changed` | مقدار البيانات المتغيرة، مقرَّباً إلى كتل كاملة |
| `content_changed` | هل تغيّر المحتوى، لا البيانات الوصفية فقط |
| `mode_changed` و`uid_changed` و`gid_changed` | تغييرات البيانات الوصفية، مع القيمة القديمة والجديدة بجانبها عند حدوثها |
| `old_target` و`new_target` | أهداف الروابط الرمزية، للروابط المتغيرة |

## القيود

- لا تُكتشف إعادة التسمية إلا عندما يحتفظ الملف نفسه بهويته. الحذف وإعادة الإنشاء يظهر حذفاً مع إضافة.
- يتعامل `--content` مع الملفات النصية فقط.
- يطيل نظام الملفات شديد التجزؤ التشغيل حتى لو تغيّرت بايتات قليلة.

## ذات صلة

- [التفرّع بأسلوب Git](/ar/docs/repo-branching)
- [المستودعات](/ar/docs/repositories)
- [Git diff للأقراص المشفّرة](/ar/blog/git-diff-for-encrypted-disk-images)
