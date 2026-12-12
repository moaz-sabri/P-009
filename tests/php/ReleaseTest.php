<?php
// Managed by Foundation (kit/full-stack/tests/php) — do not edit in the project.
declare(strict_types=1);

use App\Core\{App, Release, Request};

return [
    'release is unknown without a deploy or with a broken file' => function (): void {
        assert_same('unknown', Release::info(sys_get_temp_dir() . '/no-such-release.json')['release']);
        $file = (string) tempnam(sys_get_temp_dir(), 'rel');
        file_put_contents($file, '{broken');
        $info = Release::info($file);
        unlink($file);
        assert_same(['release', 'number', 'commit', 'run_id', 'deployed_at'], array_keys($info));
        assert_same(['unknown'], array_values(array_unique($info)));
    },
    'release shows the known keys only' => function (): void {
        $file = (string) tempnam(sys_get_temp_dir(), 'rel');
        file_put_contents($file, '{"release":"abc1234-99-1","number":"7","path":"/home/x"}');
        $info = Release::info($file);
        unlink($file);
        assert_same('abc1234-99-1', $info['release']);
        assert_same('7', $info['number']);
        assert_same('unknown', $info['commit']);
        assert_same(false, isset($info['path']));
    },
    'health names the release and is never cached' => function (): void {
        $res = App::handle(require base_path('app/routes.php'), new Request('GET', '/api/health'));
        assert_same(200, $res->status);
        assert_same('no-store', $res->headers['Cache-Control'] ?? '');
        assert_same(Release::info()['release'], json_decode($res->body, true)['data']['release'] ?? null);
    },
];
