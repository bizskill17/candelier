<?php
$addEnquiry=function(string $name,?string $received,string $created,string $source='Instagram',string $city='Guwahati'): int {
 db()->prepare('INSERT INTO enquiries(external_id,source_data,source_hash,name,source_name,city,enquiry_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')->execute(['month-test-'.$name,'{}',str_repeat('a',64),$name,$source,$city,$received,$created,now()]);return (int)db()->lastInsertId();
};
$first=$addEnquiry('November start','2026-11-01 00:00:00','2026-12-02 10:00:00');
$last=$addEnquiry('November end','2026-11-30 23:59:59','2026-12-02 10:00:00','Facebook','Kolkata');
$fallback=$addEnquiry('Fallback date',null,'2026-11-15 12:00:00');
$addEnquiry('October end','2026-10-31 23:59:59','2026-11-15 12:00:00');
$addEnquiry('December start','2026-12-01 00:00:00','2026-11-15 12:00:00');
db()->prepare('INSERT INTO contacts(contact_no,name,created_at,updated_at) VALUES(?,?,?,?)')->execute(['MONTH-CONTACT','Month Test Contact',now(),now()]);$contact=(int)db()->lastInsertId();
$qualified=$addEnquiry('Qualified November','2026-11-02 12:00:00',now());db()->prepare('UPDATE enquiries SET contact_id=? WHERE id=?')->execute([$contact,$qualified]);
$archived=$addEnquiry('Archived November','2026-11-03 12:00:00',now());db()->prepare("INSERT INTO followups(enquiry_id,entry_type,activity_at,enquiry_decision,recorded_by,created_at) VALUES(?,'Follow-up',?,'Archive',?,?)")->execute([$archived,now(),$_SESSION['uid'],now()]);
foreach(['utf8mb4_general_ci','utf8mb4_unicode_ci'] as $collation){
 db()->exec('SET NAMES utf8mb4 COLLATE '.$collation);
 $_GET=['view'=>'pending','month'=>'2026-11','month_counts'=>'1'];$r=enquiry_list();
 check($r['total']===3&&array_diff(array_map('intval',array_column($r['data'],'id')),[$first,$last,$fallback])===[],"Month boundaries and fallback dates work with $collation");
 check($r['view_counts']['pending']===3&&$r['view_counts']['new']===3&&$r['view_counts']['converted']===1&&$r['view_counts']['archived']===1&&$r['view_counts']['all']===5,'All tab counts respect the selected received month');
 $months=(array)$r['month_counts'];check((int)$months['2026-11']===3&&(int)$months['2026-10']===1&&(int)$months['2026-12']===1,'Month dropdown keeps counts for all months in the active view');
 $_GET+=['source_name'=>'Instagram','city'=>'Guwahati'];check(enquiry_list()['total']===2,'Month combines with source and city filters');
 $_GET['q']='Fallback';check(enquiry_list()['total']===1,'Month combines with text search');
 $_GET=['view'=>'all','month'=>'2026-11'];check(enquiry_list()['total']===5,'All Enquiries includes qualified and archived rows only from the chosen month');
 $_GET=['view'=>'pending','month'=>'2026-09'];check(enquiry_list()['total']===0,'Empty month returns an empty result without a server error');
 $_GET=['view'=>'pending','month'=>''];check(enquiry_list()['total']===5,'Clearing the received month restores all pending enquiries');
}
$decemberEnd=$addEnquiry('December end','2026-12-31 23:59:59',now());$addEnquiry('January start','2027-01-01 00:00:00',now());
$_GET=['view'=>'pending','month'=>'2026-12'];check(enquiry_list()['total']===2,'December filtering handles the next-year boundary');
for($i=0;$i<21;$i++)$addEnquiry('Pagination '.$i,'2026-11-10 10:00:00',now());
$_GET=['view'=>'pending','month'=>'2026-11','page'=>2];$r=enquiry_list();check($r['total']===24&&$r['page']===2&&count($r['data'])===4,'Pagination is calculated from the filtered month');
$_GET=[];
