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

    $plan = is_array($in['plan'] ?? null) ? $in['plan'] : null;
    $planTxt = '';
    if ($plan && !empty($plan['items']) && is_array($plan['items'])) {
        $planTxt = "Geplant war für diese Mahlzeit: " . mb_substr((string)($plan['name'] ?? ''), 0, 80) . " (" . (int)($plan['kcal'] ?? 0) . " kcal, " . (int)($plan['protein'] ?? 0) . " g Protein) mit diesen Zutaten: "
            . implode('; ', array_map(fn($x) => mb_substr((string)$x, 0, 80), array_slice($plan['items'], 0, 20))) . ". "
            . "Wenn sich seine Beschreibung auf diese geplante Mahlzeit bezieht (z. B. „das gleiche, aber …“, „ohne …“, „nur 40 g …“, „doppelte Portion“, „halbe Portion“, „plus …“), nimm genau diese Zutaten und Mengen als Grundlage und ändere nur, was er nennt. Rechne die Werte dann aus den geplanten Werten plus oder minus der Änderung, nicht neu geschätzt. "
            . "Wenn er etwas ganz anderes gegessen hat, ignoriere den Plan. ";
    }
    $prompt = $planTxt . "Du schätzt Nährwerte für Rouven (40 Jahre, ca. 74 kg, pescetarisch, kauft meist bei Aldi oder Lidl). "
        . "Er hat gegessen: \"" . ($text !== '' ? $text : 'siehe Foto') . "\". "
        . "Nimm übliche deutsche Packungsgrößen an, wenn keine Menge genannt ist. "
        . "Antworte NUR mit JSON, ohne Text davor oder danach: "
        . "{\"name\": kurzer deutscher Name, max. 40 Zeichen, \"kcal\": Zahl, \"protein\": Zahl in Gramm, "
        . "\"items\": Liste der Zutaten als [{\"name\": Zutat, \"amount\": Menge mit Einheit wie \"40 g\", \"changed\": true wenn gegenüber dem Plan geändert oder neu}], "
        . "\"note\": ein Satz auf Deutsch, was du angenommen bzw. geändert hast, und falls das Protein unter 30 g liegt, ein kurzer Tipp}";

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
    $items = [];
    foreach ((is_array($j['items'] ?? null) ? $j['items'] : []) as $it) { if (is_array($it) && !empty($it['name'])) $items[] = ['name' => (string)$it['name'], 'amount' => (string)($it['amount'] ?? ''), 'changed' => !empty($it['changed'])]; }
    echo json_encode(['name' => (string)($j['name'] ?? ''), 'kcal' => (float)$j['kcal'], 'protein' => (float)($j['protein'] ?? 0), 'items' => $items, 'note' => (string)($j['note'] ?? '')], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($a === 'plan') {
    // Wochenplan einlesen: die App schickt die fertige Aufgabe und bis zu 3 Fotos, Claude antwortet mit JSON-Text
    @set_time_limit(200);
    $in = json_decode($raw, true);
    if (!is_array($in)) fail(400, 'Kein gültiges JSON');
    $prompt = trim((string)($in['prompt'] ?? ''));
    if ($prompt === '' || mb_strlen($prompt) > 20000) fail(400, 'Keine Aufgabe');
    if (empty($C['anthropic_key'])) fail(500, 'Auf dem Server ist kein Claude-Schlüssel hinterlegt');
    $content = [];
    foreach (array_slice(is_array($in['images'] ?? null) ? $in['images'] : [], 0, 3) as $im) {
        if (preg_match('#^data:(image/(?:jpeg|png|webp));base64,(.+)$#', (string)$im, $m)) $content[] = ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $m[1], 'data' => $m[2]]];
    }
    $content[] = ['type' => 'text', 'text' => $prompt];
    $body = [
        'model' => $C['claude_model'] ?: 'claude-opus-5-5',
        'max_tokens' => 16000,
        'output_config' => ['effort' => 'low'],
        'fallbacks' => 'default',
        'messages' => [['role' => 'user', 'content' => $content]],
    ];
    $res = post('https://api.anthropic.com/v1/messages', $body, array_merge([
        'x-api-key: ' . $C['anthropic_key'],
        'anthropic-version: 2026-10-21',
        'anthropic-beta: server-side-fallback-2026-07-01',
    ], !empty($C['anthropic_workspace']) ? ['anthropic-workspace-id: ' . $C['anthropic_workspace']] : []), 180);
    if (($res['stop_reason'] ?? '') === 'refusal') fail(502, 'Claude hat die Anfrage abgelehnt');
    $out = '';
    foreach (($res['content'] ?? []) as $b) { if (($b['type'] ?? '') === 'text') $out .= $b['text']; }
    if (($res['stop_reason'] ?? '') === 'max_tokens') fail(502, 'Die Antwort war zu lang, bitte weniger Tage auf einmal');
    echo json_encode(['text' => $out], JSON_UNESCAPED_UNICODE);
    exit;
}

fail(404, 'Unbekannte Aktion');

function post(string $url, array $body, array $headers, int $timeout = 60): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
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
