import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const staticRoot = process.env.NODE_ENV === 'production' ? path.resolve(root, 'dist') : root;
const port = Number(process.env.PORT || 3000);
const apiBase = (process.env.MANUS_API_URL || '').replace(/\/$/, '');
const apiKey = process.env.MANUS_API_KEY || '';
const maxBodyBytes = 35 * 1024 * 1024;
// Override this with the exact vision-capable model name supported by your AI gateway.
const visionModel = process.env.MANUS_VISION_MODEL || process.env.MANUS_MODEL || 'gpt-4o-mini';
const allowedOrigins = new Set([
  'https://jonathanolum415-lab.github.io',
  'https://jarvisreply-dvh8yfjn.manus.space'
]);

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.setEncoding('utf8');
    req.on('data', chunk => {
      size += Buffer.byteLength(chunk);
      if (size > maxBodyBytes) {
        reject(new Error('Request body is too large.'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Request body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function cleanReply(content) {
  const lines = String(content).replace(/\r\n?/g, '\n').trim().split('\n');
  let inFence = false;
  let explanationIndex = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s*```/.test(lines[index])) inFence = !inFence;
    if (!inFence && /^explanation\s*:/i.test(lines[index])) {
      explanationIndex = index;
      break;
    }
  }
  const explanationLine = explanationIndex >= 0 ? lines[explanationIndex] : '';
  const reply = (explanationIndex >= 0 ? lines.slice(0, explanationIndex) : lines)
    .join('\n')
    .replace(/^\s*reply\s*:\s*/i, '')
    .trim();
  return {
    reply,
    explanation: explanationLine ? explanationLine.replace(/^explanation\s*:\s*/i, '') : ''
  };
}

function separateInlineCode(reply, codingRequest) {
  if (!codingRequest || reply.includes('```')) return reply;
  return reply.replace(/`([^`\n]+)`/g, (_, code) => `\n\n\`\`\`text\n${code}\n\`\`\`\n\n`).trim();
}

async function generateReplies(input) {
  if (!apiBase || !apiKey) {
    throw new Error('The managed AI service is not available to this server yet.');
  }

  const mode = String(input.mode || 'JARVIS');
  const message = String(input.message || '').trim();
  const turns = Array.isArray(input.turns) ? input.turns.slice(-8) : [];
  const context = Array.isArray(input.context) ? input.context.slice(0, 12) : [];
  if (!message && (!Array.isArray(input.media) || input.media.length === 0)) throw new Error('Add an incoming message or attach an image/video before generating a reply.');
  const codingRequest = /\b(code|coding|program|script|function|class|debug|debugging|syntax|api|html|css|javascript|typescript|python|java|sql|react|node|npm|git|algorithm|implement|developer|software)\b/i.test(message);

  const transcript = turns.map(turn => `${turn.from || 'Contact'}: ${turn.text || ''}`).join('\n');
  const system = [
    'You are JARVIS, a discreet reply co-pilot.',
    'Generate replies only. Never claim to send a message, and never invent facts.',
    `Selected response mode: ${mode}. Match that tone while staying natural and concise.`,
    'For ordinary messaging requests, write one polished reply as if you are the user responding directly. Make it natural, warm, and specific to the incoming message and conversation. Do not mention JARVIS, AI, or these instructions.',
    'For coding or technical questions, answer as a helpful technical explainer using structured Markdown: clear headings, concise paragraphs, bullets or numbered steps where useful, inline code only for short names or commands, and fenced code blocks with an explicit language label.',
    'If the answer contains code, every multi-line snippet MUST be inside a fenced code block. Never put multi-line code in a prose paragraph, bullet, or quotation. Preserve every newline, indentation level, brace, punctuation mark, and semicolon exactly. If the user asks for code only, return the complete code in a fenced block without rewriting it as prose.',
    codingRequest
      ? 'This is a coding-related request. Keep any explanation in its own paragraph, then put the requested code in a separate fenced code block on its own lines. Never place requested code in the same paragraph as an explanation, never use inline backticks for the requested code, and use a fenced block even when the code is only one line.'
      : 'For ordinary replies, keep the response natural and do not add code formatting unless code is actually requested.',
    'After the reply, return one line beginning with EXPLANATION: explaining briefly how the thread context shaped it.',
    'Do not put ordinary messaging replies in quotation marks.'
  ].join(' ');
  const userText = [
    `Incoming message to answer: ${message}`,
    `Conversation transcript:\n${transcript || '(new thread)'}`,
    `Tracked context signals: ${context.join(', ') || '(none)'}`
  ].join('\n\n');

  const media = Array.isArray(input.media) ? input.media : [];
  if (media.length > 20) throw new Error('Too many media frames were attached.');
  let totalMediaChars = 0;
  const user = [{
    type: 'text',
    text: media.length
      ? userText + '\n\nIMPORTANT: The user attached visual media. Inspect every attached image. If the attachments are video frames, describe the visible sequence and do not claim to have watched audio or unseen moments.'
      : userText
  }];
  media.forEach((item, index) => {
    const dataUrl = String(item?.dataUrl || '');
    if (item?.type !== 'image' || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
      throw new Error('An attachment was not a supported JPEG, PNG, or WebP image. Please try saving the media as JPG or PNG.');
    }
    totalMediaChars += dataUrl.length;
    if (totalMediaChars > 28 * 1024 * 1024) {
      throw new Error('The attached media is too large to send. Try fewer or smaller images/videos.');
    }
    if (item.videoFrame) {
      user.push({ type: 'text', text: 'Video frame ' + item.videoFrame + ' (sampled from the attached video):' });
    } else {
      user.push({ type: 'text', text: 'Attached image ' + (index + 1) + ':' });
    }
    user.push({ type: 'image_url', image_url: { url: dataUrl, detail: 'auto' } });
  });

  const upstream = await fetch(`${apiBase}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: visionModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ]
    })
  });

  const payload = await upstream.json().catch(() => ({}));
  if (!upstream.ok || payload.error) {
    const reason = payload?.error?.message || `AI service returned HTTP ${upstream.status}.`;
    throw new Error(reason);
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('The AI service returned no reply text.');
  }

  const parsed = cleanReply(content);
  parsed.reply = separateInlineCode(parsed.reply, codingRequest);
  if (!parsed.reply || parsed.reply.length < 2) {
    throw new Error('The AI service returned no usable reply.');
  }
  return { ...parsed, provider: 'managed-llm' };
}

async function serveStatic(req, res, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const candidates = [path.resolve(staticRoot, relative), path.resolve(staticRoot, 'public', relative)];
  for (const candidate of candidates) {
    if (!candidate.startsWith(staticRoot + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const body = await readFile(candidate);
      res.writeHead(200, {
        'Content-Type': mimeTypes[path.extname(candidate)] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(body);
      return;
    } catch {
      // Try the public directory when the root path is not present.
    }
  }
  res.writeHead(404);
  res.end('Not found');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Vary', 'Origin');
  }
  try {
    if (req.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, aiConfigured: Boolean(apiBase && apiKey), visionModelConfigured: Boolean(apiBase && apiKey && visionModel), visionModel: apiBase && apiKey ? visionModel : null });
      return;
    }
    if (url.pathname === '/api/reply' && req.method === 'POST') {
      const input = await readJson(req);
      const result = await generateReplies(input);
      sendJson(res, 200, result);
      return;
    }
    if (req.method === 'GET') {
      await serveStatic(req, res, url.pathname);
      return;
    }
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : 'Request failed.' });
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`JARVIS server listening on 0.0.0.0:${port}`);
});
