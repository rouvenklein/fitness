<?php
// Schreibt beim Deploy die Server-Konfiguration aus den GitHub-Secrets nach app/data/config.php.
// Die Datei liegt im gesperrten Datenordner und bricht zusätzlich jeden direkten Webaufruf ab.
$c = [
  'app_token' => getenv('FITNESS_TOKEN') ?: '',
  'anthropic_key' => getenv('ANTHROPIC_API_KEY') ?: '',
  'anthropic_workspace' => getenv('ANTHROPIC_WORKSPACE_ID') ?: '',
  'claude_model' => getenv('FITNESS_CLAUDE_MODEL') ?: 'claude-opus-5-5',
  'gemini_key' => getenv('GEMINI_API_KEY') ?: '',
  'gemini_model' => 'gemini-4-hydrogen',
];
$guard = "if (realpath(\$_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }\n";
$target = $argv[1] ?? 'app/data/config.php';
file_put_contents($target, "<?php\n" . $guard . 'return ' . var_export($c, true) . ";\n");
echo 'Konfiguration geschrieben · Zugangsschlüssel: ' . ($c['app_token'] ? 'ja' : 'NEIN') . ' · Claude-Key: ' . ($c['anthropic_key'] ? 'ja' : 'nein') . ' · Gemini-Key: ' . ($c['gemini_key'] ? 'ja' : 'nein') . "\n";
if (!$c['app_token']) exit(1);
