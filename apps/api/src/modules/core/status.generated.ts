/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-24T10:44:05.806Z",
    "commit": "0c744160415cd4ed406b76cf4f877ed7248c86ce",
    "branch": "main",
    "runId": "51568089022",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022",
    "dispatched": true,
    "tests": {
        "unit": 74,
        "integration": 48,
        "e2e": 117,
        "total": 239,
        "passed": 239,
        "failed": 0
    },
    "coverage": {
        "statements": 79.47,
        "branches": 56.24,
        "functions": 78.91,
        "lines": 81.75
    },
    "load": {
        "p95Ms": 34.1,
        "requests": 300,
        "concurrency": 15,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 187270,
        "tablesCompared": 10,
        "tablesMatched": 10,
        "warning": "Command failed: pg_restore -d restore_drill_1798109044414 --no-owner /tmp/drill-jjwhoj/backup.dump | pg_restore: error: could not execute query: ERROR:  unrecognized configuration parameter \"transaction_timeout\" | Command was: SET transaction_timeout = 0; | pg_restore: warning: errors ignored on restore: 1"
    },
    "staging": {
        "url": "https://erp-staging-xi.vercel.app",
        "healthUrl": "https://erp-staging-xi.vercel.app/api/health",
        "checkedAt": "2026-12-24T10:44:05.806Z"
    },
    "security": {
        "proven": true,
        "tests": 4,
        "titles": [
            "security: a normal user cannot read the audit log",
            "security: refuses a record that belongs to another company",
            "security: the audit log cannot be written or edited through the API",
            "security: writes an audit row with who, what, which record, ip and request id"
        ]
    },
    "evidence": {
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/51568089022",
        "monitoring": "https://erp-accounting-two.vercel.app/api/health",
        "docs": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/tree/main/docs",
        "seed": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/seed/edge-cases.ts"
    },
    "whatsNew": [
        "طبقة تحليل بيانات للقراءة فقط فوق نفس قاعدة البيانات: مبيعات ومشتريات وربحية ومخزون وتحصيل، بدون أي تأثير على سرعة الترحيل.",
        "تقرير جودة بيانات بـ٣٠ فحصاً: تكرار ونقص وقيم شاذة وتواريخ غير منطقية وفواتير لا تطابق بنودها وقيود غير متوازنة، مع درجة ومستوى خطورة لكل مشكلة.",
        "إصلاحات مقترحة تحتاج موافقة مستخدم مخوّل، ولا تلمس أي مستند مرحّل: بيانات أساسية فقط، وكل اعتماد مسجّل في سجل النشاط بالقيمة قبل وبعد.",
        "تصنيف ABC للإيراد والربح وحركة المخزون، وتقسيم RFM للعملاء بإجراء مقترح لكل شريحة، وهامش حقيقي بعد الخصم والمرتجع.",
        "أولويات تحصيل مرتّبة بالمبلغ والعمر، وتوقّع تحصيل أسبوعي مبني على سلوك سداد كل عميل.",
        "توقّع طلب لكل صنف وستوك أوت باحتمال، ونموذج احتمال تأخر السداد، وكل نموذج مقارن بخط أساس ومقاس على بيانات لم يرها.",
        "كشف شذوذ في المبيعات والأسعار والكميات والتحصيلات، مع الرقم الذي أطلق التنبيه وسببه.",
        "تصدير كل تقرير إلى CSV يفتح عربياً في Excel أو إلى ملف Excel مباشرة.",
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
