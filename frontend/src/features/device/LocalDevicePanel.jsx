import { useEffect, useState } from 'react';
import { connectLocalDevice, disconnectLocalDevice, hasLocalDevice, localDeviceAction } from './local-device';

export default function LocalDevicePanel({ en }) {
  const [key, setKey] = useState('');
  const [paired, setPaired] = useState(hasLocalDevice);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const [online, setOnline] = useState(false);
  useEffect(() => {
    if (!paired) return;
    let live = true;
    const check = async () => {
      try {
        await localDeviceAction({ action:'status' });
        if (live) setOnline(true);
      } catch (error) {
        if (!live) return;
        setOnline(false);
        if (error.message === 'invalid_key') {
          disconnectLocalDevice(); setPaired(false);
          setStatus(en ? 'Pair again in Locken for Windows.' : 'أعد الربط في لوكين على ويندوز.');
        }
      }
    };
    void check();
    const timer = setInterval(check, 12000);
    return () => { live = false; clearInterval(timer); };
  }, [paired,en]);

  async function connect(event) {
    event?.preventDefault();
    setBusy(true);
    setStatus('');
    try {
      await connectLocalDevice(event ? key : undefined);
      setOnline(true);
      setPaired(true);
      setKey('');
    } catch (error) {
      setStatus(error.message === 'declined' ? (en ? 'Pairing declined or expired.' : 'رُفض الربط أو انتهت مهلته.') : error.message === 'invalid_key'
        ? (en ? 'Copy a new key from the Windows app.' : 'انسخ مفتاحًا جديدًا من تطبيق ويندوز.')
        : (en ? 'Check the Windows app and your browser’s local network permission.' : 'تأكد أن تطبيق ويندوز شغّال وأن المتصفح يسمح بالاتصال بالشبكة المحلية.'));
    } finally {
      setBusy(false);
    }
  }

  async function openFolder(folder) {
    setBusy(true);
    setStatus('');
    try {
      await localDeviceAction({ action: 'open_folder', folder });
      setStatus(en ? 'Folder opened.' : 'تم فتح المجلد.');
    } catch {
      setStatus(en ? 'Could not open the folder. Check the local connection.' : 'تعذّر فتح المجلد. تحقق من الربط المحلي.');
    } finally { setBusy(false); }
  }

  return <section className="device-preview">
    <h4>{en ? 'Local connection · Windows' : 'ربط محلي · ويندوز'}</h4>
    {paired ? <div className="studio-actions">
      <span role="status">{online ? (en ? 'Connected' : 'متصل') : (en ? 'Reconnecting…' : 'جارٍ إعادة الاتصال…')}</span>
      {Object.entries(en ? { desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' } : { desktop: 'سطح المكتب', documents: 'المستندات', downloads: 'التنزيلات' }).map(([folder, title]) =>
        <button key={folder} type="button" className="studio-text-button" disabled={busy || !online} onClick={() => void openFolder(folder)}>{title}</button>)}
      <button type="button" className="studio-text-button" disabled={busy} onClick={() => { disconnectLocalDevice(); setPaired(false); setStatus(''); }}>{en ? 'Disconnect this tab' : 'افصل هذا التبويب'}</button>
    </div> : <>
      <p>{en ? 'Start Locken on this PC, then approve the connection in Windows.' : 'شغّل لوكين على هذا الكمبيوتر ووافق على طلب الربط في ويندوز.'}</p>
      <button className="studio-primary" disabled={busy} onClick={() => connect()}>{busy ? (en ? 'Connecting…' : 'جارٍ الاتصال…') : (en ? 'Pair with Windows' : 'اربط بويندوز')}</button>
      <details><summary>{en ? 'Use a key instead' : 'الربط بمفتاح'}</summary>
      <p className="studio-muted">{en ? 'On the same computer, copy the local key from the Locken icon next to the clock.' : 'على نفس الكمبيوتر، انسخ مفتاح الربط المحلي من أيقونة لوكين جنب الساعة.'}</p>
      <form className="studio-actions" onSubmit={connect}>
        <label>{en ? 'Local connection key' : 'مفتاح الربط المحلي'}<input className="studio-input" autoComplete="off" type="password" value={key} onChange={event => setKey(event.target.value)} required /></label>
        <button className="studio-primary" disabled={busy || !key.trim()}>{en ? 'Connect locally' : 'اربط محليًا'}</button>
      </form></details>
    </>}
    {status && <p role="status">{status}</p>}
  </section>;
}
