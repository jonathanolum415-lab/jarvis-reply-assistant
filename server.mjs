import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const staticRoot =
  process.env.NODE_ENV === "production" ? path.resolve(root, "dist") : root;
const port = Number(process.env.PORT || 3000);
const apiBase = (process.env.MANUS_API_URL || "").replace(/\/$/, "");
const apiKey = process.env.MANUS_API_KEY || "";
const textModel = process.env.MANUS_MODEL || "gpt-4o-mini";
const visionModel = process.env.MANUS_VISION_MODEL || textModel;
const maxBodyBytes = 12 * 1024 * 1024;
const maxAttachments = 4;
const maxAttachmentChars = 6 * 1024 * 1024;
const maxTotalAttachmentChars = 9 * 1024 * 1024;
const allowedImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const allowedOrigins = new Set([
  "https://jonathanolum415-lab.github.io",
  "https://jarvisreply-dvh8yfjn.manus.space",
]);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      size += Buffer.byteLength(chunk);
      if (size > maxBodyBytes) {
        reject(new Error("Request body is too large."));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Request body must be valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function cleanReply(content) {
  const lines = String(content).replace(/\r\n?/g, "\n").trim().split("\n");
  let inFence = false;
  let explanationIndex = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s*```/.test(lines[index])) inFence = !inFence;
    if (!inFence && /^explanation\s*:/i.test(lines[index])) {
      explanationIndex = index;
      break;
    }
  }
  const explanationLine = explanationIndex >= 0 ? lines[explanationIndex] : "";
  const reply = (
    explanationIndex >= 0 ? lines.slice(0, explanationIndex) : lines
  )
    .join("\n")
    .replace(/^\s*reply\s*:\s*/i, "")
    .trim();
  return {
    reply,
    explanation: explanationLine
      ? explanationLine.replace(/^explanation\s*:\s*/i, "")
      : "",
  };
}

function separateInlineCode(reply, codingRequest) {
  if (!codingRequest || reply.includes("```")) return reply;
  return reply
    .replace(/`([^`\n]+)`/g, (_, code) => `\n\n\`\`\`text\n${code}\n\`\`\`\n\n`)
    .trim();
}

function hasKnownImageHeader(type, bytes) {
  if (type === "image/jpeg")
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  if (type === "image/png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === "image/gif")
    return (
      bytes.length >= 6 &&
      ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))
    );
  if (type === "image/webp")
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  return false;
}

function normalizeAttachments(rawAttachments) {
  if (rawAttachments == null) return [];
  if (!Array.isArray(rawAttachments))
    throw new Error("Attachments must be an array of images.");
  if (rawAttachments.length > maxAttachments)
    throw new Error(
      `You can attach up to ${maxAttachments} images per request.`,
    );

  let totalChars = 0;
  return rawAttachments.map((attachment, index) => {
    const dataUrl = String(attachment?.dataUrl || "");
    const match = dataUrl.match(
      /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i,
    );
    if (!match || !allowedImageTypes.has(match[1].toLowerCase())) {
      throw new Error(
        `Attachment ${index + 1} is not a valid supported image.`,
      );
    }
    const encoded = match[2];
    if (encoded.length > maxAttachmentChars)
      throw new Error(
        `Attachment ${index + 1} is too large. Please choose a smaller image.`,
      );
    const bytes = Buffer.from(encoded, "base64");
    const canonical = encoded.replace(/=+$/, "");
    if (
      !bytes.length ||
      bytes.toString("base64").replace(/=+$/, "") !== canonical ||
      !hasKnownImageHeader(match[1].toLowerCase(), bytes)
    ) {
      throw new Error(
        `Attachment ${index + 1} is not a valid supported image.`,
      );
    }
    totalChars += encoded.length;
    if (totalChars > maxTotalAttachmentChars)
      throw new Error(
        "The attached images are too large together. Please remove one and try again.",
      );
    return {
      name: String(attachment?.name || `image-${index + 1}`).slice(0, 120),
      type: match[1].toLowerCase(),
      dataUrl,
    };
  });
}

