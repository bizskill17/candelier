<?php
require_once __DIR__.'/../api/handlers/masters.php';
$rejectRole=function(callable $fn,string $message):void {
 try{$fn();}catch(ApiError $e){check(in_array($e->status,[403,409,422],true),$message);return;}
 throw new RuntimeException($message);
};
$r=user_role_add(['name'=>'Designer','base_role'=>'Sales']);
check($r['data']['name']==='Designer','Admin can add a role');
$rejectRole(fn()=>user_role_add(['name'=>' designer ','base_role'=>'Store']),'Duplicate role names are rejected');
$rejectRole(fn()=>user_role_add(['name'=>'ADMIN','base_role'=>'Sales']),'Admin role cannot be recreated');
$rejectRole(fn()=>user_role_add(['name'=>'Supervisor','base_role'=>'Admin']),'Custom roles cannot inherit Admin access');
foreach(['PUT','PATCH','DELETE']as$method)$rejectRole(fn()=>masters_route($method,['user_roles','Admin']),'Admin role is protected from '.$method);
$user=master_save(entity('users'),null,['name'=>'Role fixture','username'=>'role-fixture','password'=>'Isolated-role-test','role'=>'Admin','role_title'=>'Designer','allowed_views'=>['enquiries']])['data'];
check($user['role']==='Sales'&&$user['role_title']==='Designer'&&$user['role_display']==='Designer','Custom role saves its title and validated base access');
$uid=(int)$user['id'];$adminId=$_SESSION['uid'];$_SESSION['uid']=$uid;
check(app_role()==='Sales','Custom user signs in with its base permissions');
$rejectRole(fn()=>user_role_add(['name'=>'Forbidden','base_role'=>'Store']),'Non-Admin cannot add roles');
$rejectRole(fn()=>user_role_options(),'Non-Admin cannot manage role options');
$_SESSION['uid']=$adminId;
$rejectRole(fn()=>master_save(entity('users'),null,['name'=>'Bad role','username'=>'bad-role','password'=>'Isolated-role-test','role'=>'Sales','role_title'=>'Unknown']),'Unknown role assignment is rejected');
$updated=master_save(entity('users'),$uid,['name'=>'Role fixture','username'=>'role-fixture','role'=>'Store','role_title'=>'','allowed_views'=>[]])['data'];
check($updated['role']==='Store'&&$updated['role_display']==='Store','Changing back to a built-in role clears the custom title');
migrate_user_role_titles();check(count(user_role_options()['data'])===4,'Role migration is idempotent');
echo "User role title checks passed.\n";
