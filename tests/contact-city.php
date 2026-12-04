<?php
// Imported/legacy names can look identical in the dropdown while containing different bytes.
db()->exec("INSERT INTO client_categories(code,name) VALUES('CC-CITY-TEST','City Filter Dealers')");$cityCategory=(int)db()->lastInsertId();
db()->exec("INSERT INTO client_categories(code,name) VALUES('CC-CITY-OTHER','City Filter Other')");$otherCategory=(int)db()->lastInsertId();
db()->exec("INSERT INTO lead_sources(code,name) VALUES('SRC-CITY-TEST','City Filter Source')");$citySource=(int)db()->lastInsertId();
$fixtures=[
 ['Chandigarh',$cityCategory,1,$citySource],[' Chandigarh ',$cityCategory,1,$citySource],
 ["\tChandigarh\r\n",$cityCategory,1,null],["\u{00A0}Chandigarh\u{00A0}",$cityCategory,1,$citySource],
 ['chANDIGARH',$cityCategory,0,$citySource],['Chandigarh',$otherCategory,1,$citySource],
 ['Chandigarh Road',$cityCategory,1,$citySource],['New  Delhi',$cityCategory,1,$citySource],
 ["New\u{00A0}Delhi",$cityCategory,1,$citySource],[null,$cityCategory,1,null],
 ["\u{FEFF}Chandigarh\u{200B}",$cityCategory,1,$citySource],
];
foreach($fixtures as $i=>[$cityValue,$categoryValue,$activeValue,$sourceValue])db()->prepare('INSERT INTO contacts(contact_no,name,city,category_id,is_active,source_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')->execute(['CITY-'.($i+1),'City test '.str_pad((string)($i+1),2,'0',STR_PAD_LEFT),$cityValue,$categoryValue,$activeValue,$sourceValue,now(),now()]);
$originalCities=db_all("SELECT id,city FROM contacts WHERE contact_no LIKE 'CITY-%' ORDER BY id");
foreach(['Chandigarh',' Chandigarh ',"\tChandigarh\n",'CHANDIGARH',"\u{00A0}Chandigarh\u{00A0}"] as $citySelection){
 $_GET=['view'=>'all','category_id'=>$cityCategory,'city'=>$citySelection];$r=contact_list();
 check($r['total']===6,'City filter includes every matching imported spelling with the category filter');
 check($r['view_counts']['all']===6&&$r['view_counts']['never']===6,'City-filtered tab counts match the displayed records');
}
$_GET=['view'=>'all','city'=>'Chandigarh'];check(contact_list()['total']===7,'City filter can match contacts across categories');
$_GET=['view'=>'all','category_id'=>$cityCategory,'city'=>'Chandigarh','active'=>'1'];check(contact_list()['total']===5,'City and active-status filters combine');
$_GET['source_id']=$citySource;check(contact_list()['total']===4,'City, category, source and active-status filters combine');
$_GET['q']='City test 02';check(contact_list()['total']===1,'City and search filters combine');
$_GET=['view'=>'all','category_id'=>$cityCategory,'city'=>'New Delhi'];check(contact_list()['total']===2,'City filter matches internal space and non-breaking-space variants');
$_GET=['view'=>'all','category_id'=>$cityCategory,'city'=>'No such city'];check(contact_list()['total']===0&&contact_list()['view_counts']['all']===0,'Unknown city produces an empty result rather than ignoring the filter');
$_GET=['view'=>'all','category_id'=>$cityCategory,'city'=>''];check(contact_list()['total']===10,'Clearing the city restores the category list');
check($originalCities===db_all("SELECT id,city FROM contacts WHERE contact_no LIKE 'CITY-%' ORDER BY id"),'Filtering does not change existing contact data');
$cityScope=['category_id'=>$cityCategory,'city'=>'Chandigarh'];$_GET=$cityScope+['view'=>'all'];$cityCounts=contact_list()['view_counts'];
foreach($cityCounts as $cityView=>$cityCount){$_GET=$cityScope+['view'=>$cityView];check(contact_list()['total']===$cityCount,'Filtered count matches Contacts view '.$cityView);}
for($i=0;$i<25;$i++)db()->prepare('INSERT INTO contacts(contact_no,name,city,category_id,created_at,updated_at) VALUES(?,?,?,?,?,?)')->execute(['CITY-PAGE-'.$i,'City pagination '.$i,' Chandigarh ',$cityCategory,now(),now()]);
$_GET=$cityScope+['view'=>'all','page'=>2];$r=contact_list();check($r['total']===31&&$r['page']===2&&count($r['data'])===11,'City matching happens before pagination');
$saved=contact_save(null,['name'=>'City normalized on save','mobile'=>'9876504001','category_id'=>$cityCategory,'city'=>"\tNew\u{00A0}  Delhi\r\n"])['data'];
check($saved['city']==='New Delhi','New and edited contact saves normalize city spacing consistently');
db()->exec("INSERT INTO states(code,name) VALUES('ST-FILTER-A','Contact filter state A')");$filterStateA=(int)db()->lastInsertId();
db()->exec("INSERT INTO states(code,name) VALUES('ST-FILTER-B','Contact filter state B')");$filterStateB=(int)db()->lastInsertId();
db()->prepare("UPDATE contacts SET state_id=? WHERE contact_no IN ('CITY-1','CITY-2')")->execute([$filterStateA]);
db()->prepare("UPDATE contacts SET state_id=? WHERE contact_no='CITY-3'")->execute([$filterStateB]);
$_GET=['view'=>'all','state_id'=>$filterStateA];$r=contact_list();
check($r['total']===2&&$r['view_counts']['all']===2,'State filter applies to contact records and tab counts');
$_GET=['view'=>'all','state_id'=>$filterStateB];check(contact_list()['total']===1,'Changing the state filter selects the other state');
$_GET=$cityScope+['view'=>'all','state_id'=>$filterStateA,'source_id'=>$citySource,'active'=>'1','q'=>'City test 02'];
check(contact_list()['total']===1,'State filter combines with city, category, source, status and search');
$_GET=['view'=>'all','state_id'=>4294967295];check(contact_list()['total']===0,'Unknown state matches no contacts');
$_GET=$cityScope+['view'=>'all','state_id'=>''];check(contact_list()['total']===31,'All states restores the existing city filter');
db()->prepare("UPDATE contacts SET state_id=? WHERE contact_no LIKE 'CITY-PAGE-%'")->execute([$filterStateA]);
$_GET=$cityScope+['view'=>'all','state_id'=>$filterStateA,'page'=>2];$r=contact_list();
check($r['total']===27&&$r['page']===2&&count($r['data'])===7,'State matching happens before pagination');
$stateScope=$cityScope+['state_id'=>$filterStateA];$_GET=$stateScope+['view'=>'all'];$stateCounts=contact_list()['view_counts'];
foreach($stateCounts as $stateView=>$stateCount){$_GET=$stateScope+['view'=>$stateView];check(contact_list()['total']===$stateCount,'State-filtered count matches Contacts view '.$stateView);}
$_GET=[];
