<?php
require_once __DIR__.'/../api/handlers/client_requests.php';
migrate_client_requests();
$statusId=$addEnquiry('Request status fixture',date('Y-m-d H:i:s'),now(),'Status test','Status city');
$saveStatus=function(string $decision,string $key)use($statusId):array {
 return enquiry_followup($statusId,['decision'=>$decision,'request_key'=>$key,'method'=>'Call','remarks'=>'Status test discussion','next_followup_at'=>'2099-01-01T12:00']);
};
foreach(['Send Quotation'=>'quotation','Send Design'=>'design'] as $decision=>$view){
 $saved=$saveStatus($decision,'status-test-'.$view);
 check($saved['data']['inbox_status']===ucfirst($view),'Table status reflects '.$view);
 $_GET=['view'=>$view,'source_name'=>'Status test','city'=>'Status city','followup_by_id'=>$_SESSION['uid'],'month'=>date('Y-m'),'q'=>'Request status fixture','month_counts'=>'1'];
 $r=enquiry_list();
 check($r['total']===1&&(int)$r['data'][0]['id']===$statusId&&$r['view_counts'][$view]===1&&$r['view_counts']['pending']===1,'Filtered '.$view.' count and Pending include the same enquiry');
 check((int)((array)$r['month_counts'])[date('Y-m')]===1,'Month counts support '.$view);
 check((int)db_value('SELECT COUNT(*) FROM client_requests WHERE enquiry_id=? AND request_type=?',[$statusId,ucfirst($view)])===1,'Existing request workflow is preserved for '.$view);
 $history=count(enquiry_find($statusId)['history']);
 $saveStatus($decision,'status-test-'.$view);
 check(count(enquiry_find($statusId)['history'])===$history,'Retry does not duplicate history');
 $_GET['city']='No match';check(enquiry_list()['total']===0,'City filter excludes nonmatching request statuses');
}
$_GET=['view'=>'quotation','q'=>'Request status fixture'];check(enquiry_list()['total']===0,'Latest Design decision removes the enquiry from Quotation');
$saveStatus('Archive','status-test-archive');
$_GET=['view'=>'design','q'=>'Request status fixture'];$r=enquiry_list();
check($r['total']===0&&$r['view_counts']['pending']===0&&$r['view_counts']['archived']===1,'Archive removes the enquiry from request and pending views');
$saveStatus('Send Quotation','status-test-reopen');
db()->prepare('UPDATE enquiries SET contact_id=? WHERE id=?')->execute([(int)db_value('SELECT id FROM contacts ORDER BY id LIMIT 1'),$statusId]);
$_GET=['view'=>'quotation','q'=>'Request status fixture'];$r=enquiry_list();
check($r['total']===0&&$r['view_counts']['converted']===1,'Qualification removes the enquiry from request filters');
migrate_operations();check(enquiry_find($statusId)['inbox_status']==='Contact Added','Repeated migration preserves qualified status');
$_GET=[];
echo "Enquiry Quotation and Design checks passed.\n";
