/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-20T00:50:34.818Z",
    "commit": "73707a754420e7955dc1db81a7ca986b283105ba",
    "branch": "staging",
    "runId": "50561472578",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50561472578",
    "tests": {
        "unit": 25,
        "integration": 19,
        "e2e": 105,
        "total": 149,
        "passed": 149,
        "failed": 0
    },
    "coverage": {
        "statements": 55.92,
        "branches": 32.14,
        "functions": 40.18,
        "lines": 58.29
    },
    "load": {
        "p95Ms": 24.2,
        "requests": 300,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 158773,
        "tablesCompared": 10,
        "tablesMatched": 10
    },
    "staging": {
        "url": "https://erp-staging-xi.vercel.app",
        "healthUrl": "https://erp-staging-xi.vercel.app/api/health",
        "checkedAt": "2026-12-20T00:50:34.818Z"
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
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50561472578",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50561472578",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50561472578",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50561472578",
        "monitoring": "https://erp-accounting-two.vercel.app/api/health",
        "docs": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/tree/main/docs",
        "seed": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/seed/edge-cases.ts"
    },
    "whatsNew": [
        "بيئة مراجعة مستقلة بقاعدة بيانات منفصلة، للتجربة قبل النشر.",
        "فحص صحة عام يقيس قاعدة البيانات والكاش مع كل طلب.",
        "حد أقصى للطلبات لكل عنوان، وحد أضيق على تسجيل الدخول.",
        "سجلات منظمة بصيغة JSON مع معرّف لكل طلب وزمن استجابته.",
        "صفحة حالة تعرض أرقام الاختبارات والتغطية وآخر تشغيل للبناء وقياس زمن الاستجابة.",
        "تتبّع أخطاء داخلي: المتصفح يرسل الخطأ ويُحفظ في قاعدة البيانات ويظهر عدده.",
        "بيانات تجريبية تشمل الحالات الصعبة: شركة فارغة، صنف بدون رصيد، فاتورة متأخرة، ودفعة مرفوضة.",
        "نسخ احتياطي مع اختبار استعادة حقيقي يقارن عدد الصفوف جدولًا بجدول."
    ]
};
