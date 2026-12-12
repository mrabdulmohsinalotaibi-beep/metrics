# مرصد الذات · ATHAT Metrics

مساحة شخصية للتحليل الإحصائي والقياس والاستبانات والمؤشرات الاقتصادية. يقرأ المتصفح ملفات XLSX وCSV وTSV ويحسب النتائج محليًا. تُزامَن سجلات الأرشيف المصرّح بها مشفّرة في حساب المالك. تُحفظ ملخصات المختبر والأقسام المتخصصة باختيار المستخدم؛ كشوف الدرجات لها سير حفظ مستقل موضح في واجهتها.

الأرشيف يعيد فتح الكشوف المقروءة، اختيارات الأعمدة، النتائج، الإعدادات والملاحظات. يدعم تغيير اسم التحليل، حفظ نسخة، حذف سجل، والطباعة المباشرة. مسح بيانات الموقع يحذف الأرشيف المحلي؛ قد تعود السجلات التي سبق نجاح مزامنتها عند الدخول بالحساب نفسه، لكن لا تعتمد على ذلك للسجلات التي لم تكتمل مزامنتها.

- حدد الورقة وصف العناوين، وراجع الأعمدة ومقياس الدرجات المقترحين.
- القياس الثاني اختياري. لا تُطابق الأسماء، بل يُستخدم معرّف الطالب والمهارة إذا حُددت. لا يَظهر فرق القياسين حتى تؤكد قابليتهما للمقارنة.
- الأداة تتجاوز الإجماليات، وتفصل المفقود عن الصفر، وتستبعد التعارضات بإشعار جودة. تصدير CSV والطباعة الإجمالية بلا أسماء أو معرّفات طلاب.
- الحد التشغيلي لكل ملف: 12 MiB، و50 ألف صف و300 عمود لكل ورقة. الصور وصيغة XLS القديمة ليست مدعومة. قد تفرض بعض الطرق حدودًا أقل للصفوف والفئات لضمان جودة التقدير وأداء المتصفح.

### اختيار التحليل

ابدأ بالسؤال، ثم اختر أعمدة تمثل وحدة الملاحظة نفسها. لا تُفسَّر درجة الصفر على أنها بيانات مفقودة، ولا يُستخدم مثال المحاكاة لاستنتاج شيء عن مجتمع فعلي. تستخدم الأقسام الإحصائية حسابات محلية، وتفصل رسومات الوصف عن استدلال النماذج ولا تعرض نتائج لا تدعمها المدخلات أو حالات فشل التقدير.

- المختبر العام: وصف، ويلش، اختبار مرتبط، ANOVA أحادي، بيرسون وانحدار بسيط، كاي تربيع.
- القياس: درجات وجودة الفقرات الكلاسيكية، ومسار مستقل للقياس المتقدم.
- الاستبانات: ترميز عكسي وثبات وبنية قياس ضمن النماذج الموصوفة في واجهة القسم.
- الاقتصاد: اتجاه شهري، مقارنة نماذج مرجعية بتقسيم زمني، ومساران منفصلان للانحدار وتقييم السياسات.

### تهيئة الملفات قبل التحليل

توجد معاينة مستقلة بعد اختيار الملف في كل قسم يقبل البيانات. يقترح المرصد ورقة وصف عناوين، ويحافظ على أرقام معرفات النص والخلية الفارغة كما هي. يزيل الصفوف الفارغة والمسافات المحيطة، ويعرض الصف الأصلي وأعداد القيم الرقمية والنصية والمفقودة. اختيار حدود الجدول، عناوين متعددة الصفوف، الفرز واستبعاد الإجماليات أو التكرار يتطلب اعتماد المعاينة. في تحليل الدرجات، يمكن تحويل أعمدة المواد إلى صفوف درجات بمقياس عظمى مشترك مُصرّح به قبل التحويل. لا دمج تلقائي لجداول مختلفة، ولا OCR، ولا تخمين درجات أو علاج إحصائي للمفقود تلقائيًا.

## تشغيل محلي
```sh
npm ci
npm test
npm run build
npx serve dist
```
يمكن تقديم `dist` بأي خادم ملفات محلي. انظر `tests/browser.mjs` لاختبار المتصفح. لإنتاج حزمة Worker شغّل `npm run embed`. ملف `embedded.mjs` ناتج بناء لا يُضاف إلى Git.

## الدخول والنشر الخاص
المرصد لحساب مالك واحد. للدخول أول مرة أو لاستعادة كلمة المرور، تُرسل رسالة تحقق للبريد المعتمد فقط. بعد التعيين يُستخدم البريد وكلمة المرور دون رمز إضافي.
يظل التطبيق وملف JavaScript محميين بجلسة الخادم. ملفات المظهر والأيقونة فقط متاحة قبل الدخول.
يتطلب النشر ربط Durable Object باسم `AUTH` من الفئة `MetricsAuth`، وإعداد `OWNER_EMAIL` و`OTP_FROM` وربط `OTP_EMAIL` المقيّد بالمالك ومفتاح سري عشوائي `AUTH_KEY` (٦٤ خانة سداسية). تُضبط هذه القيم خارج Git. ويمكن تعيين اسم معدّ التقرير في متغير البيئة `REPORT_AUTHOR`. لا تضف بيانات المدارس أو مفاتيح الخدمة إلى المستودع.
تشغّل `npm run test:auth` اختبار التعيين والدخول والاستعادة ببيانات وبريد اصطناعيين.

## الاعتمادات
خط IBM Plex Sans Arabic وIBM Plex Sans (SIL OFL 1.1)، ومكتبة read-excel-file (MIT).

### Analyses

The grade workspace shows descriptive statistics, mastery, grade/class comparisons,
and a protected on-screen skill follow-up list when skill codes exist. Two
comparable measurements can be matched by student/skill; the archive also
supports a descriptive side-by-side comparison of two stored grade analyses
using a common mastery threshold.

The classical item-analysis workspace accepts CSV/TSV or the first populated
XLSX sheet. The response sheet uses one ID column and one column per question;
the answer key uses one row per question, one correct alternative, and
optional alternative codes separated by `|` and a skill label. Percent
correct uses the valid answers for each item. Corrected point-biserial
correlations and KR-20 use complete cases; unidentified, conflicting, missing
or unrecognized answers do not become wrong scores. Item archives keep only
question metadata and normalized answer codes, not the student ID or name
columns. Classical item analysis and the separately labeled IRT/DIF workspace use distinct estimators and inputs; classical coefficients are not IRT parameters.

### Automatic account sync

An authenticated same-origin session can fetch its own account sync key.
The browser encrypts archives before upload; the key is managed by the service
rather than by a separate recovery code. Browser records remain encrypted
locally. Do not rotate the Worker’s current AUTH_KEY without a coordinated
migration of the account sync key. Previously paired recovery-code archives
are migrated from an already linked browser without modifying the old
encrypted copy, with revisions and deletions reconciled before upload.
