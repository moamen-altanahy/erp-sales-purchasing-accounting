/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-18T20:00:00.149Z",
    "commit": "80439951d9342aefb598bdeb550d24325314b0bc",
    "branch": "main",
    "runId": "50377004512",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50377004512",
    "tests": {
        "unit": 37,
        "integration": 0,
        "e2e": 92,
        "total": 129,
        "passed": 129,
        "failed": 0
    },
    "coverage": {
        "statements": 56.86,
        "branches": 32.26,
        "functions": 41.23,
        "lines": 59.5
    },
    "load": {
        "p95Ms": 33.5,
        "requests": 300,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 157270,
        "tablesCompared": 10,
        "tablesMatched": 10
    },
    "staging": {
        "url": null,
        "healthUrl": null,
        "checkedAt": null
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
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50377004512",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50377004512",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50377004512",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/50377004512",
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
