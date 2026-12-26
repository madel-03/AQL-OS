import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtQuick.Window
import QtQuick.Dialogs as Dialogs

ApplicationWindow {
    id: win
    width: 1060; height: 700; minimumWidth: 640; minimumHeight: 440
    readonly property var paletteTokens: desktop.tokens
    visible: true; title: "لوكين | Locken."; color: paletteTokens.background
    Material.theme: Material.Dark
    Material.accent: paletteTokens.brass
    Material.primary: paletteTokens.surface
    Material.background: paletteTokens.surface
    Material.foreground: paletteTokens.ink
    font.family: paletteTokens.body
    property var installed: []
    property var dataState: JSON.parse(desktop.state)
    property bool folded: false
    Dialogs.FolderDialog { id: chooseFolder; onAccepted: desktop.previewFolder(selectedFolder) }
    Dialog {
        id: preview; anchors.centerIn: parent; modal: true; title: "مراجعة نقل الملفات"
        standardButtons: Dialog.Ok | Dialog.Cancel
        width: Math.min(540, win.width - 56); height: Math.min(470, win.height - 48)
        property var files: []
        property var conflicts: []
        property var excluded: []
        property int total: files.length - excluded.length
        onTotalChanged: if (visible) standardButton(Dialog.Ok).enabled = total > 0
        onOpened: standardButton(Dialog.Ok).enabled = total > 0
        onAccepted: desktop.moveSelected(files.map((v,i) => i).filter(i => !excluded.includes(i)))
        ColumnLayout {
            anchors.fill: parent
            Label { text: "المحدد للنقل " + preview.total + " من " + preview.files.length }
            ScrollView {
                visible: preview.conflicts.length > 0; Layout.fillWidth: true; Layout.preferredHeight: 62
                TextArea { readOnly: true; wrapMode: Text.Wrap; color: win.paletteTokens.brass
                    text: "استُبعدت ملفات موجودة بنفس الاسم في الوجهة\n" + preview.conflicts.join("، ") }
            }
            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true; clip: true
                model: preview.files
                ScrollBar.vertical: ScrollBar {}
                delegate: CheckBox {
                    required property int index
                    required property string modelData
                    width: ListView.view.width; text: modelData
                    checked: !preview.excluded.includes(index)
                    onClicked: preview.excluded = checked ? preview.excluded.filter(i => i !== index) : preview.excluded.concat(index)
                    ToolTip.visible: hovered; ToolTip.text: modelData
                }
            }
        }
    }
    Dialog {
        id: actions; anchors.centerIn: parent; modal: true; title: "السماح بتنفيذ الخطوات؟"
        standardButtons: Dialog.Ok | Dialog.Cancel
        onAccepted: desktop.runActions()
        Label { id: steps; width: 400; wrapMode: Text.Wrap }
    }
    property string docNotice: ""
    property string imported: ""
    property string exportContent: ""
    Connections {
        target: desktop
        function onActionPreview(value) { steps.text = value; actions.open() }
        function onPreviewReady(value) { const result = JSON.parse(value)
            preview.excluded = []; preview.files = result.files; preview.conflicts = result.conflicts
            preview.open()
        }
        function onModelsReady(value) {
            win.installed = JSON.parse(value)
            settings.pickModel()
        }
        function onHeard(value) { composer.text = value }
        function onDocumentReady(value) { win.imported = value; win.docNotice = "المرفق جاهز للإرسال" }
        function onDocumentStatus(value) { win.docNotice = value }
    }
    Dialogs.FileDialog {
        id: openDoc; nameFilters: ["Documents (*.pdf *.docx *.xlsx *.txt)"]
        onAccepted: { win.imported = ""; win.docNotice = "قراءة الملف…"; desktop.readDocument(selectedFile) }
    }
    Dialogs.FileDialog {
        id: saveDoc; fileMode: Dialogs.FileDialog.SaveFile
        nameFilters: ["Word (*.docx)", "Excel (*.xlsx)"]
        defaultSuffix: selectedNameFilter.index === 1 ? "xlsx" : "docx"
        onAccepted: desktop.saveDocument(selectedFile, win.exportContent)
    }
    function submit() {
        if (!composer.text.trim() || dataState.busy) return
        desktop.send(composer.text + (imported ? "\n\n[محتوى المستند المرفق]\n" + imported : ""))
        if (dataState.busy) { composer.clear(); imported = ""; docNotice = "" }
    }
    RowLayout {
        anchors.fill: parent; anchors.margins: 12; spacing: 20; layoutDirection: Qt.RightToLeft
        Rectangle {
            Layout.fillHeight: true; Layout.preferredWidth: win.folded ? 64 : 234
            radius: 14; border.color: win.paletteTokens.line; color: win.paletteTokens.surface
            ColumnLayout {
                anchors.fill: parent; anchors.margins: 12
                RowLayout {
                    Layout.fillWidth: true
                    Image { visible: !win.folded; source: "assets/locken-192.png"; Layout.preferredWidth: 38; Layout.preferredHeight: 38 }
                    Column {
                        visible: !win.folded
                        spacing: -5
                        Label { text: win.paletteTokens.name; font.family: win.paletteTokens.display; font.weight: Font.DemiBold; font.pixelSize: 24; color: win.paletteTokens.ink }
                        Label { anchors.horizontalCenter: parent.horizontalCenter; text: win.paletteTokens.arabic; font.pixelSize: 19; font.weight: Font.DemiBold; color: win.paletteTokens.ink }
                    }
                    Item { Layout.fillWidth: true }
                    ToolButton { text: win.folded ? "+" : "–"; Accessible.name: win.folded ? "فتح القائمة" : "طي القائمة"; onClicked: win.folded = !win.folded }
                }
                Button { text: win.folded ? "+" : "محادثة جديدة  +"; enabled: !win.dataState.busy; onClicked: desktop.select(0) }
                TextField { visible: !win.folded; Layout.fillWidth: true; placeholderText: "بحث في المحادثات"; onTextEdited: desktop.search(text) }
                ListView {
                    visible: !win.folded; Layout.fillWidth: true; Layout.fillHeight: true
                    clip: true; model: win.dataState.chats
                    delegate: ItemDelegate { required property var modelData; width: ListView.view.width
                        text: modelData[1]; enabled: !win.dataState.busy; onClicked: desktop.select(modelData[0]) }
                }
                Item { visible: win.folded; Layout.fillHeight: true }
                ToolButton { visible: !win.folded; text: "تنظيم مجلد"; enabled: !win.dataState.busy; onClicked: chooseFolder.open() }
                ToolButton { visible: win.dataState.canUndo; text: "تراجع عن النقل"; enabled: !win.dataState.busy; onClicked: desktop.moveFiles(true) }
                ToolButton { text: win.folded ? "" : "الكرة العائمة"; Accessible.name: "الكرة العائمة"; icon.source: win.folded ? "assets/locken-orb.png" : ""; icon.color: "transparent"; onClicked: floatingOrb.visible = !floatingOrb.visible }
                ToolButton { text: win.folded ? "..." : "الإعدادات"; Accessible.name: "الإعدادات"; enabled: !win.dataState.busy; onClicked: settings.open() }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true; Layout.fillHeight: true; Layout.rightMargin: 20; Layout.topMargin: 18; Layout.bottomMargin: 16
            Label { text: "تحدّث مع لوكين"; Layout.alignment: Qt.AlignRight; font.pixelSize: 26; font.weight: Font.DemiBold; color: win.paletteTokens.ink }
            Label { Layout.alignment: Qt.AlignRight; padding: 7; text: win.dataState.provider === "Ollama" ? "محلي على جهازك" : "تحليل سحابي"; color: win.paletteTokens.brass
                background: Rectangle { radius: 7; color: win.paletteTokens.surface; border.color: win.paletteTokens.line }
            }
            ListView {
                id: messages
                Column {
                    anchors.centerIn: parent; visible: messages.count === 0
                    spacing: 20
                    Image {
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: Math.min(156, Math.max(50, messages.height - 100)); height: width
                        source: "assets/locken-orb.png"; smooth: true
                    }
                    Label { text: "كيف أقدر أساعدك اليوم؟"; font.pixelSize: 26; font.weight: Font.DemiBold; color: win.paletteTokens.ink }
                }
                clip: true; Layout.fillHeight: true; Layout.fillWidth: true; spacing: 10
                model: win.dataState.messages.concat(win.dataState.partial ? [{role:"assistant", content:win.dataState.partial}] : [])
                onContentHeightChanged: positionViewAtEnd()
                delegate: Rectangle {
                    required property var modelData
                    required property int index
                    width: messages.width; height: body.implicitHeight + 26 + (saveReply.visible ? saveReply.height : 0); radius: 12
                    color: win.paletteTokens.surface; border.color: modelData.role === "user" ? win.paletteTokens.brass : win.paletteTokens.line
                    TextEdit {
                        id: body; anchors.left: parent.left; anchors.right: parent.right; anchors.margins: 14; y: 12
                        text: parent.modelData.content; color: win.paletteTokens.ink; font.pixelSize: 16
                        readOnly: true; selectByMouse: true; wrapMode: TextEdit.Wrap
                        textFormat: TextEdit.PlainText
                    }
                    ToolButton {
                        id: saveReply; anchors.bottom: parent.bottom; anchors.right: parent.right
                        visible: parent.modelData.role === "assistant" && parent.index < win.dataState.messages.length
                        text: "حفظ الرد"
                        onClicked: { win.exportContent = parent.modelData.content; saveDoc.open() }
                    }
                }
            }
            RowLayout {
                ToolButton { text: win.dataState.listening ? "إيقاف المايك" : "إملاء"; onClicked: desktop.toggleVoice() }
                layoutDirection: Qt.RightToLeft; Layout.fillWidth: true
                ToolButton { text: "خطّة تنفيذ"; enabled: !win.dataState.busy && !!composer.text.trim() && !win.imported; onClicked: desktop.prepareActions(composer.text) }
                ToolButton { text: "إزالة المرفق"; visible: !!win.imported; onClicked: {win.imported = ""; win.docNotice = ""} }
                Label { text: win.docNotice; Layout.minimumWidth: 0; Layout.fillWidth: true; wrapMode: Text.Wrap }
            }
            Label { text: win.dataState.notice; visible: text.length > 0; Layout.fillWidth: true; wrapMode: Text.Wrap; color: win.paletteTokens.brass }
            RowLayout {
                Layout.fillWidth: true
                layoutDirection: Qt.RightToLeft
                ToolButton { text: "إرفاق"; Accessible.name: "إرفاق مستند"; enabled: !win.dataState.busy; onClicked: openDoc.open() }
                TextField { id: composer; Layout.minimumWidth: 0; Layout.fillWidth: true; horizontalAlignment: TextInput.AlignRight; placeholderText: "اسأل لوكين…"; onAccepted: win.submit() }
                Button {
                    text: win.dataState.busy ? "إيقاف" : "إرسال"
                    implicitWidth: 86; implicitHeight: 48
                    background: Rectangle {
                        radius: 8; color: win.dataState.busy ? win.paletteTokens.surface : win.paletteTokens.brass
                        border.color: win.dataState.busy ? win.paletteTokens.signal : win.paletteTokens.brass
                    }
                    contentItem: Label {
                        text: parent.text; font.weight: Font.DemiBold
                        horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter
                        color: win.dataState.busy ? win.paletteTokens.ink : win.paletteTokens.background
                    }
                    onClicked: win.dataState.busy ? desktop.stop() : win.submit()
                }
            }
        }
    }
    Shortcut { sequence: "Ctrl+I"; onActivated: floatingOrb.visible = !floatingOrb.visible }
    Window {
        id: floatingOrb; title: "الكرة العائمة · لوكين"; color: "transparent"
        flags: Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
        property bool expanded: false
        width: expanded ? 380 : 156; height: expanded ? 114 : 48
        x: Math.round((Screen.width-width)/2); y: 12
        Rectangle {
            anchors.fill: parent; radius: 21; color: win.paletteTokens.surface; border.color: win.paletteTokens.brass
            ColumnLayout {
                anchors.fill: parent; anchors.margins: 6
                RowLayout {
                    Layout.fillWidth: true
                    Item {
                        Layout.preferredWidth: 34; Layout.preferredHeight: 34
                        Image { source: "assets/locken-orb.png"; anchors.fill: parent; smooth: true }
                        Rectangle { width: 5; height: 5; radius: 3; color: win.dataState.listening ? win.paletteTokens.ink : win.dataState.busy ? win.paletteTokens.brass : win.paletteTokens.muted; anchors.right: parent.right }
                    }
                    Label {
                        Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter
                        text: win.dataState.busy ? "لوكين   •   يجيب" : "لوكين   •   جاهز"; color: win.paletteTokens.ink
                        MouseArea { anchors.fill: parent; onPressed: floatingOrb.startSystemMove() }
                    }
                    ToolButton { text: floatingOrb.expanded ? "−" : "+"; onClicked: floatingOrb.expanded = !floatingOrb.expanded }
                }
                RowLayout {
                    visible: floatingOrb.expanded
                    TextField { id: quick; Layout.fillWidth: true; placeholderText: "اسأل لوكين"; onAccepted: {
                        if (text.trim() && !win.dataState.busy) { desktop.send(text); if (win.dataState.busy) clear() }
                    } }
                    ToolButton { text: win.dataState.busy ? "إيقاف" : "المحادثة"; onClicked: {
                        if (win.dataState.busy) desktop.stop(); else { win.showNormal(); win.raise(); win.requestActivate() }
                    } }
                }
            }
        }
    }
    Dialog {
        id: settings; anchors.centerIn: parent; modal: true; title: "إعدادات المحادثة"
        function pickModel() {
            if (provider.currentText !== "Ollama" || !win.installed.length) return
            const i = win.installed.findIndex(item => item.name === modelName.text)
            models.currentIndex = Math.max(0, i)
            modelName.text = win.installed[models.currentIndex].name
        }
        onOpened: { disclosure.checked = false; desktop.refreshModels(); provider.currentIndex = provider.find(win.dataState.provider); modelName.text = win.dataState.model; secret.clear() }
        ColumnLayout {
            Label { text: win.dataState.provider === "Ollama" ? "محلي على جهازك" : "تحليل سحابي"; color: win.paletteTokens.brass }
            ToolButton { id: disclosure; text: checked ? "تفاصيل الخصوصية  −" : "تفاصيل الخصوصية  +"; checkable: true }
            ColumnLayout {
            visible: disclosure.checked
            Label { text: "اختر المزوّد والنموذج. تغادر المحادثة جهازك عند اختيار مزوّد سحابي." }
            ComboBox { id: provider; model: ["Ollama","OpenAI","Anthropic"]; onActivated: { modelName.text = desktop.modelFor(currentText); settings.pickModel(); secret.clear() } }
            ComboBox {
                id: models; visible: provider.currentText === "Ollama" && win.installed.length > 0
                Layout.preferredWidth: 380; model: win.installed; textRole: "label"; valueRole: "name"
                onActivated: modelName.text = currentValue
            }
            Label { visible: provider.currentText === "Ollama" && !win.installed.length; text: "إذا لم تظهر النماذج شغّل Ollama أو اكتب الاسم يدويًا" }
            TextField { id: modelName; visible: !models.visible; Layout.preferredWidth: 360; placeholderText: "اسم النموذج" }
            TextField { id: secret; visible: provider.currentText !== "Ollama"; Layout.fillWidth: true; echoMode: TextInput.Password; placeholderText: "مفتاح API جديد" }
            Button { text: "حفظ"; onClicked: { if (desktop.configure(provider.currentText,modelName.text,secret.text)) settings.close() } }
            }
        }
    }
}





