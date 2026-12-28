<?php
// A dedicated empty database keeps these checks independent of live enquiries.
declare(strict_types=1);
$dsn=getenv('TEST_DB_DSN');
if(!$dsn||!preg_match('/dbname=candelier_test_inbox(?:;|$)/',$dsn))throw new RuntimeException('Use an empty candelier_test_inbox database.');
$server=new PDO(preg_replace('/;?dbname=candelier_test_inbox/','',$dsn),'root','');
$server->exec('CREATE DATABASE IF NOT EXISTS candelier_test_inbox CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
$GLOBALS['CONFIG']=['db'=>['dsn'=>$dsn,'user'=>'root','password'=>'']];
date_default_timezone_set('Asia/Kolkata');$root=dirname(__DIR__);
foreach(['lib/http','lib/db','lib/stock','lib/migrate','lib/migrate_crm','lib/migrate_enquiries','lib/migrate_operations','lib/permissions','entities','handlers/auth','handlers/crm','handlers/enquiries','handlers/samples','handlers/materials'] as $file)require "$root/api/$file.php";
session_begin();
function check(bool $ok,string $message): void {if(!$ok)throw new RuntimeException($message);echo "PASS: $message\n";}
if(db_value('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()'))throw new RuntimeException('Test database must be empty.');
db()->exec(file_get_contents("$root/database/schema.sql"));
db()->exec("INSERT INTO users(code,name,username,password_hash,role) VALUES('TEST-INBOX','Inbox Tester','inbox-tester','isolated-test-only','Admin')");
$_SESSION['uid']=(int)db()->lastInsertId();
foreach(['migrate_material_categories','migrate_production_status','migrate_dispatch_fields','migrate_client_categories','migrate_crm','migrate_material_media','migrate_material_color','migrate_material_identity','migrate_material_size','migrate_material_code_identity','migrate_roles_assignment','migrate_user_views','migrate_enquiries','migrate_operations'] as $migration)$migration();
require __DIR__.'/enquiry-month.php';
require __DIR__.'/contact-city.php';
require __DIR__.'/enquiry-create.php';
require __DIR__.'/enquiry-request-statuses.php';
require __DIR__.'/user-role-titles.php';
echo "CRM city and enquiry inbox integration checks passed.\n";
