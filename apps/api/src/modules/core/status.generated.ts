/**
 * Written by scripts/status-report.mjs from the real test, coverage and load output.
 * Do not edit by hand: the next CI run overwrites it.
 */
export const STATUS = {
    "generated": true,
    "generatedAt": "2026-12-29T09:38:52.653Z",
    "commit": "06b097d743b1f0f4db6fea803fb0d074c7b417f3",
    "branch": "staging",
    "runId": "52492849046",
    "runUrl": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/52492849046",
    "tests": {
        "unit": 77,
        "integration": 50,
        "e2e": 118,
        "total": 245,
        "passed": 245,
        "failed": 0
    },
    "coverage": {
        "statements": 79.51,
        "branches": 56.37,
        "functions": 78.99,
        "lines": 81.76
    },
    "load": {
        "p95Ms": 28.3,
        "requests": 300,
        "concurrency": 15,
        "errors": 0
    },
    "drill": {
        "ok": true,
        "dumpBytes": 186948,
        "tablesCompared": 10,
        "tablesMatched": 10
    },
    "staging": {
        "url": "https://erp-staging-xi.vercel.app",
        "healthUrl": "https://erp-staging-xi.vercel.app/api/health",
        "checkedAt": "2026-12-29T09:38:52.653Z"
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
        "tests": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/52492849046",
        "coverage": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/52492849046",
        "ci": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/52492849046",
        "security": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/blob/main/apps/api/src/common/middleware/request-context.middleware.ts",
        "performance": "https://github.com/moamen-altanahy/erp-sales-purchasing-accounting/actions/runs/52492849046",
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
