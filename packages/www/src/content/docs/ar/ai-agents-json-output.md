---
title: مرجع مخرجات JSON
description: مرجع غلاف مخرجات JSON في rdc وحقول الأخطاء وتلميحات الإجراء التالي ومخرجات التشغيل التجريبي.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: ar
sourceHash: "5875edb26f7dbcfc"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

يستطيع كل أمر `rdc` طباعة نتيجته في غلاف JSON واحد، فيحلّل السكربت أو وكيل الذكاء الاصطناعي شكلاً ثابتاً بدل نص حر. تتحول المخرجات إلى JSON تلقائياً عندما يعمل `rdc` بلا طرفية (عبر أنبوب أو في صدفة فرعية أو يطلقه وكيل). أضف `--output json` (أو `-o json`) لفرضها.

## الغلاف

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| الحقل | النوع | الوصف |
|-------|------|-------------|
| `success` | boolean | هل اكتمل الأمر |
| `command` | string | مسار الأمر الكامل، مثل `repo up` |
| `data` | object أو array أو null | الحمولة عند النجاح، و`null` عند الخطأ |
| `errors` | array أو null | كائنات الأخطاء عند الفشل، و`null` عند النجاح |
| `warnings` | string[] | تحذيرات غير قاتلة |
| `metrics` | object | بيانات التنفيذ الوصفية مثل `duration_ms` |

لتقليل استهلاك الرموز، قصر الحمولة على مفاتيح مختارة باستخدام `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## الأخطاء

يعيد الأمر الفاشل `success: false` و`data: null` وكائن خطأ واحداً أو أكثر.

| الحقل | النوع | الوصف |
|-------|------|-------------|
| `code` | string | رمز ثابت مقروء آلياً، مثل `NOT_FOUND` |
| `message` | string | وصف مقروء للبشر |
| `retryable` | boolean | هل قد ينجح الأمر نفسه عند إعادة المحاولة |
| `guidance` | string | تلميح نصي حر (قديم؛ فضّل `next`) |
| `next` | object | تلميح منظَّم للإجراء التالي، يظهر فقط للأخطاء التي لها استرداد محدد |

الأخطاء `NETWORK_ERROR` و`RATE_LIMITED` و`API_ERROR` وحدها قابلة لإعادة المحاولة. أخطاء المصادقة وعدم الوجود والوسائط غير الصالحة تحتاج إلى إصلاح أولاً.

### تلميحات الإجراء التالي المنظَّمة

في أخطاء مثل `PRECONDITION_MISMATCH`، يسرد `next` الأوامر الدقيقة التي تُعرض على المستخدم. ينقل الوكيل `next.options[].run` حرفياً ولا يخترع أمراً من عنده.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` قرار في سطر واحد، و`next.options[]` يضم البدائل، ولكل خيار `description` وأمر `run`.

### تلميح الفشل والملاحظات

بعد أمر فاشل (أي خروج غير صفري عدا خطأ الاستخدام)، يطبع `rdc` الرسالة `Unexpected? rdc feedback report --last` على stderr. وفي مخرجات JSON ينضم المؤشر نفسه إلى `next.options[]`. يغيب التلميح في أخطاء الاستخدام وفي أوامر `rdc feedback` الفاشلة. ويعطّله ضبط `REDIACC_FEEDBACK_HINT=0`.

يطبع `rdc feedback report` بالضبط ما سيُرسَل. لا يُرسَل شيء إلى أن يُمرَّر `--yes` أو يؤكد شخص.

## التشغيل التجريبي

تقبل هذه الأوامر `--dry-run` وتبلّغ بما سيحدث مع `"dryRun": true` في `data`: `repo up` و`repo down` و`repo delete` و`repo sync upload` و`repo sync download`. الأوامر الأخرى التي تقبله مدرجة في `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## تحليل الغلاف

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## ذات صلة

- [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety)
- [قالب AGENTS.md](/ar/docs/agents-md-template)
- [إعداد خادم MCP](/ar/docs/ai-agents-mcp)
