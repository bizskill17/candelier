<?php
// Standalone integration suite, deliberately isolated from the production database.
declare(strict_types=1);
$dsn=getenv('TEST_DB_DSN');
if (!$dsn || !preg_match('/dbname=(candelier_test_job_work)(?:;|$)/',$dsn)) throw new RuntimeException('Use an empty candelier_test_job_work database.');
$server=new PDO(preg_replace('/;?dbname=candelier_test_job_work/','',$dsn),'root','');
$server->exec('CREATE DATABASE IF NOT EXISTS candelier_test_job_work CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
$GLOBALS['CONFIG']=['db'=>['dsn'=>$dsn,'user'=>'root','password'=>'']];
date_default_timezone_set('Asia/Kolkata');
$root=dirname(__DIR__);
foreach(['lib/http','lib/db','lib/stock','lib/migrate','lib/migrate_crm','lib/migrate_enquiries','lib/migrate_operations','lib/permissions','entities','handlers/auth','handlers/crm','handlers/enquiries','handlers/samples','handlers/masters','handlers/materials','handlers/items','handlers/orders','handlers/production','handlers/boq','handlers/stores','handlers/inventory','handlers/job_work'] as $file) require "$root/api/$file.php";
session_begin();
function check(bool $ok,string $message): void {if(!$ok)throw new RuntimeException($message);echo "PASS: $message\n";}
function reject(callable $action,string $message): void {try{$action();}catch(ApiError $e){check(!db()->inTransaction(),"$message (transaction closed)");return;}throw new RuntimeException("Expected rejection: $message");}
$pdo=db();
if(db_value('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()'))throw new RuntimeException('Test database must be empty.');
$pdo->exec(file_get_contents("$root/database/schema.sql"));
$ids=[];
foreach(['Admin','Store','Sales'] as $role){$pdo->prepare('INSERT INTO users(code,name,username,password_hash,role) VALUES(?,?,?,?,?)')->execute(['JW-'.$role,$role.' User','jw-'.strtolower($role),'isolated-test-only',$role]);$ids[$role]=(int)$pdo->lastInsertId();}
$crmActor=$ids['Admin'];$storeUser=$ids['Store'];$salesUser=$ids['Sales'];$_SESSION['uid']=$crmActor;
foreach(['migrate_material_categories','migrate_production_status','migrate_dispatch_fields','migrate_client_categories','migrate_crm','migrate_material_media','migrate_material_color','migrate_material_identity','migrate_material_size','migrate_material_code_identity','migrate_roles_assignment','migrate_user_views','migrate_enquiries','migrate_operations','migrate_job_work'] as $migration)$migration();
$pdo->exec("INSERT INTO material_categories(code,name) VALUES('JW-CATEGORY','Job Work Test Category')");
$pdo->prepare('INSERT INTO contacts(contact_no,name,created_by,created_at,updated_at) VALUES(?,?,?,?,?)')->execute(['JW-CONTACT','Job Work Customer',$crmActor,now(),now()]);$customer=(int)$pdo->lastInsertId();
function test_drawing(int $id): void {db()->prepare('UPDATE order_items SET drawing_file=? WHERE id=?')->execute(['uploads/drawings/2026/12/fixture.pdf',$id]);}
require __DIR__.'/job-work.php';
require __DIR__.'/job-work-numbering.php';
echo "Job Worked integration checks passed.\n";
