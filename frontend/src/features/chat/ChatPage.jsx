import { attachmentHeaders } from '../../lib/attachment-headers';
import AppIcon from '../../components/AppIcon';
import { PrivacyDetails } from '../../components/Privacy';
import { useState, useEffect, useRef } from 'react';
import AssistantAttachment from './AssistantAttachment';
import { ComposerImage, ImageConsent } from './ComposerImage';
import RecordedVoice from '../voice/RecordedVoice';
import AgentMode from '../agent/AgentMode';
import VoiceCalendarCard from '../voice/VoiceCalendarCard';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { requestAssistantTool } from '../../lib/assistant-tools';
import { calendarConversation } from '../calendar/calendar-conversation';
import { pastedImage, productSearchQuery, productSearchReply, searchProducts, shoppingLink, wantsProduct } from './composer-image';
import { fieldStyle } from '../../lib/form-styles';
import { useLang } from '../../lib/lang';
import { openMusicRequest } from '../studio/music';
import { speechVoice } from '../voice/speech-voice';
import { useStudio } from '../studio/studio-context';
import { supabase } from '../../lib/supabase';
import useCalendarActions from '../calendar/use-calendar-actions';
import { createWakeListener } from '../voice/wake-listener';
import { voiceState, lockenStop, lockenSpeak } from '../voice/playback';

