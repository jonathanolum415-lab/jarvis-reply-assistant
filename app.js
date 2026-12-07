const state = {
  mode: 'JARVIS',
  incoming: '',
  voicePhase: 'idle',
  explanation: '',
  replyPending: false,
  turns: [],
  context: [],
  attachments: [],
  pendingRequest: null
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
const voiceButton = $('voiceButton');
const voiceLabel = $('voiceLabel');
const voiceStatus = $('voiceStatus');
const attachmentList = $('attachmentList');
const attachmentButton = $('attachmentButton');
const attachmentInput = $('attachmentInput');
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
let serviceWorkerRegistrationPromise = null;
const MAX_ATTACHMENTS = 4;
const MAX_IMAGE_EDGE = 2000;
const MAX_IMAGE_DATA_URL_CHARS = 5_800_000;
const MAX_TOTAL_ATTACHMENT_CHARS = 8_800_000;
const attachmentObjectUrls = new Set();
const DOCUMENT_TYPES_BY_EXTENSION = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

function escapeHtml(text) {
  return String(text).replace(/[&<>'"]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[character]));
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1) return 'file';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function createAttachmentObjectUrl(file) {
  const url = URL.createObjectURL(file);
  attachmentObjectUrls.add(url);
  return url;
}

function releaseAttachmentObjectUrls() {
  attachmentObjectUrls.forEach(url => URL.revokeObjectURL(url));
  attachmentObjectUrls.clear();
}

function createAttachmentId() {
  return typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function detectAttachmentKind(file) {
  const mime = String(file?.type || '').toLowerCase();
  const name = String(file?.name || '').toLowerCase();
  const extension = name.includes('.') ? name.split('.').pop() : '';
  const documentType = DOCUMENT_TYPES_BY_EXTENSION[extension];
  if (documentType) return { kind: 'document', type: documentType };
  if (mime.startsWith('video/')) return { kind: 'video', type: mime };
  if (mime.startsWith('image/')) return { kind: 'image', type: mime };
  if (mime === 'application/pdf' || mime === 'application/msword' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return { kind: 'document', type: mime };
  }
  return { kind: 'file', type: mime || 'application/octet-stream' };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name || 'that image'}.`));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('That image could not be decoded by this browser.'));
    image.src = dataUrl;
  });
}

async function prepareImageAttachment(file) {
  const type = String(file.type || '').toLowerCase();
  const supported = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!type.startsWith('image/') || type === 'image/svg+xml') throw new Error(`${file.name || 'This file'} is not a supported photo.`);
  const originalDataUrl = await readAsDataUrl(file);
  let image;
  try {
    image = await loadImage(originalDataUrl);
  } catch (error) {
    if (type === 'image/heic' || type === 'image/heif') {
      throw new Error('This iPhone photo uses HEIC/HEIF, which this browser cannot decode. Export it as JPEG or choose a screenshot, then try again.');
    }
    throw error;
  }
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  const longestEdge = Math.max(naturalWidth, naturalHeight);
  if (supported.has(type) && longestEdge <= MAX_IMAGE_EDGE && originalDataUrl.length <= MAX_IMAGE_DATA_URL_CHARS) {
    return { dataUrl: originalDataUrl, type, width: naturalWidth, height: naturalHeight };
  }

  const scale = Math.min(1, MAX_IMAGE_EDGE / longestEdge);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Could not prepare ${file.name || 'that image'} for analysis.`);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let dataUrl = '';
  for (const quality of [0.88, 0.8, 0.72, 0.62]) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_IMAGE_DATA_URL_CHARS) break;
  }
  if (dataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
    throw new Error('That image is still too large after resizing. Choose a smaller photo and try again.');
  }
  return { dataUrl, type: 'image/jpeg', width: canvas.width, height: canvas.height };
}


