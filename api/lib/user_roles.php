<?php
function migrate_user_role_titles(): void {
 $version='20261228_user_role_titles_v1';
 if(db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version]))return;
 $lock='role_titles_'.substr(hash('sha256',(string)db_value('SELECT DATABASE()')),0,20);
 if(!db_value('SELECT GET_LOCK(?,30)',[$lock]))throw new ApiError('Role setup in progress.',503);
 try {
  if(db_value('SELECT COUNT(*) FROM app_migrations WHERE version=?',[$version]))return;
  db()->exec("CREATE TABLE IF NOT EXISTS user_role_titles(id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,name VARCHAR(60) NOT NULL UNIQUE,base_role VARCHAR(10) NOT NULL,created_at DATETIME NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
  if(!db_value("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='role_title'"))db()->exec('ALTER TABLE users ADD role_title VARCHAR(60) NULL');
  db()->prepare('INSERT INTO app_migrations(version,applied_at) VALUES(?,?)')->execute([$version,now()]);
 }finally{db_value('SELECT RELEASE_LOCK(?)',[$lock]);}
}
function user_role_options():array {
 require_admin();migrate_user_role_titles();
 $rows=array_map(fn($name)=>['id'=>$name,'name'=>$name,'base_role'=>$name,'is_active'=>1],['Admin','Store','Sales']);
 foreach(db_all('SELECT name,base_role FROM user_role_titles ORDER BY name')as$r)$rows[]=['id'=>$r['name'],'name'=>$r['name'],'base_role'=>$r['base_role'],'is_active'=>1];
 return ['data'=>$rows];
}
function user_role_add(array $in):array {
 require_admin();migrate_user_role_titles();
 $name=is_string($in['name']??null)?trim(preg_replace('/\s+/u',' ',$in['name'])):'';
 $base=$in['base_role']??'';
 if(!$name||mb_strlen($name)>60)throw new ApiError('Enter a role name up to 60 characters.',422,['name'=>'Enter a role name up to 60 characters.']);
 if(in_array(strtolower($name),['admin','sales','store'],true))throw new ApiError('This built-in role already exists and cannot be changed.',422,['name'=>'Role already exists.']);
 if(!in_array($base,['Sales','Store'],true))throw new ApiError('Choose Sales or Store access.',422);
 try{db()->prepare('INSERT INTO user_role_titles(name,base_role,created_at) VALUES(?,?,?)')->execute([$name,$base,now()]);}
 catch(PDOException $e){if($e->getCode()==='23000')throw new ApiError('Role already exists.',422,['name'=>'Role already exists.']);throw $e;}
 return ['data'=>['id'=>$name,'name'=>$name,'base_role'=>$base,'is_active'=>1],'message'=>'Role added.'];
}
function user_role_input(array $in):array {
 migrate_user_role_titles();
 $title=$in['role_title']??'';
 if($title===null||$title===''){$in['role_title']=null;return $in;}
 if(!is_string($title))throw new ApiError('Choose a valid role.',422);
 $role=db_one('SELECT name,base_role FROM user_role_titles WHERE name=?',[$title]);
 if(!$role)throw new ApiError('Choose a valid role.',422,['role'=>'Role not found.']);
 $in['role']=$role['base_role'];$in['role_title']=$role['name'];return $in;
}
