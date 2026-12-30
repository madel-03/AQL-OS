# Locken for Windows

## واجهة ويندوز

تضم نسخة ويندوز صفحات الويب والخطوط داخل الحزمة. يعرض الاختصار `Locken Desktop` النافذة عبر `--window`، ويظل تشغيل البرنامج بدون هذا الخيار متوافقًا مع تفضيل الكرة العائمة. تعمل المحادثة السحابية ومزامنة الحساب عبر الخدمات المعتادة.

- يشغّل `build.cmd` أمر `npm run build:desktop` من `frontend` ويبني ملفات `build/web` قبل تغليفها. بعد تعديل الواجهة أعد بناء البرنامج لتحديث الصفحات المضمّنة.
- ملف `assets/locken-deployment.json` يضم عناوين الخدمات العلنية ومفتاح عرض التحقق العام فقط. عند تغيير النطاق حدّث إعدادات الواجهة والخادم والتحقق معًا. لا تضع مفاتيح خادم في ملفات الواجهة.
- بعد البناء، شغّل `node ../scripts/verify-locken-desktop.js` من هذا المجلد لفحص اللغتين واسترجاع مكتبة تجريبية وإعادة التحميل، دون حساب حقيقي.
- تحافظ الترقية على ملف المستخدم السابق ومجلد نموذج الصوت إن وُجدا. التثبيت الجديد يستخدم مجلدات Locken.

## جلسة التحكم

شغّل `build.cmd live` لإنشاء `dist\live\Locken-Live\Locken-Live.exe`. يتطلب بناء مكوّن النافذة مترجم .NET Framework 4 الموجود في ويندوز 64 بت. للتطوير من المصدر شغّل `npm run build:desktop` داخل `frontend` ثم `build-window.cmd` داخل مجلد ويندوز ثم `.venv\Scripts\python.exe web_desktop.py`.

1. اخرج من النسخة السابقة من أيقونة شريط النظام. شغّل لوكين مع الخيار `--control` لفتح الجلسة مباشرة، أو اختر «جلسة تحكم» من الكرة.
2. اترك «تلقائي» محددًا. لوكين يختار النافذة الأمامية خلف لوحة التحكم بدل اختيار شاشة كاملة. يمكنك أيضًا تسمية التطبيق مثل «افتح المفكرة واكتب صباح الخير». يراجع لوكين النوافذ الظاهرة ثم يبحث عن تطبيق مثبت في مسارات ويندوز المدعومة واختصارات قائمة ابدأ، ويعرض طلب فتح مستقلًا قبل التشغيل. تظل النافذة محددة للمتابعة. اختر «تلقائي» للعودة إلى الاكتشاف. عند تعدد النوافذ أو الخانات قد تحتاج إلى توضيح المقصود.
3. في التحكم البصري، تُلتقط صورة لنافذة واحدة عند الطلب وبعد خطوة تحتاج متابعة. تستخدم الأوامر المباشرة مثل «اضغط Tab» أو النقر على زر باسمه الفريد قواعد محلية. للأهداف الأخرى، راجع الصورة قبل كل إرسال سحابي مع الطلب والسياق. التحليل منفصل عن الموافقة على التنفيذ. للتحليل المحلي يلزم Ollama ونموذج `qwen2.5vl:3b`. عند تعطيل التحكم البصري، يستخدم المخطط نص العناصر ونتيجة OCR بموافقة مشاركة نصية للجلسة أو نموذج `qwen3:0.6b` محليًا. تجنّب النوافذ الحساسة في جميع الأوضاع.
4. اكتب الهدف واضغط «اقترح الخطوة»، أو فعّل المايك وقل «يا لوكين» مع طلبك. مثال للحاسبة «احسب سبعة في خمسة». راجع اسم العنصر والتظليل والنص المقترح. لكل ضغطة أو اختيار أو تبديل أو ملء حقل فارغ موافقة واحدة. قد تحتاج تنشيط النافذة بالنقر على شريط عنوانها. لا تعِد الطلب عند تعذر التحقق قبل مراجعة ما حدث.
5. عند اختيار «مسودة مفكرة جديدة»، يقدر النموذج يقترح نصًا ويعدّله حسب طلبك. نقله إلى نافذة المراجعة لا يكتب في المفكرة. زر «افتح المفكرة واكتب» هو التأكيد النهائي.
6. زر «إيقاف» ينهي الجلسة. يعمل Esc عندما تكون لوحة التحكم نشطة. مع المايك يمكن قول «يا لوكين توقف». يتوقف التخطيط وتُهمل الردود المتأخرة. الإيقاف لا يتراجع عن عملية سبق إرسالها للتطبيق أو عن بيانات سبق إرسالها للمزوّد. أوقف المايك من زره إذا انتهيت من النداء.

