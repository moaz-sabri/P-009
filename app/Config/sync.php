<?php
declare(strict_types=1);

// Synced stores for the tam-sync module (Foundation), as in src/js/domain/cloud-records.js SYNCED.
// items = saved sites · sets = groups. Settings, shortcuts and undo state stay on the device.
return [
    'stores' => ['items' => 65536, 'sets' => 4096],
    // The browser extension signs in through chrome.identity (Bearer token in the redirect fragment, CORS).
    'extension' => true,
];
