<?php
// Managed by Foundation (kit/full-stack/app/Core) — do not edit in the project.
declare(strict_types=1);

namespace App\Core;

/**
 * Which deploy is running: release.json next to app/, written on the server by scripts/deploy-server.sh.
 * It is replaced and put back together with the code, so it always names the code that answers.
 */
final class Release
{
    /** @return array{release:string,number:string,commit:string,run_id:string,deployed_at:string} 'unknown' without a deploy (local, zip upload) */
    public static function info(?string $file = null): array
    {
        $file ??= base_path('release.json');
        $data = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
        $info = [];
        // Only these keys are public, whatever else the file holds.
        foreach (['release', 'number', 'commit', 'run_id', 'deployed_at'] as $key) {
            $value = is_array($data) ? ($data[$key] ?? null) : null;
            $info[$key] = is_string($value) && $value !== '' ? $value : 'unknown';
        }
        return $info;
    }
}