async function prepareVideoFrames(file, maxFrames = 4) {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;
  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('This video could not be opened by the browser.'));
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('This video has no readable duration.');
    }
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    if (!width || !height) throw new Error('This video has no readable picture frames.');
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare this video for visual analysis.');
    const fractions = video.duration < 2
      ? [0.1, 0.5, 0.9].slice(0, maxFrames)
      : [0.08, 0.33, 0.66, 0.92].slice(0, maxFrames);
    const frames = [];
    for (let i = 0; i < fractions.length; i += 1) {
      const target = Math.min(Math.max(0, video.duration - 0.05), video.duration * fractions[i]);
      await new Promise((resolve, reject) => {
        video.onseeked = resolve;
        video.onerror = () => reject(new Error('Could not read a frame from this video.'));
        video.currentTime = target;
      });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length > 2_200_000) {
        throw new Error('A video frame is too large to send. Try a shorter or lower-resolution video.');
      }
      frames.push({
        dataUrl,
        type: 'image/jpeg',
        width: canvas.width,
        height: canvas.height,
        frameNumber: i + 1
      });
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

function renderAttachmentCards(attachments = [], removable = false) {
  return attachments.map((attachment, index) => {
    const src = typeof attachment.dataUrl === 'string' && attachment.dataUrl
      ? attachment.dataUrl
      : (typeof attachment.openUrl === 'string' ? attachment.openUrl : '');
    const name = attachment.name || 'Attached file';
    const isVisual = attachment.kind === 'image';
    const preview = isVisual
      ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(name)}" />`
      : `<span class="attachment-file-icon" aria-hidden="true">FILE</span>`;
    const attachmentStatus = isVisual
      ? 'ready for JARVIS'
      : (attachment.kind === 'document' ? 'text ready for JARVIS' : 'open locally');
    const openLink = src
      ? `<a class="attachment-open" href="${escapeHtml(src)}" target="_blank" rel="noopener" title="Open ${escapeHtml(name)}">Open</a>`
      : '';
    if (removable) {
      return `<div class="attachment-card">${preview}<div class="attachment-card-info"><span class="attachment-card-name">${escapeHtml(name)}</span><span class="attachment-card-size">${escapeHtml(formatBytes(attachment.size))} · ${attachmentStatus}</span>${openLink}</div><button class="remove-attachment" type="button" data-remove-attachment="${index}" aria-label="Remove ${escapeHtml(name)}" title="Remove attachment">×</button></div>`;
    }
    return `<figure class="message-attachment">${isVisual ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(name)}" loading="lazy" />` : preview}<figcaption><span>${escapeHtml(name)}</span>${openLink}</figcaption></figure>`;
  }).join('');
}

function renderAttachmentList() {
  attachmentList.hidden = state.attachments.length === 0;
  attachmentList.innerHTML = renderAttachmentCards(state.attachments, true);
  attachmentButton.setAttribute('aria-label', state.attachments.length ? 'Add another file' : 'Attach a file');
  attachmentButton.title = state.attachments.length ? 'Add another file' : 'Attach a file';
}

function renderConversationAttachments(attachments = []) {
  return attachments.length ? `<div class="message-attachments">${renderAttachmentCards(attachments)}</div>` : '';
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

function renderBrowserSidebar(query, sources = [], status = "Searching the web…") {
  const panel = $("browserSidebar");
  if (!panel) return;
  panel.hidden = false;
  $("browserQuery").textContent = query ? `Searching for: ${query}` : "Web search";
  $("browserSidebarStatus").textContent = status;
  $("browserLiveDot").classList.toggle("active", /searching|researching/i.test(status));
  $("browserSidebarResults").innerHTML = sources.length
    ? sources.map((source, index) => `
      <article class="browser-result">
        <span class="browser-result-number">SOURCE ${escapeHtml(source.number || index + 1)}</span>
        <a href="${escapeHtml(source.url || "#")}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title || "Untitled result")}</a>
        <p>${escapeHtml(source.snippet || source.description || "Open this source to read more.")}</p>
        <small>${escapeHtml(source.site || source.date || "Web result")}</small>
      </article>`).join("")
    : '<p class="browser-empty">JARVIS is gathering useful pages. Results will appear here while your conversation stays open.</p>';
}

function renderMessages() {
  const messages=state.turns.map(turn=>{
    if(turn.assistant){
      const sources=Array.isArray(turn.sources)&&turn.sources.length
        ? `<section class="message-sources" aria-label="Web sources"><div class="message-sources-heading">WEB SOURCES <span>${turn.sources.length} references</span></div>${turn.sources.map(source=>`
          <a class="message-source" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">
            <span class="source-number">[${escapeHtml(source.number)}]</span>
            <span class="source-copy"><strong>${escapeHtml(source.title)}</strong><small>${escapeHtml(source.site||source.date||"Web source")}</small></span>
            <span class="source-open" aria-hidden="true">↗</span>
          </a>`).join("")}</section>`
        : turn.researchStatus==="unavailable"
          ? '<div class="research-inline-note">Live research was unavailable for this reply. JARVIS answered using its AI model.</div>'
          : "";
      return `
        <div class="message assistant-message">
          <div class="message-avatar assistant-avatar">J</div>
          <div class="message-content">
            <div class="message-author">JARVIS <span>assistant${turn.sources?.length?" · AI + web research":""}</span></div>
            <div class="message-bubble assistant-bubble">${renderMarkdown(turn.text)}</div>
            ${sources}
            ${turn.researchStatus==="synthesis-failed"?'<div class="research-inline-note">JARVIS kept its original answer. The final web synthesis was unavailable, but the source links are shown above.</div>':""}
            <div class="message-time">${escapeHtml(turn.time)}</div>
          </div>
        </div>`;
    }
    return `
      <div class="message ${turn.outgoing?"outgoing":""}">
        <div class="message-avatar ${turn.outgoing?"you-avatar":""}">${turn.outgoing?"Y":"J"}</div>
        <div class="message-content">
          <div class="message-author">${escapeHtml(turn.from)}</div>
          ${renderConversationAttachments(turn.attachments)}
          <div class="message-bubble plain-bubble">${escapeHtml(turn.text)}</div>
          <div class="message-time">${escapeHtml(turn.time)}</div>
        </div>
      </div>`;
  }).join("");
  const typing=state.replyPending?`
    <div class="message assistant-message typing-message" aria-label="JARVIS is thinking and researching">
      <div class="message-avatar assistant-avatar">J</div>
      <div class="message-content">
        <div class="message-author">JARVIS <span class="live-research-label">AI + WEB RESEARCH</span></div>
        <div class="typing-indicator"><i></i><i></i><i></i></div>
      </div>
    </div>`:"";
  messageStream.innerHTML=messages+typing;
  messageStream.scrollTop=messageStream.scrollHeight;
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
    ? (state.attachments.length
      ? 'JARVIS will use the attached media and this conversation to understand the current request.'
      : 'JARVIS is using the messages in this conversation to understand the current request.')
    : 'Your conversation context will appear here as you add messages.';
  $('turnCount').textContent = `${state.turns.length} turns in working memory`;
}

function apiTurns() {
  return state.turns.map(turn => ({
    from: turn.from,
    text: turn.text,
    assistant: Boolean(turn.assistant),
    attachments: Array.isArray(turn.attachments)
      ? turn.attachments.map(({ name, type }) => ({ name, type }))
      : []
  }));
}

function discardPendingRequest() {
  const pending = state.pendingRequest;
  if (!pending) return;
  const turnIndex = state.turns.indexOf(pending.turn);
  if (turnIndex >= 0) state.turns.splice(turnIndex, 1);
  const contextIndex = state.context.indexOf(pending.contextSignal);
  if (contextIndex >= 0) state.context.splice(contextIndex, 1);
  state.pendingRequest = null;
}

async function handleAttachmentSelection(files) {
  const candidates = Array.from(files || []);
  if (!candidates.length) return;
  let available = MAX_ATTACHMENTS - state.attachments.length;
  if (available <= 0) {
    showToast(`You can attach up to ${MAX_ATTACHMENTS} files per request.`);
    attachmentInput.value = '';
    return;
  }

  let totalChars = state.attachments.reduce((total, attachment) => total + attachment.dataUrl.length, 0);
  for (const file of candidates) {
    if (available <= 0) break;
    try {
      const detected = detectAttachmentKind(file);
      let preparedItems;
      if (detected.kind === 'video') {
        const frames = await prepareVideoFrames(file, Math.min(4, available));
        preparedItems = frames.map(frame => ({
          kind: 'image',
          name: `${file.name || 'Video'} · frame ${frame.frameNumber}`,
          size: file.size,
          openUrl: createAttachmentObjectUrl(file),
          ...frame
        }));
      } else if (detected.kind === 'image') {
        const prepared = await prepareImageAttachment(file);
        preparedItems = [{
          kind: 'image',
          name: file.name || 'Attached image',
          size: file.size,
          openUrl: createAttachmentObjectUrl(file),
          ...prepared
        }];
      } else if (detected.kind === 'document') {
        const dataUrl = await readAsDataUrl(file);
        if (dataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
          throw new Error(`${file.name || 'That document'} is too large to send. Choose a document smaller than 4 MB.`);
        }
        preparedItems = [{
          kind: 'document',
          name: file.name || 'Attached document',
          size: file.size,
          type: detected.type,
          openUrl: createAttachmentObjectUrl(file),
          dataUrl
        }];
      } else {
        preparedItems = [{
          kind: 'file',
          name: file.name || 'Attached file',
          size: file.size,
          type: detected.type,
          openUrl: createAttachmentObjectUrl(file),
          dataUrl: ''
        }];
      }

      for (const item of preparedItems) {
        if (available <= 0) break;
        if (item.dataUrl && totalChars + item.dataUrl.length > MAX_TOTAL_ATTACHMENT_CHARS) {
          throw new Error('Those images or video frames are too large together. Remove an attachment and try again.');
        }
        state.attachments.push({
          id: createAttachmentId(),
          kind: item.kind || 'file',
          name: item.name,
          size: item.size,
          openUrl: item.openUrl,
          dataUrl: item.dataUrl,
          type: item.type,
          width: item.width,
          height: item.height
        });
        totalChars += item.dataUrl?.length || 0;
        available -= 1;
      }
      if (detected.kind === 'video') {
        showToast(`Prepared ${preparedItems.length} video frames for visual analysis.`);
      } else if (detected.kind === 'document') {
        showToast(`${file.name || 'Document'} attached. JARVIS will extract its text when you generate a request.`);
      } else if (detected.kind !== 'image') {
        showToast(`${file.name || 'File'} attached. Open it from the attachment card; JARVIS analyzes images and video frames.`);
      }
    } catch (error) {
      showToast(error.message || `Could not add ${file.name || 'that media'}.`);
    }
  }
  attachmentInput.value = '';
  renderAttachmentList();
  renderContext();
}
async function generate() {
  if (state.replyPending) return '';
  const text = incomingInput.value.trim();
  let attachments = state.attachments.slice();
  if (!text && !attachments.length) {
    showToast('Add an incoming message, photo, or use voice input first');
    incomingInput.focus();
    return '';
  }

  const unsupportedAttachments = attachments.filter(attachment => attachment.kind === 'file');
  if (unsupportedAttachments.length) {
    showToast('This file can be opened from its attachment card, but JARVIS currently analyzes images, video frames, PDF, DOC, and DOCX text only. Remove it before generating a request.');
    return '';
  }

  const requestText = text || 'Please analyze the attached image(s).';
  const requestKey = `${text}\u0000${attachments.map(attachment => attachment.id).join('|')}`;
  if (state.pendingRequest?.key === requestKey) {
    attachments = state.pendingRequest.attachments;
  } else {
    discardPendingRequest();
    const turnAttachments = attachments.map(({ id, kind, name, size, type, dataUrl, openUrl }) => ({ id, kind, name, size, type, dataUrl, openUrl }));
    const contextSignal = attachments.length
      ? `attached ${attachments.length} file${attachments.length === 1 ? '' : 's'}`
      : `latest ask: ${requestText.slice(0, 28)}${requestText.length > 28 ? '…' : ''}`;
    const turn = { from: 'Pasted message', text: requestText, attachments: turnAttachments, time: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date()) };
    state.turns.push(turn);
    state.context.unshift(contextSignal);
    state.pendingRequest = { key: requestKey, turn, contextSignal, requestText, attachments };
  }
  state.incoming = requestText;
  state.replyPending = true;
  renderMessages();
  renderContext();
  generatingState.textContent = 'calling managed AI…';
  $('generateButton').disabled = true;
  attachmentButton.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/api/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: requestText,
        mode: state.mode,
        turns: apiTurns(),
        context: state.context,
        attachments: attachments.map(({ name, type, dataUrl }) => ({ name, type, dataUrl }))
      })
    });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error(payload.error || 'The AI endpoint failed.');
    state.explanation = payload.explanation || '';
    const reply = typeof payload.reply === 'string' ? payload.reply.trim() : '';
    if (!reply) throw new Error('The AI API returned an empty reply. Please try again.');
    state.turns.push({ from: 'JARVIS', text: reply, time: 'now', assistant: true, sources: [] });

    state.pendingRequest = null;
    state.attachments = [];
    attachmentInput.value = '';
    incomingInput.value = '';
    incomingInput.dispatchEvent(new Event('input'));
    renderAttachmentList();
    renderContext();
    generatingState.textContent = 'AI response ready';
    showToast('JARVIS reply ready');
    notifyCompletion('JARVIS reply ready', 'Your generated reply is complete. Return to JARVIS to review it.');
  } catch (error) {
    state.explanation = '';
    generatingState.textContent = 'AI unavailable';
    showToast(error.message || 'The AI API is unavailable. No reply was generated.');
    notifyCompletion('JARVIS could not finish', error.message || 'The reply request failed.');
  } finally {
    state.replyPending = false;
    renderMessages();
    $('generateButton').disabled = false;
    attachmentButton.disabled = false;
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
    const researchReady = Boolean(response.ok && payload.researchConfigured);
    apiStatus.textContent = !connected
      ? 'AI service needs server setup'
      : (researchReady ? `AI + ${payload.researchProvider || 'JARVIS Search'} ready` : 'AI service unavailable');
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

function updateNotificationButton() {
  const button = $('notificationButton');
  if (!button) return;
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  button.hidden = !supported;
  if (!supported) return;
  const permission = Notification.permission;
  button.title = permission === 'granted'
    ? 'Notifications enabled · click to check'
    : permission === 'denied'
      ? 'Notifications blocked · change permission in browser settings'
      : 'Enable notifications when JARVIS finishes';
  button.setAttribute('aria-label', button.title);
  button.dataset.permission = permission;
}

async function enableNotifications() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    showToast('This browser does not support background notifications.');
    return;
  }
  if (Notification.permission === 'granted') {
    showToast('JARVIS completion notifications are enabled.');
    updateNotificationButton();
    return;
  }
  if (Notification.permission === 'denied') {
    showToast('Notifications are blocked. Allow them for JARVIS in your browser site settings.');
    updateNotificationButton();
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    updateNotificationButton();
    showToast(permission === 'granted'
      ? 'Notifications enabled. JARVIS will alert you when a task finishes.'
      : 'Notifications were not enabled.');
  } catch {
    showToast('Could not request notification permission in this browser.');
  }
}

async function notifyCompletion(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
  try {
    const registration = serviceWorkerRegistrationPromise
      ? await serviceWorkerRegistrationPromise
      : await navigator.serviceWorker.ready;
    await registration.showNotification(title, {
      body,
      icon: './icons/jarvis-icon-192.webp',
      badge: './icons/jarvis-icon-192.webp',
      tag: `jarvis-task-${Date.now()}`,
      data: { url: './' }
    });
  } catch {
    // Notifications are optional; the in-app completion state remains available.
  }
}

window.addEventListener('jarvis-task-complete', event => {
  const detail = event.detail || {};
  notifyCompletion(detail.title || 'JARVIS task complete', detail.body || 'Your task has finished.');
});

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
    serviceWorkerRegistrationPromise = navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(registration => {
        updateNotificationButton();
        return registration;
      })
      .catch(() => {
        updateNotificationButton();
        return null;
      });
  }
  updateNotificationButton();
  $('notificationButton')?.addEventListener('click', enableNotifications);
  window.addEventListener('focus', updateNotificationButton);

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
async function searchFromJarvis() {
  const query = incomingInput.value.trim();
  if (!query) {
    renderBrowserSidebar('', [], 'Type a search query in the message box, then press Search.');
    incomingInput.focus();
    showToast('Enter what you want to search for');
    return;
  }
  const button = $('composerSearchButton');
  if (button.disabled) return;
  button.disabled = true;
  button.innerHTML = '⌕ <span>Searching…</span>';
  renderBrowserSidebar(query, [], 'Searching inside JARVIS…');
  try {
    const response = await fetch(`${API_BASE}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error(payload.error || 'JARVIS Search could not complete this request.');
    const results = Array.isArray(payload.sources) ? payload.sources : [];
    renderBrowserSidebar(query, results, results.length
      ? `Found ${results.length} results with ${payload.provider || 'JARVIS Search'}.`
      : 'No results found. Try a more specific query.');
    showToast(results.length ? `JARVIS found ${results.length} web results` : 'No web results found');
    notifyCompletion('JARVIS Search complete', results.length ? `Found ${results.length} web results for: ${query}` : `No web results found for: ${query}`);
  } catch (error) {
    renderBrowserSidebar(query, [], error.message || 'Search failed. Check the JARVIS search connection.');
    showToast(error.message || 'JARVIS Search is unavailable');
    notifyCompletion('JARVIS Search could not finish', error.message || 'The search request failed.');
  } finally {
    button.disabled = false;
    button.innerHTML = '⌕ <span>Search</span>';
  }
}
$('composerSearchButton')?.addEventListener('click', searchFromJarvis);
attachmentButton.addEventListener('click', () => {
  if (!state.replyPending) attachmentInput.click();
});
attachmentInput.addEventListener('change', () => handleAttachmentSelection(attachmentInput.files));

