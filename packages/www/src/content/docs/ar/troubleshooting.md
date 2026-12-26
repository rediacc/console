---
title: استكشاف الأخطاء
description: حلول لمشكلات SSH والإعداد والمستودعات والخدمات وDocker والطرفية الشائعة، وكيفية التواصل مع الدعم.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: ar
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# استكشاف الأخطاء

تظهر معظم المشكلات في واحد من أماكن قليلة: اتصال SSH أو إعداد الجهاز أو خدمات مستودع أو خدمة Docker الخاصة به. ابدأ بـ `rdc doctor`، الذي يفحص CLI ووكيل Rediacc وDocker والإعداد النشط وينتهي بـ `0` أو `1` (تحذيرات) أو `2` (أخطاء).

## فشل اتصال SSH

1. اختبر الاتصال بـ `rdc term connect server-1 -c "hostname"`. يتحقق من DNS ومنفذ SSH ومصادقة المفتاح في خطوة واحدة.
2. تأكد من العنوان والمستخدم والمنفذ بـ `rdc machine list`.
3. اتصل يدوياً بـ `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` لتفصل مشكلة CLI عن مشكلة الشبكة.
4. جدّد مفاتيح المضيف بـ `rdc machine scan-keys server-1`.

## عدم تطابق مفتاح المضيف

يُنتج خادم أعيد تثبيته أو مفاتيح SSH متغيرة الرسالة "host key verification failed". اجلب المفاتيح الجديدة، فيُحدَّث الإعداد:

```bash
rdc machine scan-keys server-1
```

## فشل إعداد الجهاز

- يحتاج مستخدم SSH إلى `sudo` بلا كلمة مرور.
- يحتاج الخادم إلى مساحة قرص حرة.
- أعد التشغيل مع `--debug` لمخرجات مفصّلة: `rdc machine setup server-1 --debug`.

الأسباب الخاصة بالتوزيعات (SELinux وAppArmor ومديرو الحزم ووحدة النواة المفقودة) في [استكشاف الأخطاء: التوزيعات](/ar/docs/troubleshooting-distributions).

## فشل إنشاء المستودع

- تأكد من اكتمال إعداد الجهاز، فيوجد مخزن البيانات.
- افحص مساحة القرص الحرة.
- أعد تشغيل الإعداد لإعادة تثبيت وكيل Rediacc إن كان مفقوداً.

## فشل بدء الخدمات

1. تأكد من أن Rediaccfile سكربت Bash صالح.
2. تأكد من أنه يستدعي `renet compose --` لا `docker compose` ([الخدمات](/ar/docs/services)).
3. تأكد من إمكانية سحب الصور، مثلاً بـ `renet compose -- pull` في `up()`.
4. اقرأ سجلات الحاوية:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## رفض الإذن

- تعمل عمليات المستودع عبر `sudo` على الخادم، فيجب أن يُسمح لمستخدم SSH باستخدامه.
- افحص صلاحيات مجلد مخزن البيانات.

## مشكلات Docker

الحاويات على Docker الخاص بالمضيف بدل المستودع، وعدم وجود شبكة داخل `docker run`، والخدمة التي تفشل بعد ترقية وكيل Rediacc، مغطاة في [استكشاف الأخطاء: Docker](/ar/docs/troubleshooting-docker).

## أخطاء إذن VS Code

خطأ مثل `scp: ... Permission denied` في `rdc vscode connect` يأتي من ملفات تركتها جلسة على إصدار أقدم من وكيل Rediacc. تصلح الإصدارات الحالية الملكية عند الاتصال. وإذا استمر الخطأ، [أعد تشغيل خدمة المستودع](/ar/docs/troubleshooting-docker) واتصل مجدداً.

## الطرفية لا تُفتح

- شغّل الأوامر مباشرة بـ `rdc term connect server-1 -c "ls -la"`.
- أضف `--external` لفرض نافذة طرفية منفصلة.
- على Linux، ثبّت `gnome-terminal` أو `xterm` أو محاكي طرفية آخر.

## التواصل مع الدعم

عندما لا تفيد هذه الحلول، ترسل صفحة Support في البوابة (`/account/support`) رسالة إلى فريق Rediacc. يُتوقع الرد خلال 48 ساعة.

1. شغّل `rdc doctor` واحتفظ بمخرجاته.
2. اختر موضوعاً: General Inquiry أو Technical Support أو Partnership أو Disaster Recovery أو Other.
3. صف المشكلة مع الأمر ونص الخطأ والجهاز المعني.
4. اختر **Send Message**.

## ذات صلة

- [المراقبة](/ar/docs/monitoring)
- [استكشاف الأخطاء: Docker](/ar/docs/troubleshooting-docker)
- [الخدمات](/ar/docs/services)
- [المتطلبات](/ar/docs/requirements)
