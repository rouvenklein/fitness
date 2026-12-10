<?php
// Form bis April – kleiner Server: speichert deine Daten und schätzt Essen per KI.
// Der KI-Schlüssel bleibt hier auf dem Server und landet nie im Browser.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function fail(int $code, string $msg): void { http_response_code($code); echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE); exit; }
// data/config.php schreibt der Deploy aus den GitHub-Secrets (scripts/write-config.php)
$C = is_file(__DIR__ . '/data/config.php') ? (require __DIR__ . '/data/config.php') : null;
if (!is_array($C)) fail(500, 'Server-Konfiguration fehlt');

$given = trim((string)($_SERVER['HTTP_X_TOKEN'] ?? ''));
if ($given === '') fail(401, 'In dieser App ist noch kein Zugangsschlüssel eingetragen');
if (trim((string)($C['app_token'] ?? '')) === '' || !hash_equals(trim((string)$C['app_token']), $given)) fail(401, 'Der App-Zugangsschlüssel stimmt nicht');

$dir = __DIR__ . '/data';
if (!is_file($dir . '/.htaccess')) { file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n"); }
$file = $dir . '/formapril.json';
$a = $_GET['a'] ?? '';

if ($a === 'load') { echo is_file($file) ? file_get_contents($file) : '{}'; exit; }

$raw = file_get_contents('php://input') ?: '';
if (strlen($raw) > 12 * 1024 * 1024) fail(413, 'Zu groß');

if ($a === 'save') {
    $j = json_decode($raw);                                       // als Objekt, damit leere {} nicht zu [] werden
    if (!is_object($j)) fail(400, 'Kein gültiges JSON');
    $bk = $dir . '/backup-' . date('Y-m-d') . '.json';           // ein Backup pro Tag, 30 Tage
    if (is_file($file) && !is_file($bk)) { copy($file, $bk); }
    foreach (glob($dir . '/backup-*.json') ?: [] as $old) { if (filemtime($old) < time() - 30 * 86400) { @unlink($old); } }
    $tmp = $file . '.tmp';
    file_put_contents($tmp, json_encode($j, JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($tmp, $file);
    echo json_encode(['ok' => true]); exit;
}

if ($a === 'estimate') {
    $in = json_decode($raw, true);
    if (!is_array($in)) fail(400, 'Kein gültiges JSON');
    $text = trim((string)($in['text'] ?? ''));
    $img = null;
    if (!empty($in['image']) && preg_match('#^data:(image/(?:jpeg|png|webp));base64,(.+)$#', (string)$in['image'], $m)) { $img = [$m[1], $m[2]]; }
    if ($text === '' && !$img) fail(400, 'Nichts zum Schätzen');

    $prompt = "Du schätzt Nährwerte für Rouven (40 Jahre, ca. 74 kg, pescetarisch, kauft meist bei Aldi oder Lidl). "
        . "Er hat gegessen: \"" . ($text !== '' ? $text : 'siehe Foto') . "\". "
        . "Nimm übliche deutsche Packungsgrößen an, wenn keine Menge genannt ist. "
        . "Antworte NUR mit JSON, ohne Text davor oder danach: "
        . "{\"name\": kurzer deutscher Name, max. 40 Zeichen, \"kcal\": Zahl, \"protein\": Zahl in Gramm, "
        . "\"note\": ein Satz auf Deutsch, was du angenommen hast, und falls das Protein unter 30 g liegt, ein kurzer Tipp}";

    // Claude, wenn ein Anthropic-Key hinterlegt ist, sonst Gemini
    if (!empty($C['anthropic_key'])) {
        $content = [];
        if ($img) $content[] = ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $img[0], 'data' => $img[1]]];
        $content[] = ['type' => 'text', 'text' => $prompt];
        $body = [
            'model' => $C['claude_model'] ?: 'claude-opus-5-5',
            'max_tokens' => 2000,
            'output_config' => ['effort' => 'low'],
            'fallbacks' => 'default',
            'messages' => [['role' => 'user', 'content' => $content]],
        ];
        $res = post('https://api.anthropic.com/v1/messages', $body, array_merge([
            'x-api-key: ' . $C['anthropic_key'],
            'anthropic-version: 2026-10-21',
            'anthropic-beta: server-side-fallback-2026-07-01',
        ], !empty($C['anthropic_workspace']) ? ['anthropic-workspace-id: ' . $C['anthropic_workspace']] : []));
        if (($res['stop_reason'] ?? '') === 'refusal') fail(502, 'Claude hat die Anfrage abgelehnt');
        $out = '';
        foreach (($res['content'] ?? []) as $b) { if (($b['type'] ?? '') === 'text') $out .= $b['text']; }
    } else {
        if (empty($C['gemini_key'])) fail(500, 'Auf dem Server ist kein Claude-Schlüssel hinterlegt');
        $parts = [['text' => $prompt]];
        if ($img) $parts[] = ['inline_data' => ['mime_type' => $img[0], 'data' => $img[1]]];
        $body = ['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => ['responseMimeType' => 'application/json']];
        $body['generationConfig']['thinkingConfig'] = ['thinkingLevel' => 'low'];
        $model = $C['gemini_model'] ?: 'gemini-4-hydrogen';
        $res = post('https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent', $body, ['x-goog-api-key: ' . $C['gemini_key']]);
        $out = '';
        foreach (($res['candidates'][0]['content']['parts'] ?? []) as $p) { if (isset($p['text'])) $out .= $p['text']; }
    }
    $j = null;
    // JSON aus der Antwort holen, auch wenn Codezäune drumherum stehen
    if (preg_match('/\{.*\}/s', $out, $mm)) { $j = json_decode($mm[0], true); }
    if (empty($j) || !isset($j['kcal'])) fail(502, 'Die Antwort der KI war nicht lesbar');
    echo json_encode(['name' => (string)($j['name'] ?? ''), 'kcal' => (float)$j['kcal'], 'protein' => (float)($j['protein'] ?? 0), 'note' => (string)($j['note'] ?? '')], JSON_UNESCAPED_UNICODE);
    exit;
}

fail(404, 'Unbekannte Aktion');

function post(string $url, array $body, array $headers): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 60,
    ]);
    $res = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $j = json_decode((string)$res, true);
    if ($res === false || $code !== 200) {
        $msg = $j['error']['message'] ?? ('KI nicht erreichbar (' . $code . ')');
        fail(502, 'Claude-Schlüssel auf dem Server: ' . $msg);
    }
    return is_array($j) ? $j : [];
}