يقرأ المساعد النافذة المختارة عند الطلب وبعد كل خطوة، بحد ست خطوات تنفيذ وخمسة تعديلات. إذا تغيّر العنوان أو انتقلت إلى نافذة أخرى، حدّث القائمة وابدأ طلبًا جديدًا. قد لا تعكس صور بعض التطبيقات المسرّعة رسوميًا المحتوى الحالي. عند الشك ألغِ الاقتراح.

### حدود الإدخال

راجع العلامة عبر تكبير المعاينة. تحقّق من موضعها بنفسك، فالنموذج قد يخطئ. يدعم التحكم البصري نقرة يسار ومفاتيح الاتجاهات وTab وHome وEnd وPageUp وPageDown وكتابة سطر واحد في خانة فارغة قابلة للفحص. لا يرسل اختصارات نظام أو ينفّذ أوامر طرفية. قد تتوقف الخطوة إذا حُجب الموضع أو تبدّل التركيز أو لم يكشف البرنامج الحقل. قد يتعذر اكتشاف تطبيقات المتجر أو البرامج ذات الصلاحيات المرتفعة. للإيقاف استخدم Ctrl+Shift+X إذا ظهر على زر الإيقاف.

### التحقق

- `.venv\Scripts\python.exe tests\check_control.py --visual --wait-focus` يختبر الاكتشاف التلقائي ثم النقر والكتابة العربية وTab على نافذة الاختبار فقط. اتركها في المقدمة. يضغط الاختبار موافقاته برمجيًا. لا يتصل بنموذج سحابي.
- `.venv\Scripts\python.exe tests\check_control.py --automatic` يستبدل مسار تثبيت التطبيق بنموذج الاختبار ويتحقق من انتظار الموافقة قبل فتحه والكتابة فيه.

- `.venv\Scripts\python.exe -m unittest discover` لا يحتاج حسابات حية.
- `tests\build-fixture.cmd` يبني أداة اختبار منفصلة لا تقبل سوى نافذة تجريبية مؤقتة. شغّل `.venv\Scripts\python.exe tests\check_control.py` على سطح مكتب تفاعلي، وانقر على شريط عنوان نافذة Locken control test إذا طلب ويندوز تنشيطها. خيار `--simulate-focus` يحاكي التركيز في الاختبار فقط. لا يشحن ملف الاختبار ضمن النسخة التنفيذية. يستخدم هذا الفحص مخططًا ثابتًا ويختبر تغيّر الحقول والأزرار الفعلية.

عند ازدحام النموذج أو انقطاع الخدمة، انتظر ثم اضغط «تابع من الوضع الحالي». يقرأ لوكين النافذة من جديد ويحتفظ بسياق الخطوات السابقة داخل الجلسة. لا ينفّذ أي اقتراح تلقائيًا. إذا أردت إنهاء الطلب اضغط «إيقاف».

راجع [رؤية لوكين](VISION.ar.md) للأهداف بعيدة المدى.

## Floating Orb

