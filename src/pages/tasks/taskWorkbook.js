import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

const escapeXml = value => String(value ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function downloadTaskTemplate(users = []) {
  const names=[...new Set(users.filter(u=>u.is_active && u.name?.trim()).map(u=>u.name.trim()))].sort((a,b)=>a.localeCompare(b));
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tasks" sheetId="1" r:id="rId1"/><sheet name="Users" sheetId="2" state="hidden" r:id="rId2"/></sheets>' + (names.length ? '<definedNames><definedName name="TaskUserList">Users!$A$1:$A$' + names.length + '</definedName></definedNames>' : '') + '</workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="48" customWidth="1"/><col min="2" max="3" width="24" customWidth="1"/><col min="4" max="4" width="48" customWidth="1"/></cols><sheetData><row r="1">' + ['Task','Assigned To','Due Date','Notes'].map((v,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="inlineStr"><is><t>'+escapeXml(v)+'</t></is></c>').join('') + '</row></sheetData>' + (names.length ? '<dataValidations count="1"><dataValidation type="list" allowBlank="1" showDropDown="0" showErrorMessage="1" errorTitle="Invalid user" error="Select a user from the list." sqref="B2:B501"><formula1>TaskUserList</formula1></dataValidation></dataValidations>' : '') + '</worksheet>',
    'xl/worksheets/sheet2.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + names.map((name,i)=>'<row r="'+(i+1)+'"><c r="A'+(i+1)+'" t="inlineStr"><is><t>'+escapeXml(name.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,''))+'</t></is></c></row>').join('') + '</sheetData></worksheet>'
  };
  const bytes=zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download='Task-Import-Template.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
function parseXml(bytes) {
  const doc=new DOMParser().parseFromString(strFromU8(bytes),'application/xml');
  if(elements(doc,'parsererror').length) throw Error('Invalid Excel worksheet.');
  return doc;
}
function excelDate(n,date1904) {
  if(!Number.isFinite(n) || n<0 || n>2958465) return '';
  const base=date1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,30);
  return new Date(base+Math.floor(n)*86400000).toISOString().slice(0,10);
}
function dateText(value) {
  const s=String(value||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0') : '';
}
export async function readTaskWorkbook(file,users) {
  if(!file.name.toLowerCase().endsWith('.xlsx')) throw Error('Select an .xlsx file.');
  if(file.size>5*1024*1024) throw Error('Excel file must be 5 MB or smaller.');
  let total=0;
  const zip=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
    if(!/^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(f.name)) return false;
    total+=f.originalSize;
    if(total>20*1024*1024) throw Error('Excel workbook is too large.');
    return true;
  }});
  if(!zip['xl/workbook.xml'] || !zip['xl/_rels/workbook.xml.rels']) throw Error('Invalid Excel workbook.');
  const wb=parseXml(zip['xl/workbook.xml']), rels=parseXml(zip['xl/_rels/workbook.xml.rels']);
  const sheet=elements(wb,'sheet')[0];
  const rid=sheet?.getAttribute('r:id');
  const rel=elements(rels,'Relationship').find(r=>r.getAttribute('Id')===rid);
  const target=rel?.getAttribute('Target') || '';
  const sheetPath=target.startsWith('/') ? target.slice(1) : 'xl/'+target;
  if(!zip[sheetPath]) throw Error('First worksheet could not be read.');
  const strings=zip['xl/sharedStrings.xml'] ? elements(parseXml(zip['xl/sharedStrings.xml']),'si').map(si=>elements(si,'t').map(t=>t.textContent).join('')) : [];
  const date1904=elements(wb,'workbookPr')[0]?.getAttribute('date1904')==='1';
  const rows=elements(parseXml(zip[sheetPath]),'row').map(row=>{
    const cells={};
    elements(row,'c').forEach(c=>{
      const ref=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];
      if(!ref) return;
      const type=c.getAttribute('t'), raw=elements(c,'v')[0]?.textContent || '';
      if(elements(c,'f').length) throw Error('Use values instead of formulas in the template.');
      cells[ref]=type==='s' ? strings[Number(raw)]||'' : type==='inlineStr' ? elements(c,'t').map(t=>t.textContent).join('') : raw;
      if(ref==='C' && (!type || type==='n') && raw!=='' && !isNaN(Number(raw))) cells[ref]=excelDate(Number(raw),date1904);
    });
    return cells;
  });
  const header=rows.shift();
  if(!header || ['Task','Assigned To','Due Date','Notes'].some((h,i)=>String(header[String.fromCharCode(65+i)]||'').trim().toLowerCase()!==h.toLowerCase()))
    throw Error('Use the downloaded template with Task, Assigned To, Due Date and Notes columns.');
  const data=rows.filter(r=>['A','B','C','D'].some(k=>String(r[k]||'').trim()));
  if(data.length>500) throw Error('Import up to 500 tasks at a time.');
  return data.map(r=>{
    const name=String(r.B||'').trim().toLowerCase();
    const matches=users.filter(u=>u.is_active && u.name.trim().toLowerCase()===name);
    return {task:String(r.A||'').trim(),assigned_to:matches.length===1 ? String(matches[0].id) : '',due_date:dateText(r.C),notes:String(r.D||''),importName:matches.length===1 ? '' : String(r.B||'')};
  });
}
+names.length+'</definedName></definedNames>' : '') + '</workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="48" customWidth="1"/><col min="2" max="3" width="24" customWidth="1"/><col min="4" max="4" width="48" customWidth="1"/></cols><sheetData><row r="1">' + ['Task','Assigned To','Due Date','Notes'].map((v,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="inlineStr"><is><t>'+escapeXml(v)+'</t></is></c>').join('') + '</row></sheetData></worksheet>'
  };
  const bytes=zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download='Task-Import-Template.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
function parseXml(bytes) {
  const doc=new DOMParser().parseFromString(strFromU8(bytes),'application/xml');
  if(elements(doc,'parsererror').length) throw Error('Invalid Excel worksheet.');
  return doc;
}
function excelDate(n,date1904) {
  if(!Number.isFinite(n) || n<0 || n>2958465) return '';
  const base=date1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,30);
  return new Date(base+Math.floor(n)*86400000).toISOString().slice(0,10);
}
function dateText(value) {
  const s=String(value||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0') : '';
}
export async function readTaskWorkbook(file,users) {
  if(!file.name.toLowerCase().endsWith('.xlsx')) throw Error('Select an .xlsx file.');
  if(file.size>5*1024*1024) throw Error('Excel file must be 5 MB or smaller.');
  let total=0;
  const zip=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
    if(!/^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(f.name)) return false;
    total+=f.originalSize;
    if(total>20*1024*1024) throw Error('Excel workbook is too large.');
    return true;
  }});
  if(!zip['xl/workbook.xml'] || !zip['xl/_rels/workbook.xml.rels']) throw Error('Invalid Excel workbook.');
  const wb=parseXml(zip['xl/workbook.xml']), rels=parseXml(zip['xl/_rels/workbook.xml.rels']);
  const sheet=elements(wb,'sheet')[0];
  const rid=sheet?.getAttribute('r:id');
  const rel=elements(rels,'Relationship').find(r=>r.getAttribute('Id')===rid);
  const target=rel?.getAttribute('Target') || '';
  const sheetPath=target.startsWith('/') ? target.slice(1) : 'xl/'+target;
  if(!zip[sheetPath]) throw Error('First worksheet could not be read.');
  const strings=zip['xl/sharedStrings.xml'] ? elements(parseXml(zip['xl/sharedStrings.xml']),'si').map(si=>elements(si,'t').map(t=>t.textContent).join('')) : [];
  const date1904=elements(wb,'workbookPr')[0]?.getAttribute('date1904')==='1';
  const rows=elements(parseXml(zip[sheetPath]),'row').map(row=>{
    const cells={};
    elements(row,'c').forEach(c=>{
      const ref=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];
      if(!ref) return;
      const type=c.getAttribute('t'), raw=elements(c,'v')[0]?.textContent || '';
      if(elements(c,'f').length) throw Error('Use values instead of formulas in the template.');
      cells[ref]=type==='s' ? strings[Number(raw)]||'' : type==='inlineStr' ? elements(c,'t').map(t=>t.textContent).join('') : raw;
      if(ref==='C' && (!type || type==='n') && raw!=='' && !isNaN(Number(raw))) cells[ref]=excelDate(Number(raw),date1904);
    });
    return cells;
  });
  const header=rows.shift();
  if(!header || ['Task','Assigned To','Due Date','Notes'].some((h,i)=>String(header[String.fromCharCode(65+i)]||'').trim().toLowerCase()!==h.toLowerCase()))
    throw Error('Use the downloaded template with Task, Assigned To, Due Date and Notes columns.');
  const data=rows.filter(r=>['A','B','C','D'].some(k=>String(r[k]||'').trim()));
  if(data.length>500) throw Error('Import up to 500 tasks at a time.');
  return data.map(r=>{
    const name=String(r.B||'').trim().toLowerCase();
    const matches=users.filter(u=>u.is_active && u.name.trim().toLowerCase()===name);
    return {task:String(r.A||'').trim(),assigned_to:matches.length===1 ? String(matches[0].id) : '',due_date:dateText(r.C),notes:String(r.D||''),importName:matches.length===1 ? '' : String(r.B||'')};
  });
}
