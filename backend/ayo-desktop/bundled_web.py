"""Display the packaged Locken UI using the deployment's storage and login origin."""
import json
import sys
from PySide6.QtWebEngineCore import QWebEngineScript
from desktop_config import ROOT

WEB = ROOT / "web" if getattr(sys, 'frozen', False) else ROOT / "build" / "web"


def install_interface(page, origin):
    # setHtml has a size limit. Keep the shell small and install the module only
    # on that shell, in the top frame of this deployment. Never load a remote entry.
    script = QWebEngineScript()
    script.setName("Locken desktop interface")
    script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
    script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentReady)
    script.setRunsOnSubFrames(False)
    code = (WEB / 'locken.js').read_text(encoding='utf-8')
    script.setSourceCode("""
        if (location.origin === %s && document.querySelector('#root[data-locken-desktop]')) {
            const entry = document.createElement('script');
            entry.type = 'module';
            entry.textContent = %s;
            document.head.appendChild(entry);
            entry.remove();
        }
    """ % (json.dumps(origin), json.dumps(code, ensure_ascii=False)))
    page.scripts().insert(script)
    return (WEB / 'index.html').read_text(encoding='utf-8')
