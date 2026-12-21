/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-21T09:56:35.979Z",
    "commit": "f8aa2b1e0958bb1cf400ae8daaf04a893c470183",
    "branch": "main",
    "runId": "50774790792",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50774790792",
    "tests": {
        "unit": 25,
        "integration": 30,
        "e2e": 105,
        "total": 160,
        "passed": 160,
        "failed": 0
    },
    "coverage": {
        "statements": 73.4,
        "branches": 43.51,
        "functions": 68.65,
        "lines": 77.14
    },
    "load": {
        "p95Ms": 38.9,
        "requests": 300,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 164979,
        "tablesCompared": 10,
        "tablesMatched": 10
    },
    "staging": {
        "url": "https://erp-staging-xi.vercel.app",
        "healthUrl": "https://erp-staging-xi.vercel.app/api/health",
        "checkedAt": "2026-12-21T09:56:35.979Z"
    },
    "security": {
        "proven": true,
        "tests": 4,
        "titles": [
            "security: refuses a record that belongs to another company",
            "security: writes an audit row with who, what, which record, ip and request id",
            "security: the audit log cannot be written or edited through the API",
            "security: a normal user cannot read the audit log"
        ]
    },
    "evidence": {
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50774790792",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50774790792",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50774790792",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50774790792",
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
