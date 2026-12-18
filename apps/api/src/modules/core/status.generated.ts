/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-18T11:10:08.346Z",
    "commit": "8550aeec1e3f112b8e70ce7eb49fbfbf78824d6c",
    "branch": "main",
    "runId": "50282766845",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50282766845",
    "tests": {
        "unit": 33,
        "integration": 0,
        "e2e": 92,
        "total": 125,
        "passed": 125,
        "failed": 0
    },
    "coverage": {
        "statements": 56.01,
        "branches": 32.68,
        "functions": 40.06,
        "lines": 58.61
    },
    "load": {
        "p95Ms": 33.4,
        "requests": 300,
        "errors": 0
    },
    "whatsNew": [
        "فحص صحة عام يقيس قاعدة البيانات والكاش مع كل طلب.",
        "حد أقصى للطلبات لكل عنوان، وحد أضيق على تسجيل الدخول.",
        "سجلات منظمة بصيغة JSON مع معرّف لكل طلب وزمن استجابته.",
        "صفحة حالة تعرض أرقام الاختبارات والتغطية وآخر تشغيل للبناء وقياس زمن الاستجابة.",
        "تتبّع أخطاء داخلي: المتصفح يرسل الخطأ ويُحفظ في قاعدة البيانات ويظهر عدده.",
        "بيانات تجريبية تشمل الحالات الصعبة: شركة فارغة، صنف بدون رصيد، فاتورة متأخرة، ودفعة مرفوضة.",
        "نسخ احتياطي مع اختبار استعادة حقيقي يقارن عدد الصفوف جدولًا بجدول."
    ]
};