Run setup.cmd once. To build the Floating Orb separately from a previous
release, run the following commands in this folder.

    build.cmd orb
    dist\orb\Locken-Orb\Locken-Orb.exe

Keep the executable and its _internal folder together. Only one copy of Locken can
use the desktop profile. Quit any previous copy from its tray menu first.
For development, run .venv\Scripts\python.exe web_desktop.py directly.
The standard build.cmd still targets dist\product-links\Locken-Desktop for start.cmd
and installer.iss.

The orb starts with the microphone off. Drag it to move it, click to type or
enable the microphone, and right-click for the main window, analysis modes,
microphone, and exit. The tray menu works even if you hide the orb. Use the
floating mode button in the main window to return. Choosing to hide the orb
persists across restarts. The website loads on demand and uses its own session.

Run ..\setup-locken-voice.cmd to install the optional local Whisper model.
Enable the microphone and say «يا لوكين» or «يا لوكين», followed by a command
in the same breath or within ten seconds. Transcription runs locally. Windows
speech output depends on installed voices. The orb changes from red to amber
when listening for a follow-up, pulses during speech, and shows orbits during
tool use. The eye appears during image analysis.

- «افتح سبوتيفاي», «افتح جيميل» and «افتح التقويم» use fixed destinations.
  Spotify falls back to its website. Opening Gmail grants no mailbox access.
- «وش مواعيدي اليوم» uses the existing Locken calendar connection in automatic
  mode. Sign in and link Google Calendar first. The app reads up to five
  titles aloud for a spoken request, using the computer's local day.
- «وش مكتوب على الشاشة» previews one screenshot of the monitor under the
  pointer. Review or crop it and click Send before analysis. A read-only
  request uses local OCR. Automatic mode can send questions, extracted text
  or images to the configured Locken API. Local modes require Ollama for model
  answers. Explicit links still open external apps or websites.
- «افتح المفكرة واكتب لي قائمة مشتريات» opens an editable draft. Only the
  confirmation button starts Notepad and writes into a dedicated empty file.

Run .venv\Scripts\python.exe -m unittest discover for offline checks. Tests
simulate transcripts and service calls. Live microphone recognition, real
calendar data and speaking require a separate check on the target PC.

## Optional local assistant

The native desktop client uses Python 3.12, Qt Quick Controls and SQLite. Main.qml owns the window, app.py coordinates user actions on the Qt thread, providers.py streams on a background thread, and store.py owns local persistence. Run these commands from this folder on Windows.

```bat
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m unittest discover
.venv\Scripts\python app.py
```

Ollama defaults to qwen3:0.6b on localhost port 11434. Install the model with `ollama pull qwen3:0.6b` if needed. Choose another installed model in settings. For cloud providers enter an enabled model ID and API key. Keys are stored in Windows Credential Manager under the legacy credential namespace AYO AI. Sending a cloud chat transmits that conversation to the selected service. History and settings live in %LOCALAPPDATA%\AYO AI\history.sqlite.

Run build-local.cmd to generate dist\Locken\Locken.exe. Distribute the entire containing folder. A Windows installer can package that folder and create a shortcut to the executable.

Foundation supports streamed Arabic and English text conversations, local history search, provider/model settings and text selection for copying. Cancellation stops displaying tokens immediately. The worker completes at the next event or read timeout. Existing Locken voice tooling is a separate process. Desktop automation, attachments, Office tools, memory and scheduled workflows are separate development stages.

## Available desktop tools

Use the island button to open the draggable compact window, then + to expand the command field. Enter sends to the current chat. Ctrl+I toggles the island while the app has focus. Exclusive fullscreen games may cover the overlay.

Attach a text PDF, DOCX, XLSX or UTF-8 text file, then type a question. Sending includes the extracted text in the selected provider's conversation. Export the last assistant answer using Save reply. DOCX paragraphs and XLSX rows are plain text. Scanned pages require a separate OCR workflow. Attachments are limited to 20 MB and 40000 extracted characters.

