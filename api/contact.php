<?php
/**
 * Kontaktformular-Endpoint für Pfandsammler 334.
 * Nimmt POST (JSON oder Formular) entgegen und versendet die Nachricht
 * über den lokalen Mail-Dienst des Webservers (PHP mail()).
 *
 * Empfänger bei Bedarf unten anpassen.
 */
declare(strict_types=1);

const CONTACT_TO   = 'support@pfandsammler334.de';
const CONTACT_FROM = 'noreply@pfandsammler334.de';
const RATE_LIMIT_S = 45; // Sekunden zwischen zwei Einsendungen pro Besucher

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
    respond(200, ['ok' => true, 'message' => 'Danke! Deine Nachricht wurde gesendet.']);
}

$name    = field($data, 'name');
$email   = field($data, 'email');
$subject = field($data, 'subject');
$message = field($data, 'message');

$errors = [];
if ($name === '' || len($name) > 120) {
    $errors['name'] = 'Bitte gib einen Namen an (max. 120 Zeichen).';
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || len($email) > 200) {
    $errors['email'] = 'Bitte gib eine gültige E-Mail-Adresse an.';
}
if (len($subject) > 200) {
    $errors['subject'] = 'Der Betreff ist zu lang (max. 200 Zeichen).';
}
if ($message === '' || len($message) > 10000) {
    $errors['message'] = 'Bitte gib eine Nachricht ein (max. 10.000 Zeichen).';
}
if ($errors) {
    respond(422, ['ok' => false, 'errors' => $errors]);
}

// Einfacher Spam-Schutz pro Session.
if (session_status() === PHP_SESSION_NONE) {
    @session_start();
}
$now = time();
if (isset($_SESSION['ps334_contact_last']) && ($now - (int) $_SESSION['ps334_contact_last']) < RATE_LIMIT_S) {
    respond(429, ['ok' => false, 'error' => 'Bitte warte einen Moment, bevor du erneut schreibst.']);
}
$_SESSION['ps334_contact_last'] = $now;

// Keine Zeilenumbrüche in Header-Werten (Header-Injection verhindern).
if (preg_match('/[\r\n]/', $name . $email . $subject)) {
    respond(422, ['ok' => false, 'error' => 'Ungültige Zeichen in den Eingaben.']);
}

$mailSubject = '[Kontaktformular] ' . ($subject !== '' ? $subject : 'Neue Nachricht');
$body = implode("\r\n", [
    'Name: ' . $name,
    'E-Mail: ' . $email,
    'Betreff: ' . ($subject !== '' ? $subject : '-'),
    '',
    'Nachricht:',
    $message,
    '',
    'Gesendet: ' . date('d.m.Y H:i') . ' Uhr',
    'IP: ' . ($_SERVER['REMOTE_ADDR'] ?? 'unbekannt'),
]);

$headers = implode("\r\n", [
    'From: Pfandsammler 334 <' . CONTACT_FROM . '>',
    'Reply-To: ' . $name . ' <' . $email . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
]);

$sent = @mail(CONTACT_TO, $mailSubject, $body, $headers, '-f' . CONTACT_FROM);
if (!$sent) {
    respond(500, [
        'ok' => false,
        'error' => 'Der Versand ist fehlgeschlagen. Bitte schreib mir direkt an ' . CONTACT_TO . '.',
    ]);
}

respond(200, ['ok' => true, 'message' => 'Danke! Deine Nachricht wurde gesendet. Ich melde mich so schnell wie möglich.']);
