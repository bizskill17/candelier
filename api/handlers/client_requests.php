<?php
function migrate_client_requests(): void {
 $version='client_requests_v1';
 if(db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version]))return;
 $lock='client_requests_'.substr(hash('sha256',(string)db_value('SELECT DATABASE()')),0,16);
 if(!db_value('SELECT GET_LOCK(?,30)',[$lock]))throw new ApiError('Client request setup in progress.',503);
 try{
  if(db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version]))return;
  db()->exec("CREATE TABLE IF NOT EXISTS client_requests(
   id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,enquiry_id INT UNSIGNED NOT NULL,
   request_type VARCHAR(20) NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'Pending',
   assigned_to INT UNSIGNED NOT NULL,requested_by INT UNSIGNED NOT NULL,requested_at DATETIME NOT NULL,
   next_followup_at DATETIME NULL,last_remarks TEXT NULL,document_path VARCHAR(255) NULL,document_name VARCHAR(150) NULL,
   sent_at DATETIME NULL,sent_by INT UNSIGNED NULL,revision INT UNSIGNED NOT NULL DEFAULT 1,
   KEY cr_enquiry(enquiry_id,request_type,status),KEY cr_owner(assigned_to,status),
   FOREIGN KEY(enquiry_id) REFERENCES enquiries(id),FOREIGN KEY(assigned_to) REFERENCES users(id),
   FOREIGN KEY(requested_by) REFERENCES users(id),FOREIGN KEY(sent_by) REFERENCES users(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
  db()->exec("CREATE TABLE IF NOT EXISTS client_request_actions(
   id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,request_id INT UNSIGNED NOT NULL,
   action VARCHAR(30) NOT NULL,actor_id INT UNSIGNED NOT NULL,created_at DATETIME NOT NULL,
   details TEXT NULL,request_key VARCHAR(80) NOT NULL UNIQUE,KEY cra_request(request_id,id),
   FOREIGN KEY(request_id) REFERENCES client_requests(id),FOREIGN KEY(actor_id) REFERENCES users(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
  db()->exec("CREATE OR REPLACE VIEW crm_enquiry_current AS SELECT e.*,u.name AS assigned_name,f.enquiry_decision,f.next_followup_at,f.remarks AS last_remarks,f.activity_at AS last_followup_at,(SELECT COUNT(*) FROM followups h WHERE h.enquiry_id=e.id) AS followup_count,CASE WHEN e.lead_id IS NOT NULL THEN 'Lead Created' WHEN e.contact_id IS NOT NULL THEN 'Contact Added' WHEN f.enquiry_decision='Archive' THEN 'Archived' WHEN f.id IS NULL THEN 'New' WHEN f.enquiry_decision IN ('Send Design','Send Quotation') THEN f.enquiry_decision ELSE 'Follow up Later' END COLLATE utf8mb4_unicode_ci AS inbox_status FROM enquiries e LEFT JOIN users u ON u.id=e.assigned_to LEFT JOIN followups f ON f.id=(SELECT x.id FROM followups x WHERE x.enquiry_id=e.id ORDER BY x.activity_at DESC,x.id DESC LIMIT 1)");
  db()->prepare('INSERT IGNORE INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
 }finally{db_value('SELECT RELEASE_LOCK(?)',[$lock]);}
}
function client_request_action(int $id,string $action,array $details,string $key):void {
 db()->prepare('INSERT INTO client_request_actions(request_id,action,actor_id,created_at,details,request_key) VALUES(?,?,?,?,?,?)')
 ->execute([$id,$action,current_user()['id'],now(),json_encode($details,JSON_UNESCAPED_UNICODE),$key]);
}
// Called while the enquiry row is locked in the follow-up transaction.
function client_request_from_enquiry(array $e,string $decision,?string $next,string $remarks,string $key):void {
 $type=$decision==='Send Design'?'Design':'Quotation';
 $existing=db_one("SELECT id FROM client_requests WHERE enquiry_id=? AND request_type=? AND status IN ('Pending','In Progress') ORDER BY id DESC LIMIT 1",[$e['id'],$type]);
 if($existing){$id=(int)$existing['id'];db()->prepare('UPDATE client_requests SET next_followup_at=?,last_remarks=?,revision=revision+1 WHERE id=?')->execute([$next,$remarks,$id]);}
 else{
  $owner=(int)($e['assigned_to']?:current_user()['id']);
  db()->prepare('INSERT INTO client_requests(enquiry_id,request_type,assigned_to,requested_by,requested_at,next_followup_at,last_remarks) VALUES(?,?,?,?,?,?,?)')
   ->execute([$e['id'],$type,$owner,current_user()['id'],now(),$next,$remarks]);
  $id=(int)db()->lastInsertId();
 }
 client_request_action($id,$existing?'Follow-up':'Requested',['remarks'=>$remarks,'next_followup_at'=>$next],$key);
}
function client_request_find(int $id,bool $lock=false):array {
 $r=db_one('SELECT * FROM client_requests WHERE id=?'.($lock?' FOR UPDATE':''),[$id]);
 if(!$r || (app_role()!=='Admin'&&(int)$r['assigned_to']!==(int)current_user()['id']))throw new ApiError('Request not found or not assigned to you.',404);
 return $r;
}
function require_client_request_view(string $type):void {
 $key=$type==='Design'?'pending-send-design':'pending-send-quotation';
 $u=current_user();$views=$u['allowed_views']??null;
 if($u['role']==='Admin'||($u['role']==='Sales'&&($views===null||in_array($key,$views,true)||in_array('enquiries',$views,true))))return;
 throw new ApiError('You do not have access to this request view.',403);
}
function client_requests_route(string $method,array $parts):void {
 require_roles(['Admin','Sales']);
 $first=$parts[0]??'';
 if($method==='GET'&&$first===''){
  $type=$_GET['type']??'';if(!in_array($type,['Design','Quotation'],true))throw new ApiError('Choose a request type.',422);
  require_client_request_view($type);
  $status=$_GET['status']??'Pending';
  if(!in_array($status,['Pending','Sent','Cancelled','All'],true))throw new ApiError('Invalid status filter.',422);
  $where=['r.request_type=?'];$p=[$type];
  if(app_role()!=='Admin'){$where[]='r.assigned_to=?';$p[]=current_user()['id'];}
  if($status==='Pending')$where[]="r.status IN ('Pending','In Progress')";
  elseif($status!=='All'){$where[]='r.status=?';$p[]=$status;}
  if(!empty($_GET['assigned_to'])&&app_role()==='Admin'){$where[]='r.assigned_to=?';$p[]=(int)$_GET['assigned_to'];}
  $day=(string)($_GET['date']??'');if($day!==''&&valid_date($day)){$where[]='DATE(r.next_followup_at)=?';$p[]=$day;}
  $q=trim((string)($_GET['q']??''));if($q!==''){$where[]='(e.name LIKE ? OR e.mobile LIKE ? OR e.email LIKE ?)';$p[]="%$q%";$p[]="%$q%";$p[]="%$q%";}
  $sql=' FROM client_requests r JOIN enquiries e ON e.id=r.enquiry_id LEFT JOIN users u ON u.id=r.assigned_to WHERE '.implode(' AND ',$where);
  $total=(int)db_value('SELECT COUNT(*)'.$sql,$p);$page=max(1,(int)($_GET['page']??1));$limit=50;$offset=($page-1)*$limit;
  $data=db_all('SELECT r.*,e.name,e.mobile,e.email,e.source_name,u.name assigned_name'.$sql." ORDER BY r.next_followup_at IS NULL,r.next_followup_at,r.id DESC LIMIT $limit OFFSET $offset",$p);
  json_out(['data'=>$data,'total'=>$total,'page'=>$page,'pages'=>max(1,(int)ceil($total/$limit))]);return;
 }
 if(!ctype_digit($first))throw new ApiError('Not found.',404);
 $id=(int)$first;$r=client_request_find($id);
 require_client_request_view($r['request_type']);
 if($method==='GET'&&count($parts)===1){
  $r=db_one('SELECT r.*,e.name,e.mobile,e.email,u.name assigned_name FROM client_requests r JOIN enquiries e ON e.id=r.enquiry_id LEFT JOIN users u ON u.id=r.assigned_to WHERE r.id=?',[$id]);
  $r['history']=db_all('SELECT a.*,u.name actor_name FROM client_request_actions a LEFT JOIN users u ON u.id=a.actor_id WHERE request_id=? ORDER BY a.id DESC',[$id]);
  foreach($r['history'] as &$h)$h['details']=json_decode($h['details']??'{}',true);
  json_out(['data'=>$r]);return;
 }
 if($method==='POST'&&count($parts)===2&&$parts[1]==='actions'){
  $in=request_body();$action=$in['action']??'';$key=crm_text($in['request_key']??'',80);
  if(!in_array($action,['Follow-up','Sent','Cancelled'],true)||!$key||!preg_match('/^[A-Za-z0-9-]{10,80}$/D',$key))throw new ApiError('Invalid request action.',422);
  $remarks=crm_text($in['remarks']??'',10000);
  $status=$action==='Follow-up'?($in['status']??'In Progress'):$action;
  if($action==='Follow-up'&&!in_array($status,['Pending','In Progress'],true))throw new ApiError('Choose a valid status.',422);
  $next=crm_datetime($in['next_followup_at']??'');
  if($action==='Follow-up'&&(!$remarks||!$next||$next<now()))throw new ApiError('Enter remarks and a future next follow-up date.',422);
  $path=null;$name=null;$sent=null;
  if($action==='Sent'){
   $path=(string)($in['document_path']??'');$name=crm_text($in['document_name']??'',150);
   if(!preg_match('#^'.preg_quote(DRAWING_DIR,'#').'/\d{4}/\d{2}/[A-Za-z0-9-]+\.(pdf|jpg|png|webp|xlsx|xls)$#D',$path)||!is_file(upload_root().'/'.$path)||!$name)
    throw new ApiError('Upload a valid document before marking as sent.',422);
   $sent=crm_datetime($in['sent_at']??'')?:now();$next=null;
  }
  if($action==='Cancelled'){if(!$remarks)throw new ApiError('Enter a cancellation reason.',422);$next=null;}
  $pdo=db();$pdo->beginTransaction();
  try{
   $r=client_request_find($id,true);
   $prior=db_one('SELECT request_id FROM client_request_actions WHERE request_key=?',[$key]);
   if($prior){if((int)$prior['request_id']!==$id)throw new ApiError('Request key already used.',409);$pdo->commit();json_out(['message'=>'Action already saved.']);return;}
   if(!in_array($r['status'],['Pending','In Progress'],true))throw new ApiError('This request is already closed.',409);
   if((int)($in['revision']??0)!==(int)$r['revision'])throw new ApiError('Request changed. Reload and try again.',409);
   $pdo->prepare('UPDATE client_requests SET status=?,next_followup_at=?,last_remarks=?,document_path=?,document_name=?,sent_at=?,sent_by=?,revision=revision+1 WHERE id=?')
    ->execute([$status,$next,$remarks,$path,$name,$sent,$action==='Sent'?current_user()['id']:null,$id]);
   client_request_action($id,$action,['status'=>$status,'remarks'=>$remarks,'next_followup_at'=>$next,'document_name'=>$name,'document_path'=>$path,'sent_at'=>$sent],$key);
   $pdo->commit();
  }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
  json_out(['message'=>$action==='Sent'?'Marked as sent.':'Request updated.']);return;
 }
 throw new ApiError('Not found.',404);
}
function upload_client_document():array {
 require_roles(['Admin','Sales']);
 $f=$_FILES['file']??null;
 if(!$f||($f['error']??UPLOAD_ERR_NO_FILE)!==UPLOAD_ERR_OK||!is_uploaded_file($f['tmp_name']))throw new ApiError('Choose a document within the server upload limit.',422);
 if($f['size']>DRAWING_MAX_BYTES)throw new ApiError('Document must be under 25 MB.',422);
 $ext=strtolower(pathinfo((string)$f['name'],PATHINFO_EXTENSION));
 if(!in_array($ext,['xlsx','xls'],true))return upload_drawing();
 if($ext==='xlsx'){
  if(!class_exists('ZipArchive'))throw new ApiError('Excel upload requires the PHP ZIP extension.',422);
  $zip=new ZipArchive();if($zip->open($f['tmp_name'])!==true)throw new ApiError('Invalid Excel document.',422);
  $valid=$zip->locateName('xl/workbook.xml')!==false&&$zip->locateName('[Content_Types].xml')!==false&&$zip->locateName('xl/vbaProject.bin')===false;$zip->close();
  if(!$valid)throw new ApiError('Invalid Excel document.',422);
 }else{
  $head=file_get_contents($f['tmp_name'],false,null,0,8);
  if($head!==hex2bin('d0cf11e0a1b11ae1'))throw new ApiError('Invalid Excel document.',422);
 }
 $dir=upload_root().'/'.DRAWING_DIR.'/'.date('Y/m');
 if(!is_dir($dir)&&!mkdir($dir,0755,true)&&!is_dir($dir))throw new ApiError('Cannot create upload folder.',500);
 $name=date('Ymd-His').'-'.bin2hex(random_bytes(5)).'.'.$ext;
 if(!move_uploaded_file($f['tmp_name'],"$dir/$name"))throw new ApiError('Cannot save document.',500);
 $orig=mb_substr(preg_replace('/[^\w .()&+-]+/u','',basename((string)$f['name']))?:"document.$ext",0,150);
 return ['data'=>['path'=>DRAWING_DIR.'/'.date('Y/m')."/$name",'name'=>$orig],'message'=>'Document uploaded.'];
}
