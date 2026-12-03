<?php
// All issue, return and correction movements use the regular inventory ledger.
function migrate_job_work(): void
{
    migrate_job_work_tables();
    migrate_job_work_numbering();
    $version = 'job_work_return_remarks_v1';
    if (!db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) {
        try {
            db()->exec('ALTER TABLE job_work_returns ADD COLUMN return_remarks TEXT NULL');
        } catch (PDOException $e) {
            if ((int)($e->errorInfo[1] ?? 0) !== 1060) throw $e;
        }
        db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    }
    $version = 'job_work_line_remarks_v1';
    if (!db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) {
        try {
            db()->exec('ALTER TABLE job_work_return_lines ADD COLUMN return_remarks TEXT NULL');
        } catch (PDOException $e) {
            if ((int)($e->errorInfo[1] ?? 0) !== 1060) throw $e;
        }
        db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    }
}

function migrate_job_work_tables(): void
{
    $version = '20261202_job_work';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) return;
    $lock = 'job_work_' . substr(hash('sha256', (string)db_value('SELECT DATABASE()')), 0, 20);
    if (!db_value('SELECT GET_LOCK(?,30)', [$lock])) throw new ApiError('Database update in progress.',503);
    try {
        db()->exec("CREATE TABLE IF NOT EXISTS job_work_docs (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_key CHAR(36) NOT NULL UNIQUE,
            payload_hash CHAR(64) NOT NULL, issue_date DATE NOT NULL, issued_to VARCHAR(255) NOT NULL,
            issued_by INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
            FOREIGN KEY (issued_by) REFERENCES users(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        db()->exec("CREATE TABLE IF NOT EXISTS job_work_lines (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, doc_id INT UNSIGNED NOT NULL,
            variant_id INT UNSIGNED NOT NULL, quantity DECIMAL(15,3) NOT NULL,
            UNIQUE KEY job_work_material(doc_id,variant_id),
            FOREIGN KEY (doc_id) REFERENCES job_work_docs(id), FOREIGN KEY (variant_id) REFERENCES material_variants(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        db()->exec("CREATE TABLE IF NOT EXISTS job_work_returns (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, doc_id INT UNSIGNED NOT NULL,
            request_key CHAR(36) NOT NULL UNIQUE, payload_hash CHAR(64) NOT NULL,
            return_date DATE NOT NULL, returned_by INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL,
            FOREIGN KEY (doc_id) REFERENCES job_work_docs(id), FOREIGN KEY (returned_by) REFERENCES users(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        db()->exec("CREATE TABLE IF NOT EXISTS job_work_return_lines (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, return_id INT UNSIGNED NOT NULL,
            line_id INT UNSIGNED NOT NULL, quantity DECIMAL(15,3) NOT NULL,
            UNIQUE KEY job_work_return_material(return_id,line_id),
            FOREIGN KEY (return_id) REFERENCES job_work_returns(id), FOREIGN KEY (line_id) REFERENCES job_work_lines(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    } finally { db_value('SELECT RELEASE_LOCK(?)',[$lock]); }
}

function migrate_job_work_numbering(): void
{
    $version = '20261202_job_work_numbering';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) return;
    $lock = 'job_work_no_' . substr(hash('sha256', (string)db_value('SELECT DATABASE()')),0,20);
    if (!db_value('SELECT GET_LOCK(?,30)',[$lock])) throw new ApiError('Database update in progress.',503);
    try {
        if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version])) return;
        if (!db_value("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='job_work_docs' AND COLUMN_NAME='job_work_no'"))
            db()->exec('ALTER TABLE job_work_docs ADD job_work_no VARCHAR(40) NULL');
        // Preserve every number already shown to users before numbering was configurable.
        db()->exec("UPDATE job_work_docs SET job_work_no=CONCAT('JW-',LPAD(id,GREATEST(4,CHAR_LENGTH(id)),'0')) WHERE job_work_no IS NULL OR job_work_no=''");
        if (!db_value("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='job_work_docs' AND INDEX_NAME='uq_job_work_no'"))
            db()->exec('ALTER TABLE job_work_docs ADD UNIQUE KEY uq_job_work_no(job_work_no)');
        db()->exec('ALTER TABLE job_work_docs MODIFY job_work_no VARCHAR(40) NOT NULL');
        if (!db_value("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='document_settings' AND COLUMN_NAME='job_work_next'"))
            db()->exec('ALTER TABLE document_settings ADD job_work_next BIGINT UNSIGNED NULL');
        $next = 1 + (int)db_value("SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(job_work_no,'-',-1) AS UNSIGNED)),0) FROM job_work_docs WHERE job_work_no REGEXP '^JW-[0-9]+$'");
        db()->prepare('UPDATE document_settings SET job_work_next=? WHERE id=1 AND job_work_next IS NULL')->execute([$next]);
        db()->exec('ALTER TABLE document_settings MODIFY job_work_next BIGINT UNSIGNED NOT NULL');
        db()->prepare('INSERT INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    } finally { db_value('SELECT RELEASE_LOCK(?)',[$lock]); }
}

function job_work_no(int $id): string {
    $no = db_value('SELECT job_work_no FROM job_work_docs WHERE id=?',[$id]);
    if (!$no) throw new ApiError('Job work record not found.',404);
    return $no;
}
function job_work_key(array $in): string {
    $key = $in['request_key'] ?? '';
    if (!is_string($key) || !preg_match('/^[a-f0-9-]{36}$/iD',$key)) throw new ApiError('Missing request key. Reload the form.',422);
    return $key;
}
function job_work_quantity($value): float {
    if (!qty_ok($value) || round((float)$value,3) != (float)$value) throw new ApiError('Enter a positive quantity with up to three decimals.',422);
    return round((float)$value,3);
}
function job_work_date($date): string {
    if (!is_string($date) || !valid_date($date) || $date > date('Y-m-d')) throw new ApiError('Choose a valid date no later than today.',422);
    return $date;
}
function job_work_header(array $in, ?int $existingId = null): array {
    $date = job_work_date($in['issue_date'] ?? '');
    $to = trim((string)($in['issued_to'] ?? ''));
    if ($to === '' || mb_strlen($to)>255) throw new ApiError('Enter Issued To (up to 255 characters).',422);
    $by = (int)($in['issued_by'] ?? 0);
    if (!db_value('SELECT id FROM users WHERE id=? AND is_active=1',[$by]) && (!$existingId || !db_value('SELECT id FROM job_work_docs WHERE id=? AND issued_by=?',[$existingId,$by]))) throw new ApiError('Choose an active Issued By user.',422);
    return [$date,$to,$by];
}
function job_work_lock_variants(array $ids): void {
    $ids = array_unique(array_map('intval',$ids)); sort($ids,SORT_NUMERIC);
    foreach ($ids as $id) if (!db_one('SELECT id FROM material_variants WHERE id=? FOR UPDATE',[$id])) throw new ApiError('Material no longer exists.',422);
}
function job_work_lines(int $id): array {
    return db_all("SELECT l.*,m.name material_name,m.material_code,m.color,m.size,m.unit,m.photo_path,c.name category_name,
        COALESCE((SELECT SUM(r.quantity) FROM job_work_return_lines r WHERE r.line_id=l.id),0) returned_qty
        FROM job_work_lines l JOIN material_variants v ON v.id=l.variant_id JOIN materials m ON m.id=v.material_id
        JOIN material_categories c ON c.id=m.category_id WHERE l.doc_id=? ORDER BY l.id",[$id]);
}
function job_work_cast_line(array $line): array {
    foreach (['quantity','returned_qty'] as $key) $line[$key] = (float)$line[$key];
    $line['pending_qty'] = round($line['quantity']-$line['returned_qty'],3);
    $line['status'] = $line['pending_qty']<=0 ? 'Returned' : ($line['returned_qty']>0 ? 'Partially Returned' : 'Pending');
    return $line;
}
function job_work_detail(int $id): array {
    $doc = db_one('SELECT h.*,u.name issued_by_name FROM job_work_docs h JOIN users u ON u.id=h.issued_by WHERE h.id=?',[$id]);
    if (!$doc) throw new ApiError('Job work record not found.',404);
    unset($doc['payload_hash'],$doc['request_key']);
    $doc['lines'] = array_map('job_work_cast_line',job_work_lines($id));
    $doc['returns'] = db_all('SELECT h.id,h.return_date,COALESCE(l.return_remarks,h.return_remarks) AS return_remarks,u.name returned_by_name,l.line_id,l.quantity,m.name material_name,m.material_code,m.color,m.size,m.unit FROM job_work_returns h JOIN users u ON u.id=h.returned_by JOIN job_work_return_lines l ON l.return_id=h.id JOIN job_work_lines x ON x.id=l.line_id JOIN material_variants v ON v.id=x.variant_id JOIN materials m ON m.id=v.material_id WHERE h.doc_id=? ORDER BY h.return_date DESC,h.id DESC,l.id',[$id]);
    return $doc;
}
function job_work_list(): array {
    $where=[]; $params=[];
    $pending = ($_GET['view'] ?? '') === 'pending';
    $recipientSort = $pending ? 'LOWER(TRIM(h.issued_to)), ' : '';
    if ($pending) $where[]='l.quantity>COALESCE(r.returned_qty,0)';
    crm_where_search($where,$params,['h.issued_to','h.job_work_no','m.name','m.color','m.material_code','c.name','u.name']);
    foreach (['from'=>'>=','to'=>'<='] as $key=>$op) if (!empty($_GET[$key])) { $where[]="h.issue_date $op :$key"; $params[$key]=job_work_date($_GET[$key]); }
    $r=crm_page("SELECT l.id,l.doc_id,l.variant_id,h.job_work_no,h.issue_date,h.issued_to,u.name issued_by_name,m.name material_name,m.material_code,m.color,m.size,m.unit,m.photo_path,c.name category_name,l.quantity,COALESCE(r.returned_qty,0) returned_qty
        FROM job_work_lines l JOIN job_work_docs h ON h.id=l.doc_id JOIN users u ON u.id=h.issued_by
        JOIN material_variants v ON v.id=l.variant_id JOIN materials m ON m.id=v.material_id JOIN material_categories c ON c.id=m.category_id
        LEFT JOIN (SELECT line_id,SUM(quantity) returned_qty FROM job_work_return_lines GROUP BY line_id) r ON r.line_id=l.id" . ($where?' WHERE '.implode(' AND ',$where):'') . ' ORDER BY ' . $recipientSort . 'h.issue_date DESC,h.id DESC,l.id',$params);
    $r['data']=array_map('job_work_cast_line',$r['data']);
    return $r;
}
function job_work_create(array $in): array {
    require_roles(['Admin','Store']);
    $key=job_work_key($in); [$date,$to,$by]=job_work_header($in);
    $rows=$in['lines']??[]; if(!is_array($rows)||!$rows||count($rows)>500) throw new ApiError('Add between 1 and 500 materials.',422);
    $totals=[];
    foreach($rows as $row){$vid=(int)($row['variant_id']??0);if(!$vid)throw new ApiError('Choose each material.',422);if(isset($totals[$vid]))throw new ApiError('Each material may appear only once.',422);$totals[$vid]=job_work_quantity($row['quantity']??'');}
    ksort($totals,SORT_NUMERIC);$hash=hash('sha256',json_encode([$date,$to,$by,$totals]));
    stock_transaction_begin();
    try {
        // Lock the series before allocating a number; retries reuse the saved document.
        db_one('SELECT job_work_next FROM document_settings WHERE id=1 FOR UPDATE');
        $doc=db_one('SELECT id,payload_hash FROM job_work_docs WHERE request_key=? FOR UPDATE',[$key]);
        if($doc){
            if($doc['payload_hash']!==$hash)throw new ApiError('This request key was already used for a different entry.',409);
            $id=(int)$doc['id'];
        } else {
            $number=next_doc_no('job_work_docs','JW','job_work_no');
            db()->prepare('INSERT INTO job_work_docs(job_work_no,request_key,payload_hash,issue_date,issued_to,issued_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')->execute([$number,$key,$hash,$date,$to,$by,now(),now()]);
            $id=(int)db()->lastInsertId();
            job_work_lock_variants(array_keys($totals));$stock=stock_balances(array_keys($totals));$booked=booking_figures(array_keys($totals))['all'];$moves=[];
            foreach($totals as $vid=>$qty){if(!db_value('SELECT m.id FROM materials m JOIN material_variants v ON v.material_id=m.id WHERE v.id=? AND m.is_active=1',[$vid]))throw new ApiError('Choose active materials.',422);if($qty>round(($stock[$vid]??0)-($booked[$vid]??0),3))throw new ApiError('Quantity Out exceeds available stock. Stock reserved for orders cannot be issued.',409);db()->prepare('INSERT INTO job_work_lines(doc_id,variant_id,quantity) VALUES(?,?,?)')->execute([$id,$vid,$qty]);$moves[]=[$vid,-$qty];}
            stock_post('job_work_out',$id,job_work_no($id),$date,$moves);
        }
        db()->commit(); return ['data'=>job_work_detail($id),'message'=>'Job work saved.'];
    } catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
}
function job_work_receive(int $id,array $in): array {
    require_roles(['Admin','Store']);$key=job_work_key($in);$date=job_work_date($in['return_date']??'');$rows=$in['lines']??[];
    if(!is_array($rows)||!$rows||count($rows)>500)throw new ApiError('Enter at least one quantity to return.',422);
    $qty=[];foreach($rows as $row){$line=(int)($row['line_id']??0);if(!$line||isset($qty[$line]))throw new ApiError('Choose each issued material only once.',422);$qty[$line]=job_work_quantity($row['quantity']??'');}ksort($qty,SORT_NUMERIC);
    $remarks = crm_text($in['return_remarks'] ?? '', 2000);
    $payload = [$id,$date,$qty];
    if ($remarks !== null) $payload[] = $remarks;
    $lineRemarks = [];
    foreach ($rows as $row) {
        $note = crm_text($row['return_remarks'] ?? '', 2000);
        if ($note !== null) $lineRemarks[(int)$row['line_id']] = $note;
    }
    if ($lineRemarks) {
        ksort($lineRemarks,SORT_NUMERIC);
        $payload['line_remarks'] = $lineRemarks;
    }
    $hash = hash('sha256',json_encode($payload));
    stock_transaction_begin();
    try {
        $doc=db_one('SELECT * FROM job_work_docs WHERE id=? FOR UPDATE',[$id]);if(!$doc)throw new ApiError('Job work record not found.',404);
        $existing=db_one('SELECT * FROM job_work_returns WHERE request_key=?',[$key]);
        if($existing){if($existing['payload_hash']!==$hash)throw new ApiError('This return request key was already used.',409);db()->commit();return ['message'=>'Return already received.'];}
        if($date<$doc['issue_date'])throw new ApiError('Return date cannot be before the issue date.',422);
        $lines=array_column(job_work_lines($id),null,'id');$moves=[];
        foreach($qty as $line=>$q){if(!isset($lines[$line]))throw new ApiError('Choose a material from this job work record.',422);$l=$lines[$line];if($q>round((float)$l['quantity']-(float)$l['returned_qty'],3))throw new ApiError('Returned quantity exceeds the pending quantity.',409);$moves[]=[(int)$l['variant_id'],$q];}
        job_work_lock_variants(array_column($moves,0));
        db()->prepare('INSERT INTO job_work_returns(doc_id,request_key,payload_hash,return_date,returned_by,return_remarks,created_at) VALUES(?,?,?,?,?,?,?)')->execute([$id,$key,$hash,$date,current_user()['id'],$remarks,now()]);$rid=(int)db()->lastInsertId();
        foreach($qty as $line=>$q)db()->prepare('INSERT INTO job_work_return_lines(return_id,line_id,quantity,return_remarks) VALUES(?,?,?,?)')->execute([$rid,$line,$q,$lineRemarks[$line] ?? null]);
        db()->prepare('UPDATE job_work_docs SET updated_at=? WHERE id=?')->execute([now(),$id]);
        stock_post('job_work_return',$rid,job_work_no($id).' / R'.$rid,$date,$moves);
        db()->commit(); return ['message'=>'Return received and stock updated.'];
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
}
function job_work_update(int $id,array $in): array {
    require_admin();[$date,$to,$by]=job_work_header($in,$id);$rows=$in['lines']??[];
    if(!is_array($rows))throw new ApiError('Enter issued quantities.',422);
    $qty=[];foreach($rows as $row){$line=(int)($row['line_id']??0);if(!$line||isset($qty[$line]))throw new ApiError('Each issued material must appear once.',422);$qty[$line]=job_work_quantity($row['quantity']??'');}
    stock_transaction_begin();
    try {
        if(!db_one('SELECT id FROM job_work_docs WHERE id=? FOR UPDATE',[$id]))throw new ApiError('Job work record not found.',404);
        $earliest=db_value('SELECT MIN(return_date) FROM job_work_returns WHERE doc_id=?',[$id]);if($earliest&&$date>$earliest)throw new ApiError('Issue date cannot be after an existing return.',422);
        $lines=job_work_lines($id);if(count($qty)!==count($lines))throw new ApiError('Keep every original material in the correction.',422);
        $ids=array_column($lines,'variant_id');job_work_lock_variants($ids);$stock=stock_balances($ids,[['job_work_out',$id]]);$booked=booking_figures($ids)['all'];$moves=[];
        foreach($lines as $l){$q=$qty[$l['id']]??null;$vid=(int)$l['variant_id'];if($q===null||$q<(float)$l['returned_qty'])throw new ApiError('Quantity Out cannot be lower than quantities already returned.',409);if($q>round(($stock[$vid]??0)-($booked[$vid]??0),3))throw new ApiError('Correction would consume stock reserved for orders or make stock negative.',409);$moves[]=[$vid,-$q];db()->prepare('UPDATE job_work_lines SET quantity=? WHERE id=?')->execute([$q,$l['id']]);}
        db()->prepare('UPDATE job_work_docs SET issue_date=?,issued_to=?,issued_by=?,updated_at=? WHERE id=?')->execute([$date,$to,$by,now(),$id]);stock_post('job_work_out',$id,job_work_no($id),$date,$moves);db()->commit();return ['message'=>'Job work corrected and stock updated.'];
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
}
function job_work_delete(int $id): array {
    require_admin();stock_transaction_begin();
    try {
        if(!db_one('SELECT id FROM job_work_docs WHERE id=? FOR UPDATE',[$id]))throw new ApiError('Job work record not found.',404);
        $ids=array_column(job_work_lines($id),'variant_id');job_work_lock_variants($ids);$returns=db_all('SELECT id FROM job_work_returns WHERE doc_id=?',[$id]);$except=[['job_work_out',$id]];foreach($returns as $r)$except[]=['job_work_return',$r['id']];
        $stock=stock_balances($ids,$except);$booked=booking_figures($ids)['all'];foreach($ids as $vid)if(($stock[$vid]??0)<($booked[$vid]??0))throw new ApiError('Cannot reverse this record: returned stock has been used or reserved.',409);
        foreach($returns as $r){stock_clear('job_work_return',(int)$r['id']);db()->prepare('DELETE FROM job_work_return_lines WHERE return_id=?')->execute([$r['id']]);}
        db()->prepare('DELETE FROM job_work_returns WHERE doc_id=?')->execute([$id]);stock_clear('job_work_out',$id);db()->prepare('DELETE FROM job_work_lines WHERE doc_id=?')->execute([$id]);db()->prepare('DELETE FROM job_work_docs WHERE id=?')->execute([$id]);db()->commit();return ['message'=>'Job work deleted and its stock movements reversed.'];
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
}
function job_work_route(string $method,array $parts): void {
    require_roles(['Admin','Store']);
    if(!$parts){if($method==='GET'){json_out(job_work_list());return;}if($method==='POST'){json_out(job_work_create(request_body()),201);return;}}
    $id=isset($parts[0])&&ctype_digit($parts[0])?(int)$parts[0]:0;
    if($id&&count($parts)===1){if($method==='GET'){json_out(['data'=>job_work_detail($id)]);return;}if($method==='PUT'){json_out(job_work_update($id,request_body()));return;}if($method==='DELETE'){json_out(job_work_delete($id));return;}}
    if($id&&$parts===[$parts[0],'returns']&&$method==='POST'){json_out(job_work_receive($id,request_body()),201);return;}
    throw new ApiError('Not found.',404);
}
