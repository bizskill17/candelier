<?php
function migrate_sample_out(): void
{
    $version = 'sample_material_out_v1';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) { migrate_sample_out_text(); return; }
    db()->exec("CREATE TABLE IF NOT EXISTS sample_out_docs (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_key CHAR(36) NOT NULL UNIQUE,
        issued_to INT UNSIGNED NOT NULL, issued_by INT UNSIGNED NOT NULL, issue_date DATE NOT NULL,
        created_at DATETIME NOT NULL, FOREIGN KEY (issued_to) REFERENCES contacts(id),
        FOREIGN KEY (issued_by) REFERENCES users(id)
    ) ENGINE=InnoDB");
    db()->exec("CREATE TABLE IF NOT EXISTS sample_out_lines (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, doc_id INT UNSIGNED NOT NULL,
        variant_id INT UNSIGNED NOT NULL, quantity DECIMAL(15,3) NOT NULL, remarks VARCHAR(255),
        FOREIGN KEY (doc_id) REFERENCES sample_out_docs(id), FOREIGN KEY (variant_id) REFERENCES material_variants(id)
    ) ENGINE=InnoDB");
    db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version, now()]);
    migrate_sample_out_text();
}

function migrate_sample_out_text(): void
{
    if (!db_value("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sample_out_docs' AND COLUMN_NAME='issued_to_text'")) {
        db()->exec('ALTER TABLE sample_out_docs ADD COLUMN issued_to_text VARCHAR(255) NULL, MODIFY issued_to INT UNSIGNED NULL');
    }
}

function sample_out_save(array $in): array
{
    require_roles(['Admin','Store']);
    $date = $in['issue_date'] ?? '';
    $key = $in['request_key'] ?? '';
    if (!valid_date($date) || $date > date('Y-m-d')) throw new ApiError('Choose a valid issue date.',422);
    if (!preg_match('/^[a-f0-9-]{36}$/iD',$key)) throw new ApiError('Missing document request key.',422);
    $lines = $in['lines'] ?? [];
    if (!$lines || !is_array($lines)) throw new ApiError('Add at least one material.',422);
    $totals = [];
    foreach ($lines as $line) {
        $vid = (int)($line['variant_id'] ?? 0);
        $qty = $line['quantity'] ?? '';
        if (!$vid || !qty_ok($qty) || round((float)$qty,3) != (float)$qty) throw new ApiError('Choose each material and enter a positive quantity with up to three decimals.',422);
        $totals[$vid] = round(($totals[$vid] ?? 0) + (float)$qty,3);
    }
    ksort($totals,SORT_NUMERIC);
    stock_transaction_begin();
    try {
        $recipient = trim((string)($in['issued_to'] ?? ''));
        if ($recipient === '' || mb_strlen($recipient) > 255) throw new ApiError('Enter Issued To (up to 255 characters).',422);
        $issuer = (int)($in['issued_by'] ?? 0);
        if (!db_value('SELECT id FROM users WHERE id=? AND is_active=1',[$issuer])) throw new ApiError('Choose an active user.',422);
        $params = [$key,$recipient,$issuer,$date,now()];
        db()->prepare('INSERT INTO sample_out_docs(request_key,issued_to_text,issued_by,issue_date,created_at) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)')->execute($params);
        $id = (int)db()->lastInsertId();
        $no = 'SMO-'.str_pad((string)$id,4,'0',STR_PAD_LEFT);
        if (!db_value('SELECT id FROM sample_out_lines WHERE doc_id=? LIMIT 1',[$id])) {
            foreach (array_keys($totals) as $vid) {
                if (!db_value('SELECT id FROM material_variants WHERE id=? FOR UPDATE',[$vid])) throw new ApiError('Material no longer exists.',422);
            }
            $ids = array_keys($totals);
            $balances = stock_balances($ids);
            $blocked = booking_figures($ids)['all'];
            $moves = [];
            foreach ($totals as $vid=>$qty) {
                $available = round(($balances[$vid] ?? 0)-($blocked[$vid] ?? 0),3);
                if ($qty > $available) throw new ApiError('Quantity exceeds available regular stock.',409,['variant_id'=>$vid]);
                $moves[] = [$vid,-$qty];
            }
            $insert = db()->prepare('INSERT INTO sample_out_lines(doc_id,variant_id,quantity,remarks) VALUES(?,?,?,?)');
            foreach ($lines as $line) $insert->execute([$id,$line['variant_id'],$line['quantity'],crm_text($line['remarks'] ?? '',255)]);
            stock_post('sample_out',$id,$no,$date,$moves);
        }
        db()->commit();
        return ['message'=>"$no saved."];
    } catch (Throwable $e) {
        if (db()->inTransaction()) db()->rollBack();
        throw $e;
    }
}

function sample_history(): array
{
    $view = $_GET['view'] ?? 'out';
    if (!in_array($view, ['out','orders'], true)) throw new ApiError('Choose a valid sample history view.',422);
    if ($view === 'orders') {
        return crm_page("SELECT s.id,s.issue_no,s.issue_date,s.variant_id,s.quantity,s.fulfills_boq,s.notes,
            o.order_no,i.line_no,m.name material_name,u.name issued_by_name,r.name issued_to_name,
            'Sample Inventory' stock_source,s.created_at FROM sample_issues s
            JOIN order_items i ON i.id=s.order_item_id JOIN orders o ON o.id=i.order_id
            JOIN material_variants v ON v.id=s.variant_id JOIN materials m ON m.id=v.material_id
            JOIN users u ON u.id=s.issued_by LEFT JOIN users r ON r.id=s.issued_to_id
            WHERE " . order_visibility_sql() . " ORDER BY s.created_at DESC,s.id DESC");
    }
    return crm_page("SELECT l.id,CONCAT('SMO-',LPAD(h.id,GREATEST(4,CHAR_LENGTH(h.id)),'0')) issue_no,
        h.issue_date,l.variant_id,l.quantity,0 fulfills_boq,l.remarks notes,
        NULL order_no,NULL line_no,m.name material_name,u.name issued_by_name,
        COALESCE(h.issued_to_text,c.name) issued_to_name,'Regular Inventory' stock_source,h.created_at
        FROM sample_out_docs h JOIN sample_out_lines l ON l.doc_id=h.id
        LEFT JOIN contacts c ON c.id=h.issued_to JOIN users u ON u.id=h.issued_by
        JOIN material_variants v ON v.id=l.variant_id JOIN materials m ON m.id=v.material_id
        ORDER BY h.created_at DESC,h.id DESC,l.id DESC");
}
