<?php
// Candelier Management System API - single entry point.
// Called as /api/index.php?r=orders/5  (works on Hostinger without extra rewrite rules)

declare(strict_types=1);

$configFile = __DIR__ . '/config.php';
if (!file_exists($configFile)) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'api/config.php is missing. Copy config.sample.php to config.php and add your database details.']);
    exit;
}
$GLOBALS['CONFIG'] = require $configFile;
date_default_timezone_set($GLOBALS['CONFIG']['timezone'] ?? 'Asia/Kolkata');

require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/stock.php';
require __DIR__ . '/lib/migrate.php';
require __DIR__ . '/lib/migrate_crm.php';
require __DIR__ . '/lib/migrate_enquiries.php';
require __DIR__ . '/lib/migrate_operations.php';
require __DIR__ . '/entities.php';
require __DIR__ . '/handlers/auth.php';
require __DIR__ . '/lib/permissions.php';
require __DIR__ . '/handlers/masters.php';
require __DIR__ . '/handlers/materials.php';
require __DIR__ . '/handlers/items.php';
require __DIR__ . '/handlers/orders.php';
require __DIR__ . '/handlers/production.php';
require __DIR__ . '/handlers/boq.php';
require __DIR__ . '/handlers/stores.php';
require __DIR__ . '/handlers/inventory.php';
require __DIR__ . '/handlers/crm.php';
require __DIR__ . '/handlers/enquiries.php';
require __DIR__ . '/handlers/samples.php';
require __DIR__ . '/handlers/job_work.php';
require __DIR__ . '/handlers/whatsapp.php';
require __DIR__ . '/handlers/tasks.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route  = trim((string) ($_GET['r'] ?? ''), '/');
$parts  = $route === '' ? [] : explode('/', $route);
$area   = array_shift($parts);

