<?php
/**
 * Feedback- und Bug-Endpoint für Pfandsammler 334 Tools.
 * Nimmt POST (JSON oder Formular) entgegen und benachrichtigt den Betreiber
 * per E-Mail und – optional – über einen Webhook (z. B. Discord).
 *
 * Optional: FEEDBACK_WEBHOOK auf eine Discord-/Slack-Webhook-URL setzen,
 * damit Meldungen zusätzlich sofort im Chat ankommen.
 */
declare(strict_types=1);

const FEEDBACK_TO      = 'support@pfandsammler334.de';
const FEEDBACK_FROM    = 'noreply@pfandsammler334.de';
const FEEDBACK_WEBHOOK = ''; // z. B. 'https://discord.com/api/webhooks/...'
const FEEDBACK_LIMIT_S = 30; // Sekunden zwischen zwei Meldungen pro Besucher

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function respond($code, $data) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function field(array $data, string $key): string {
    $value = $data[$key] ?? '';
    return is_scalar($value) ? trim((string) $value) : '';
}

function len(string $value): int {
    return function_exists('mb_strlen') ? \mb_strlen($value) : strlen($value);
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'Nur POST-Anfragen sind erlaubt.']);
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (stripos($contentType, 'application/json') !== false) {
    $data = json_decode(file_get_contents('php://input'), true);
    if (!is_array($data)) {
        respond(400, ['ok' => false, 'error' => 'Ungültige JSON-Daten.']);
    }
} else {
    $data = $_POST;
}

// Honeypot: Bots füllen das versteckte Feld aus – für Menschen antworten wir
// normal, senden aber nichts.
if (field($data, 'website') !== '') {
    respond(200, ['ok' => true, 'message' => 'Danke für deine Meldung!']);
}

$type     = field($data, 'type');
$name     = field($data, 'name');
$email    = field($data, 'email');
$subject  = field($data, 'subject');
$message  = field($data, 'message');
$page     = field($data, 'page');
$browser  = field($data, 'browser');
$rating   = field($data, 'rating');
$priority = field($data, 'priority');
$steps    = field($data, 'steps');
$expected = field($data, 'expected');
$actual   = field($data, 'actual');

if (!in_array($type, ['feedback', 'bug'], true)) {
    $type = 'feedback';
}

$errors = [];
if ($name === '' || len($name) > 120) {
    $errors['name'] = 'Bitte gib einen Namen an (max. 120 Zeichen).';
}
if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || len($email) > 200)) {
    $errors['email'] = 'Bitte gib eine gültige E-Mail-Adresse an.';
}
if ($message === '' || len($message) > 10000) {
    $errors['message'] = 'Bitte beschreibe deine Meldung (max. 10.000 Zeichen).';
}
if (len($subject) > 200) {
    $errors['subject'] = 'Der Betreff ist zu lang (max. 200 Zeichen).';
}
if (len($page) > 500 || len($browser) > 500) {
    $errors['page'] = 'Ungültige Angaben zur Seite.';
}
if ($rating !== '' && !in_array($rating, ['1', '2', '3', '4', '5'], true)) {
    $errors['rating'] = 'Ungültige Bewertung.';
}
if ($priority !== '' && !in_array($priority, ['low', 'medium', 'high'], true)) {
    $errors['priority'] = 'Ungültige Priorität.';
}
foreach (['steps' => 4000, 'expected' => 2000, 'actual' => 2000] as $key => $max) {
    if (len($$key) > $max) {
        $errors[$key] = 'Zu viel Text im Feld ' . $key . '.';
    }
}
if ($errors) {
    respond(422, ['ok' => false, 'errors' => $errors]);
}

// Einfacher Spam-Schutz pro Session.
if (session_status() === PHP_SESSION_NONE) {
    @session_start();
}
$now = time();
if (isset($_SESSION['ps334_feedback_last']) && ($now - (int) $_SESSION['ps334_feedback_last']) < FEEDBACK_LIMIT_S) {
    respond(429, ['ok' => false, 'error' => 'Bitte warte einen Moment, bevor du erneut meldest.']);
}
$_SESSION['ps334_feedback_last'] = $now;

// Keine Zeilenumbrüche in Header-Werten (Header-Injection verhindern).
if (preg_match('/[\r\n]/', $name . $email . $subject . $page)) {
    respond(422, ['ok' => false, 'error' => 'Ungültige Zeichen in den Eingaben.']);
}

$label    = $type === 'bug' ? 'BUG' : 'FEEDBACK';
$mailSubject = '[' . $label . '] ' . ($subject !== '' ? $subject : 'PS334 Tools');

$lines = [
    'Typ: ' . ($type === 'bug' ? 'Bug-Meldung' : 'Feedback'),
    'Name: ' . $name,
    'E-Mail: ' . ($email !== '' ? $email : '-'),
    'Betreff: ' . ($subject !== '' ? $subject : '-'),
];
if ($type === 'feedback') {
    $lines[] = 'Bewertung: ' . ($rating !== '' ? $rating . '/5' : '-');
} else {
    $lines[] = 'Priorität: ' . ($priority !== '' ? $priority : '-');
    $lines[] = '';
    $lines[] = 'Schritte zum Nachstellen:';
    $lines[] = $steps !== '' ? $steps : '-';
    $lines[] = '';
    $lines[] = 'Erwartetes Verhalten:';
    $lines[] = $expected !== '' ? $expected : '-';
    $lines[] = '';
    $lines[] = 'Tatsächliches Verhalten:';
    $lines[] = $actual !== '' ? $actual : '-';
}
$lines[] = '';
$lines[] = $type === 'bug' ? 'Beschreibung:' : 'Nachricht:';
$lines[] = $message;
$lines[] = '';
$lines[] = 'Seite: ' . ($page !== '' ? $page : '-');
$lines[] = 'Browser: ' . ($browser !== '' ? $browser : '-');
$lines[] = 'Gesendet: ' . date('d.m.Y H:i') . ' Uhr';
$lines[] = 'IP: ' . ($_SERVER['REMOTE_ADDR'] ?? 'unbekannt');
$body = implode("\r\n", $lines);

$headers = implode("\r\n", [
    'From: Pfandsammler 334 <' . FEEDBACK_FROM . '>',
    'Reply-To: ' . ($email !== '' ? $name . ' <' . $email . '>' : FEEDBACK_FROM),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
]);

$sent = @mail(FEEDBACK_TO, $mailSubject, $body, $headers, '-f' . FEEDBACK_FROM);

$webhookOk = false;
if (FEEDBACK_WEBHOOK !== '') {
    $preview = len($body) > 1600 ? substr($body, 0, 1600) . '…' : $body;
    $payload = json_encode([
        'content' => '**' . $mailSubject . "**\n```\n" . $preview . "\n```",
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $context = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/json\r\n",
        'content' => $payload,
        'timeout' => 5,
        'ignore_errors' => true,
    ]]);
    $webhookOk = @file_get_contents(FEEDBACK_WEBHOOK, false, $context) !== false;
}

if (!$sent && !$webhookOk) {
    respond(500, [
        'ok' => false,
        'error' => 'Der Versand ist fehlgeschlagen. Bitte schreib mir direkt an ' . FEEDBACK_TO . '.',
    ]);
}

respond(200, [
    'ok' => true,
    'message' => $type === 'bug'
        ? 'Danke! Der Bug wurde gemeldet – ich schaue mir das an.'
        : 'Danke! Dein Feedback ist angekommen.',
]);
