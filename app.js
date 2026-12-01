const state = {
  mode: 'JARVIS',
  incoming: '',
  voicePhase: 'idle',
  explanation: '',
  replyPending: false,
  turns: [],
  context: []
};

const modes = ['Professional', 'Friendly', 'Funny', 'Short', 'Apologetic', 'Romantic', 'JARVIS'];
const $ = id => document.getElementById(id);
const themeToggle = $('themeToggle');
const themeMeta = document.querySelector('meta[name="theme-color"]');
const storedTheme = (() => {
  try { return localStorage.getItem('jarvis-theme'); } catch { return null; }
})();
let currentTheme = storedTheme === 'light' ? 'light' : 'dark';

function applyTheme(theme, persist = false) {
  currentTheme = theme;
  document.documentElement.dataset.theme = theme;
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const icon = theme === 'dark'
    ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'
    : '<path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z"/>';
  themeToggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  themeToggle.setAttribute('aria-label', `Switch to ${nextTheme} mode`);
  themeToggle.title = `Switch to ${nextTheme} mode`;
  themeMeta?.setAttribute('content', theme === 'dark' ? '#111b21' : '#f0f2f5');
  if (persist) {
    try { localStorage.setItem('jarvis-theme', theme); } catch { /* Theme still changes for this visit. */ }
  }
}

applyTheme(currentTheme);
const messageStream = $('messageStream');
const modeGrid = $('modeGrid');
const contextChips = $('contextChips');
const contextSummary = $('contextSummary');
const incomingInput = $('incomingInput');
const mediaPreview = $('mediaPreview');
const mediaFileInput = $('mediaFileInput');
const attachButton = $('attachButton');
const mediaFiles = [];
const MAX_MEDIA_FILES = 5;
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

function addMediaFiles(files) {
  for (const file of files) {
    if (!(file.type.startsWith('image/') || file.type.startsWith('video/'))) {
      showToast('Choose an image or video file');
      continue;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      showToast('Each attachment must be 10 MB or smaller');
      continue;
    }
    if (mediaFiles.length >= MAX_MEDIA_FILES) {
      showToast('You can attach up to 5 files per message');
      break;
    }
    if (mediaFiles.some(item => item.file.name === file.name && item.file.size === file.size)) continue;
    const item = { id: crypto.randomUUID(), file, url: URL.createObjectURL(file) };
    mediaFiles.push(item);
    renderMediaPreviews();
  }
}

function renderMediaPreviews() {
  mediaPreview.replaceChildren();
  for (const item of mediaFiles) {
    const card = document.createElement('div');
    card.className = 'media-preview';
    const media = document.createElement(item.file.type.startsWith('image/') ? 'img' : 'video');
    media.src = item.url;
    if (media.tagName === 'VIDEO') { media.muted = true; media.playsInline = true; }
    const kind = document.createElement('span');
    kind.className = 'media-kind';
    kind.textContent = item.file.type.startsWith('image/') ? 'IMAGE' : 'VIDEO';
    const remove = document.createElement('button');
    remove.className = 'media-remove';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remove attachment');
    remove.addEventListener('click', () => {
      const index = mediaFiles.findIndex(entry => entry.id === item.id);
      if (index >= 0) mediaFiles.splice(index, 1);
      URL.revokeObjectURL(item.url);
      renderMediaPreviews();
    });
    card.append(media, kind, remove);
    mediaPreview.append(card);
  }
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this image.')); };
    image.src = url;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function videoFrames(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        if (!duration) throw new Error('This video could not be read.');
        const times = [...new Set([0.08, 0.33, 0.66, 0.92].map(f => Math.min(Math.max(duration * f, 0), Math.max(duration - 0.05, 0))) )];
        const frames = [];
        for (const time of times) {
          await new Promise((done, fail) => {
            video.onseeked = done;
            video.onerror = fail;
            video.currentTime = time;
          });
          const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
          frames.push(canvas.toDataURL('image/jpeg', 0.72));
        }
        resolve(frames);
      } catch (error) { reject(error); }
      finally { URL.revokeObjectURL(url); video.removeAttribute('src'); video.load(); }
    };
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this video.')); };
    video.src = url;
  });
}