try {
    migrate_material_categories();
    migrate_production_status();
    migrate_dispatch_fields();
    migrate_client_categories();
    migrate_crm();
    migrate_material_media();
    migrate_material_color();
    migrate_material_identity();
    migrate_material_size();
    migrate_material_code_identity();
    migrate_roles_assignment();
    migrate_user_views();
    migrate_whatsapp();
    migrate_enquiries();
    migrate_operations();
    migrate_direct_material_issues();
    migrate_direct_issue_clients();
    migrate_job_work();
    migrate_enquiry_sheet();
    if ($area === 'enquiry-sync') {
        if($method!=='POST')throw new ApiError('Not found.',404);
        enquiry_sync_auth((string)($_SERVER['HTTP_X_CANDELIER_ENQUIRY_KEY']??''));
        if((int)($_SERVER['CONTENT_LENGTH']??0)>2000000)throw new ApiError('Sync request is too large.',413);
        $body=request_body();$connection=db_one('SELECT * FROM enquiry_integration WHERE id=1');
        if(($body['spreadsheet_id']??'')!==$connection['spreadsheet_id']||($body['tab_name']??'')!==$connection['tab_name'])throw new ApiError('Spreadsheet or tab does not match.',403);
        if(($body['operation']??'')==='status'){json_out(['full_sync_requested'=>(bool)$connection['full_sync_requested']]);exit;}
        if(($body['operation']??'')==='failure'){
            $key=(string)($body['request_key']??'');if(!preg_match('/^[a-zA-Z0-9-]{10,80}$/',$key))throw new ApiError('Invalid sync request key.',422);
            db()->prepare("INSERT IGNORE INTO enquiry_sync_runs(request_key,received_at,errors_json,status) VALUES(?,?,?,'Failed')")->execute([$key,now(),json_encode([['message'=>'Google script could not finish. Check Apps Script Executions, sheet headings and connection settings.']])]);json_out(['recorded'=>true]);exit;
        }
        json_out(enquiry_sync($body));exit;
    }
    if ($area === 'whatsapp-sync') {
        if($method!=='POST')throw new ApiError('Not found.',404);
        $provided=(string)($_SERVER['HTTP_X_CANDELIER_SYNC']??'');$valid=false;
        foreach([0,-1] as $delta){$expected=hash_hmac('sha256','whatsapp-status-sync:'.((int)floor(time()/3600)+$delta),hash_file('sha256',$configFile));if(hash_equals($expected,$provided))$valid=true;}
        if(!$valid)throw new ApiError('Unauthorised scheduler.',401);
        $syncBody=request_body();json_out(wa_sync_batch(!empty($syncBody['force']),max(0,(int)($syncBody['after']??0))));exit;
    }
    if ($area === 'app-manifest' && !$parts && $method === 'GET') {
        $path = static function($value) {
            $value = (string)$value;
            return preg_match('#^/(?!/)[a-zA-Z0-9_./%-]*$#D', $value) ? $value : '/';
        };
        $start = rtrim($path($_GET['start'] ?? '/'), '/') . '/';
        $icon192 = $path($_GET['icon192'] ?? '');
        $icon512 = $path($_GET['icon512'] ?? '');
        $settings = db_one('SELECT org_name FROM document_settings WHERE id=1');
        $name = trim((string)($settings['org_name'] ?? '')) ?: 'Candelier';
        header('Content-Type: application/manifest+json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode(['id'=>$start,'name'=>$name,'short_name'=>$name,
            'start_url'=>$start,'scope'=>$start,'display'=>'standalone',
            'background_color'=>'#f2ece7','theme_color'=>'#2850d9',
            'icons'=>[['src'=>$icon192,'sizes'=>'192x192','type'=>'image/png'],
                      ['src'=>$icon512,'sizes'=>'512x512','type'=>'image/png']]], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($area === 'auth') { auth_route($method, $parts); exit; }
    if ($area === 'health') { db_value('SELECT 1'); json_out(['ok' => true, 'time' => now()]); exit; }

    if ($area === 'branding' && !$parts && $method === 'GET') {
        $settings = db_one('SELECT * FROM document_settings WHERE id=1');
        json_out(['org_name' => $settings['org_name'] ?? '', 'logo_path' => $settings['logo_path'] ?? null]);
        exit;
    }
    $me = require_login();
    if ($area === 'tasks') { migrate_tasks(); migrate_task_updates(); migrate_task_log_cleanup(); }
    authorize_request($method, $area, $parts);
    // Client request setup must never run during sign-in or unrelated API calls.
    $clientRequestAction = $area === 'enquiries' && $method === 'POST' && ($parts[1] ?? '') === 'followups'
        && in_array(request_body()['decision'] ?? '', ['Send Design','Send Quotation'], true);
    $clientDocumentUpload = $area === 'uploads' && ($_GET['kind'] ?? '') === 'client-document';
    $leadRequestAction = $area === 'crm-followups' && $method === 'POST'
        && in_array(request_body()['followup_status'] ?? '', ['Send Design','Send Quotation'], true);
    if ($area === 'client-requests' || $clientRequestAction || $clientDocumentUpload || $leadRequestAction) {
        require_once __DIR__ . '/handlers/client_requests.php';
        if (!$clientDocumentUpload) migrate_client_requests();
        if ($area === 'client-requests' || $leadRequestAction) migrate_client_request_leads();
    }

    switch ($area) {
        case 'tasks': tasks_route($method, $parts); break;
        case 'settings': document_settings_route($method); break;
        case 'masters':         masters_route($method, $parts); break;
        case 'lookup':          lookup_route($method, $parts); break;
        case 'materials':       materials_route($method, $parts); break;
        case 'variants':        variants_route($method, $parts); break;
        case 'item-fields':     item_fields_route($method); break;
        case 'uploads':         if ($method !== 'POST') throw new ApiError('Not found.', 404); json_out(match($_GET['kind'] ?? '') {'drawing'=>upload_drawing(),'client-document'=>upload_client_document(),default=>upload_image()}, 201); break;
        case 'production':      production_route($method, $parts); break;
        case 'orders':          orders_route($method, $parts); break;
        case 'order-items':     order_items_route($method, $parts); break;
        case 'boq':             boq_route($method, $parts); break;
        case 'docs':            docs_route($method, $parts); break;
        case 'opening-stock':   opening_route($method); break;
        case 'inventory':       inventory_route($method, $parts); break;
        case 'users-list':
            // Names of users for "Order By" (every signed-in user may read)
            $rows = db_all('SELECT id, name, role, is_active FROM users ORDER BY name');
            foreach ($rows as &$r) { $r['id'] = (int) $r['id']; $r['is_active'] = (bool) $r['is_active']; }
            json_out(['data' => $rows]);
            break;
        case 'whatsapp': whatsapp_route($method, $parts); break;
        case 'samples': samples_route($method,$parts); break;
        case 'job-work': job_work_route($method,$parts); break;
        case 'client-requests': client_requests_route($method,$parts); break;
        case 'enquiries': enquiries_route($method, $parts); break;
        case 'contacts': contacts_route($method, $parts); break;
        case 'crm-followups': crm_followups_route($method, $parts); break;
        case 'leads':           leads_route($method, $parts); break;
        case 'followup-logs':   if ($method !== 'GET') throw new ApiError('Not found.', 404); json_out(followup_logs()); break;
        case 'follow-ups':      if ($method !== 'GET') throw new ApiError('Not found.', 404); json_out(followups_due()); break;
        case 'dispatches':      dispatch_route($method, $parts); break;
        case 'low-stock':       if ($method !== 'GET') throw new ApiError('Not found.', 404); json_out(low_stock()); break;
        case 'dashboard':       if ($method !== 'GET') throw new ApiError('Not found.', 404); json_out(dashboard()); break;
        default: throw new ApiError('Not found.', 404);
    }
} catch (ApiError $e) {
    $out = ['error' => $e->getMessage()];
    if ($e->fields) $out['fields'] = $e->fields;
    json_out($out, $e->status);
} catch (Throwable $e) {
    error_log('[candelier-api] ' . $e);
    $msg = !empty($GLOBALS['CONFIG']['debug']) ? $e->getMessage() : 'Unable to complete this request.';
    json_out(['error' => $msg], 500);
}