Organize folder offers a preview, moves individual files by extension after approval and supports undo for the most recent batch during this session. Action planning separately offers reviewed steps for Calculator, Notepad, standard folders and browser search. These steps launch the target and report launch errors. They do not verify the final contents of the target window.

Dictation uses the existing local Locken Whisper installation. Run the parent backend/setup-locken-voice.cmd if needed. Click the microphone, speak in Arabic, review the resulting text, then send. Typing works without the voice installation.

Compile installer.iss using Inno Setup 6 after running build.cmd to prepare a per-user installer with Start menu integration. The build is unsigned.

## Remaining scope for the optional Qt Quick client

General browser workflows, screen vision, OCR, advanced Office editing, global keyboard activation/emergency stop, hands-free wake, scheduled tasks, opt-in memory, bilingual UI switching and installer signing are pending. Chat accepts both languages. Cloud models require an account and a model ID enabled there.



## Locken while the window is hidden

Right-click the tray icon and enable the Locken wake option. The microphone
stays active until you disable it or quit. Say "يا لوكين، ترجم الشاشة",
or say the wake phrase and follow with your request within ten seconds.
Screen requests capture the monitor under the pointer and send one image
to local Ollama. The app uses Windows text-to-speech for its reply.

Requirements are the existing local Whisper setup, a Windows speaking voice,
and a running Ollama service with qwen3:0.6b and qwen2.5vl:3b installed.
The wake listener starts disabled on each launch.




If the web view fails to load, use the retry or browser button. The desktop
microphone remains available from the toolbar or tray. Its level bar confirms
that audio reaches the local listener. The tray can reopen the last reply.

For screen translation, Windows OCR first tries to read visible text locally.
If OCR finds no text, Locken uses the Ollama vision model. Screen description
uses the vision model directly. The OCR language depends on installed Windows
language support. Screen translation and description work on one capture.
For a read-screen request, recognized text is also available directly via Windows OCR.


Click the Floating Orb to open quick chat. Send text with the microphone off.
The screenshot button hides the assistant briefly, previews one frame from the
selected display, and attaches it only when you press Send. Closing the dialog
or removing the attachment clears the preview. Use Open Locken for the main window.

With multiple displays the screenshot button offers a display picker. Image
analysis uses a bounded request and unloads the vision model after the reply.
If it times out, the assistant returns a short title when Windows OCR can
read it. The website can pause while minimized when WebEngine allows it.

The quick chat and desktop wake handler use Automatic screenshot analysis by
default. Windows OCR runs first. Text requests send extracted text and the
question to the authenticated Locken server for Cerebras or Groq. Visual questions
send the selected image to Gemini. Open and sign in to the trusted Locken website
inside the app for cloud analysis. The desktop API must be deployed on the
server with the corresponding provider keys.

Use Crop Image before Send to share only the selected rectangle. Choose
Offline to use local OCR and Qwen for text, or Full Local to allow the heavier
local vision model. The mode applies to desktop quick chat and desktop wake
requests. Automatic mode sends plain desktop questions through the authenticated fast text route.

## Same-computer connection

From the Windows tray choose the local connection menu and copy a key. In
the website open Device services and paste it in the Local connection panel.
The token is retained in that tab's memory. Copying a new key or revoking
the connection invalidates the old key. The bridge listens on 127.0.0.1
only, defaults to port 8765, and accepts the configured website origin.
Supported actions are status, a single screenshot, and Desktop, Documents,
or Downloads folders. With no local link the website uses its existing
remote screenshot flow.

For a custom deployment set LOCKEN_SITE_URL and LOCKEN_DESKTOP_API_URL in the
Windows app environment. To change the bridge port set both
LOCKEN_LOCAL_BRIDGE_PORT in Windows and VITE_LOCKEN_LOCAL_BRIDGE_PORT before
building the frontend.
