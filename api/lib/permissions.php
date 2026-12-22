<?php
// Authorisation is enforced on the server, independently of menu/button visibility.
function app_role(): string { return current_user()['role'] ?? ''; }
function require_roles(array $roles): void { if(!in_array(app_role(),$roles,true))throw new ApiError('You do not have permission for this action.',403); }
function require_admin(): void { require_roles(['Admin']); }
function user_has_selected_view(string $key): bool
{
    return in_array($key, current_user()['allowed_views'] ?? [], true);
}

function require_create_view(string $key): void
{
    $user = current_user();
    $role = $user['role'] ?? '';
    $views = $user['allowed_views'] ?? null;
    if ($role === 'Admin' || ($role === 'Sales' && $views === null)) return;
    if (in_array($role, ['Sales', 'Store'], true) && in_array($key, $views ?? [], true)) return;
    throw new ApiError('You do not have permission to create this record.', 403);
}

function can_read_added_view(?string $area, array $parts): bool
{
    $first = $parts[0] ?? '';
    $view = match ($area) {
        'enquiries' => match (true) {
            $first === 'sync-history' => 'enquiry-sync-history',
            $first === '' || $first === 'filters' || ctype_digit($first) => 'enquiries',
            default => null,
        },
        'samples' => match ($first) {
            '' => 'sample-inventory',
            'history' => 'sample-issues',
            default => null,
        },
        'leads' => 'leads',
        'follow-ups' => 'follow-ups',
        'followup-logs', 'crm-followups' => 'followup-logs',
        'docs' => in_array($first, ['material-in', 'material-issue', 'damage'], true) ? $first : null,
        'opening-stock' => 'opening-stock',
        default => null,
    };
    return $view !== null && user_has_selected_view($view);
}

function order_visibility_sql(string $alias='o'): string {
    return match(app_role()) { 'Admin','Store'=>'1=1', 'Sales'=>"$alias.assigned_salesperson_id=".(int)current_user()['id'], default=>'1=0' };
}
function require_order_access(int $id): void {
    if(!db_value('SELECT COUNT(*) FROM orders o WHERE o.id=:id AND '.order_visibility_sql(),['id'=>$id]))throw new ApiError('Order not found or not assigned to you.',404);
}
function require_item_access(int $id): void {
    if(!db_value('SELECT COUNT(*) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.id=:id AND '.order_visibility_sql(),['id'=>$id]))throw new ApiError('Order item not found or not assigned to you.',404);
}
function authorize_request(string $method, ?string $area, array $parts): void {
    if ($method === 'DELETE' && app_role() !== 'Admin') {
        throw new ApiError('Only Admin can delete saved records.', 403);
    }
    require_roles(['Admin','Store','Sales']);
    if ($area === 'client-requests') { require_roles(['Admin','Sales']); return; }
    if ($area === 'tasks') return; // Each task operation checks its view permission.
    if ($area === 'job-work') {
        require_roles(['Admin','Store']);
        if ($method === 'GET' || ($method === 'POST' && (!$parts || (count($parts) === 2 && ctype_digit($parts[0]) && $parts[1] === 'returns')))) return;
        require_admin();
        return;
    }
    if ($area === 'whatsapp' || (in_array($area, ['masters', 'lookup'], true) && ($parts[0] ?? '') === 'users')) {
        require_admin();
        return;
    }
    if ($method === 'POST' && !$parts && in_array($area, ['leads', 'orders'], true)) {
        require_create_view($area === 'leads' ? 'leads-add' : 'orders-add');
        return;
    }
    if ($method === 'POST' && $area === 'leads' && count($parts) === 2 && ctype_digit($parts[0]) && $parts[1] === 'customer' && app_role() === 'Store') {
        require_create_view('orders-add');
        if (!user_has_selected_view('leads')) throw new ApiError('You do not have access to Leads.', 403);
        return;
    }
    if ($method === 'GET' && app_role() !== 'Admin' && can_read_added_view($area, $parts)) return;
    if($area==='samples'){require_roles(['Admin','Store']);if($method==='GET'||($method==='POST'&&in_array($parts,[['issue'],['out']],true)))return;if(($parts[1]??'')==='review'&&$method==='POST'){require_admin();return;}throw new ApiError('Action not allowed.',403);}
    if($area==='materials'&&($parts[1]??'')==='photo'&&$method==='PATCH'){require_roles(['Admin','Store']);return;}
    if($area==='order-items'&&($parts[1]??'')==='drawing'&&$method==='PUT'){require_roles(['Admin','Sales','Store']);return;}
    if($area==='enquiries'){require_roles(['Admin','Sales']);if(in_array($parts[0]??'',['settings','connection-script','request-sync'],true))require_admin();if($method==='GET'||($method==='POST'&&(!$parts||($parts[1]??'')==='followups'||in_array($parts[0]??'',['connection-script','request-sync'],true)))||($method==='PUT'&&($parts[0]??'')==='settings'))return;throw new ApiError('Action not allowed.',403);}
    if(app_role()==='Admin')return;
    $sales=app_role()==='Sales';$first=$parts[0]??'';$second=$parts[1]??'';
    if($method==='GET') {
        if($sales && ($area==='docs'||$area==='opening-stock'||($area==='inventory'&&$first!=='')))throw new ApiError('Sales may view stock availability, but not stock transaction records.',403);
        if(!$sales && in_array($area,['leads','crm-followups','follow-ups','followup-logs'],true))throw new ApiError('CRM is available to Sales and Admin.',403);
        if($area==='masters'&&!in_array($first,['contacts','customers','material_categories','suppliers','transporters','states','client_categories','lead_sources'],true))throw new ApiError('Only Admin can manage this master.',403);
        return;
    }
    if($area==='uploads'&&$method==='POST')return;
    if($sales) {
        if($method==='POST'&&in_array($area,['contacts','crm-followups'],true)&&(!$parts||($area==='contacts'&&$parts===['bulk'])))return;
        if($method==='POST'&&$area==='leads'&&in_array($second,['followups','customer'],true))return;
        if($method==='PUT'&&$area==='boq'&&count($parts)===1&&ctype_digit($first))return; // Final/Draft checked while locking the item.
    } else {
        if($method==='POST'&&$area==='materials'&&(!$parts||$parts===['bulk']))return;
        if($method==='POST'&&$area==='masters'&&count($parts)===1&&in_array($first,['suppliers','transporters','material_categories'],true))return;
        if($method==='POST'&&$area==='docs'&&count($parts)===1&&in_array($first,['material-in','material-issue','damage'],true))return;
        if($method==='POST'&&$area==='opening-stock'&&!$parts)return;
        if($method==='PATCH'&&$area==='production'&&$parts===['bulk'])return;
        if($method==='PATCH'&&$area==='order-items'&&$second==='production-status')return;
        if($method==='PUT'&&$area==='order-items'&&$second==='dispatch')return;
        if($method==='POST'&&$area==='dispatches'&&!$parts)return;
        if($method==='POST'&&$area==='boq'&&$second==='book')return;
    }
    throw new ApiError('Only Admin can correct, edit, delete or cancel saved records.',403);
}
