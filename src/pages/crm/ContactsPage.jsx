import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Plus, Upload, Download, PhoneCall, Pencil, Eye, Trash2 } from 'lucide-react';
import { contactsApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import Pagination from '../../components/Pagination';
import { tableWrap, thCls, tdCls, theadCls } from '../../components/table';
import { ContactForm, FollowupForm, HistoryTable, Choice, useCrmLookups, fmtAt } from './CrmShared';
import { downloadXlsx } from '../../lib/xlsx';
import { WhatsAppContactHistory } from '../whatsapp/WhatsAppPage';
import WhatsAppCompose from '../whatsapp/WhatsAppCompose';
import { parseContactsCsv } from '../../lib/contactsCsv';
import { contactCityOptions } from '../../lib/contactCities';
const views=[['all','All Contacts'],['updated-today','Updated Today'],['never','Never Followed Up'],['today','Due Today'],['upcoming','Upcoming'],['overdue','Overdue'],['missing','Next Date Missing'],['closed','Closed Follow-ups']];
const viewColors={all:'border-blue-200 bg-blue-50 text-blue-800','updated-today':'border-purple-200 bg-purple-50 text-purple-900',never:'border-slate-200 bg-slate-50 text-slate-800',today:'border-amber-200 bg-amber-50 text-amber-900',upcoming:'border-cyan-200 bg-cyan-50 text-cyan-900',overdue:'border-red-200 bg-red-50 text-red-900',missing:'border-orange-200 bg-orange-50 text-orange-900',closed:'border-green-200 bg-green-50 text-green-900'};
export default function ContactsPage({customers=false}) {
 const loc=useLocation();const nav=useNavigate();const sub=loc.pathname.split('/')[2]||'all';const detailId=/^\d+$/.test(sub)?Number(sub):null;
 const view=customers?'customers':views.some(([k])=>k===sub)?sub:'all';const {isAdmin,canEdit,canCreateSales}=useAuth();const toast=useToast();
 const [result,setResult]=useState(null);const [viewCounts,setViewCounts]=useState({});const [detail,setDetail]=useState(null);const [error,setError]=useState('');const [search,setSearch]=useState('');const [q,setQ]=useState('');const [page,setPage]=useState(1);const [city,setCity]=useState('');const [stateId,setStateId]=useState('');const [active,setActive]=useState('');const [exporting,setExporting]=useState(false);const [category,setCategory]=useState('');const [source,setSource]=useState('');
 const [selected,setSelected]=useState({});const [compose,setCompose]=useState(false);
 const [revision,setRevision]=useState(0);
 const look = useCrmLookups(revision);
 const [deleteContact, setDeleteContact] = useState(null);
 const [deleting, setDeleting] = useState(false);
 const recordLabel = customers ? 'Customer' : 'Contact';
 const [editing,setEditing]=useState(null);const [following,setFollowing]=useState(null);const [upload,setUpload]=useState(null);const [busy,setBusy]=useState(false);const file=useRef(null);const request=useRef(0);
 useEffect(()=>{const t=setTimeout(()=>{setQ(search);setPage(1);},300);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{setPage(1);setResult(null);setDetail(null);},[view,detailId]);
 const load=useCallback(async()=>{const req=++request.current;setError('');try{if(detailId){const r=await contactsApi.get(detailId);if(req===request.current)setDetail(r.data);}else{const r=await contactsApi.list({view,q,page,all_rows:view==='all'?1:undefined,category_id:category,source_id:source,city,state_id:stateId,active});if(req===request.current){setResult(r);setViewCounts(r.view_counts||{});if(r.page!==page)setPage(r.page);}}}catch(e){if(req===request.current)setError(e.message);}},[detailId,view,q,page,category,source,city,stateId,active,revision]);
 useEffect(()=>{load();return()=>{request.current++;};},[load]);
 const removeContact = async () => {
  if (!isAdmin || !deleteContact || deleting) return;
  setDeleting(true);
  try {
   const {message} = await contactsApi.remove(deleteContact.id);
   setSelected(previous => {
    const next = {...previous};
    delete next[deleteContact.id];
    return next;
   });
   setDeleteContact(null);
   if (page > 1 && result?.data.length === 1) setPage(page - 1);
   setRevision(value => value + 1);
   toast(message);
  } catch (err) {
   toast(err.message, 'error');
  } finally {
   setDeleting(false);
  }
 };
 const contactSaved=()=>{
  setSearch('');setQ('');setCategory('');setSource('');setCity('');setStateId('');setActive('');setPage(1);setResult(null);setDetail(null);
  nav('/contacts/updated-today');setRevision(v=>v+1);
 };
 const exportExcel=async()=>{setExporting(true);try{const all=[];for(let p=1;;p++){const r=await contactsApi.list({view,q,page:p,category_id:category,source_id:source,city,state_id:stateId,active});all.push(...r.data);if(all.length>=r.total||!r.data.length)break;}const cols=['contact_no','name','company_name','mobile','alternate_mobile','email','category_name','source_name','source_details','city','state_name','address'];await downloadXlsx(`${customers?'Customers':'Contacts'}.xlsx`,['Contact No.','Name','Company','Mobile','Alternate Mobile','Email','Category','Source','Source Details','City','State','Address','Status'],all.map(c=>[...cols.map(k=>c[k]||''),Number(c.is_active)?'Active':'Inactive']),customers?'Customers':'Contacts');}catch(e){toast(e.message,'error');}finally{setExporting(false);}};
 const template=()=>{const b=new Blob(['\uFEFFContact Name,Company Name,Mobile,Alternate Mobile,Email,Category,Source,Source Details,City,State,Address\r\n'],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download='contacts-template.csv';a.click();URL.revokeObjectURL(u);};
 const read=async(e)=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>2*1024*1024)throw Error('Use a CSV file up to 2 MB.');setUpload({rows:parseContactsCsv(await f.text()),errors:{}});}catch(err){toast(err.message,'error');}};
 const importRows=async()=>{setBusy(true);try{const r=await contactsApi.bulk(upload.rows);setUpload(x=>({...x,errors:r.errors,importedRows:r.imported_rows,summary:r.message}));if(r.added)setRevision(value=>value+1);}catch(e){setUpload(x=>({...x,errors:{Import:e.message}}));}finally{setBusy(false);}};
 return <div className="mx-auto max-w-7xl space-y-4">
 {detailId?<><Link to="/contacts" className="text-sm text-brand-600">← Contacts</Link>{detail&&<><div className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center gap-3"><h2 className="flex-1 text-lg font-semibold">{detail.name}</h2>{canCreateSales&&<>{canEdit&&<button onClick={()=>setEditing(detail)} className="rounded-lg border px-3 py-2">Edit Contact</button>}<button onClick={()=>setFollowing(detail)} className="rounded-lg bg-brand-600 px-3 py-2 text-white">Follow Up</button><Link to={`/leads/new/contact/${detail.id}`} className="rounded-lg border px-3 py-2">Create Lead</Link></>}</div><p className="mt-2 text-sm text-gray-600">{[detail.company_name,detail.mobile,detail.email,detail.city,detail.state_name].filter(Boolean).join(' · ')}</p><p className="mt-2 text-sm">Category: {detail.category_name||'—'} · Source: {detail.source_name||'—'} · Orders: {detail.order_count}</p></div>
 <div className="rounded-xl border bg-white p-4"><h3 className="mb-2 font-semibold">Leads and Orders</h3><div className="flex flex-wrap gap-3">{detail.leads.map(l=><Link key={l.id} to={`/leads/${l.id}`} className="text-brand-600">{l.lead_no} · {l.status} · {l.temperature}</Link>)}{detail.orders.map(o=><Link key={o.id} to={`/orders/${o.id}`} className="text-brand-600">{o.order_no} · {o.status}</Link>)}</div></div><h3 className="font-semibold">Contact Timeline</h3><HistoryTable rows={detail.history} />{isAdmin&&<WhatsAppContactHistory key={detail.id} contactId={detail.id}/>}</>}</>:
 <><div className="flex flex-wrap items-center gap-2">{isAdmin&&<><button disabled={!Object.keys(selected).length} onClick={()=>setCompose(true)} className="rounded-lg border bg-white px-3 py-2 disabled:opacity-50">Send WhatsApp ({Object.keys(selected).length})</button><button onClick={()=>setSelected({})} className="text-sm text-brand-600">Clear selection</button></>}<input aria-label="Search contacts" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, mobile, company, city…" className="min-w-60 flex-1 rounded-lg border px-3 py-2 text-sm" /><button disabled={exporting} onClick={exportExcel} className="rounded-lg border bg-white px-3 py-2 text-sm">{exporting?'Preparing…':'Excel'}</button>{canCreateSales&&<><button onClick={()=>setEditing({})} className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-2 text-sm text-white"><Plus size={16}/>Add Contact</button>{!customers&&<><button onClick={template} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm"><Download size={16}/>Template</button><button onClick={()=>file.current.click()} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm"><Upload size={16}/>Bulk Upload</button><input ref={file} hidden type="file" accept=".csv,text/csv" onChange={read}/></>}</>}</div>
 {!customers&&<div className="flex flex-wrap gap-2">{views.map(([k,l])=><Link key={k} to={k==='all'?'/contacts':`/contacts/${k}`} aria-current={view===k?'page':undefined} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold shadow-sm transition ${viewColors[k]} ${view===k?'ring-2 ring-brand-600 ring-offset-1':'hover:brightness-95'}`}>{l}<span className="inline-flex min-w-6 justify-center rounded-full bg-white/80 px-1.5 text-xs tabular-nums">{viewCounts[k]??'…'}</span></Link>)}</div>}
 <div className="flex flex-wrap gap-2"><div className="w-52"><Choice label="Contact Category filter" value={category} onChange={v=>{setCategory(v);setPage(1);}} values={[{value:'',label:'All categories'},...look.categories.map(x=>({value:x.id,label:x.name}))]} /></div><div className="w-52"><Choice label="Contact Source filter" value={source} onChange={v=>{setSource(v);setPage(1);}} values={[{value:'',label:'All sources'},...look.sources.map(x=>({value:x.id,label:x.name}))]} /></div><div className="w-44"><Choice label="Contact City filter" value={city} onChange={v=>{setCity(v);setPage(1);}} values={[{value:'',label:'All cities'},...contactCityOptions(look.contacts.map(c=>c.city))]}/></div><div className="w-44"><Choice label="Contact State filter" value={stateId} onChange={v=>{setStateId(v);setPage(1);}} values={[{value:'',label:'All states'},...look.states.map(x=>({value:x.id,label:x.name}))]}/></div><div className="w-36"><Choice label="Active filter" value={active} onChange={v=>{setActive(v);setPage(1);}} values={[{value:'',label:'All statuses'},{value:'1',label:'Active'},{value:'0',label:'Inactive'}]}/></div>{result&&<span className="self-center text-sm text-gray-500">{result.total} {customers?'customers':'contacts'}</span>}</div>
 <div className={tableWrap}><div className="overflow-auto"><table className="w-full min-w-[1450px] text-sm"><thead className={theadCls}><tr>{isAdmin&&<th className={thCls}><input type="checkbox" aria-label={view==='all'?'Select all matching contacts':'Select contacts on this page'} checked={!!result?.data.length&&result.data.every(c=>selected[c.id])} onChange={e=>{const checked=e.target.checked;setSelected(old=>{const n={...old};for(const c of result?.data||[]){if(checked)n[c.id]=c;else delete n[c.id];}return n;});}}/></th>}{['Contact Name','Company','Mobile','Email','Category','Source','City','State','Follow-up Attempts','Next General Follow-up','Orders','Action'].map(x=><th key={x} className={thCls}>{x}</th>)}</tr></thead><tbody>{!result&&!error&&<tr><td colSpan={isAdmin?13:12} className={tdCls}>Loading…</td></tr>}{result?.data.length===0&&<tr><td colSpan={isAdmin?13:12} className={tdCls}>No contacts match.</td></tr>}{result?.data.map(c=><tr key={c.id} className={Number(c.is_active)?'hover:bg-gray-50':'bg-orange-50'}>{isAdmin&&<td className={tdCls}><input type="checkbox" aria-label={`Select ${c.name}`} checked={!!selected[c.id]} onChange={e=>{const checked=e.target.checked;setSelected(old=>{const n={...old};if(checked)n[c.id]=c;else delete n[c.id];return n;});}}/></td>}<td className={tdCls}><Link to={`/contacts/${c.id}`} className="font-medium text-brand-600">{c.name}</Link></td>{[c.company_name,c.mobile,c.email,c.category_name,c.source_name,c.city,c.state_name,c.followup_count,fmtAt(c.next_followup_at),c.order_count].map((v,i)=><td key={i} className={tdCls}>{v??'—'}</td>)}<td className={tdCls}><div className="flex gap-2"><button onClick={()=>nav(`/contacts/${c.id}`)} aria-label={`View ${c.name||'contact'}`} title="View contact" className="text-gray-600 hover:text-brand-600"><Eye size={16}/></button>{canCreateSales&&<>{canEdit&&<button aria-label={`Edit ${c.name}`} onClick={()=>setEditing(c)} className="text-brand-600"><Pencil size={15}/></button>}<button aria-label={`Follow up ${c.name}`} onClick={()=>setFollowing(c)} className="text-brand-600"><PhoneCall size={15}/></button></>}{isAdmin&&<button type="button" onClick={()=>setDeleteContact(c)} aria-label={`Delete ${recordLabel} ${c.name}`} title={`Delete ${recordLabel}`} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 size={16} aria-hidden="true" /></button>}</div></td></tr>)}</tbody></table></div>{result&&view!=='all'&&<Pagination page={result.page} pages={result.pages} total={result.total} setPage={setPage}/>}</div></>}
 {isAdmin && deleteContact && (
  <ConfirmDialog open title={`Delete ${recordLabel} ${deleteContact.name}?`}
   message="This permanently removes the shared Contact record. Records with linked activity are protected."
   confirmLabel={`Delete ${recordLabel}`} busy={deleting} onConfirm={removeContact}
   onCancel={() => { if (!deleting) setDeleteContact(null); }} />
 )}
 {isAdmin&&compose&&<WhatsAppCompose contacts={Object.values(selected)} onClose={()=>setCompose(false)}/>}
 {error&&<p role="alert" className="text-red-600">{error} <button onClick={load}>Retry</button></p>}
 {editing&&<ContactForm contact={editing} onClose={()=>setEditing(null)} onSaved={contactSaved}/>}{following&&<FollowupForm contact={following} onClose={()=>setFollowing(null)} onSaved={load}/>}
 {upload&&<Modal open wide="xl" title="Import Contacts" onClose={()=>!busy&&setUpload(null)} footer={<><button disabled={busy} onClick={()=>setUpload(null)} className="btn-dismiss px-3 py-2">{upload.summary ? 'Close' : 'Cancel'}</button>{!upload.summary && <button disabled={busy} onClick={importRows} className="rounded-lg bg-brand-600 px-4 py-2 text-white">{busy?'Importing…':`Import ${upload.rows.length} contacts`}</button>}</>}><p className="mb-2">New categories and cities are added for imported rows. Sources and states must already exist.</p>{upload.summary && <p role="status" className="mb-2 font-medium">{upload.summary}</p>}{upload.errors.Import && <p role="alert" className="text-red-600">{upload.errors.Import}</p>}<div className="max-h-64 overflow-auto"><table className="w-full text-sm"><thead><tr>{['Row','Name','Mobile','Category','Source','Reason'].map(x=><th key={x} className={thCls}>{x}</th>)}</tr></thead><tbody>{upload.rows.map((r,i)=><tr key={i}>{[i+2,r.name,r.mobile,r.category,r.source].map((v,j)=><td key={j} className={tdCls}>{v}</td>)}<td className={`${tdCls} min-w-48`}>
  {upload.importedRows?.includes(i+2)
    ? <span className="font-semibold text-green-700">Success</span>
    : <span className={upload.errors[`Row ${i+2}`] ? 'text-red-700' : 'text-gray-500'}>{upload.errors[`Row ${i+2}`] || '—'}</span>}
 </td></tr>)}</tbody></table></div></Modal>}
 </div>;
}
