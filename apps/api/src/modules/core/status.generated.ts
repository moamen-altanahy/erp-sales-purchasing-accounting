/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-18T11:20:55.740Z",
    "commit": "0ac0ae46fd9ab8f815708c706704c8a4835b5229",
    "branch": "main",
    "runId": "50284512093",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50284512093",
    "tests": {
        "unit": 33,
        "integration": 0,
        "e2e": 92,
        "total": 125,
        "passed": 125,
        "failed": 0
    },
    "coverage": {
        "statements": 56.15,
        "branches": 32.31,
        "functions": 39.73,
        "lines": 58.72
    },
    "load": {
        "p95Ms": 24.5,
        "requests": 300,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 155601,
        "tablesCompared": 10,
        "tablesMatched": 10
    },
    "staging": {
        "url": null,
        "healthUrl": null,
        "checkedAt": null
    },
    "evidence": {
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50284512093",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50284512093",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50284512093",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50284512093",
        "monitoring": "https://erp-accounting-two.vercel.app/api/health",
        "docs": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/tree/main/docs",
        "seed": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/seed/edge-cases.ts"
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