async function prepareMediaForAI() {
  const media = [];
  for (const item of mediaFiles) {
    if (item.file.type.startsWith('image/')) {
      media.push({ type: 'image', name: item.file.name, dataUrl: await compressImage(item.file) });
    } else {
      const frames = await videoFrames(item.file);
      frames.forEach((dataUrl, index) => media.push({ type: 'image', name: item.file.name, dataUrl, videoFrame: index + 1 }));
    }
  }
  return media;
}

attachButton.addEventListener('click', () => mediaFileInput.click());
mediaFileInput.addEventListener('change', () => {
  addMediaFiles(Array.from(mediaFileInput.files || []));
  mediaFileInput.value = '';
});
incomingInput.addEventListener('paste', event => {
  const files = Array.from(event.clipboardData?.items || [])
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFile())
    .filter(Boolean);
  if (files.length) {
    event.preventDefault();
    addMediaFiles(files);
  }
});
const voiceButton = $('voiceButton');
const voiceLabel = $('voiceLabel');
const voiceStatus = $('voiceStatus');
const installButton = $('installButton');
const generatingState = $('generatingState');
const apiStatus = $('apiStatus');
const apiStatusDot = $('apiStatusDot');
const toast = $('toast');
const API_BASE = window.location.hostname.endsWith('github.io')
  ? 'https://jarvisreply-dvh8yfjn.manus.space'
  : '';
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let dictationRecognition = null;
let dictationActive = false;
let deferredInstallPrompt = null;