async function generateReplies(input) {
  if (!apiBase || !apiKey) {
    throw new Error(
      "The managed AI service is not available to this server yet.",
    );
  }

  const mode = String(input.mode || "JARVIS");
  const rawMessage = String(input.message || "").trim();
  const turns = Array.isArray(input.turns) ? input.turns.slice(-8) : [];
  const context = Array.isArray(input.context)
    ? input.context.slice(0, 12)
    : [];
  const attachments = normalizeAttachments(input.attachments);
  const message =
    rawMessage ||
    (attachments.length ? "Please analyze the attached image(s)." : "");
  if (!message)
    throw new Error("Add an incoming message before generating a reply.");
  const codingRequest =
    /\b(code|coding|program|script|function|class|debug|debugging|syntax|api|html|css|javascript|typescript|python|java|sql|react|node|npm|git|algorithm|implement|developer|software)\b/i.test(
      message,
    );

  const transcript = turns
    .map((turn) => {
      const media =
        Array.isArray(turn.attachments) && turn.attachments.length
          ? ` [attached ${turn.attachments.length} image${turn.attachments.length === 1 ? "" : "s"}]`
          : "";
      return `${turn.from || "Contact"}: ${turn.text || ""}${media}`;
    })
    .join("\n");
  const system = [
    "You are JARVIS, a discreet reply co-pilot.",
    "Generate replies only. Never claim to send a message, and never invent facts.",
    `Selected response mode: ${mode}. Match that tone while staying natural and concise.`,
    "For ordinary messaging requests, write one polished reply as if you are the user responding directly. Make it natural, warm, and specific to the incoming message and conversation. Do not mention JARVIS, AI, or these instructions.",
    "For coding or technical questions, answer as a helpful technical explainer using structured Markdown: clear headings, concise paragraphs, bullets or numbered steps where useful, inline code only for short names or commands, and fenced code blocks with an explicit language label.",
    "If the answer contains code, every multi-line snippet MUST be inside a fenced code block. Never put multi-line code in a prose paragraph, bullet, or quotation. Preserve every newline, indentation level, brace, punctuation mark, and semicolon exactly. If the user asks for code only, return the complete code in a fenced block without rewriting it as prose.",
    attachments.length
      ? "One or more images are attached to the current request. Inspect them directly and follow the user instruction about their contents. Do not claim you cannot see the images unless the service actually returns an image-processing error."
      : "No image is attached to the current request.",
    codingRequest
      ? "This is a coding-related request. Keep any explanation in its own paragraph, then put the requested code in a separate fenced code block on its own lines. Never place requested code in the same paragraph as an explanation, never use inline backticks for the requested code, and use a fenced block even when the code is only one line."
      : "For ordinary replies, keep the response natural and do not add code formatting unless code is actually requested.",
    "After the reply, return one line beginning with EXPLANATION: explaining briefly how the thread context shaped it.",
    "Do not put ordinary messaging replies in quotation marks.",
  ].join(" ");
  const user = [
    `Incoming message to answer: ${message}`,
    `Conversation transcript:\n${transcript || "(new thread)"}`,
    `Tracked context signals: ${context.join(", ") || "(none)"}`,
    attachments.length
      ? `Attached images: ${attachments.map((attachment) => attachment.name).join(", ")}`
      : "",
  ].join("\n\n");

  const userContent = attachments.length
    ? [
        { type: "text", text: user },
        ...attachments.map((attachment) => ({
          type: "image_url",
          image_url: { url: attachment.dataUrl, detail: "auto" },
        })),
      ]
    : user;

  const upstream = await fetch(`${apiBase}/v1/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: attachments.length ? visionModel : textModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userContent },
      ],
    }),
  });

  const payload = await upstream.json().catch(() => ({}));
  if (!upstream.ok || payload.error) {
    const reason =
      payload?.error?.message || `AI service returned HTTP ${upstream.status}.`;
    throw new Error(reason);
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The AI service returned no reply text.");
  }

  const parsed = cleanReply(content);
  parsed.reply = separateInlineCode(parsed.reply, codingRequest);
  if (!parsed.reply || parsed.reply.length < 2) {
    throw new Error("The AI service returned no usable reply.");
  }
  return { ...parsed, provider: "managed-llm" };
}

async function serveStatic(req, res, pathname) {
  const relative =
    pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidates = [
    path.resolve(staticRoot, relative),
    path.resolve(staticRoot, "public", relative),
  ];
  for (const candidate of candidates) {
    if (!candidate.startsWith(staticRoot + path.sep)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    try {
      const body = await readFile(candidate);
      res.writeHead(200, {
        "Content-Type":
          mimeTypes[path.extname(candidate)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(body);
      return;
    } catch {
      // Try the public directory when the root path is not present.
    }
  }
  res.writeHead(404);
  res.end("Not found");
}


async function githubRequest(input) {
  const token = String(input.token || '').trim();
  if (!token || token.length > 500) throw new Error('A valid GitHub token is required.');
  const action = String(input.action || '');
  const owner = String(input.owner || '').trim();
  const repo = String(input.repo || '').trim();
  const safePath = String(input.path || '').trim();
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (action === 'repos') {
    const response = await fetch('https://api.github.com/user/repos?sort=updated&per_page=30&visibility=all', { headers });
    const data = await response.json().catch(() => []);
    if (!response.ok) throw new Error(data.message || `GitHub returned HTTP ${response.status}.`);
    return { repositories: data.map(item => ({ full_name:item.full_name,name:item.name,owner:{login:item.owner?.login},description:item.description,private:item.private,default_branch:item.default_branch })) };
  }
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo) || !safePath || safePath.length > 500 || safePath.split('/').some(part => part === '..')) throw new Error('Enter a valid repository owner, name and file path.');
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath.split('/').map(encodeURIComponent).join('/')}`;
  if (action === 'read') {
    const response = await fetch(url, { headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `GitHub returned HTTP ${response.status}.`);
    if (data.type !== 'file' || !data.content) throw new Error('That path is not a readable text file.');
    return { path:data.path,sha:data.sha,content:Buffer.from(data.content.replace(/\\n/g,''),'base64').toString('utf8') };
  }
  if (action === 'write') {
    const content = String(input.content ?? '');
    if (content.length > 500000) throw new Error('Files must be smaller than 500 KB for this editor.');
    const body = { message:String(input.message || `Update ${safePath} via JARVIS`).slice(0,120),content:Buffer.from(content,'utf8').toString('base64') };
    if (input.sha) body.sha = String(input.sha);
    const response = await fetch(url, { method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `GitHub returned HTTP ${response.status}.`);
    return { path:data.content?.path,sha:data.content?.sha,commitSha:data.commit?.sha };
  }
  throw new Error('Unsupported GitHub action.');
}

async function googleResearch(input) {
  const key = process.env.GOOGLE_CSE_API_KEY || '';
  const engine = process.env.GOOGLE_CSE_ID || '';
  if (!key || !engine) throw new Error('Google research is not configured yet. Add GOOGLE_CSE_API_KEY and GOOGLE_CSE_ID to the Manus server environment.');
  const query = String(input.query || '').trim();
  if (!query || query.length > 240) throw new Error('Enter a research query of up to 240 characters.');
  const endpoint = new URL('https://www.googleapis.com/customsearch/v1');
  endpoint.search = new URLSearchParams({ key,cx:engine,q:query,num:'8' }).toString();
  const response = await fetch(endpoint);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || `Google Search returned HTTP ${response.status}.`);
  return { query,results:(data.items || []).map(item => ({ title:item.title,link:item.link,snippet:item.snippet,displayLink:item.displayLink })) };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(
    req.url || "/",
    `http://${req.headers.host || "localhost"}`,
  );
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Vary", "Origin");
  }
  try {
    if (req.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === "/api/health" && req.method === "GET") {
      sendJson(res, 200, {
        ok: true,
        aiConfigured: Boolean(apiBase && apiKey),
        visionConfigured: Boolean(apiBase && apiKey && visionModel),
        visionModel: apiBase && apiKey ? visionModel : null,
      });
      return;
    }
    if (url.pathname === "/api/plugins" && req.method === "GET") {
      sendJson(res, 200, { plugins: [
        { id:"github",name:"GitHub",description:"Browse repositories and read or commit file changes using your session token.",configured:true },
        { id:"google-research",name:"Google Web Research",description:"Search the web and collect source links using Programmable Search Engine.",configured:Boolean(process.env.GOOGLE_CSE_API_KEY && process.env.GOOGLE_CSE_ID) },
        { id:"future-connectors",name:"Future integrations",description:"A registry-ready place for additional secure connectors.",configured:false }
      ] }); return;
    }
    if (url.pathname === "/api/github" && req.method === "POST") {
      const input = await readJson(req);
      const result = await githubRequest(input);
      sendJson(res, 200, result); return;
    }
    if (url.pathname === "/api/research/search" && req.method === "POST") {
      const input = await readJson(req);
      const result = await googleResearch(input);
      sendJson(res, 200, result); return;
    }
    if (url.pathname === "/api/reply" && req.method === "POST") {
      const input = await readJson(req);
      const result = await generateReplies(input);
      sendJson(res, 200, result);
      return;
    }
    if (req.method === "GET") {
      await serveStatic(req, res, url.pathname);
      return;
    }
    sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    sendJson(res, 400, {
      error: error instanceof Error ? error.message : "Request failed.",
    });
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`JARVIS server listening on 0.0.0.0:${port}`);
});
