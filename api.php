<?php
/* Flag Playbook – Team-Server. Eine Datei, keine Abhängigkeiten: PHP 8 mit PDO-SQLite.
   Aufruf: POST mit JSON-Text {"a":"aktion", ...}; Antwort JSON. GET ?selftest prüft die Einrichtung.
   Daten und Schlüssel liegen NEBEN dem Web-Verzeichnis (…/flagplaybook-data), nie darin. */
declare(strict_types=1);
const API_V = 1;            // Version der Schnittstelle; alte Apps bleiben lange im Umlauf
const MAX_DOC = 1048576;    // größtes Playbook in Bytes
const KEEP = 20;            // so viele veröffentlichte Stände bleiben pro Team abrufbar
const SESSION_DAYS = 90;
const DEV_DAYS = 60;        // so lange zählt ein Gerät nach seinem letzten Abruf mit
const DEV_MAX = 300;        // Geräte je Team
const NEW_PER_IP = 5;       // neue Teams pro Tag und Anschluss, wenn die Anmeldung offen ist
const NEW_PER_DAY = 100;    // neue Teams pro Tag insgesamt
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // ohne I, L, O, U: beim Abtippen eindeutig

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
/* Angemeldet wird mit einem Token im Anfragetext, nie mit Cookies. Deshalb darf jede Herkunft anfragen (auch die App). */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function out(array $o, int $code = 200): never {
    http_response_code($code);
    echo json_encode(['v' => API_V] + $o, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $err, int $code = 400, array $more = []): never { out(['ok' => false, 'err' => $err] + $more, $code); }

function dataDir(): string {
    $env = getenv('FP_DATA');
    if ($env) return rtrim($env, '/');
    $root = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
    return ($root !== '' ? dirname($root) : dirname(__DIR__)) . '/flagplaybook-data';
}
function insideWebroot(string $dir): bool {
    $root = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? '')); $d = realpath($dir);
    return $root && $d && str_starts_with($d . '/', $root . '/');
}
function signupOpen(array $cfg): bool { return ($cfg['signup'] ?? 'open') !== 'key'; }
function code(int $n): string { $s = ''; for ($i = 0; $i < $n; $i++) $s .= ALPHA[random_int(0, 31)]; return $s; }