document.addEventListener('paste', event => {
  const clipboard = event.clipboardData;
  if (!clipboard) return;
  const files = [];
  const seen = new Set();
  for (const item of Array.from(clipboard.items || [])) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    if (!file) continue;
    const key = `${file.size}:${file.type}:${file.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    files.push(file);
  }
  if (!files.length) {
    for (const file of Array.from(clipboard.files || [])) {
      files.push(file);
    }
  }
  if (!files.length) return;
  event.preventDefault();
  handleAttachmentSelection(files);
});

attachmentList.addEventListener('click', event => {
  const button = event.target.closest('[data-remove-attachment]');
  if (!button) return;
  state.attachments.splice(Number(button.dataset.removeAttachment), 1);
  renderAttachmentList();
  renderContext();
});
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
  releaseAttachmentObjectUrls();
  state.turns = [];
  state.context = [];
  state.incoming = '';
  state.replyPending = false;
  state.explanation = '';
  state.pendingRequest = null;
  state.attachments = [];
  attachmentInput.value = '';
  incomingInput.value = '';
  renderAttachmentList();
  renderMessages();
  renderContext();
  generatingState.textContent = 'new thread';
  showToast('New empty thread ready');
});
window.addEventListener('beforeunload', releaseAttachmentObjectUrls);
setupPwa();
renderAttachmentList();
renderMessages();
renderModes();
renderContext();
checkApi();
