const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CANDELIER_CHROMIUM||undefined,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let role='Admin',issued,returned,edited,settingsBody,deleted=false;
  let settings={org_name:'Test Organization',logo_path:null,order_next:1,dispatch_next:1,receipt_next:1,issue_next:1,job_work_next:58};
  const material={id:1,name:'Shore Glass',material_code:'LD-0001',color:'Clear',category_id:1,unit:'Pcs',is_active:1,fields:[]};
  const line={id:11,doc_id:1,variant_id:1,material_name:material.name,material_code:material.material_code,color:material.color,category_name:'Glass',unit:'Pcs',quantity:10,returned_qty:0,pending_qty:10,status:'Pending'};
  const doc=()=>({id:1,job_work_no:'JW-0001',issue_date:'2026-12-01',issued_to:'Polishing Vendor',issued_by:1,issued_by_name:'Admin User',lines:[{...line}],returns:returned?[{id:1,line_id:11,return_date:returned.return_date,returned_by_name:'Admin User',material_name:material.name,material_code:material.material_code,color:material.color,unit:'Pcs',quantity:returned.lines[0].quantity}]:[]});
  await page.route('**/api/index.php?**',async route=>{
    const req=route.request(),url=new URL(req.url()),r=url.searchParams.get('r'),method=req.method();let p={data:[]};
    if(r==='auth/me')p={user:{id:1,name:role+' User',role},needs_setup:false};
    if(r==='settings'){if(method==='PUT'){settingsBody=req.postDataJSON();settings={...settings,...settingsBody.changes};}p=settings;}
    if(r==='variants/catalog')p={data:{categories:[{id:1,name:'Glass',is_active:1}],materials:[material],variants:[{id:1,material_id:1,spec_key:'',values:{}}]}};
    if(r==='users-list')p={data:[{id:1,name:'Admin User',is_active:1}]};
    if(r==='inventory')p={data:[{id:1,material_id:1,material_name:material.name,material_code:material.material_code,color:'Clear',unit:'Pcs',in_stock:20,available:15}],summary:{in_stock:1}};
    if(r==='job-work'&&method==='POST'){issued=req.postDataJSON();p={data:doc(),message:'Job work saved.'};}
    if(r==='job-work'&&method==='GET'){const rows=deleted||url.searchParams.get('view')==='pending'&&line.pending_qty===0?[]:[{...line,...Object.fromEntries(Object.entries(doc()).filter(([k])=>!['id','lines','returns'].includes(k)))}];p={data:rows,total:rows.length,pages:1,page:1};}
    if(r==='job-work/1'&&method==='GET')p={data:doc()};
    if(r==='job-work/1/returns'){returned=req.postDataJSON();line.returned_qty+=Number(returned.lines[0].quantity);line.pending_qty=line.quantity-line.returned_qty;line.status=line.pending_qty?'Partially Returned':'Returned';p={message:'Return received and stock updated.'};}
    if(r==='job-work/1'&&method==='PUT'){edited=req.postDataJSON();line.quantity=Number(edited.lines[0].quantity);line.pending_qty=line.quantity-line.returned_qty;p={message:'Job work corrected and stock updated.'};}
    if(r==='job-work/1'&&method==='DELETE'){deleted=true;p={message:'Job work deleted and its stock movements reversed.'};}
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(p)});
  });
  const base=process.env.CANDELIER_TEST_URL||'http://127.0.0.1:5173';
  await page.goto(base+'/job-work/new');
  await page.getByRole('button',{name:'Category, row 1',exact:true}).click();await page.getByRole('option',{name:'Glass',exact:true}).click();
  await page.getByRole('button',{name:'Material, row 1',exact:true}).click();await page.getByRole('option',{name:'Shore Glass - Clear - LD-0001',exact:true}).click();
  await page.getByLabel('Issued To',{exact:true}).fill('Polishing Vendor');await page.getByLabel('Quantity Out, row 1',{exact:true}).fill('10');
  await page.getByRole('button',{name:'Save Job Worked',exact:true}).click();
  await page.getByRole('button',{name:'Receive return for JW-0001',exact:true}).waitFor();
  assert.equal(issued.issued_to,'Polishing Vendor');assert.equal(Number(issued.lines[0].quantity),10);assert(issued.request_key);
  await page.getByRole('button',{name:'Receive return for JW-0001',exact:true}).click();
  let dialog=page.getByRole('dialog');await dialog.getByLabel('Return Shore Glass - Clear - LD-0001',{exact:true}).fill('4');await dialog.getByRole('button',{name:'Save Return',exact:true}).click();
  await page.getByRole('cell',{name:'Partially Returned',exact:true}).waitFor();assert.equal(returned.lines[0].line_id,11);assert(returned.request_key);
  await page.getByRole('button',{name:'View JW-0001',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByText('Return History',{exact:true}).waitFor();assert.equal(await dialog.getByRole('cell',{name:'Admin User',exact:true}).count(),1);await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Edit JW-0001',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Quantity Out Shore Glass - Clear - LD-0001',{exact:true}).fill('12');await dialog.getByRole('button',{name:'Save Changes',exact:true}).click();await page.getByText('Job work corrected and stock updated.',{exact:true}).waitFor();assert.equal(Number(edited.lines[0].quantity),12);
  await page.getByRole('button',{name:'Delete JW-0001',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'Delete',exact:true}).click();await page.getByText('No materials pending return.',{exact:true}).waitFor();assert(deleted);
  await page.goto(base+'/settings');await page.getByRole('spinbutton',{name:/Next Job Work No\./}).fill('250');await page.getByText('JW-0250',{exact:true}).waitFor();await page.getByRole('button',{name:'Save Settings',exact:true}).click();await page.getByText('Settings saved.',{exact:true}).waitFor();assert.equal(settingsBody.changes.job_work_next,'250');assert.equal(settingsBody.original.job_work_next,58);
  deleted=false;line.returned_qty=line.quantity;line.pending_qty=0;line.status='Returned';
  await page.goto(base+'/job-work/pending');await page.getByText('No materials pending return.',{exact:true}).waitFor();
  await page.goto(base+'/job-work/all');await page.getByRole('cell',{name:'Returned',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Receive return for JW-0001',exact:true}).count(),0);
  role='Store';await page.goto(base+'/job-work/all');await page.getByRole('button',{name:'View JW-0001',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Delete JW-0001',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Edit JW-0001',exact:true}).count(),0);
  await page.setViewportSize({width:390,height:844});await page.goto(base+'/job-work/new');await page.getByLabel('Issued To',{exact:true}).waitFor();const saveBox=await page.getByRole('button',{name:'Save Job Worked',exact:true}).boundingBox();assert(saveBox.x>=0&&saveBox.x+saveBox.width<=390,'Mobile Save button stays inside the viewport');
  await page.screenshot({path:'/tmp/job-work-mobile.png',fullPage:true});
  role='Sales';await page.goto(base+'/job-work/all');await page.getByText('You do not have access to this section.',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);await browser.close();console.log('Job Worked UI checks passed: add, partial return, history, corrections, delete, completed filtering, mobile and role permissions.');
})().catch(e=>{console.error(e);process.exit(1);});