function escapeHtml(text) {
  return String(text).replace(/[&<>'"]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[character]));
}

const languageAliases = {
  js: 'javascript', ts: 'typescript', jsx: 'javascript', tsx: 'typescript',
  py: 'python', sh: 'bash', shell: 'bash', yml: 'yaml', md: 'markdown'
};

const languageKeywords = {
  javascript: 'as async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return switch this throw try typeof var while with yield',
  typescript: 'as async await break case catch class const continue default delete do else export extends finally for from function if import in interface instanceof let namespace new of return switch this throw try typeof type var while with yield implements public private protected readonly',
  python: 'and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match not or pass raise return try while with yield',
  bash: 'case do done elif else esac for function if in select then until while',
  sql: 'select from where and or insert into update delete create alter drop table join left right inner outer on as group by order having limit offset values set distinct'
};

function normalizeLanguage(language = '') {
  const value = String(language).trim().toLowerCase().replace(/[^a-z0-9+#-]/g, '');
  return languageAliases[value] || value || 'code';
}

function highlightCode(source, language) {
  const normalized = normalizeLanguage(language);
  const keywords = new Set((languageKeywords[normalized] || '').split(' ').filter(Boolean));
  const hashComments = ['python', 'bash', 'yaml', 'ruby', 'shell'].includes(normalized);
  const backtickStrings = ['javascript', 'typescript'].includes(normalized);
  let html = '';
  let index = 0;
  const token = (className, value) => `<span class="code-token ${className}">${escapeHtml(value)}</span>`;

  while (index < source.length) {
    const rest = source.slice(index);
    if (rest.startsWith('//') || rest.startsWith('/*') || (hashComments && source[index] === '#')) {
      const end = rest.startsWith('/*') ? (() => {
        const close = source.indexOf('*/', index + 2);
        return close === -1 ? source.length : close + 2;
      })() : (() => {
        const newline = source.indexOf('\n', index);
        return newline === -1 ? source.length : newline;
      })();
      html += token('code-comment', source.slice(index, end));
      index = end;
      continue;
    }
    const quote = source[index];
    if (quote === '"' || quote === "'" || (quote === '`' && backtickStrings)) {
      let end = index + 1;
      while (end < source.length) {
        if (source[end] === '\\') {
          end += 2;
          continue;
        }
        if (source[end] === quote) {
          end += 1;
          break;
        }
        end += 1;
      }
      html += token('code-string', source.slice(index, end));
      index = end;
      continue;
    }
    const number = rest.match(/^(?:0x[\da-f]+|\d+(?:\.\d+)?)/i);
    if (number) {
      html += token('code-number', number[0]);
      index += number[0].length;
      continue;
    }
    const word = rest.match(/^[A-Za-z_$][\w$-]*/);
    if (word) {
      html += keywords.has(word[0].toLowerCase()) ? token('code-keyword', word[0]) : escapeHtml(word[0]);
      index += word[0].length;
      continue;
    }
    html += escapeHtml(source[index]);
    index += 1;
  }
  return html;
}

function inlineMarkdown(text) {
  const tokens = [];
  const hold = value => {
    const marker = `\u0000${tokens.length}\u0000`;
    tokens.push(value);
    return marker;
  };
  let output = escapeHtml(text);
  output = output.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code class="inline-code">${code}</code>`));
  output = output.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const safeUrl = /^(?:https?:\/\/|mailto:)/i.test(url) ? url : '#';
    return hold(`<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noreferrer">${label}</a>`);
  });
  output = output.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  output = output.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  output = output.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  output = output.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  output = output.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  return output.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
}

function renderMarkdown(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  let html = '';
  let paragraph = [];
  let listType = '';
  let listItems = [];
  let quoteLines = [];
  let codeLines = [];
  let codeLanguage = '';
  let inCode = false;
  const flushParagraph = () => {
    if (paragraph.length) {
      html += `<p>${inlineMarkdown(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`;
      paragraph = [];
    }
  };
  const flushList = () => {
    if (!listItems.length) return;
    html += `<${listType}>${listItems.map(item => `<li>${item}</li>`).join('')}</${listType}>`;
    listItems = [];
    listType = '';
  };
  const flushQuote = () => {
    if (!quoteLines.length) return;
    html += `<blockquote>${inlineMarkdown(quoteLines.join('\n')).replace(/\n/g, '<br>')}</blockquote>`;
    quoteLines = [];
  };
  const flushText = () => { flushParagraph(); flushList(); flushQuote(); };
  const codeBlock = () => `<div class="code-block"><div class="code-toolbar"><span class="code-language">${escapeHtml(normalizeLanguage(codeLanguage))}</span><button class="copy-code" type="button" data-copy-code aria-label="Copy code">Copy</button></div><pre><code>${highlightCode(codeLines.join('\n'), codeLanguage)}</code></pre></div>`;

  for (const line of lines) {
    const fence = line.match(/^```\s*([^\s`]*)\s*$/);
    if (inCode) {
      if (fence && !fence[1]) {
        html += codeBlock();
        inCode = false;
        codeLines = [];
        codeLanguage = '';
      } else codeLines.push(line);
      continue;
    }
    if (fence) {
      flushText();
      inCode = true;
      codeLanguage = fence[1];
      continue;
    }
    if (!line.trim()) { flushText(); continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushText();
      html += `<h${heading[1].length}>${inlineMarkdown(heading[2])}</h${heading[1].length}>`;
      continue;
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { flushText(); html += '<hr>'; continue; }
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      flushQuote();
      const nextType = ordered ? 'ol' : 'ul';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push(inlineMarkdown((ordered || unordered)[1]));
      continue;
    }
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      flushList();
      quoteLines.push(quote[1]);
      continue;
    }
    flushList();
    flushQuote();
    paragraph.push(line);
  }
  if (inCode) html += codeBlock();
  flushText();
  return html || '<p></p>';
}

