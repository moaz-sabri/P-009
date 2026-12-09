<?php
declare(strict_types=1);

namespace App\Middleware;

use App\Core\{Lang, Request, Response};

/** Language of this request: cookie p009_lang (set by the client) → Accept-Language → APP_LANG. */
final class Localize
{
    public const COOKIE = 'p009_lang';

    public function __invoke(Request $r, callable $next): Response
    {
        Lang::set(Lang::detect($r, self::COOKIE));
        return $next($r);
    }
}
