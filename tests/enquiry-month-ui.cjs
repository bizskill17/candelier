const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CANDELIER_CHROMIUM||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let failMonth=true,lastQuery;
 const item={id:1,name:'Previous all-month result',mobile:'919876543210',city:'Guwahati',source_name:'Instagram',enquiry_at:'2026-11-17 12:00:00',source_data:{},inbox_status:'New'};
 await page.route('**/api/index.php?**',async route=>{
  const url=new URL(route.request().url()),r=url.searchParams.get('r');let payload={data:[]};
  if(r==='auth/me')payload={user:{id:1,name:'Admin',role:'Admin'},needs_setup:false};
  if(r==='enquiries/filters')payload={data:{cities:['Guwahati'],sources:['Instagram']}};
  if(r==='enquiries'){
   lastQuery=Object.fromEntries(url.searchParams);const month=url.searchParams.get('month');
   if(month==='2026-11'&&failMonth){failMonth=false;await route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'Something went wrong on the server. Please try again, and contact the administrator if it keeps happening.'})});return;}
   payload={data:[{...item,name:month?'Filtered November result':item.name}],total:month?55:124,pages:month?3:7,page:Number(url.searchParams.get('page')||1),month_counts:{'2026-11':55,'2026-10':22},view_counts:{pending:month?55:124,new:month?52:121}};
  }
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(payload)});
 });
 await page.goto((process.env.CANDELIER_TEST_URL||'http://127.0.0.1:5173')+'/enquiries');
 await page.getByText('124 enquiries',{exact:true}).waitFor();await page.getByLabel('Received month filter',{exact:true}).click();await page.getByRole('option',{name:'Nov 2026 (55)',exact:true}).click();
 await page.getByRole('alert').getByText('Unable to load enquiries.',{exact:true}).waitFor();
 assert.equal(await page.getByText('Previous all-month result',{exact:true}).count(),0);assert.equal(await page.getByText('124 enquiries',{exact:true}).count(),0);
 assert.equal(await page.getByText(/contact the administrator/).count(),0);
 await page.getByRole('button',{name:'Retry loading enquiries',exact:true}).click();await page.getByText('55 enquiries',{exact:true}).waitFor();
 assert.equal(lastQuery.month,'2026-11');assert.equal(await page.getByRole('alert').count(),0);await page.getByText('Filtered November result',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Next page',exact:true}).click();await page.getByText('Page 2 of 3',{exact:true}).waitFor();assert.equal(lastQuery.page,'2');assert.equal(lastQuery.month,'2026-11');
 await page.getByLabel('Received month filter',{exact:true}).click();await page.getByRole('option',{name:'All months',exact:true}).click();await page.getByText('124 enquiries',{exact:true}).waitFor();assert.equal(lastQuery.month,undefined);assert.equal(lastQuery.page,'1');
 assert.deepEqual(errors,[]);await browser.close();console.log('Instagram Inbox UI checks passed: received month, failed request, stale-result removal, retry and pagination.');
})().catch(e=>{console.error(e);process.exit(1);});