/* Legt beim ersten Aufruf Ordner und Schlüssel an. Die Schlüssel liest der Betreiber in config.php nach. */
function config(): array {
    static $cached = null; if ($cached) return $cached;
    $dir = dataDir(); $f = $dir . '/config.php';
    if (!is_file($f)) {
        if (!is_dir($dir) && !@mkdir($dir, 0700, true)) fail('setup_dir', 500);
        @file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
        $cfg = "<?php\n// Flag Playbook: Schlüssel des Betreibers. Diese Datei nie weitergeben und nie ins Repository legen.\nreturn [\n"
             . "  // 'open': jeder kann ein Team anlegen (begrenzt pro Tag). 'key': nur mit dem invite_key darunter.\n"
             . "  'signup' => 'open',\n"
             . "  'invite_key' => '" . code(12) . "',\n"
             . "  // Nur für den Betreiber: setzt Passwörter zurück. Nie weitergeben.\n"
             . "  'admin_key' => '" . bin2hex(random_bytes(20)) . "',\n"
             . "  'salt' => '" . bin2hex(random_bytes(16)) . "',\n];\n";
        if (@file_put_contents($f, $cfg, LOCK_EX) === false) fail('setup_write', 500);
        @chmod($f, 0600);
    }
    $c = require $f;
    if (!is_array($c) || empty($c['invite_key']) || empty($c['admin_key']) || empty($c['salt'])) fail('setup_config', 500);
    return $cached = $c;
}
function db(): PDO {
    static $db = null;
    if ($db) return $db;
    // der Dateiname ist nicht erratbar, falls der Ordner doch einmal im Web-Verzeichnis landet
    $db = new PDO('sqlite:' . dataDir() . '/playbook-' . substr(hash('sha256', config()['salt']), 0, 16) . '.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
    $db->exec('CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, rev INTEGER NOT NULL DEFAULT 0, schema INTEGER NOT NULL DEFAULT 0, doc TEXT, at INTEGER NOT NULL DEFAULT 0, by TEXT NOT NULL DEFAULT \'\');
      CREATE TABLE IF NOT EXISTS versions(team_id INTEGER NOT NULL, rev INTEGER NOT NULL, doc TEXT NOT NULL, at INTEGER NOT NULL, by TEXT NOT NULL, PRIMARY KEY(team_id, rev));
      CREATE TABLE IF NOT EXISTS coaches(id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pw TEXT NOT NULL, team_id INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(th TEXT PRIMARY KEY, coach_id INTEGER NOT NULL, exp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY, team_id INTEGER NOT NULL, exp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS devices(team_id INTEGER NOT NULL, dev TEXT NOT NULL, rev INTEGER NOT NULL, day INTEGER NOT NULL, PRIMARY KEY(team_id, dev));
      CREATE TABLE IF NOT EXISTS throttle(k TEXT PRIMARY KEY, start INTEGER NOT NULL, n INTEGER NOT NULL);');
    return $db;
}
function one(string $sql, array $p = []): ?array { $s = db()->prepare($sql); $s->execute($p); $r = $s->fetch(); return $r ?: null; }
function run(string $sql, array $p = []): int { $s = db()->prepare($sql); $s->execute($p); return $s->rowCount(); }

/* Drosselung: höchstens $max Versuche je Fenster. Gezählt wird ein gesalzener Hash, nie die Adresse selbst. */
function ipKey(array $cfg): string {
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    if (str_contains($ip, ':')) { $b = @inet_pton($ip); if ($b !== false) $ip = bin2hex(substr($b, 0, 8)); } // IPv6: nur das /64-Netz
    return substr(hash('sha256', $cfg['salt'] . '|' . $ip), 0, 24);
}
function throttled(string $k, int $max, int $window): bool {
    $r = one('SELECT start, n FROM throttle WHERE k=?', [$k]);
    return $r && $r['start'] > time() - $window && $r['n'] >= $max;
}
function hit(string $k, int $window): void {
    $now = time(); $r = one('SELECT start FROM throttle WHERE k=?', [$k]);
    if (!$r || $r['start'] <= $now - $window) run('INSERT OR REPLACE INTO throttle(k,start,n) VALUES(?,?,1)', [$k, $now]);
    else run('UPDATE throttle SET n=n+1 WHERE k=?', [$k]);
    if (random_int(0, 200) === 0) { run('DELETE FROM throttle WHERE start<?', [$now - 86400]); run('DELETE FROM sessions WHERE exp<?', [$now]); run('DELETE FROM invites WHERE exp<?', [$now]); }
}
function guard(array $keys, int $max, int $window): void {
    foreach ($keys as $k) if (throttled($k, $max, $window)) { header('Retry-After: ' . $window); fail('slow_down', 429); }
}

function str(array $in, string $k, int $max, int $min = 0): string {
    $v = $in[$k] ?? ''; if (!is_string($v)) fail('bad_' . $k);
    $v = trim($v); $len = mb_strlen($v);
    if ($len < $min || $len > $max) fail('bad_' . $k);
    return $v;
}
function cleanCode(string $s): string { return strtr(strtoupper(preg_replace('/[^0-9A-Za-z]/', '', $s)), ['I' => '1', 'L' => '1', 'O' => '0', 'U' => 'V']); }
function teamInfo(array $t): array { return ['name' => $t['name'], 'code' => $t['code'], 'rev' => (int)$t['rev'], 'at' => (int)$t['at'], 'by' => $t['by']]; }
function newSession(int $coach): string {
    $t = bin2hex(random_bytes(32));
    run('INSERT INTO sessions(th,coach_id,exp) VALUES(?,?,?)', [hash('sha256', $t), $coach, time() + SESSION_DAYS * 86400]);
    return $t;
}
/* Liefert das angemeldete Trainer-Konto oder bricht mit 401 ab. Die Sitzung verlängert sich bei Benutzung. */
function coach(array $in): array {
    $t = $in['t'] ?? ''; if (!is_string($t) || strlen($t) !== 64) fail('login_needed', 401);
    $th = hash('sha256', $t);
    $c = one('SELECT c.* FROM sessions s JOIN coaches c ON c.id=s.coach_id WHERE s.th=? AND s.exp>?', [$th, time()]);
    if (!$c) fail('login_needed', 401);
    run('UPDATE sessions SET exp=? WHERE th=?', [time() + SESSION_DAYS * 86400, $th]);
    return $c;
}
function pw(array $in, string $k = 'pw'): string { $p = $in[$k] ?? ''; if (!is_string($p) || strlen($p) < 10 || strlen($p) > 200) fail('bad_pw'); return $p; }
function email(array $in): string { $e = strtolower(str($in, 'email', 120, 5)); if (!filter_var($e, FILTER_VALIDATE_EMAIL)) fail('bad_email'); return $e; }
function uniqueCode(): string { do { $c = code(10); } while (one('SELECT 1 FROM teams WHERE code=?', [$c])); return $c; }
/* Zähler „welche Geräte haben die aktuelle Version“: je Gerät eine Zufallskennung, gespeichert nur als gesalzener Hash
   mit Versionsnummer und Tag. Kein Name, keine Adresse. */
function devHash(array $cfg, $dev): ?string {
    return is_string($dev) && preg_match('/^[0-9a-f]{16,32}$/', $dev) ? substr(hash('sha256', $cfg['salt'] . '|dev|' . $dev), 0, 24) : null;
}
function devSeen(array $cfg, array $t, $dev): void {
    $h = devHash($cfg, $dev); if (!$h) return;
    $day = intdiv(time(), 86400);
    if (run('UPDATE devices SET rev=?, day=? WHERE team_id=? AND dev=?', [$t['rev'], $day, $t['id'], $h])) return;
    run('DELETE FROM devices WHERE team_id=? AND day<?', [$t['id'], $day - DEV_DAYS]);
    if ((int)one('SELECT COUNT(*) n FROM devices WHERE team_id=?', [$t['id']])['n'] < DEV_MAX)
        run('INSERT OR IGNORE INTO devices(team_id,dev,rev,day) VALUES(?,?,?,?)', [$t['id'], $h, $t['rev'], $day]);
}
function devCounts(array $t): array {
    $r = one('SELECT COUNT(*) n, COALESCE(SUM(rev=?),0) cur FROM devices WHERE team_id=? AND day>=?', [$t['rev'], $t['id'], intdiv(time(), 86400) - DEV_DAYS]);
    return ['all' => (int)$r['n'], 'on' => (int)$r['cur']];
}
/* Team eines Lesers: entweder angemeldeter Trainer oder Team-Code eines Spielers */
function teamFor(array $in, array $cfg): array {
    if (!empty($in['t'])) { $c = coach($in); return one('SELECT * FROM teams WHERE id=?', [$c['team_id']]) ?? fail('no_team', 404); }
    $ip = 'code:' . ipKey($cfg);
    guard([$ip], 30, 600); // der Code hat 32^10 Möglichkeiten; eine Grenze für alle zusammen würde nur ehrliche Spieler aussperren
    $t = one('SELECT * FROM teams WHERE code=?', [cleanCode(str($in, 'code', 40, 1))]);
    if (!$t) { hit($ip, 600); fail('no_team', 404); }
    return $t;
}

/* ---------- Selbsttest: als Erstes nach dem Hochladen aufrufen ---------- */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (!isset($_GET['selftest'])) { $c = config(); out(['ok' => true, 'name' => 'Flag Playbook Team-Server', 'signup' => signupOpen($c) ? 'open' : 'key']); }
    $dir = dataDir(); $r = ['php' => PHP_VERSION, 'php_ok' => PHP_VERSION_ID >= 80100, 'pdo_sqlite' => extension_loaded('pdo_sqlite'), 'mbstring' => extension_loaded('mbstring'),
        'https' => (($_SERVER['HTTPS'] ?? '') !== '' && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'];
    try { config(); $r['data_dir_writable'] = is_writable($dir); db(); run("INSERT OR REPLACE INTO throttle(k,start,n) VALUES('selftest',?,1)", [time()]); $r['database'] = true; }
    catch (Throwable $e) { $r['data_dir_writable'] = $r['data_dir_writable'] ?? false; $r['database'] = false; }
    $r['data_outside_webroot'] = !insideWebroot($dir);
    $r['ok'] = $r['php_ok'] && $r['pdo_sqlite'] && $r['mbstring'] && $r['https'] && $r['data_dir_writable'] && $r['database'] && $r['data_outside_webroot'];
    out($r);
}

$raw = file_get_contents('php://input', false, null, 0, MAX_DOC * 2 + 4096);
$in = json_decode((string)$raw, true);
if (!is_array($in) || !is_string($in['a'] ?? null)) fail('bad_request');
try {
    $cfg = config(); $ip = ipKey($cfg);
    switch ($in['a']) {

    case 'register': { // neues Team mit erstem Trainer; offen mit Tagesgrenze, oder nur mit Schlüssel des Betreibers
        guard(['reg:' . $ip], 10, 3600);
        $open = signupOpen($cfg);
        if ($open) { guard(['new:' . $ip], NEW_PER_IP, 86400); guard(['new:all'], NEW_PER_DAY, 86400); }
        elseif (!hash_equals($cfg['invite_key'], cleanCode(str($in, 'invite', 60, 1)))) { hit('reg:' . $ip, 3600); fail('bad_invite', 403); }
        $e = email($in); $p = pw($in); $name = str($in, 'name', 40, 1); $team = str($in, 'team', 60, 1);
        db()->exec('BEGIN IMMEDIATE');
        if (one('SELECT 1 FROM coaches WHERE email=?', [$e])) { db()->exec('ROLLBACK'); fail('email_taken', 409); }
        if ($open) { hit('new:' . $ip, 86400); hit('new:all', 86400); }
        run('INSERT INTO teams(name,code) VALUES(?,?)', [$team, uniqueCode()]); $tid = (int)db()->lastInsertId();
        run('INSERT INTO coaches(email,name,pw,team_id) VALUES(?,?,?,?)', [$e, $name, password_hash($p, PASSWORD_DEFAULT), $tid]); $cid = (int)db()->lastInsertId();
        db()->exec('COMMIT');
        out(['ok' => true, 't' => newSession($cid), 'me' => ['name' => $name, 'email' => $e], 'team' => teamInfo(one('SELECT * FROM teams WHERE id=?', [$tid]))]);
    }
    case 'join': { // weiterer Trainer für ein bestehendes Team, mit Einmal-Code eines Trainers
        guard(['reg:' . $ip], 10, 3600);
        $ic = cleanCode(str($in, 'invite', 60, 1)); $e = email($in); $p = pw($in); $name = str($in, 'name', 40, 1);
        db()->exec('BEGIN IMMEDIATE');
        $inv = one('SELECT * FROM invites WHERE code=? AND exp>?', [$ic, time()]);
        if (!$inv) { db()->exec('ROLLBACK'); hit('reg:' . $ip, 3600); fail('bad_invite', 403); }
        if (one('SELECT 1 FROM coaches WHERE email=?', [$e])) { db()->exec('ROLLBACK'); fail('email_taken', 409); }
        run('INSERT INTO coaches(email,name,pw,team_id) VALUES(?,?,?,?)', [$e, $name, password_hash($p, PASSWORD_DEFAULT), $inv['team_id']]); $cid = (int)db()->lastInsertId();
        run('DELETE FROM invites WHERE code=?', [$inv['code']]);
        db()->exec('COMMIT');
        out(['ok' => true, 't' => newSession($cid), 'me' => ['name' => $name, 'email' => $e], 'team' => teamInfo(one('SELECT * FROM teams WHERE id=?', [$inv['team_id']]))]);
    }
    case 'login': {
        $e = strtolower(str($in, 'email', 120, 1)); $p = (string)($in['pw'] ?? '');
        $ke = 'login:' . substr(hash('sha256', $cfg['salt'] . '|' . $e . '|' . $ip), 0, 24); // je Adresse und Anschluss: Fremde sperren so niemanden aus
        guard(['login:' . $ip], 20, 600); guard([$ke], 10, 600);
        $c = one('SELECT * FROM coaches WHERE email=?', [$e]);
        // gleiche Antwort und gleicher Aufwand, ob es die Adresse gibt oder nicht
        $okPw = password_verify($p, $c['pw'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');
        if (!$c || !$okPw) { hit('login:' . $ip, 600); hit($ke, 600); fail('bad_login', 401); }
        out(['ok' => true, 't' => newSession((int)$c['id']), 'me' => ['name' => $c['name'], 'email' => $c['email']], 'team' => teamInfo(one('SELECT * FROM teams WHERE id=?', [$c['team_id']]))]);
    }
    case 'logout': { $t = $in['t'] ?? ''; if (is_string($t)) run('DELETE FROM sessions WHERE th=?', [hash('sha256', $t)]); out(['ok' => true]); }
    case 'me': {
        $c = coach($in); $t = one('SELECT * FROM teams WHERE id=?', [$c['team_id']]);
        $s = db()->prepare('SELECT name FROM coaches WHERE team_id=? ORDER BY id'); $s->execute([$c['team_id']]);
        out(['ok' => true, 'me' => ['name' => $c['name'], 'email' => $c['email']], 'team' => teamInfo($t), 'coaches' => $s->fetchAll(PDO::FETCH_COLUMN)]);
    }
    case 'head': { $t = teamFor($in, $cfg); $i = teamInfo($t); if (empty($in['t'])) { unset($i['code']); out(['ok' => true, 'team' => $i]); } out(['ok' => true, 'team' => $i, 'devices' => devCounts($t)]); }
    case 'leave': { $t = teamFor($in, $cfg); $h = devHash($cfg, $in['dev'] ?? null); if ($h) run('DELETE FROM devices WHERE team_id=? AND dev=?', [$t['id'], $h]); out(['ok' => true]); }
    case 'pull': { // veröffentlichten Stand holen: Trainer mit Sitzung, Spieler mit Team-Code
        $t = teamFor($in, $cfg); $i = teamInfo($t); if (empty($in['t'])) { unset($i['code']); if ($t['doc'] !== null) devSeen($cfg, $t, $in['dev'] ?? null); }
        out(['ok' => true, 'team' => $i, 'doc' => $t['doc'] === null ? null : json_decode($t['doc'], true)]);
    }
    case 'publish': { // nur mit passender Basis-Version; sonst 409, damit nichts still überschrieben wird
        $c = coach($in);
        $doc = $in['doc'] ?? null; if (!is_array($doc)) fail('bad_doc');
        $json = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > MAX_DOC) fail('too_large', 413);
        $schema = (int)($in['schema'] ?? 0); $base = (int)($in['base'] ?? -1); $force = !empty($in['force']);
        if ($schema < 0 || $schema > 99) fail('bad_request');
        guard(['pub:' . $c['id']], 60, 3600); hit('pub:' . $c['id'], 3600);
        db()->exec('BEGIN IMMEDIATE');
        $t = one('SELECT * FROM teams WHERE id=?', [$c['team_id']]);
        // eine ältere App kennt neuere Felder nicht und würde sie beim Veröffentlichen für alle löschen
        if ($schema < (int)$t['schema']) { db()->exec('ROLLBACK'); fail('old_app', 409, ['need' => (int)$t['schema']]); }
        if ($base !== (int)$t['rev'] && !($force && (int)($in['seen'] ?? -2) === (int)$t['rev'])) { db()->exec('ROLLBACK'); fail('conflict', 409, ['team' => teamInfo($t)]); }
        $rev = (int)$t['rev'] + 1; $now = time();
        run('UPDATE teams SET rev=?, schema=?, doc=?, at=?, by=? WHERE id=?', [$rev, $schema, $json, $now, $c['name'], $t['id']]);
        run('INSERT INTO versions(team_id,rev,doc,at,by) VALUES(?,?,?,?,?)', [$t['id'], $rev, $json, $now, $c['name']]);
        run('DELETE FROM versions WHERE team_id=? AND rev<=?', [$t['id'], $rev - KEEP]);
        db()->exec('COMMIT');
        $t = one('SELECT * FROM teams WHERE id=?', [$t['id']]);
        out(['ok' => true, 'team' => teamInfo($t), 'devices' => devCounts($t)]);
    }
    case 'versions': {
        $c = coach($in); $s = db()->prepare('SELECT rev, at, by FROM versions WHERE team_id=? ORDER BY rev DESC'); $s->execute([$c['team_id']]);
        out(['ok' => true, 'versions' => array_map(fn($r) => ['rev' => (int)$r['rev'], 'at' => (int)$r['at'], 'by' => $r['by']], $s->fetchAll())]);
    }
    case 'version': {
        $c = coach($in); $r = one('SELECT * FROM versions WHERE team_id=? AND rev=?', [$c['team_id'], (int)($in['rev'] ?? 0)]);
        if (!$r) fail('no_version', 404);
        out(['ok' => true, 'rev' => (int)$r['rev'], 'at' => (int)$r['at'], 'by' => $r['by'], 'doc' => json_decode($r['doc'], true)]);
    }
    case 'newcode': { // neuer Team-Code: der alte gilt ab sofort nicht mehr
        $c = coach($in); run('UPDATE teams SET code=? WHERE id=?', [uniqueCode(), $c['team_id']]);
        out(['ok' => true, 'team' => teamInfo(one('SELECT * FROM teams WHERE id=?', [$c['team_id']]))]);
    }
    case 'invite': { // Einmal-Code für einen weiteren Trainer, sieben Tage gültig
        $c = coach($in); $code = code(12);
        run('DELETE FROM invites WHERE exp<?', [time()]);
        run('INSERT INTO invites(code,team_id,exp) VALUES(?,?,?)', [$code, $c['team_id'], time() + 7 * 86400]);
        out(['ok' => true, 'invite' => $code]);
    }
    case 'passwd': { // Passwort ändern; alle anderen Geräte werden abgemeldet
        $c = coach($in); guard(['login:' . $ip], 20, 600);
        if (!password_verify((string)($in['old'] ?? ''), $c['pw'])) { hit('login:' . $ip, 600); fail('bad_login', 401); }
        run('UPDATE coaches SET pw=? WHERE id=?', [password_hash(pw($in, 'new'), PASSWORD_DEFAULT), $c['id']]);
        run('DELETE FROM sessions WHERE coach_id=? AND th<>?', [$c['id'], hash('sha256', (string)$in['t'])]);
        out(['ok' => true]);
    }
    case 'delete': { // eigenes Konto löschen; mit dem letzten Trainer verschwindet auch das Team samt Playbook
        $c = coach($in); guard(['login:' . $ip], 20, 600);
        if (!password_verify((string)($in['pw'] ?? ''), $c['pw'])) { hit('login:' . $ip, 600); fail('bad_login', 401); }
        db()->exec('BEGIN IMMEDIATE');
        run('DELETE FROM sessions WHERE coach_id=?', [$c['id']]); run('DELETE FROM coaches WHERE id=?', [$c['id']]);
        $left = one('SELECT COUNT(*) n FROM coaches WHERE team_id=?', [$c['team_id']]);
        if (!(int)$left['n']) { foreach (['versions', 'invites', 'devices'] as $tb) run("DELETE FROM $tb WHERE team_id=?", [$c['team_id']]); run('DELETE FROM teams WHERE id=?', [$c['team_id']]); }
        db()->exec('COMMIT');
        out(['ok' => true, 'team_deleted' => !(int)$left['n']]);
    }
    case 'reset': { // nur für den Betreiber: neues Passwort für ein Konto setzen
        guard(['reset:' . $ip], 5, 3600);
        if (!hash_equals($cfg['admin_key'], (string)($in['admin'] ?? ''))) { hit('reset:' . $ip, 3600); fail('bad_admin', 403); }
        $c = one('SELECT * FROM coaches WHERE email=?', [strtolower(str($in, 'email', 120, 1))]);
        if (!$c) fail('no_account', 404);
        run('UPDATE coaches SET pw=? WHERE id=?', [password_hash(pw($in, 'new'), PASSWORD_DEFAULT), $c['id']]);
        run('DELETE FROM sessions WHERE coach_id=?', [$c['id']]);
        out(['ok' => true]);
    }
    default: fail('unknown_action', 404);
    }
} catch (Throwable $e) { // offene Transaktionen verfallen mit dem Ende der Anfrage
    error_log('flagplaybook: ' . $e->getMessage());
    fail('server', 500);
}
