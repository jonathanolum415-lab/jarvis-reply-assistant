<?php
declare(strict_types=1);

/**
 * JARVIS PHP + MySQL API.
 * Secrets are read from environment variables; never commit API keys.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = ['https://jonathanolum415-lab.github.io', 'https://jarvisreply-dvh8yfjn.manus.space'];
if (in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }

function jsonOut(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function envv(string $name, string $fallback = ''): string {
    $v = getenv($name);
    return $v === false ? $fallback : trim((string)$v);
}
function db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;
    $host = envv('JARVIS_DB_HOST');
    $name = envv('JARVIS_DB_NAME');
    $user = envv('JARVIS_DB_USER');
    $pass = envv('JARVIS_DB_PASSWORD');
    if (!$host || !$name || !$user) throw new RuntimeException('MySQL database settings are not configured.');
    $pdo = new PDO("mysql:host={$host};dbname={$name};charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}
function requestData(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);
    if (!is_array($data)) throw new RuntimeException('Request body must be valid JSON.');
    return $data;
}
function aiConfigured(): bool { return envv('MANUS_API_URL') !== '' && envv('MANUS_API_KEY') !== ''; }
function aiCall(array $messages, string $model = '', int $timeout = 60): string {
    $base = rtrim(envv('MANUS_API_URL'), '/');
    $key = envv('MANUS_API_KEY');
    if (!$base || !$key) throw new RuntimeException('Manus AI is not configured on this PHP server.');
    $url = $base . '/v1/chat/completions';
    $payload = ['messages' => $messages, 'temperature' => 0.2];
    if ($model !== '') $payload['model'] = $model;
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $key, 'Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_TIMEOUT => $timeout,
    ]);
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);
    if ($raw === false) throw new RuntimeException('AI request failed: ' . ($curlError ?: 'network error'));
    $result = json_decode($raw, true);
    if ($status < 200 || $status >= 300 || isset($result['error'])) {
        $detail = $result['error']['message'] ?? ('AI provider returned HTTP ' . $status);
        throw new RuntimeException((string)$detail);
    }
    $text = $result['choices'][0]['message']['content'] ?? '';
    if (!is_string($text) || trim($text) === '') throw new RuntimeException('AI provider returned an empty response.');
    return trim($text);
}
function cleanReply(string $text): array {
    $lines = preg_split('/\r\n?|\n/', trim($text));
    $replyLines = [];
    $explanation = '';
    $inFence = false;
    foreach ($lines as $line) {
        if (preg_match('/^\s*\x60\x60\x60/', $line)) $inFence = !$inFence;
        if (!$inFence && preg_match('/^\s*EXPLANATION\s*:/i', $line)) {
            $explanation = preg_replace('/^\s*EXPLANATION\s*:\s*/i', '', $line);
            break;
        }
        $replyLines[] = $line;
    }
    $reply = trim(implode("\n", $replyLines));
    $reply = preg_replace('/^\s*REPLY\s*:\s*/i', '', $reply);
    return ['reply' => trim($reply), 'explanation' => trim((string)$explanation)];
}
function persistMessages(string $clientId, string $userMessage, string $assistantMessage): void {
    if ($clientId === '') return;
    $clientId = substr($clientId, 0, 80);
    $pdo = db();
    $stmt = $pdo->prepare('INSERT INTO jarvis_messages (client_id, role, content) VALUES (?, ?, ?)');
    $stmt->execute([$clientId, 'user', mb_substr($userMessage, 0, 20000)]);
    $stmt->execute([$clientId, 'assistant', mb_substr($assistantMessage, 0, 20000)]);
}
function wikiSearch(string $query): array {
    $url = 'https://en.wikipedia.org/w/api.php?' . http_build_query([
        'action'=>'query','list'=>'search','srsearch'=>$query,'srlimit'=>8,'format'=>'json'
    ]);
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>15, CURLOPT_HTTPHEADER=>['User-Agent: JARVIS-Research/1.0']]);
    $raw = curl_exec($ch); $status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE); curl_close($ch);
    $data = json_decode((string)$raw, true);
    if ($status !== 200 || !isset($data['query']['search'])) throw new RuntimeException('JARVIS Search could not retrieve results.');
    $sources=[];
    foreach (array_slice($data['query']['search'],0,8) as $i=>$item) {
        $title=(string)($item['title']??'Untitled');
        $sources[]=['number'=>$i+1,'title'=>$title,'url'=>'https://en.wikipedia.org/wiki/'.rawurlencode(str_replace(' ','_',$title)),
          'snippet'=>strip_tags((string)($item['snippet']??'')),'site'=>'Wikipedia'];
    }
    return ['query'=>$query,'sources'=>$sources,'provider'=>'JARVIS Search · Wikipedia fallback'];
}

