<?php
// Task records and their activity history.
function migrate_tasks(): void
{
    $version = 'tasks_v1';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) return;
    $lock = 'tasks_' . substr(hash('sha256', (string)db_value('SELECT DATABASE()')), 0, 20);
    if (!db_value('SELECT GET_LOCK(?,30)', [$lock])) throw new ApiError('Task setup in progress.', 503);
    try {
        if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?', [$version])) return;
        db()->exec("CREATE TABLE IF NOT EXISTS task_records (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            request_key VARCHAR(80) NOT NULL UNIQUE,
            task VARCHAR(500) NOT NULL, task_date DATE NOT NULL,
            assigned_by INT UNSIGNED NOT NULL, assigned_to INT UNSIGNED NOT NULL,
            due_date DATE NULL, due_time TIME NULL, notes TEXT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'Pending',
            completed_by INT UNSIGNED NULL, completed_at DATETIME NULL,
            revision INT UNSIGNED NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
            KEY task_status_due(status,due_date), KEY task_assignee(assigned_to)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        db()->exec("CREATE TABLE IF NOT EXISTS task_actions (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            task_id INT UNSIGNED NOT NULL, task_name VARCHAR(500) NOT NULL,
            action VARCHAR(30) NOT NULL, actor_id INT UNSIGNED NOT NULL,
            actor_name VARCHAR(150) NOT NULL, details TEXT NULL,
            created_at DATETIME NOT NULL, KEY task_actions_task(task_id,id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        db()->prepare('INSERT INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    } finally { db_value('SELECT RELEASE_LOCK(?)', [$lock]); }
}

function task_permission(string $key): void
{
    $user = current_user();
    if ($user['role'] === 'Admin') return;
    if (in_array($user['role'], ['Store','Sales'], true)
        && ($user['allowed_views'] === null || in_array($key, $user['allowed_views'], true))) return;
    throw new ApiError('You do not have access to this task view.',403);
}

function task_select(): string
{
    return "SELECT t.*, a.name AS assigned_by_name, b.name AS assigned_to_name, c.name AS completed_by_name,
            last_action.created_at AS last_update_at,
            CASE WHEN last_action.action='Completed' THEN 'Completed'
                 ELSE JSON_UNQUOTE(JSON_EXTRACT(last_action.details, '$.status.to')) END AS last_update_status,
            NULLIF(JSON_UNQUOTE(JSON_EXTRACT(last_action.details, '$.remarks')), 'null') AS last_update_remarks
        FROM task_records t LEFT JOIN users a ON a.id=t.assigned_by
        LEFT JOIN users b ON b.id=t.assigned_to LEFT JOIN users c ON c.id=t.completed_by
        LEFT JOIN task_actions last_action ON last_action.id=(
            SELECT MAX(la.id) FROM task_actions la WHERE la.task_id=t.id AND la.action IN ('Progress Update','Completed')
        )";
}

function task_scope(string $alias = 't'): array
{
    $user = current_user();
    if ($user['role'] === 'Admin') return ['1=1', []];
    return ["($alias.assigned_by=? OR $alias.assigned_to=?)", [(int)$user['id'], (int)$user['id']]];
}

function task_authorize(array $task): void
{
    $user = current_user();
    if ($user['role'] !== 'Admin' && (int)$task['assigned_by'] !== (int)$user['id'] && (int)$task['assigned_to'] !== (int)$user['id'])
        throw new ApiError('You do not have access to this task.', 403);
}

function task_find(int $id): array
{
    $row = db_one(task_select().' WHERE t.id=?', [$id]);
    if (!$row) throw new ApiError('Task not found.',404);
    task_authorize($row);
    return $row;
}

function task_record_action(array $task, string $action, ?string $details): void
{
    $actor = current_user();
    db()->prepare('INSERT INTO task_actions(task_id,task_name,action,actor_id,actor_name,details,created_at) VALUES(?,?,?,?,?,?,?)')
        ->execute([$task['id'],$task['task'],$action,$actor['id'],$actor['name'],$details,now()]);
}

function task_save(?int $id, array $input): array
{
    $errors = [];
    $task = trim((string)($input['task'] ?? ''));
    $date = trim((string)($input['task_date'] ?? ''));
    $due = trim((string)($input['due_date'] ?? ''));
    $time = trim((string)($input['due_time'] ?? ''));
    $notes = trim((string)($input['notes'] ?? ''));
    $assignee = (int)($input['assigned_to'] ?? 0);
    if ($task === '' || mb_strlen($task) > 500) $errors['task'] = 'Enter a task of up to 500 characters.';
    if (!valid_date($date)) $errors['task_date'] = 'Enter a valid date.';
    if (!valid_date($due)) $errors['due_date'] = 'Enter a valid due date.';
    if ($time !== '' && !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)) $errors['due_time'] = 'Enter a valid time.';
    if (mb_strlen($notes) > 5000) $errors['notes'] = 'Keep notes under 5000 characters.';
    $user = $assignee ? db_one('SELECT id,is_active FROM users WHERE id=?', [$assignee]) : null;
    if (!$user) $errors['assigned_to'] = 'Select a user.';
    if ($errors) throw new ApiError('Please fix the highlighted fields.',422,$errors);
    $pdo = db(); $pdo->beginTransaction();
    try {
        $old = $id ? db_one('SELECT * FROM task_records WHERE id=? FOR UPDATE', [$id]) : null;
        if ($id && !$old) throw new ApiError('Task not found.',404);
        if ($old) task_authorize($old);
        if (!$user['is_active'] && (!$old || (int)$old['assigned_to'] !== $assignee))
            throw new ApiError('Please fix the highlighted fields.',422,['assigned_to'=>'Select an active user.']);
        if ($old && (int)($input['revision'] ?? 0) !== (int)$old['revision'])
            throw new ApiError('This task has changed. Reload it and try again.',409);
        if ($old) {
            $values = ['task'=>$task,'task_date'=>$date,'assigned_to'=>$assignee,'due_date'=>$due ?: null,'due_time'=>$time ? $time.':00' : null,'notes'=>$notes ?: null];
            $changes = [];
            foreach ($values as $key=>$value) if ((string)$old[$key] !== (string)$value) $changes[$key] = ['from'=>$old[$key], 'to'=>$value];
            if ($changes) {
                $pdo->prepare('UPDATE task_records SET task=?,task_date=?,assigned_to=?,due_date=?,due_time=?,notes=?,revision=revision+1,updated_at=? WHERE id=?')
                    ->execute([$task,$date,$assignee,$due ?: null,$time ? $time.':00' : null,$notes ?: null,now(),$id]);
                task_record_action(['id'=>$id,'task'=>$task], 'Updated', json_encode($changes,JSON_UNESCAPED_UNICODE));
            }
        } else {
            $key = (string)($input['request_key'] ?? '');
            if (!preg_match('/^[A-Za-z0-9-]{10,80}$/D',$key)) throw new ApiError('Reopen the form and try again.',422);
            $prior = db_one('SELECT id FROM task_records WHERE request_key=?',[$key]);
            if ($prior) { $pdo->commit(); return ['data'=>task_find((int)$prior['id']), 'message'=>'Task already saved.']; }
            $pdo->prepare('INSERT INTO task_records(request_key,task,task_date,assigned_by,assigned_to,due_date,due_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
                ->execute([$key,$task,$date,current_user()['id'],$assignee,$due ?: null,$time ? $time.':00' : null,$notes ?: null,now(),now()]);
            $id=(int)$pdo->lastInsertId();
            task_record_action(['id'=>$id,'task'=>$task], 'Created', null);
        }
        $pdo->commit();
        return ['data'=>task_find($id),'message'=>'Task saved.'];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if (!$id && $e instanceof PDOException && $e->getCode() === '23000' && !empty($key)) {
            $prior = db_one('SELECT id FROM task_records WHERE request_key=?',[$key]);
            if ($prior) return ['data'=>task_find((int)$prior['id']), 'message'=>'Task already saved.'];
        }
        throw $e;
    }
}

function tasks_route(string $method, array $parts): void
{
    $id = isset($parts[0]) && ctype_digit($parts[0]) ? (int)$parts[0] : null;
    if ($method === 'GET' && $parts === ['log']) {
        task_permission('task-action-log');
        [$scope,$params]=task_scope();
        json_out(['data'=>db_all("SELECT l.* FROM task_actions l JOIN task_records t ON t.id=l.task_id WHERE $scope ORDER BY l.id DESC",$params)]); return;
    }
    if ($method === 'GET' && $id && count($parts) === 2 && $parts[1] === 'history') {
        task_update_permission();
        task_find($id);
        json_out(['data'=>db_all('SELECT id,task_id,action,actor_name,details,created_at FROM task_actions WHERE task_id=? ORDER BY id DESC',[$id])]); return;
    }
    if ($method === 'POST' && $id && count($parts) === 2 && $parts[1] === 'update') {
        task_update_permission();
        $input=request_body();
        $status=trim((string)($input['status'] ?? ''));
        $remarks=trim((string)($input['remarks'] ?? ''));
        $key=(string)($input['request_key'] ?? '');
        $errors=[];
        if (!in_array($status,['In Progress','Completed'],true)) $errors['status']='Select a status.';
        if (mb_strlen($remarks)>5000) $errors['remarks']='Keep remarks under 5000 characters.';
        if (!preg_match('/^[A-Za-z0-9-]{10,80}$/D',$key)) $errors['request_key']='Reopen the update form and try again.';
        if ($errors) throw new ApiError('Please fix the highlighted fields.',422,$errors);
        $pdo=db(); $pdo->beginTransaction();
        try {
            $task=db_one('SELECT * FROM task_records WHERE id=? FOR UPDATE',[$id]);
            if (!$task) throw new ApiError('Task not found.',404);
            task_authorize($task);
            $prior=db_one('SELECT task_id FROM task_actions WHERE request_key=?',[$key]);
            if ($prior) {
                if ((int)$prior['task_id'] !== $id) throw new ApiError('This update key was already used.',409);
                $pdo->commit(); json_out(['data'=>task_find($id),'message'=>'Task update already saved.']); return;
            }
            if ((int)($input['revision'] ?? 0) !== (int)$task['revision'])
                throw new ApiError('This task has changed. Reload it and try again.',409);
            $done=$status === 'Completed';
            $pdo->prepare('UPDATE task_records SET status=?,completed_by=?,completed_at=?,updated_at=?,revision=revision+1 WHERE id=?')
                ->execute([$status,$done ? current_user()['id'] : null,$done ? now() : null,now(),$id]);
            $pdo->prepare('INSERT INTO task_actions(task_id,task_name,action,actor_id,actor_name,details,created_at,request_key) VALUES(?,?,?,?,?,?,?,?)')
                ->execute([$id,$task['task'],'Progress Update',current_user()['id'],current_user()['name'],
                    json_encode(['status'=>['from'=>$task['status'],'to'=>$status], 'remarks'=>$remarks ?: null],JSON_UNESCAPED_UNICODE),now(),$key]);
            $pdo->commit();
            json_out(['data'=>task_find($id),'message'=>'Task updated.']); return;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            if ($e instanceof PDOException && $e->getCode() === '23000') {
                $prior=db_one('SELECT task_id FROM task_actions WHERE request_key=?',[$key]);
                if ($prior && (int)$prior['task_id'] === $id) { json_out(['data'=>task_find($id),'message'=>'Task update already saved.']); return; }
            }
            throw $e;
        }
    }
    if ($method === 'GET' && !$parts) {
        $pending = ($_GET['status'] ?? '') === 'Pending';
        task_permission($pending ? 'task-pending' : 'task-master');
        [$scope,$params]=task_scope();
        $rows = db_all(task_select()." WHERE $scope".($pending ? " AND t.status IN ('Pending','In Progress')" : '').' ORDER BY t.due_date IS NULL,t.due_date,t.due_time,t.id DESC',$params);
        json_out(['data'=>$rows,'total'=>count($rows)]); return;
    }
    if ($method === 'POST' && !$parts) {
        task_permission('task-add'); json_out(task_save(null,request_body()),201); return;
    }
    if ($method === 'PUT' && $id && count($parts) === 1) {
        task_permission('task-master'); json_out(task_save($id,request_body())); return;
    }
    if ($id && (($method === 'POST' && count($parts) === 2 && ($parts[1] ?? '') === 'complete') || ($method === 'DELETE' && count($parts) === 1))) {
        if ($method === 'DELETE') require_admin(); else task_permission('task-pending');
        $pdo=db(); $pdo->beginTransaction();
        try {
            $task=db_one('SELECT * FROM task_records WHERE id=? FOR UPDATE',[$id]);
            if (!$task) throw new ApiError('Task not found.',404);
            if ($method !== 'DELETE') task_authorize($task);
            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM task_actions WHERE task_id=?')->execute([$id]);
                $pdo->prepare('DELETE FROM task_records WHERE id=?')->execute([$id]);
            } elseif ($task['status'] !== 'Completed') {
                $pdo->prepare("UPDATE task_records SET status='Completed',completed_by=?,completed_at=?,updated_at=?,revision=revision+1 WHERE id=?")
                    ->execute([current_user()['id'],now(),now(),$id]);
                task_record_action($task,'Completed',null);
            }
            $pdo->commit();
        } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
        json_out(['message'=>$method === 'DELETE' ? 'Task deleted.' : 'Task completed.']); return;
    }
    throw new ApiError('Not found.',404);
}

function migrate_task_updates(): void
{
    $version='task_updates_v1';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version])) return;
    $lock='task_updates_'.substr(hash('sha256',(string)db_value('SELECT DATABASE()')),0,20);
    if (!db_value('SELECT GET_LOCK(?,30)',[$lock])) throw new ApiError('Task setup in progress.',503);
    try {
        if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version])) return;
        if (!db_value("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_actions' AND COLUMN_NAME='request_key'"))
            db()->exec('ALTER TABLE task_actions ADD request_key VARCHAR(80) NULL UNIQUE');
        db()->prepare('INSERT INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
    } finally { db_value('SELECT RELEASE_LOCK(?)',[$lock]); }
}

function task_update_permission(): void
{
    $user=current_user();
    if ($user['role']==='Admin') return;
    $views=$user['allowed_views'];
    if (in_array($user['role'],['Store','Sales'],true) && ($views===null || in_array('task-pending',$views,true) || in_array('task-master',$views,true))) return;
    throw new ApiError('You do not have access to this task view.',403);
}

function migrate_task_log_cleanup(): void
{
    $version='task_log_cleanup_v1';
    if (db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version])) return;
    db()->exec('DELETE l FROM task_actions l LEFT JOIN task_records t ON t.id=l.task_id WHERE t.id IS NULL');
    db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
}
