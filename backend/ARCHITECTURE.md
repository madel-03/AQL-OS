# بنية خادم لوكين

يبقى أمر التشغيل `npm start` من مجلد `backend`. راجع [دليل الواجهة](../frontend/ARCHITECTURE.md) للصفحات والتنسيقات.

## من الطلب إلى الاستجابة

1. يحمّل `server.js` إعدادات البيئة ويبدأ الاستماع وتسجيل Telegram والتنظيف الدوري. يستخدم `SUPABASE_SERVICE_KEY` أولًا ويقبل `SUPABASE_SERVICE_ROLE_KEY` الموجود في قالب البيئة عند غياب الأول.
2. تجمع `createApp({ supabase })` في `app.js` المسارات ومخازن البيانات. يمكن استيرادها في الاختبارات وتمرير عميل وهمي من دون فتح منفذ إنتاج أو تسجيل webhook.
3. يضبط `http/middleware.js` المصادر المسموحة وحدود الطلبات وترويسات الاستجابة. تقرأ المسارات الخاصة هوية الحساب من `req.user.id` بعد `requireAuth`.
4. تجمع `routes/` معالجات HTTP وتستخدم `services/` للمزوّدين ومنطق الأدوات وتجهيز السياق. تحتوي `stores/` على مخازن التقويم وتليجرام. يستعمل بعض المسارات عميل Supabase مباشرة.

## أين أعدل؟

| المهمة | الملفات |
| --- | --- |
| إضافة مسار جديد | `routes/` والتسجيل في `app.js` ثم اختبار حالات الصلاحيات في `tests/app.test.js` |
| توجيه المحادثة والرد | `routes/chat.js` و`services/chat.js` و`services/models.js` |
| تفضيلات المستخدم وسياق الحساب | `services/user-memory.js` و`services/account-context.js` |
| تعريف الأدوات والتحقق والتأكيد | `services/agent/agent-tools.js` و`agent-confirmations.js` و`agent-execution.js` |
| اختيار المزوّد وتنفيذ الخطوات | `services/agent/agent-runner.js` و`routes/agent.js` |
| البحث والتصدير | `routes/research.js` و`services/report-export.js` |
| تحويل النص والصوت | `routes/speech.js` و`routes/speech-output.js` و`services/voice/` |
| جسر الجهاز | `device-bridge.js` و`windows-companion.js` و`device/` |
| الجداول وسياسات التسجيل | `migrations/` |

عند وجود اقتراح ينتظر الموافقة تتوقف دورة النموذج. يؤكد المستخدم الطلب عبر `POST /api/agent/confirm` بالمعرّف فقط. بعد محاولة أداة لا تُعاد الخطوات عند مزوّد آخر. حد الدورة ست جولات لكل مزوّد يدعم الأدوات.

## التشغيل والاختبارات

```sh
npm start
npm test
npm run test:http
npm run test:agent
npm run test:device
```

يحمّل `npm test` ملفات `tests/*.test.js` بحد ملفين بالتوازي لتخفيف الضغط أثناء اختبارات العمليات المحلية. يحتاج اختبار الجسر إلى إمكانية تشغيل Node وnpm داخل مجلدات مؤقتة. تحتفظ اختبارات الخدمات الحية المنفصلة بمكانها في `scripts/`.

ما زال تخزين تقارير البحث يعتمد على `LOCKEN_DATA_DIR` أو `data/research` من مجلد تشغيل الخادم. إذا كان القرص مؤقتًا، قد تُفقد التقارير عند استبدال الخادم. نقل الملفات لا يرحّل البيانات أو يغيّر سياسات Supabase.
