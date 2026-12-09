<?php
// Every route of the app. Handlers: [Controller::class, 'method'].
declare(strict_types=1);

use App\Controllers\{AuthController, HealthController, PageController, SyncController};
use App\Core\{Request, Response, Router};
use App\Middleware\{Cors, Localize, RequireAuth};
use App\Services\SchemaService;

return static function (Router $r): void {
    (new SchemaService())->ensure();   // creates/updates tables on the first request after an upload (no SSH needed)

    $r->notFound(fn (Request $req): Response => $req->wantsJson()
        ? Response::error('not_found', '', 404)
        : Response::view('pages/error', ['status' => 404, 'code' => 'not_found'], 404));

    $r->group('', [Localize::class], function (Router $r): void {
        $r->get('/', [PageController::class, 'show']);
        $r->get('/api/health', [HealthController::class, 'show']);

        // Optional account (sync between browsers and devices). Accounts live in TAM.
        $r->get('/auth/login', [AuthController::class, 'login']);
        $r->get('/auth/callback', [AuthController::class, 'callback']);

        // The extension's API: Bearer token, answered with CORS headers for extension origins.
        $r->group('/api', [Cors::class], function (Router $r): void {
            foreach (['/sync', '/auth/me', '/auth/logout'] as $path) {
                $r->add('OPTIONS', $path, [Cors::class, 'preflight']);
            }
            $r->get('/auth/me', [AuthController::class, 'me']);
            $r->post('/auth/logout', [AuthController::class, 'logout']);
            $r->group('', [RequireAuth::class], function (Router $r): void {
                $r->post('/sync', [SyncController::class, 'sync']);
            });
        });
    });
};
