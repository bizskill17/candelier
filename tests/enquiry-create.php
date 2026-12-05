<?php
// Run in the isolated inbox database after the existing month/city checks.
$manualActor=$_SESSION['uid'];$manualContacts=(int)db_value('SELECT COUNT(*) FROM contacts');$manualLeads=(int)db_value('SELECT COUNT(*) FROM leads');
$manualInput=['request_key'=>'manual-save-test-0001','name'=>'Manual enquiry test','mobile'=>'+91 98765 43101','email'=>'manual-enquiry@example.com','city'=>'Mumbai','source_name'=>'Exhibition','campaign'=>'Winter display','project_type'=>'Hotel','budget'=>'Rs 50,000 to 1 lakh','timeline'=>'Within 2 months','qty'=>'3'];
authorize_request('POST','enquiries',[]);$manual=enquiry_create($manualInput)['data'];$manualId=(int)$manual['id'];
check($manual['inbox_status']==='New'&&$manual['mobile']==='919876543101'&&$manual['enquiry_at']=== $manual['created_at']&&substr($manual['enquiry_at'],0,10)===date('Y-m-d'),'Manual enquiry starts New with normalized mobile and current received time');
foreach(['name','email','city'] as $field)check($manual[$field]===$manualInput[$field],'Manual enquiry stores '.$field);
check($manual['source_name']==='Exhibition'&&$manual['source_data']['campaign_name']==='Winter display'&&$manual['source_data']['project_type']==='Hotel'&&$manual['source_data']['approximate_customization__chandelier_budget']===$manualInput['budget']&&$manual['source_data']['project_timeline']===$manualInput['timeline']&&$manual['source_data']['how_many_customized_chandeliers_do_you_require?']==='3','All ten form fields are available in the existing enquiry table and details');
check((int)db_value('SELECT COUNT(*) FROM contacts')===$manualContacts&&(int)db_value('SELECT COUNT(*) FROM leads')===$manualLeads,'Adding an enquiry does not automatically create a Contact or Lead');
$manualCount=(int)db_value('SELECT COUNT(*) FROM enquiries');
check((int)enquiry_create($manualInput)['data']['id']===$manualId&&(int)db_value('SELECT COUNT(*) FROM enquiries')===$manualCount,'Retrying the same Save creates one enquiry');
check((int)enquiry_create(array_replace($manualInput,['request_key'=>strtoupper($manualInput['request_key'])]))['data']['id']===$manualId,'Request key case variations do not create duplicate enquiries');
$expectManualError=function(array $input,int $status,?string $field=null): void {
 try{enquiry_create($input);}catch(ApiError $e){check($e->status===$status&&(!$field||isset($e->fields[$field])),'Manual enquiry rejects invalid '.($field??'reused request').' with the expected response');return;}
 throw new RuntimeException('Invalid manual enquiry was accepted.');
};
$expectManualError(array_replace($manualInput,['name'=>'Changed request']),409);
foreach(['name'=>'','mobile'=>'123','email'=>'invalid-email','qty'=>'-1','city'=>str_repeat('x',101),'budget'=>['invalid'],'request_key'=>'bad'] as $field=>$value)$expectManualError(array_replace($manualInput,[$field=>$value]),422,$field);
$expectManualError(array_replace($manualInput,['qty'=>'1.5']),422,'qty');
$_GET=['view'=>'new','q'=>'manual-enquiry@example.com','month'=>date('Y-m'),'month_counts'=>'1'];$manualList=enquiry_list();
check($manualList['total']===1&&(int)$manualList['data'][0]['id']===$manualId&&$manualList['view_counts']['new']===1&&$manualList['view_counts']['pending']===1&&$manualList['view_counts']['added-today']===1&&(int)((array)$manualList['month_counts'])[date('Y-m')]===1,'Manual entry appears in New, Pending, Added Today and received-month counts');
$_GET=['view'=>'all','source_name'=>'Exhibition','city'=>'Mumbai','q'=>'Winter display'];check(enquiry_list()['total']===1,'Manual entries work with existing source, city and campaign filters');
$manualSource=$manual['source_data'];$manualSource['full_name']='Sheet must not replace this';
$sheet=db_one('SELECT * FROM enquiry_integration WHERE id=1');
$sheetResult=enquiry_sync(['spreadsheet_id'=>$sheet['spreadsheet_id'],'tab_name'=>$sheet['tab_name'],'request_key'=>'manual-sync-protection-001','rows'=>[$manualSource,array_replace($manualSource,['id'=>'sheet-manual-test-001','full_name'=>'Normal sheet enquiry'])]]);
check(count($sheetResult['errors'])===1&&$sheetResult['added']===1&&enquiry_find($manualId)['name']===$manualInput['name'],'Sheet sync preserves manual entries while still importing normal source rows');
enquiry_followup($manualId,['request_key'=>'manual-followup-test-001','decision'=>'Follow up Later','method'=>'Call','remarks'=>'Manual enquiry follow-up works','next_followup_at'=>'2099-01-01T12:00']);
check(enquiry_find($manualId)['inbox_status']==='Follow up Later'&&count(enquiry_find($manualId)['history'])===1,'Manual enquiries use the existing follow-up workflow');
db()->exec("INSERT INTO users(code,name,username,password_hash,role) VALUES('MANUAL-SALES','Manual Sales','manual-sales','isolated-test-only','Sales')");$_SESSION['uid']=(int)db()->lastInsertId();
authorize_request('POST','enquiries',[]);
$manualMinimal=['request_key'=>'manual-sales-test-001','name'=>'Minimal sales enquiry','mobile'=>'9876543102'];
$minimal=enquiry_create($manualMinimal)['data'];check($minimal['source_name']==='Manual'&&$minimal['email']===null&&$minimal['source_data']['how_many_customized_chandeliers_do_you_require?']==='','Sales can add an enquiry with only Name and Mobile and optional fields remain empty');
$repeat=enquiry_create(array_replace($manualMinimal,['request_key'=>'manual-sales-test-002']))['data'];check($repeat['id']!==$minimal['id']&&count($repeat['repeat_enquiries'])===1,'A separate genuine enquiry from the same person remains allowed');
db()->exec("INSERT INTO users(code,name,username,password_hash,role) VALUES('MANUAL-STORE','Manual Store','manual-store','isolated-test-only','Store')");$_SESSION['uid']=(int)db()->lastInsertId();
$expectManualError($manualInput,403);
try{authorize_request('POST','enquiries',[]);throw new RuntimeException('Store was allowed to create an enquiry.');}catch(ApiError $e){check($e->status===403,'Store cannot use the enquiry creation route');}
$_SESSION['uid']=$manualActor;$_GET=[];
echo "Manual enquiry creation checks passed.\n";
