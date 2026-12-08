# Arabic UI glossary (NJD CRM)

Consistent terms for Egyptian real-estate customer-service and back-office Arabic in `messages/ar.json`. Modern Standard Arabic with standard developer-office wording (not slang, not literal English).

| English (concept) | Arabic term | Notes |
| --- | --- | --- |
| Unit | وحدة | Property unit; use «رقم الوحدة» for code on screen. |
| Client / owner | عميل / مالك | «عميل» in CS context; «المالك الأساسي» for primary owner on contracts. |
| Handover protocol | محضر استلام | Signed delivery record; not «بروتوكول» or «محضر تسليم» in UI. |
| Preliminary sale contract | عقد بيع ابتدائي | Also «عقد البيع الابتدائي» in lists. |
| Final sale contract | عقد بيع نهائي | |
| Contract annex (general) | ملحق عقد | Generic annex to the sale contract. |
| Grace period | فترة سماح | Delivery grace period after contractual date. |
| Grace period annex | ملحق مد فترة السماح | Short form in speech: «ملحق المد»; UI uses full form for clarity. |
| Finishing | تشطيب | Works and package; «باقة التشطيب» for package type. |
| Down payment | مقدم | In payment copy when referenced from English sources. |
| Installments | أقساط | |
| Handover / delivery | استلام / تسليم | «تسليم» for process; «استلام» when client receives unit. |
| Legal affairs | الشؤون القانونية | Nav and department; short «قانوني» in badges when space is tight. |
| Finance / accounts | الحسابات | Not «المالية» alone in navigation. |
| Archive | الأرشيف | Paper contract archive and scanned copies. |
| Customer service | خدمة العملاء | Department name; «موظف خدمة العملاء» for CS agent role. |
| Request (internal workflow) | طلب | Contract/accounting/engineering approval requests. |
| Case / ticket (CS record) | بلاغ / بلاغات | Open or closed customer-service case on a unit; not «تذكرة» or helpdesk «تذاكر». |
| Follow-up (action / reminder) | متابعة / متابعات | Note types (متابعة عامة، متابعة استلام)، موعد المتابعة، جهة المتابعة — not the case itself. |
| Complaint / inquiry | شكوى / استفسار | In client-facing phrasing when the English source is complaint/inquiry. |
| Site visit | معاينة موقع | Engineering site inspection. |
| Snag / defect | عيب / ملاحظة | Post-handover snagging. |
| Pending party | جهة المتابعة | Who the case is waiting on. |
| Two-factor authentication | التحقق بخطوتين | UI label; keep «رمز QR» for scanner setup. |
| Management override | تجاوز الإدارة | Force-close or bypass checklist. |
| Company brand (NJD) | NJD | Initials only — never transliterate as «نيوجيرسي» (New Jersey). |

## Editorial rules

- Fix hamza and alif: إجمالي، السنة، الشركة، شقة، جارٍ.
- Keep ICU placeholders (`{name}`, `{count, plural, ...}`) unchanged.
- Do not edit generated legal/handover document templates under `lib/official-documents/` — UI strings only.