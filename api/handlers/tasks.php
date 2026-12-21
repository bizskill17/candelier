<?php
// Task records and their immutable activity history.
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
    return 'SELECT t.*, a.name AS assigned_by_name, b.name AS assigned_to_name, c.name AS completed_by_name
        FROM task_records t LEFT JOIN users a ON a.id=t.assigned_by
        LEFT JOIN users b ON b.id=t.assigned_to LEFT JOIN users c ON c.id=t.completed_by';
}

function task_find(int $id): array
{
    $row = db_one(task_select().' WHERE t.id=?', [$id]);
    if (!$row) throw new ApiError('Task not found.',404);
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
    if ($due !== '' && !valid_date($due)) $errors['due_date'] = 'Enter a valid due date.';
    if ($time !== '' && !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)) $errors['due_time'] = 'Enter a valid time.';
    if (mb_strlen($notes) > 5000) $errors['notes'] = 'Keep notes under 5000 characters.';
    $user = $assignee ? db_one('SELECT id,is_active FROM users WHERE id=?', [$assignee]) : null;
    if (!$user) $errors['assigned_to'] = 'Select a user.';
    if ($errors) throw new ApiError('Please fix the highlighted fields.',422,$errors);
    $pdo = db(); $pdo->beginTransaction();
    try {
        $old = $id ? db_one('SELECT * FROM task_records WHERE id=? FOR UPDATE', [$id]) : null;
        if ($id && !$old) throw new ApiError('Task not found.',404);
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
        json_out(['data'=>db_all('SELECT * FROM task_actions ORDER BY id DESC')]); return;
    }
    if ($method === 'GET' && !$parts) {
        $pending = ($_GET['status'] ?? '') === 'Pending';
        task_permission($pending ? 'task-pending' : 'task-master');
        $rows = db_all(task_select().($pending ? " WHERE t.status='Pending'" : '').' ORDER BY t.due_date IS NULL,t.due_date,t.due_time,t.id DESC');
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
            if ($method === 'DELETE') {
                task_record_action($task,'Deleted',json_encode($task,JSON_UNESCAPED_UNICODE));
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
