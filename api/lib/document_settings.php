<?php
// Configurable document series and their saved number columns.
const DOCUMENT_SERIES = [
    'orders' => ['order_next', 'order_no', 'ORD'],
    'dispatches' => ['dispatch_next', 'dispatch_no', 'DSP'],
    'material_receipts' => ['receipt_next', 'receipt_no', 'MIN'],
    'material_issues' => ['issue_next', 'issue_no', 'ISS'],
    'job_work_docs' => ['job_work_next', 'job_work_no', 'JW'],
];

function migrate_document_settings(): void
{
    $version = 'document_settings_v1';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) return;
    db()->exec("CREATE TABLE IF NOT EXISTS document_settings (
        id TINYINT PRIMARY KEY, org_name VARCHAR(150) NOT NULL DEFAULT '',
        order_next BIGINT UNSIGNED NOT NULL, dispatch_next BIGINT UNSIGNED NOT NULL,
        receipt_next BIGINT UNSIGNED NOT NULL, issue_next BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $values = [];
    foreach (DOCUMENT_SERIES as $table => [$field, $column, $prefix]) {
        // Job Worked is created later; its own migration initializes that series.
        if ($table === 'job_work_docs') continue;
        $values[] = (int) db_value("SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX($column,'-',-1) AS UNSIGNED)),0)
            FROM $table WHERE $column REGEXP ?", ["^$prefix-[0-9]+$"]) + 1;
    }
    db()->prepare('INSERT IGNORE INTO document_settings(id,order_next,dispatch_next,receipt_next,issue_next) VALUES(1,?,?,?,?)')->execute($values);
    db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version, now()]);
}

function document_settings_route(string $method): void
{
    require_admin();
    if (!db_value("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='document_settings' AND column_name='logo_path'")) {
        try {
            db()->exec('ALTER TABLE document_settings ADD logo_path VARCHAR(255) NULL');
        } catch (PDOException $e) {
            if ((int)($e->errorInfo[1] ?? 0) !== 1060) throw $e;
        }
    }
    if ($method === 'GET') {
        json_out(db_one('SELECT * FROM document_settings WHERE id=1'));
        return;
    }
    if ($method !== 'PUT') throw new ApiError('Method not allowed.', 405);
    json_out(document_settings_save(request_body()));
}

function document_settings_save(array $input): array
{
    require_admin();
    $changes = $input['changes'] ?? [];
    if (!is_array($changes)) throw new ApiError('Invalid settings.', 422);
    stock_transaction_begin();
    try {
        $row = db_one('SELECT * FROM document_settings WHERE id=1 FOR UPDATE');
        $allowed = array_merge(['org_name', 'logo_path'], array_column(DOCUMENT_SERIES, 0));
        foreach ($changes as $field => $value) {
            if (!in_array($field, $allowed, true)) throw new ApiError('Unknown setting.', 422);
            if ((string)$row[$field] !== (string)($input['original'][$field] ?? null))
                throw new ApiError('Settings changed. Reload the page and try again.', 409);
            if ($field === 'logo_path') {
                $value = clean_image_path($value);
                if ($value === false || ($value && !is_file(upload_root() . '/' . $value)))
                    throw new ApiError('Choose an uploaded logo image.', 422);
            } elseif ($field === 'org_name') {
                $value = trim((string)$value);
                if (mb_strlen($value) > 150) throw new ApiError('Organization name must be 150 characters or less.', 422);
            } else {
                if (!preg_match('/^[1-9][0-9]{0,11}$/D', (string)$value)) throw new ApiError('Enter a positive number of up to 12 digits.', 422);
                foreach (DOCUMENT_SERIES as $table => [$key, $column, $prefix]) {
                    if ($field !== $key) continue;
                    $number = $prefix . '-' . str_pad((string)$value, 4, '0', STR_PAD_LEFT);
                    if (db_value("SELECT COUNT(*) FROM $table WHERE $column=?", [$number]))
                        throw new ApiError("$number already exists. Choose a different number.", 422);
                }
            }
            db()->prepare("UPDATE document_settings SET $field=? WHERE id=1")->execute([$value]);
        }
        $result = db_one('SELECT * FROM document_settings WHERE id=1');
        db()->commit();
        return $result;
    } catch (Throwable $e) {
        if (db()->inTransaction()) db()->rollBack();
        throw $e;
    }
}