export default function ChatPage({ initialDraft = '', initialImage = null, onConsumeImage, inline = false, onConsumeQuestion }) {
  const messageList = useRef(null);
  const { memoryForChat, saveMemory } = useStudio();
  const { lang } = useLang();
  const calendarActions = useCalendarActions(lang);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState(initialDraft);
  const [image, setImage] = useState(initialImage);
  const [imageConsent, setImageConsent] = useState(Boolean(initialImage));
  const imageRun = useRef(null);
  const sentInitialImage = useRef(false);
  const sentInitialQuestion = useRef(false);
  const chatPanel = useRef(null);
  useEffect(() => () => imageRun.current?.abort(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recordingDialog = useRef(null);
  const [recordingOpen, setRecordingOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [micLanguage, setMicLanguage] = useState(lang === 'en' ? 'en-US' : 'ar-SA'); const chatMic = useRef(null);
  useEffect(() => { let active = true; supabase.auth.getSession().then(({ data }) => { if (!active) return; try { const value = localStorage.getItem(`locken-wake-name:${data.session?.user.id || 'local'}:speech-language`); if (['ar-SA', 'en-US'].includes(value)) setMicLanguage(value); } catch { /* local preference */ } }); return () => { active = false; chatMic.current?.stop(); }; }, []);
  useEffect(() => { const hide = () => { if (document.visibilityState === 'hidden' && chatMic.current?.enabled) { chatMic.current.hide(); setListening(false); voiceState('idle'); } }; document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide); }, []);
  const [speakingId, setSpeakingId] = useState(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceName, setVoiceName] = useState(() => speechVoice(lang));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_URL}/api/chat`, { headers });
        const json = await response.json();
        if (active && response.ok) setMessages(current => [...(json.messages || []), ...current]);
      } catch { /* نتجاهل */ }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const list = messageList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, busy]);

  const speak = (text, id) => {
    setError('');
    setSpeakingId(id);
    lockenSpeak(text, lang, () => setSpeakingId(null), voiceName, () => {
      setError(lang === 'ar' ? 'تعذّر تشغيل الصوت المختار؛ يُستخدم صوت المتصفح الاحتياطي.' : 'The selected voice is unavailable; using the browser fallback voice.');
    });
  };
  const stopSpeaking = () => { lockenStop(); setSpeakingId(null); };

  const startListening = () => {
    if (chatMic.current?.enabled) { chatMic.current.stop(); setListening(false); voiceState('idle'); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || import.meta.env.LOCKEN_NATIVE || window.matchMedia('(pointer: coarse)').matches) {
      setError('');
      setRecordingOpen(true);
      recordingDialog.current.showModal();
      return;
    }
    stopSpeaking(); setError(''); window.dispatchEvent(new Event('locken-mic-claim'));
    let submitted = false;
    chatMic.current = createWakeListener({ name: 'لوكين', lang: micLanguage, requireWake: false, continuous: true, createRecognition: () => new SR(),
      onHeard: text => setInput(text), onCapture: text => { if (text) setInput(text); },
      onStatus: phase => { setListening(['starting', 'waiting', 'command'].includes(phase)); if (['starting', 'waiting', 'command'].includes(phase)) voiceState('listening'); else if (['off', 'hidden', 'error'].includes(phase) && !submitted) voiceState('idle'); },
      onError: () => { setError('تعذّر سماع الجملة كاملة. جرّب مجددًا أو اكتبها.'); setListening(false); voiceState('idle'); },
      onCommand: async (text, { signal }) => { submitted = true; voiceState('thinking'); await sendText(text, signal); },
    }); chatMic.current.start();
  };

  const sendText = async (text, signal, fromRecorder = false) => {
    if (!text || busy) return;
    setBusy(true); setError('');
    const pendingMessage = { role: 'user', content: text };
    setMessages(previous => [...previous, pendingMessage]);
    if (!fromRecorder) setInput('');
    let repliedWithSpeech = false;
    try {
      const actionReply = await requestAssistantTool(text, lang === 'en', signal) ?? openMusicRequest(text, lang === 'en') ?? await calendarConversation(text, calendarActions, lang === 'en', signal);
      if (signal?.aborted) return;
      if (actionReply !== null) {
        const replyId = `action-${Date.now()}`;
        setMessages(m => [...m, { role: 'assistant', content: actionReply, id: replyId }]);
        if (autoSpeak) { speak(actionReply, replyId); repliedWithSpeech = true; }
        return;
      }
      const headers = await getAuthHeaders();
      const previousSearch = messages.findLast(message => message.searchQuery || message.productQuery);
      const timeout = AbortSignal.timeout(120000);
      const response = await fetch(`${API_URL}/api/chat`, { method: 'POST', headers,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout, body: JSON.stringify({
        message: text, lang, memory: memoryForChat, smartRouting: true,
        previousSearch: previousSearch?.searchQuery || previousSearch?.productQuery,
      }) });
      const json = await response.json();
      if (!response.ok || !json.reply?.trim()) throw new Error(json.error || (lang === 'en' ? 'No reply received.' : 'ما وصل الرد.'));
      const replyId = `live-${Date.now()}`;
      if (signal?.aborted) return;
      setMessages((m) => [...m, {
        role: 'assistant', content: json.reply, id: replyId,
        products: json.results, productQuery: json.productQuery, searchQuery: json.searchQuery,
        memorySuggestion: json.memorySuggestion,
      }]);
      if (autoSpeak) { speak(json.reply, replyId); repliedWithSpeech = true; }
    } catch (err) {
      setMessages(previous => previous.filter(item => item !== pendingMessage));
      if (signal?.aborted) return;
      const reason = err instanceof TypeError || err instanceof SyntaxError || err.name === 'TimeoutError'
        ? (lang === 'en' ? 'No reply received. Check the conversation before retrying.' : 'ما وصل الرد. راجع المحادثة قبل إعادة الإرسال.')
        : err.message;
      if (fromRecorder) throw new Error(reason, { cause: err });
      setInput(previous => previous || text);
      setError(reason);
    } finally {
      setBusy(false);
      if (!repliedWithSpeech) voiceState('idle');
    }
  };

  const paste = event => {
    if (busy) return;
    const file = pastedImage(event);
    if (!file) return;
    if (!file.size || file.size > 12 * 1024 * 1024) {
      setError(lang === 'en' ? 'Paste an image up to 12 MB.' : 'الصق صورة بحجم حتى 12 ميغابايت.');
      return;
    }
    if (chatMic.current?.enabled) { chatMic.current.stop(); setListening(false); voiceState('idle'); }
    setImage(file);
    setImageConsent(false);
    setError('');
  };

  const sendImage = async (text, file, productMode = wantsProduct(text)) => {
    if (!file || imageRun.current) return;
    const run = new AbortController();
    imageRun.current = run;
    setBusy(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams({ lang });
      if (productMode) params.set('mode', 'product');
      const response = await fetch(`${API_URL}/api/attachments?${params}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/octet-stream', ...attachmentHeaders(file.name, text.slice(0, 600)) },
        body: file,
        signal: run.signal,
      });
      const result = await response.json();
      if (run.signal.aborted) return;
      if (!response.ok || !result.reply) throw new Error(result.error || 'attachment');
      const replyId = `image-${Date.now()}`;
      const search = result.productQuery ? await searchProducts(API_URL, result.productQuery, lang, headers, run.signal) : null;
      if (run.signal.aborted) return;
      const products = search?.results;
      const reply = result.productQuery ? `${result.reply}\n\n${productSearchReply(search, lang === 'en')}` : result.reply;
      setMessages(current => [...current,
        { role: 'user', content: text, image: file },
        { role: 'assistant', id: replyId, content: reply, productQuery: result.productQuery, products },
      ]);
      setImage(null);
      setImageConsent(false);
      setInput('');
      if (autoSpeak) speak(reply, replyId);
    } catch (error) {
      if (run.signal.aborted) return;
      const english = lang === 'en';
      if (error.message === 'invalid_file') {
        setError(english ? 'Use a valid PNG, JPEG, or WebP image up to 12 MB.' : 'تأكد أن الصورة بصيغة PNG أو JPEG أو WebP وحجمها حتى 12 ميغابايت.');
      } else if (error.message === 'busy' || error.message === 'provider_limit') {
        setError(english ? 'Image analysis is busy. Try again shortly.' : 'تحليل الصور مشغول حاليًا. جرّب بعد شوي.');
      } else {
        setError(english ? 'Could not analyze the image. You can try again.' : 'تعذّر تحليل الصورة. تقدر تعيد المحاولة.');
      }
    } finally {
      imageRun.current = null;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!initialImage || sentInitialImage.current) return;
    const start = setTimeout(() => {
      sentInitialImage.current = true;
      onConsumeImage(initialImage);
      void sendImage(initialDraft.trim(), initialImage);
    }, 0);
    return () => clearTimeout(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDraft, initialImage]);

  useEffect(() => {
    if (!inline) return;
    chatPanel.current?.scrollIntoView({ block: 'center' });
  }, [inline]);

  useEffect(() => {
    if (!inline || initialImage || !initialDraft.trim() || sentInitialQuestion.current) return;
    const start = setTimeout(() => {
      sentInitialQuestion.current = true;
      onConsumeQuestion();
      void sendText(initialDraft.trim());
    }, 0);
    return () => clearTimeout(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inline, initialDraft, initialImage]);

  const send = (e) => {
    e.preventDefault();
    if (busy || (image && !imageConsent)) return;
    if (chatMic.current?.enabled) { chatMic.current.stop(); setListening(false); voiceState('idle'); }
    if (image) void sendImage(input.trim(), image, e.nativeEvent.submitter?.value === 'product' || wantsProduct(input));
    else void sendText(input.trim());
  };
  const canSend = !busy && (image ? imageConsent : Boolean(input.trim()));

  return (
    <>
    <AgentMode en={lang === 'en'} draft={input} setDraft={setInput} locked={busy || listening || recordingOpen || Boolean(image)}>
    <div ref={chatPanel} className="glass-panel hud-panel chat-shell" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', height: '70vh' }}>
      <header className="dialogue-header">
        <h2>{lang === 'ar' ? 'المساعد' : 'Assistant'}</h2>
        <details className="dialogue-settings">
          <summary>{lang === 'ar' ? 'إعدادات الصوت' : 'Voice settings'}</summary>
          <div>
        <select
          aria-label={lang === 'ar' ? 'صوت المساعد' : 'Assistant voice'}
          value={voiceName}
          onChange={(e) => { stopSpeaking(); setError(''); setVoiceName(e.target.value); localStorage.setItem('locken-voice', e.target.value); localStorage.setItem(e.target.value.startsWith('ar-') ? 'locken-voice-ar' : 'locken-voice-en', e.target.value); }}
          style={{ ...fieldStyle, width: '170px' }}
        >
          <option value="en-GB-RyanNeural">Ryan — English (UK)</option>
          <option value="en-GB-ThomasNeural">Thomas — English (UK)</option>
          <option value="en-US-ChristopherNeural">Christopher — English (US)</option>
          <option value="en-GB-SoniaNeural">Sonia — English (UK)</option>
          <option value="ar-SA-HamedNeural">{lang === 'ar' ? 'حامد — عربي' : 'Hamed — Arabic'}</option>
          <option value="ar-SA-ZariyahNeural">{lang === 'ar' ? 'زارية — عربي' : 'Zariyah — Arabic'}</option>
        </select>
        <select aria-label={lang === 'ar' ? 'لغة المايك' : 'Microphone language'} value={micLanguage} disabled={listening || busy} onChange={event => setMicLanguage(event.target.value)} style={{ ...fieldStyle, width: '150px' }}><option value="ar-SA">{lang === 'ar' ? 'المايك بالعربي' : 'Mic · Arabic'}</option><option value="en-US">{lang === 'ar' ? 'المايك بالإنجليزي' : 'Mic · English'}</option></select>
        <button type="button" onClick={() => speak(voiceName.startsWith('ar-') ? 'مرحبًا يا سيدي، أنا لوكين. كيف أخدمك اليوم؟' : 'At your service, sir.', 'test')}
          style={{ padding: '7px 14px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer', background: 'color-mix(in srgb, var(--lk-brass) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', color: 'var(--lk-brass)' }}>
          🔊 جرّب الصوت
        </button>
        <button onClick={() => { setAutoSpeak(!autoSpeak); if (autoSpeak) stopSpeaking(); }}
          style={{ padding: '7px 14px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer', border: autoSpeak ? '1px solid color-mix(in srgb, var(--lk-brass) 40%, transparent)' : '1px solid color-mix(in srgb, var(--lk-muted) 25%, transparent)', background: autoSpeak ? 'color-mix(in srgb, var(--lk-brass) 12%, transparent)' : 'color-mix(in srgb, var(--lk-muted) 8%, transparent)', color: autoSpeak ? 'var(--lk-ink)' : 'var(--lk-muted)' }}>
          {autoSpeak ? '🔊 الصوت: مفعّل' : '🔇 الصوت: مطفأ'}
        </button>
          <PrivacyDetails en={lang === 'en'} /></div>
        </details>
      </header>

      <div ref={messageList} style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem', padding: '0.5rem' }}>
        <VoiceCalendarCard actions={calendarActions} />
        {messages.length === 0 && (
          <div className="dialogue-start">
            <p className="dialogue-prompt">{lang === 'ar' ? 'وش في بالك؟' : 'What’s on your mind?'}</p>
            <div>{(lang === 'ar' ? ['رتّب لي مهام اليوم', 'ساعدني أخطط لمشروع'] : ['Organize my day', 'Help me plan a project']).map(prompt =>
              <button type="button" key={prompt} onClick={() => { setInput(prompt); document.getElementById('chat-compose')?.focus(); }}>{prompt}</button>
            )}</div>
          </div>
        )}
        {messages.map((m, i) => {
          const mid = m.id || i;
          return (
            <div key={mid} className={`chat-bubble ${m.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}>
              {m.image && <ComposerImage file={m.image} en={lang === 'en'} />}
              <span className="message-body" dir="auto" data-skip-i18n="1">{m.content}</span>
              {m.memorySuggestion && <div>
                <p dir="auto" data-skip-i18n="1">{m.memorySuggestion}</p>
                <button type="button" className="secondary-action" disabled={m.memorySaved} onClick={() => {
                  saveMemory(m.id, m.memorySuggestion);
                  setMessages(current => current.map(item => item.id === m.id ? { ...item, memorySaved: true } : item));
                }}>{m.memorySaved ? (lang === 'en' ? 'Saved' : 'تم الحفظ') : (lang === 'en' ? 'Save preference' : 'احفظ التفضيل')}</button>
              </div>}
              {m.products?.length > 0 && <ul className="chat-product-results">
                {m.products.map((item, index) => <li key={`${item.url}-${index}`}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title || item.url}</a>
                  {item.snippet && <p dir="auto">{item.snippet}</p>}
                </li>)}
              </ul>}
              {m.productQuery && <div><a href={shoppingLink(m.productQuery)} target="_blank" rel="noopener noreferrer">{lang === 'en' ? 'Find stores' : 'شوف المتاجر'} · {m.productQuery}</a></div>}
              {m.role === 'assistant' && (
                <div style={{ marginTop: '6px' }}>
                  <button onClick={() => (speakingId === mid ? stopSpeaking() : speak(m.content, mid))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: speakingId === mid ? 'var(--lk-brass)' : 'var(--lk-muted)', fontSize: '0.8rem', fontWeight: 700 }}>
                    {speakingId === mid ? (lang === 'en' ? 'Stop' : 'إيقاف') : (lang === 'en' ? 'Listen' : 'استمع')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {busy && <div style={{ alignSelf: 'flex-start', color: 'var(--lk-muted)', fontSize: '0.85rem', padding: '0.4rem 0.8rem' }}>⚡ لوكين يفكر...</div>}
      </div>

      {error && <div role="alert" style={{ color: 'var(--lk-brass)', fontSize: '0.85rem', margin: '0.5rem 0' }}>⚠️ {error}</div>}

      <form onSubmit={send} className="chat-composer" onPaste={paste}>
        {image && <div className="composer-image-row">
          <ComposerImage file={image} en={lang === 'en'} disabled={busy} onRemove={() => { setImage(null); setImageConsent(false); }} />
          <ImageConsent checked={imageConsent} onChange={setImageConsent} disabled={busy} en={lang === 'en'} />
        </div>}
        <input dir="auto" id="chat-compose" disabled={busy} aria-label={lang === 'en' ? 'Message Locken' : 'رسالة للوكين'} value={input} onChange={(e) => setInput(e.target.value)} placeholder={lang === 'en' ? 'Write a message…' : 'اكتب رسالتك…'} style={{ ...fieldStyle, fontSize: '1.1rem' }} />
        <AssistantAttachment draft={input} />
        {image && <button type="submit" value="product" className="secondary-action" disabled={!canSend}>{lang === 'en' ? 'Find this product' : 'ابحث عن هذا المنتج'}</button>}
        {!image && input.trim() && <a className="secondary-action" href={shoppingLink(productSearchQuery(input) || input.trim())} target="_blank" rel="noopener noreferrer">{lang === 'en' ? 'Find a product' : 'ابحث عن منتج'}</a>}
        <button type="button" onClick={startListening} disabled={busy || Boolean(image)} aria-label={lang === 'en' ? 'Talk to Locken' : 'تكلّم مع لوكين'} title={lang === 'en' ? 'Talk to Locken' : 'تكلّم مع لوكين'}
          style={{ padding: '12px 16px', background: listening ? 'var(--lk-line)' : 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', border: `1px solid ${listening ? 'color-mix(in srgb, var(--lk-brass) 50%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 35%, transparent)'}`, color: listening ? 'var(--lk-brass)' : 'var(--lk-brass)', borderRadius: '10px', cursor: 'pointer', fontSize: '1.1rem', boxShadow: listening ? '0 0 18px color-mix(in srgb, var(--lk-brass) 40%, transparent)' : 'none' }}>
          {listening ? (lang === 'en' ? 'Listening…' : 'أسمعك…') : <AppIcon name="mic" />}
        </button>
        <button type="submit" disabled={!canSend}
          style={{ padding: '12px 26px', fontSize: '1.05rem', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-brass))', color: 'white', border: 'none', borderRadius: '10px', fontWeight: '700', cursor: canSend ? 'pointer' : 'not-allowed', opacity: canSend ? 1 : 0.6 }}>
          {lang === 'en' ? 'Send' : 'إرسال'}
        </button>
      </form>
      <dialog ref={recordingDialog} className="mobile-recorder" aria-label={lang === 'en' ? 'Voice request' : 'طلب صوتي'}
        onClose={() => { setRecordingOpen(false); voiceState('idle'); }}>
        <header>
          <strong>{lang === 'en' ? 'Voice request' : 'طلب صوتي'}</strong>
          <button type="button" onClick={() => recordingDialog.current.close()}>{lang === 'en' ? 'Close' : 'إغلاق'}</button>
        </header>
        {recordingOpen && <RecordedVoice language={micLanguage}
          onBegin={() => { stopSpeaking(); window.dispatchEvent(new Event('locken-mic-claim')); }}
          onCommand={async (text, signal) => {
            await sendText(text, signal, true);
            if (!signal.aborted) recordingDialog.current?.close();
          }} />}
      </dialog>
    </div>
    </AgentMode>
    </>
  );
}