function renderMessages() {
  const messages = state.turns.map(turn => {
    if (turn.assistant) {
      return `
        <div class="message assistant-message">
          <div class="message-avatar assistant-avatar">J</div>
          <div class="message-content">
            <div class="message-author">JARVIS <span>assistant</span></div>
            <div class="message-bubble assistant-bubble">${renderMarkdown(turn.text)}</div>
            <div class="message-time">${escapeHtml(turn.time)}</div>
          </div>
        </div>
      `;
    }
    return `
      <div class="message ${turn.outgoing ? 'outgoing' : ''}">
        <div class="message-avatar ${turn.outgoing ? 'you-avatar' : ''}">${turn.outgoing ? 'Y' : 'J'}</div>
        <div class="message-content">
          <div class="message-author">${escapeHtml(turn.from)}</div>
          <div class="message-bubble plain-bubble">${escapeHtml(turn.text)}</div>
          <div class="message-time">${escapeHtml(turn.time)}</div>
        </div>
      </div>
    `;
  }).join('');
  const typing = state.replyPending ? `
    <div class="message assistant-message typing-message" aria-label="JARVIS is typing">
      <div class="message-avatar assistant-avatar">J</div>
      <div class="message-content">
        <div class="message-author">JARVIS <span>thinking</span></div>
        <div class="typing-indicator"><i></i><i></i><i></i></div>
      </div>
    </div>
  ` : '';
  messageStream.innerHTML = messages + typing;
  messageStream.scrollTop = messageStream.scrollHeight;
}

function renderModes() {
  modeGrid.innerHTML = modes.map((mode, index) => `
    <button class="mode-button ${state.mode === mode ? 'active' : ''}" data-mode="${mode}" aria-pressed="${state.mode === mode}">
      ${String(index + 1).padStart(2, '0')} ${mode}
    </button>
  `).join('');

  modeGrid.querySelectorAll('[data-mode]').forEach(button => {
    button.addEventListener('click', () => {
      state.mode = button.dataset.mode;
      state.explanation = '';
      generatingState.textContent = 'ready to generate';
      renderModes();
    });
  });
}

function renderContext() {
  contextChips.innerHTML = state.context.map(item => `<span class="context-chip">${escapeHtml(item)}</span>`).join('');
  contextSummary.textContent = state.incoming
    ? 'JARVIS is using the messages in this conversation to understand the current request.'
    : 'Your conversation context will appear here as you add messages.';
  $('turnCount').textContent = `${state.turns.length} turns in working memory`;
}

