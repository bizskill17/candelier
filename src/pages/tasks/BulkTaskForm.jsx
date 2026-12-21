import { useRef, useState } from 'react';
import { Download, Upload, Plus, Trash2 } from 'lucide-react';
import { tasksApi } from '../../api/client';
import SearchSelect from '../../components/SearchSelect';
import { today } from '../../lib/util';
import { downloadTaskTemplate, readTaskWorkbook } from './taskWorkbook';

const input='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';
const button='inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50';
const primary='rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50';
const key=()=>globalThis.crypto?.randomUUID?.() || Date.now()+'-'+Math.random().toString(36).slice(2);
const blank=()=>({key:key(),task:'',assigned_to:'',due_date:'',notes:''});
function validDate(s) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s||'')) return false;
  const d=new Date(s+'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0,10)===s;
}
export default function BulkTaskForm({ users, user, onCancel, onSaved }) {
  const [date,setDate]=useState(today);
  const [rows,setRows]=useState(()=>[blank(),blank(),blank()]);
  const [errors,setErrors]=useState({});
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const fileRef=useRef(null);
  const options=users.filter(u=>u.is_active).map(u=>({value:u.id,label:u.name}));
  function change(id,field,value) {
    setRows(list=>list.map(r=>r.key===id ? {...r,[field]:value,...(field==='assigned_to'?{importName:''}:{})} : r));
    setErrors(old=>({...old,[id]:undefined}));
  }
  async function upload(file) {
    if(!file || busy) return;
    setBusy(true);setMessage('');
    try {
      const data=await readTaskWorkbook(file,users);
      if(!data.length) throw Error('The worksheet contains no tasks.');
      const imported=data.map(r=>({...blank(),...r}));
      setRows(old=>[...old.filter(r=>r.task.trim()||r.assigned_to||r.due_date||r.notes.trim()),...imported]);
      setErrors({});
      setMessage('Imported '+imported.length+' rows. Review the details before saving.');
    } catch(e) {setMessage(e.message || 'Unable to read Excel file.');}
    finally {setBusy(false);if(fileRef.current)fileRef.current.value='';}
  }
  async function save(e) {
    e.preventDefault();
    if(busy) return;
    setMessage('');
    if(!validDate(date)) {setMessage('Enter a valid date.');return;}
    const active=rows.filter(r=>r.task.trim()||r.assigned_to||r.due_date||r.notes.trim()||r.importName);
    if(!active.length) {setMessage('Enter at least one task.');return;}
    const issues={};
    active.forEach(r=>{
      const fields={};
      if(!r.task.trim()||r.task.trim().length>500) fields.task='Enter a task of up to 500 characters.';
      if(!r.assigned_to) fields.assigned_to=r.importName?'User not matched: '+r.importName:'Select a user.';
      if(!validDate(r.due_date)) fields.due_date='Enter a valid due date.';
      if(r.notes.length>5000) fields.notes='Keep notes under 5000 characters.';
      if(Object.keys(fields).length) issues[r.key]=fields;
    });
    setErrors(issues);
    if(Object.keys(issues).length) {setMessage('Please fix the highlighted rows.');return;}
    setBusy(true);
    const saved=new Set();
    const failures={};
    try {
      for(const r of active) {
        try {
          await tasksApi.create({task:r.task.trim(),task_date:date,assigned_to:r.assigned_to,due_date:r.due_date,notes:r.notes,request_key:r.key});
          saved.add(r.key);
        } catch(err) {
          failures[r.key]={...(err.fields||{}),general:err.message || 'Unable to save. Retry this row.'};
        }
      }
      if(saved.size===active.length) {onSaved();return;}
      setRows(old=>old.filter(r=>!saved.has(r.key)));
      setErrors(failures);
      setMessage(saved.size+' task(s) saved. Review and retry the remaining rows.');
    } finally {setBusy(false);}
  }
  const fieldError=(r,f)=>errors[r.key]?.[f] && <p className="mt-1 text-xs text-red-600">{errors[r.key][f]}</p>;
  return <form onSubmit={save} className="mx-auto max-w-6xl space-y-5 rounded-xl border bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Bulk Task Entry</h2><p className="text-sm text-gray-600">Enter multiple tasks or import an Excel template.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={downloadTaskTemplate} disabled={busy}><Download size={16}/> Download Template</button>
        <button type="button" className={button} onClick={()=>fileRef.current?.click()} disabled={busy}><Upload size={16}/> Upload Excel</button>
        <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e=>upload(e.target.files?.[0])}/>
      </div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Date *<input type="date" required className={input+' mt-1'} value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
      <div className="text-sm font-medium">Assigned By<p className="mt-1 rounded-lg bg-gray-100 px-3 py-2 font-normal">{user?.name || '—'}</p></div>
    </div>
    {message && <p role="status" className="rounded-lg border bg-blue-50 p-3 text-sm">{message}</p>}
    <div className="overflow-auto rounded-xl border border-blue-200">
      <table className="w-full min-w-[850px] text-sm">
        <thead><tr>{['#','Task *','Assigned To *','Due Date *','Notes','Action'].map(h=><th key={h} className="bg-brand-600 px-3 py-2 text-left text-white">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r,i)=><tr key={r.key} className="border-b border-blue-100 align-top">
          <td className="p-3">{i+1}</td>
          <td className="w-[30%] p-2"><textarea rows={2} aria-label={'Task row '+(i+1)} className={input} value={r.task} disabled={busy} onChange={e=>change(r.key,'task',e.target.value)}/>{fieldError(r,'task')}</td>
          <td className="w-[22%] p-2"><SearchSelect aria-label={'Assigned To row '+(i+1)} options={options} value={r.assigned_to} disabled={busy} onChange={v=>change(r.key,'assigned_to',v)} placeholder="Select user" error={!!errors[r.key]?.assigned_to}/>{fieldError(r,'assigned_to')}</td>
          <td className="w-[19%] p-2"><input type="date" aria-label={'Due Date row '+(i+1)} className={input} value={r.due_date} disabled={busy} onChange={e=>change(r.key,'due_date',e.target.value)}/>{fieldError(r,'due_date')}</td>
          <td className="w-[23%] p-2"><textarea rows={2} aria-label={'Notes row '+(i+1)} className={input} value={r.notes} disabled={busy} onChange={e=>change(r.key,'notes',e.target.value)}/>{fieldError(r,'notes')}</td>
          <td className="p-2"><button type="button" title="Remove row" aria-label={'Remove row '+(i+1)} className="rounded p-2 text-red-600 hover:bg-red-50" disabled={busy} onClick={()=>setRows(old=>old.length===1?[blank()]:old.filter(x=>x.key!==r.key))}><Trash2 size={17}/></button></td>
          {errors[r.key]?.general && <td className="p-2 text-red-600">{errors[r.key].general}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" className={button} disabled={busy} onClick={()=>setRows(old=>[...old,blank()])}><Plus size={16}/> Add Row</button>
      <div className="flex gap-2"><button type="button" className={button} disabled={busy} onClick={onCancel}>Cancel</button><button type="submit" className={primary} disabled={busy}>{busy?'Saving…':'Save Tasks'}</button></div>
    </div>
  </form>;
}
