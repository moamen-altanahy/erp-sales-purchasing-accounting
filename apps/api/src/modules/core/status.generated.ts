/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-18T10:53:51.677Z",
    "commit": "d6fc36a68d5509cad6b52b9b35d768397f40edcc",
    "branch": "main",
    "runId": "50280140911",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50280140911",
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
        "p95Ms": 23.5,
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
