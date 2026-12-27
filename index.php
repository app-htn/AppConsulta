<?php
declare(strict_types=1);
// Mantém o endereço original e serve a mesma interface estática do PWA.
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache, max-age=0, must-revalidate');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
readfile(__DIR__ . '/index.html');
