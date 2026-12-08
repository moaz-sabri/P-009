<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\{Database, HttpException, Lang};
use App\Repositories\{RecordRepository, UserRepository};

/**
 * Device ⇄ account sync. The client pushes its changed records and pulls every change after its cursor.
 * A change = {store, id, data (the record, or null = deleted), at (ms of the edit)}.
 * id = the record's key (the item / set id).
 * The latest edit wins; an older edit is not stored and the client gets the server copy back.
 * Creating records past the plan limit is refused per record (they stay on the device).
 */
final class SyncService
{
    // The client's synced stores (domain/cloud-records.js SYNCED), with the largest record each may hold in bytes.
    // items = saved sites · sets = groups. Settings, shortcuts and undo state stay on the device.
    public const STORES = ['items' => 65536, 'sets' => 4096];
    public const MAX_BATCH = 500;
    public const PAGE = 500;
    private const MAX_TS = 8640000000000000;

    public function __construct(
        private readonly RecordRepository $records = new RecordRepository(),
        private readonly UserRepository $users = new UserRepository(),
    ) {
    }

    public static function isValidId(mixed $id): bool
    {
        return is_string($id) && preg_match('/^[A-Za-z0-9_.:\-]{1,100}$/', $id) === 1;
    }

    /** The record must be the one its id names. */
    private static function idMatches(string $id, array $data): bool
    {
        return ($data['id'] ?? null) === $id;
    }

    /** @return list<array{store:string,id:string,data:?string,at:int}> */
    public static function validate(mixed $changes): array
    {
        if (!is_array($changes) || !array_is_list($changes) || count($changes) > self::MAX_BATCH) {
            throw new HttpException('invalid_input', 422, Lang::t('sync.invalid'));
        }
        $out = [];
        foreach ($changes as $c) {
            $data = is_array($c) ? ($c['data'] ?? null) : false;
            $json = is_array($data) ? (string) json_encode($data, JSON_UNESCAPED_UNICODE) : null;
            $ok = is_array($c) && array_key_exists($c['store'] ?? null, self::STORES) && self::isValidId($c['id'] ?? null)
                && is_int($c['at'] ?? null) && $c['at'] >= 0 && $c['at'] <= self::MAX_TS
                && ($data === null || (is_array($data) && self::idMatches($c['id'], $data) && strlen((string) $json) <= self::STORES[$c['store']]));
            if (!$ok) {
                throw new HttpException('invalid_input', 422, Lang::t('sync.invalid'));
            }
            $out[] = ['store' => $c['store'], 'id' => $c['id'], 'data' => $json, 'at' => $c['at']];
        }
        return $out;
    }

    /** @return array{changes:list<array>,conflicts:list<array>,rejected:list<string>,cursor:int,more:bool} */
    public function sync(array $user, array $input): array
    {
        $changes = self::validate($input['changes'] ?? []);
        $since = max(0, (int) ($input['since'] ?? 0));
        [$conflicts, $rejected] = $changes ? Database::transaction(fn (): array => $this->push($user, $changes)) : [[], []];

        $page = $this->records->since($user['id'], $since, self::PAGE);
        $cursor = $page ? end($page)['seq'] : $since;
        $strip = fn (array $r): array => array_diff_key($r, ['seq' => true]);
        return [
            'changes' => array_map($strip, $page),
            'conflicts' => array_map($strip, $conflicts),
            'rejected' => $rejected,
            'cursor' => $cursor,
            'more' => count($page) === self::PAGE,
        ];
    }

    /** @return array{0:list<array>,1:list<string>} conflicts (server copies that won) and rejected keys */
    private function push(array $user, array $changes): array
    {
        $uid = $user['id'];
        $limit = PlanLimits::limit($user['plan'], 'records');
        $live = $this->records->countLive($uid);
        $seq = $this->users->reserveSeq($uid, count($changes));
        $conflicts = [];
        $rejected = [];
        foreach ($changes as $c) {
            $existing = $this->records->find($uid, $c['store'], $c['id']);
            $wasLive = $existing !== null && !$existing['deleted'];
            if ($existing !== null && $existing['client_ts'] > $c['at']) {
                $conflicts[] = (array) $this->records->current($uid, $c['store'], $c['id']);
                continue;
            }
            if ($c['data'] === null && !$wasLive) {
                continue;   // deleting what the account never had (or already deleted)
            }
            if ($c['data'] !== null && !$wasLive && $limit !== null && $live >= $limit) {
                $rejected[] = $c['store'] . '/' . $c['id'];
                continue;
            }
            $this->records->save($uid, $c['store'], $c['id'], $c['data'], $c['at'], $seq++, $existing !== null);
            $live += ($c['data'] !== null ? 1 : 0) - ($wasLive ? 1 : 0);
        }
        return [$conflicts, $rejected];
    }
}
