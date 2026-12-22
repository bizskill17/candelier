import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {Paperclip,CheckSquare,Eye,History,X} from 'lucide-react';
import {clientRequestsApi,itemsApi,imageUrl} from '../../api/client';
import {useAuth} from '../../auth/AuthContext';
import {useToast} from '../../components/Toast';
import Modal from '../../components/Modal';
import {Field,Choice,fmtAt,indiaNow,useCrmLookups} from './CrmShared';
import {inputCls,theadCls,tableWrap} from '../../components/table';

const btn='inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50';
const primary='rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50';
const icon='rounded p-1.5 text-brand-700 hover:bg-brand-50';
const key=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
export default function ClientRequests(){
 const {type}=useParams();const kind=type==='design'?'Design':type==='quotation'?'Quotation':null;
 const {isAdmin}=useAuth();const look=useCrmLookups();
 const [status,setStatus]=useState('Pending'),[q,setQ]=useState(''),[search,setSearch]=useState(''),[assigned,setAssigned]=useState(''),[date,setDate]=useState(''),[page,setPage]=useState(1);
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[modal,setModal]=useState(null),[revision,setRevision]=useState(0);
 const seq=useRef(0);
 useEffect(()=>{const t=setTimeout(()=>{setQ(search);setPage(1);},300);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{setStatus('Pending');setSearch('');setQ('');setAssigned('');setDate('');setPage(1);setModal(null);setData(null);},[kind]);
 const load=useCallback(async()=>{
  if(!kind)return;
  const n=++seq.current;setLoading(true);setError('');
  try{const r=await clientRequestsApi.list({type:kind,status,q,assigned_to:assigned,date,page});if(n===seq.current)setData(r);}
  catch(e){if(n===seq.current){setError(e.message);setData(null);}}
  finally{if(n===seq.current)setLoading(false);}
 },[kind,status,q,assigned,date,page,revision]);
 useEffect(()=>{load();return()=>{seq.current++;};},[load]);
 async function open(row,mode){
  setError('');
  try{const r=await clientRequestsApi.get(row.id);setModal({row:r.data,mode});}
  catch(e){setError(e.message);}
 }
 if(!kind)return <p>Unknown request type.</p>;
 return <div className="space-y-3">
  <div className="flex flex-wrap items-center gap-2">
   {['Pending','Sent','Cancelled','All'].map(s=><button key={s} aria-pressed={s===status} className={s===status?primary:btn} onClick={()=>{setStatus(s);setPage(1);}}>{s}</button>)}
  </div>
  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
   <input aria-label="Search clients" placeholder="Search client, mobile or email…" className={inputCls()} value={search} onChange={e=>setSearch(e.target.value)}/>
   {isAdmin&&<Choice label="Assigned user" value={assigned} onChange={v=>{setAssigned(v);setPage(1);}} values={[{value:'',label:'All assignees'},...look.users.filter(u=>['Admin','Sales'].includes(u.role)).map(u=>({value:u.id,label:u.name}))]}/>}
   <input aria-label="Next follow-up date" type="date" className={inputCls()} value={date} onChange={e=>{setDate(e.target.value);setPage(1);}}/>
  </div>
  {error&&<p role="alert" className="text-red-600">{error}</p>}
  {loading?<p role="status">Loading requests…</p>:data&&<>
   <p className="text-xs text-gray-600">{data.total} requests</p>
   <div className={tableWrap+' overflow-auto'}><table className="w-full text-sm"><thead><tr>{['Client Name','Mobile','Source','Lead No.','Project / Requirement','Request Date','Assigned To','Next Follow-up','Status','Last Remarks','Action'].map(h=><th className={theadCls} key={h}>{h}</th>)}</tr></thead>
    <tbody>{data.data.map(r=><tr key={r.id} className="border-b border-blue-100 align-top">
     <td className="p-2 font-medium">{r.name}</td><td className="p-2">{r.mobile||'—'}</td>
     <td className="p-2">{r.source_type}</td><td className="p-2">{r.lead_id?<Link className="text-brand-700 underline" to={'/leads/'+r.lead_id}>{r.lead_no}</Link>:'—'}</td>
     <td className="max-w-xs whitespace-pre-wrap break-words p-2">{[r.project_name,r.requirement].filter(Boolean).join(' · ')||'—'}</td><td className="p-2">{fmtAt(r.requested_at)}</td><td className="p-2">{r.assigned_name||'—'}</td>
     <td className={'p-2 '+(r.next_followup_at&&r.next_followup_at< indiaNow()&&['Pending','In Progress'].includes(r.status)?'text-red-600':'')}>{fmtAt(r.next_followup_at)}</td>
     <td className="p-2">{r.status}</td><td className="whitespace-pre-wrap break-words p-2">{r.last_remarks||'—'}</td>
     <td className="p-1"><div className="flex gap-0.5">
      <button title="View" aria-label="View" className={icon} onClick={()=>open(r,'view')}><Eye size={17}/></button>
      <button title="History" aria-label="History" className={icon} onClick={()=>open(r,'history')}><History size={17}/></button>
      {['Pending','In Progress'].includes(r.status)&&<>
       <button title="Follow up" aria-label="Follow up" className={icon} onClick={()=>open(r,'followup')}><CheckSquare size={17}/></button>
       <button title={'Upload '+kind} aria-label={'Upload '+kind} className={icon} onClick={()=>open(r,'sent')}><Paperclip size={17}/></button>
      </>}
     </div></td>
    </tr>)}</tbody></table>{!data.data.length&&<p className="p-5 text-center text-gray-500">No requests found.</p>}</div>
   <div className="flex items-center gap-2"><button className={btn} disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{page} / {data.pages}</span><button className={btn} disabled={page>=data.pages} onClick={()=>setPage(p=>p+1)}>Next</button></div>
  </>}
  {modal&&<RequestModal {...modal} kind={kind} onClose={()=>setModal(null)} onSaved={()=>{setModal(null);setRevision(v=>v+1);}}/>}
 </div>;
}
function RequestModal({row:r,mode,kind,onClose,onSaved}){
 const {user}=useAuth();const toast=useToast();
 const [action,setAction]=useState(mode==='sent'?'Sent':'Follow-up'),[status,setStatus]=useState('In Progress');
 const [remarks,setRemarks]=useState(''),[next,setNext]=useState(''),[sent,setSent]=useState(()=>indiaNow().slice(0,16)),[file,setFile]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const requestKey=useRef(key()),uploaded=useRef(null);
 const editing=['sent','followup'].includes(mode);
 async function save(){
  if(busy)return;setError('');
  if(action==='Sent'&&!file){setError('Choose a document.');return;}
  if(action!=='Sent'&&!remarks.trim()){setError('Enter remarks.');return;}
  if(action==='Follow-up'&&!next){setError('Choose the next follow-up date.');return;}
  setBusy(true);
  try{
   let doc=null;
   if(action==='Sent'){
    if(!uploaded.current)uploaded.current=(await itemsApi.upload(file,'client-document')).data;
    doc=uploaded.current;
   }
   const res=await clientRequestsApi.action(r.id,{action,status,remarks,next_followup_at:next,sent_at:sent,document_path:doc?.path,document_name:doc?.name,revision:r.revision,request_key:requestKey.current});
   toast(res.message);onSaved();
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <Modal open wide="xl" title={kind+' · '+r.name} onClose={()=>!busy&&onClose()} footer={<>
  <button className={btn} disabled={busy} onClick={onClose}>Close</button>
  {editing&&<button className={primary} disabled={busy} onClick={save}>{busy?'Saving…':action==='Sent'?'Save & Mark as Sent':'Save Follow-up'}</button>}
 </>}>
  <div className="space-y-3">
   <div className="flex flex-wrap gap-x-5 gap-y-1"><span>Mobile {r.mobile||'—'}</span><span>Assigned To {r.assigned_name||'—'}</span><span>Status {r.status}</span></div>
   {error&&<p role="alert" className="text-red-600">{error}</p>}
   {editing?<fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
    {mode==='followup'&&<Field label="Action"><Choice label="Request action" value={action} onChange={setAction} values={['Follow-up','Cancelled']}/></Field>}
    {action==='Follow-up'&&<>
     <Field label="Status"><Choice label="Status" value={status} onChange={setStatus} values={['Pending','In Progress']}/></Field>
     <Field label="Next Follow-up" required><input type="datetime-local" className={inputCls()} value={next} onChange={e=>setNext(e.target.value)}/></Field>
    </>}
    {action==='Sent'&&<>
     <Field label="Document" required><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx" className={inputCls()} onChange={e=>{setFile(e.target.files?.[0]||null);uploaded.current=null;}}/></Field>
     <Field label="Sent Date" required><input type="datetime-local" className={inputCls()} value={sent} onChange={e=>setSent(e.target.value)}/></Field>
     <Field label="Sent By"><input readOnly className={inputCls()} value={user?.name||''}/></Field>
    </>}
    <Field label="Remarks" required={action!=='Sent'} className="sm:col-span-2"><textarea rows={3} className={inputCls()} value={remarks} onChange={e=>setRemarks(e.target.value)}/></Field>
   </fieldset>:<>
    <p>Source {r.source_type}{r.lead_no?' · '+r.lead_no:''}</p>
    {(r.project_name||r.requirement)&&<p className="whitespace-pre-wrap">{[r.project_name,r.requirement].filter(Boolean).join(' · ')}</p>}
    <p>Requested {fmtAt(r.requested_at)} · Next follow-up {fmtAt(r.next_followup_at)}</p>
    {r.document_path&&<a className="text-brand-700 underline" href={imageUrl(r.document_path)} target="_blank" rel="noreferrer">{r.document_name}</a>}
    <h3 className="font-semibold">History</h3>
    <div className="overflow-auto"><table className="w-full text-sm"><thead><tr>{['Date','Action','By','Remarks','Next Follow-up'].map(h=><th key={h} className={theadCls}>{h}</th>)}</tr></thead>
    <tbody>{r.history?.map(h=><tr key={h.id} className="border-b"><td className="p-2">{fmtAt(h.created_at)}</td><td className="p-2">{h.action}</td><td className="p-2">{h.actor_name}</td><td className="p-2">{h.details?.remarks||'—'} {h.details?.document_name||''}</td><td className="p-2">{fmtAt(h.details?.next_followup_at)}</td></tr>)}</tbody></table></div>
   </>}
  </div>
 </Modal>;
}