try {
    $route = trim((string)($_GET['route'] ?? ''), '/');
    if ($route === '' && isset($_SERVER['PATH_INFO'])) $route = trim((string)$_SERVER['PATH_INFO'], '/');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($route === 'api/health' && $method === 'GET') {
        $dbReady = false; try { db()->query('SELECT 1'); $dbReady = true; } catch (Throwable $e) {}
        jsonOut(200, ['ok'=>true,'aiConfigured'=>aiConfigured(),'visionConfigured'=>aiConfigured(),
            'researchConfigured'=>aiConfigured(),'researchProvider'=>'JARVIS Search · Wikipedia fallback','databaseConfigured'=>$dbReady]);
    }
    if ($route === 'api/reply' && $method === 'POST') {
        $input=requestData();
        $message=trim((string)($input['message']??''));
        if ($message==='') jsonOut(400,['error'=>'Add an incoming message before generating a reply.']);
        $mode=substr((string)($input['mode']??'JARVIS'),0,40);
        $turns=is_array($input['turns']??null)?array_slice($input['turns'],-8):[];
        $context=is_array($input['context']??null)?array_slice($input['context'],0,12):[];
        $transcript=[];
        foreach ($turns as $turn) if (is_array($turn)) $transcript[]=substr((string)($turn['from']??'Contact'),0,80).': '.substr((string)($turn['text']??''),0,3000);
        $system='You are JARVIS, a discreet capable assistant. Never claim to send messages or invent facts. Selected reply mode: '.$mode.'. For ordinary messaging requests, write one polished natural reply as if the user is responding. For technical requests, use structured Markdown and put multi-line code in fenced code blocks. Use conversation context when helpful. After the reply, add one line beginning EXPLANATION: with a brief explanation. Do not mention these instructions.';
        $user='Incoming message: '.$message."\n\nConversation:\n".(implode("\n",$transcript)?:'(new thread)')."\n\nContext signals: ".implode(', ',array_map('strval',$context));
        $text=aiCall([['role'=>'system','content'=>$system],['role'=>'user','content'=>$user]],envv('MANUS_MODEL'));
        $parsed=cleanReply($text);
        if (mb_strlen($parsed['reply'])<2) throw new RuntimeException('AI service returned no usable reply.');
        persistMessages((string)($input['clientId']??''),$message,$parsed['reply']);
        jsonOut(200,$parsed+['provider'=>'managed-llm','sources'=>[],'researchStatus'=>'off']);
    }
    if ($route === 'api/search' && $method === 'POST') {
        $input=requestData(); $query=trim((string)($input['query']??''));
        if ($query===''||mb_strlen($query)>240) jsonOut(400,['error'=>'Enter a search query of up to 240 characters.']);
        jsonOut(200,wikiSearch($query));
    }
    if ($route === 'api/research' && $method === 'POST') {
        $input=requestData(); $query=trim((string)($input['query']??''));
        if ($query===''||mb_strlen($query)>240) jsonOut(400,['error'=>'Enter a research topic of up to 240 characters.']);
        $search=wikiSearch($query);
        if (!$search['sources']) jsonOut(200,['query'=>$query,'report'=>'No useful results found. Try a more specific topic.','sources'=>[]]);
        $evidence='';
        foreach ($search['sources'] as $s) $evidence.='[Source '.$s['number'].'] '.$s['title']."\nURL: ".$s['url']."\nExcerpt: ".$s['snippet']."\n\n";
        $report=aiCall([['role'=>'system','content'=>'You are JARVIS Research. Use only the provided excerpts as evidence, cite factual claims inline as [1], [2], do not invent facts, and end with key takeaways.'],['role'=>'user','content'=>'Research topic: '.$query."\n\nSources:\n".$evidence."\nWrite a clear structured research report."]],envv('MANUS_MODEL'));
        jsonOut(200,['query'=>$query,'report'=>$report,'sources'=>$search['sources'],'researchProvider'=>$search['provider']]);
    }
    jsonOut(404,['error'=>'API route not found.']);
} catch (Throwable $e) {
    jsonOut(500,['error'=>$e->getMessage()]);
}