async function generate() {
  if (state.replyPending) return '';
  const text = incomingInput.value.trim();
  if (!text && mediaFiles.length === 0) {
    showToast('Add a message or attach a picture/video first');
    incomingInput.focus();
    return '';
  }

  state.incoming = text;
  const displayText = text || `[Attached ${mediaFiles.length} media file(s)]`;
  state.turns.push({ from: 'Pasted message', text: displayText, time: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date()) });
  state.context.unshift(`latest ask: ${text.slice(0, 28)}${text.length > 28 ? '…' : ''}`);
  state.replyPending = true;
  renderMessages();
  renderContext();
  generatingState.textContent = mediaFiles.length ? `sending ${mediaFiles.length} attachment(s) for visual analysis…` : 'calling managed AI…';
  $('generateButton').disabled = true;
  try {
    const response = await fetch(`${API_BASE}/api/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text || 'Please analyze the attached media and describe what is relevant.',
        mode: state.mode,
        turns: state.turns,
        context: state.context,
        media: await prepareMediaForAI()
      })
    });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error(payload.error || 'The AI endpoint failed.');
    state.explanation = payload.explanation || '';
    const reply = typeof payload.reply === 'string' ? payload.reply.trim() : '';
    if (!reply) throw new Error('The AI API returned an empty reply. Please try again.');
    state.turns.push({ from: 'JARVIS', text: reply, time: 'now', assistant: true });
    generatingState.textContent = 'live AI response';
    mediaFiles.splice(0).forEach(item => URL.revokeObjectURL(item.url));
    renderMediaPreviews();
    showToast('JARVIS reply ready');
  } catch (error) {
    state.explanation = '';
    generatingState.textContent = 'AI unavailable';
    showToast(error.message || 'The AI API is unavailable. No reply was generated.');
  } finally {
    state.replyPending = false;
    renderMessages();
    $('generateButton').disabled = false;
  }

  return state.turns.findLast(turn => turn.assistant)?.text || '';
}

function stopDictation(message = 'transcript ready · review before sending') {
  dictationActive = false;
  dictationRecognition?.stop();
  voiceButton.classList.remove('listening');
  voiceButton.setAttribute('aria-label', 'Dictate message');
  voiceButton.title = 'Dictate message';
  voiceLabel.textContent = 'Dictate';
  voiceStatus.textContent = message;
}

function startDictation() {
  if (!SpeechRecognition) {
    showToast('Speech input is not supported in this browser. Try a recent version of Safari or Chrome.');
    return;
  }
  if (dictationActive) {
    stopDictation('dictation stopped');
    return;
  }
  dictationRecognition = new SpeechRecognition();
  dictationRecognition.continuous = false;
  dictationRecognition.interimResults = true;
  dictationRecognition.lang = navigator.language || 'en-US';
  dictationActive = true;
  voiceButton.classList.add('listening');
  voiceButton.setAttribute('aria-label', 'Stop dictation');
  voiceButton.title = 'Stop dictation';
  voiceLabel.textContent = 'Listening…';
  voiceStatus.textContent = 'Listening · speak now';
  dictationRecognition.onresult = event => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i += 1) transcript += event.results[i][0].transcript;
    incomingInput.value = transcript;
    incomingInput.dispatchEvent(new Event('input'));
  };
  dictationRecognition.onerror = event => {
    const messages = {
      'not-allowed': 'Microphone permission denied · allow access in browser settings',
      'audio-capture': 'No microphone detected',
      network: 'Speech recognition needs an internet connection'
    };
    stopDictation(messages[event.error] || `Dictation error · ${event.error}`);
  };
  dictationRecognition.onend = () => {
    if (dictationActive) stopDictation();
    else {
      voiceButton.classList.remove('listening');
      voiceLabel.textContent = 'Dictate';
    }
  };
  try {
    dictationRecognition.start();
  } catch (error) {
    stopDictation(error.message || 'Could not start microphone');
  }
}

async function checkApi() {
  try {
    const response = await fetch(`${API_BASE}/api/health`);
    const payload = await response.json();
    const connected = Boolean(response.ok && payload.aiConfigured);
    apiStatus.textContent = connected ? 'AI service ready' : 'AI service needs server setup';
    apiStatusDot.classList.toggle('connected', connected);
  } catch {
    apiStatus.textContent = 'AI service unavailable';
    apiStatusDot.classList.remove('connected');
  }
}

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

async function copyCode(button) {
  const code = button.closest('.code-block')?.querySelector('code')?.textContent || '';
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = code;
    document.body.appendChild(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }
  button.textContent = 'Copied';
  window.setTimeout(() => { button.textContent = 'Copy'; }, 1400);
  showToast('Code copied to clipboard');
}

function setupPwa() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  installButton.hidden = isStandalone;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // The app remains fully usable when a browser blocks service workers.
    });
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      showToast('Use your browser menu and choose Add to Home Screen');
      return;
    }
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') showToast('JARVIS is being added to your home screen');
    deferredInstallPrompt = null;
    installButton.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installButton.hidden = true;
    showToast('JARVIS installed — launch it from your home screen');
  });
}

$('generateButton').addEventListener('click', () => generate());
messageStream.addEventListener('click', event => {
  const button = event.target.closest('[data-copy-code]');
  if (button) copyCode(button);
});
themeToggle.addEventListener('click', () => applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true));
incomingInput.addEventListener('input', () => {
  incomingInput.style.height = 'auto';
  incomingInput.style.height = `${Math.min(incomingInput.scrollHeight, 220)}px`;
});
incomingInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!state.replyPending) generate();
  }
});
voiceButton.addEventListener('click', startDictation);
$('explainButton').addEventListener('click', () => {
  const reason = state.explanation || `JARVIS is using ${state.turns.length} turns, ${state.context.length} context signals, and the ${state.mode} tone.`;
  showToast(reason);
});
$('newThreadButton').addEventListener('click', () => {
  state.turns = [];
  state.context = [];
  state.incoming = '';
  state.replyPending = false;
  state.explanation = '';
  incomingInput.value = '';
  mediaFiles.splice(0).forEach(item => URL.revokeObjectURL(item.url));
  renderMediaPreviews();
  renderMessages();
  renderContext();
  generatingState.textContent = 'new thread';
  showToast('New empty thread ready');
});
setupPwa();
renderMessages();
renderModes();
renderContext();
checkApi();
