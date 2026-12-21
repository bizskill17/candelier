import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, History, Pencil, SquareCheck, Trash2 } from 'lucide-react';
import { tasksApi, ordersApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import SearchSelect from '../../components/SearchSelect';
import BulkTaskForm from './BulkTaskForm';
import Modal from '../../components/Modal';
import { today, fmtDate } from '../../lib/util';

const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';
const button = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50';
const primary = 'rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50';
const cell = 'border border-blue-200 px-3 py-2 align-top';
const iconButton = 'inline-flex items-center justify-center rounded p-1.5 text-brand-600 hover:bg-brand-50';
const lastDate = value => value ? fmtDate(String(value).slice(0,10)) + ' ' + String(value).slice(11,16) : '—';
const heading = 'border border-blue-400 bg-brand-600 px-3 py-2 text-left text-xs font-semibold uppercase text-white';
const newKey = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function TasksPage() {
  const path = useLocation().pathname;
  const section = path.endsWith('/new') ? 'add' : path.endsWith('/log') ? 'log' : path.endsWith('/all') ? 'master' : 'pending';
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [rows, setRows] = useState([]);
  const request = useRef(0);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [view, setView] = useState('cards');
  const [q, setQ] = useState('');
  const [assignee, setAssignee] = useState('');
  const [assigner, setAssigner] = useState('');
  const [due, setDue] = useState('');
  const [status, setStatus] = useState('All');
  const [detail, setDetail] = useState(null);
  const [updating, setUpdating] = useState(null);
  const [history, setHistory] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => today().slice(0,7));

  const load = useCallback(async () => {
    const version = ++request.current;
    if (section === 'add') return;
    setError('');
    try {
      const result = section === 'log' ? await tasksApi.log() : await tasksApi.list(section === 'pending' ? { status: 'Pending' } : {});
      if (version === request.current) setRows(result.data);
    } catch (e) { if (version === request.current) { setRows([]); setError(e.message); } }
  }, [section]);
  useEffect(() => { setRows([]); setQ(''); setAssignee(''); setAssigner(''); setDue(''); setStatus('All'); load(); return () => { request.current++; }; }, [load]);
  useEffect(() => {
    ordersApi.users().then(result => setUsers(result.data)).catch(e => setError(e.message));
  }, []);
  const options = users.map(u => ({ value: u.id, label: u.name }));
  const filtered = useMemo(() => rows.filter(row => {
    const text = section === 'log' ? [row.task_name,row.action,row.actor_name,row.details] : [row.task,row.notes,row.assigned_to_name,row.assigned_by_name];
    if (q && !text.some(x => String(x || '').toLowerCase().includes(q.toLowerCase()))) return false;
    if (section === 'log') return (!assignee || String(row.actor_id) === String(assignee)) && (!status || status === 'All' || row.action === status) && (!due || String(row.created_at).slice(0,10) === due);
    return (!assignee || String(row.assigned_to) === String(assignee)) && (!assigner || String(row.assigned_by) === String(assigner)) && (!due || row.due_date === due) && (section !== 'master' || status === 'All' || row.status === status);
  }), [rows,q,section,assignee,assigner,due,status]);
  async function remove(row) {
    if (busy || !window.confirm('Delete this task and its action history? This cannot be undone.')) return;
    setBusy(true); setError('');
    try { await tasksApi.remove(row.id); setDetail(null); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  if (section === 'add') return <TaskEntry users={users} user={user} onCancel={() => navigate('/tasks/pending')} onSaved={() => navigate('/tasks/pending')} />;
  const showTask = row => setDetail(row);
  const controls = <div className="flex flex-wrap gap-2">
    <input className={input+' min-w-[200px] flex-1'} value={q} onChange={e=>setQ(e.target.value)} placeholder={section === 'log' ? 'Search task or action…' : 'Search task…'} aria-label="Search tasks" />
    <div className="w-48"><SearchSelect value={assignee} onChange={setAssignee} options={options} clearable placeholder={section === 'log' ? 'All users' : 'All assignees'} aria-label={section === 'log' ? 'User' : 'Assigned to'} /></div>
    {section !== 'log' && <div className="w-48"><SearchSelect value={assigner} onChange={setAssigner} options={options} clearable placeholder="All assigned by" aria-label="Assigned by" /></div>}
    <input className={input+' !w-auto'} type="date" value={due} onChange={e=>setDue(e.target.value)} aria-label={section === 'log' ? 'Action date' : 'Due date'} />
    {section !== 'pending' && <select className={input+' !w-auto'} value={status} onChange={e=>setStatus(e.target.value)} aria-label={section === 'log' ? 'Action' : 'Status'}>{(section === 'log' ? ['All','Created','Updated','Progress Update','Completed','Deleted'] : ['All','Pending','In Progress','Completed']).map(s=><option key={s}>{s}</option>)}</select>}
  </div>;
  return <div className="mx-auto max-w-[95rem] space-y-4">
    {section === 'pending' && <div className="flex items-center justify-end gap-2"><label htmlFor="task-view" className="text-sm font-medium">View</label><select id="task-view" className={input+' !w-auto'} value={view} onChange={e=>setView(e.target.value)}><option value="cards">Card</option><option value="table">Table</option><option value="calendar">Calendar</option></select></div>}
    {controls}
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {section === 'log' ? <div className="overflow-auto rounded-xl border border-blue-200"><table className="w-full min-w-[800px] text-sm"><thead><tr>{['Task','Action','User','Date and Time','Details'].map(x=><th className={heading} key={x}>{x}</th>)}</tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td className={cell}>{row.task_name}</td><td className={cell}>{row.action}</td><td className={cell}>{row.actor_name}</td><td className={cell}>{fmtDate(String(row.created_at).slice(0,10))} {String(row.created_at).slice(11,16)}</td><td className={cell}><ActionDetails value={row.details}/></td></tr>)}</tbody></table>{!filtered.length && <p className="p-6 text-center text-gray-500">No actions found.</p>}</div>
    : section === 'pending' && view === 'cards' ? <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Object.entries(filtered.reduce((groups,row)=>{const key=String(row.assigned_to);(groups[key] ||= []).push(row);return groups;},{})).map(([id,tasks])=><section key={id} className="overflow-hidden rounded-xl border border-blue-200 bg-gray-50"><div className="flex items-center justify-between bg-brand-600 px-3 py-2 font-semibold text-white"><span>{tasks[0].assigned_to_name || 'User'}</span><span className="rounded-full bg-white/20 px-2 text-xs">{tasks.length} tasks</span></div><div className="space-y-2 p-2">{tasks.map(row=><article key={row.id} className="rounded-lg border bg-white p-3"><button className="text-left font-semibold text-brand-700" onClick={()=>showTask(row)}>{row.task}</button><div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600"><span>Due {row.due_date ? fmtDate(row.due_date) : '—'}</span><span>By {row.assigned_by_name || '—'}</span></div>{row.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{row.notes}</p>}{row.last_update_at && <div className="mt-2 space-y-0.5 border-t pt-1.5 text-xs text-gray-600"><div className="flex flex-wrap gap-x-3"><span>Updated {lastDate(row.last_update_at)}</span><span className="font-medium">{row.last_update_status}</span></div>{row.last_update_remarks && <p className="whitespace-pre-wrap">Remarks: {row.last_update_remarks}</p>}</div>}<div className="mt-1 flex justify-end gap-1"><button type="button" title="History" aria-label="History" className={iconButton} onClick={()=>setHistory(row)}><History size={17}/></button><button type="button" title="Update" aria-label="Update" className={iconButton} onClick={()=>setUpdating(row)}><SquareCheck size={17}/></button></div></article>)}</div></section>)}</div>
    : section === 'pending' && view === 'calendar' ? <Calendar month={month} onMonth={setMonth} rows={filtered} onOpen={showTask}/>
    : <div className="overflow-auto rounded-xl border border-blue-200"><table className="w-full min-w-[1100px] text-sm"><thead><tr>{['Task','Date','Assigned By','Assigned To','Due Date','Notes','Status','Last Update Date','Last Update Status','Last Update Remarks','Actions'].map(x=><th className={heading} key={x}>{x}</th>)}</tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td className={cell}><button className="text-left text-brand-600" onClick={()=>showTask(row)}>{row.task}</button></td><td className={cell}>{fmtDate(row.task_date)}</td><td className={cell}>{row.assigned_by_name || '—'}</td><td className={cell}>{row.assigned_to_name || '—'}</td><td className={cell}>{row.due_date ? fmtDate(row.due_date) : '—'}</td><td className={cell}>{row.notes || '—'}</td><td className={cell}>{row.status}</td><td className={cell}>{lastDate(row.last_update_at)}</td><td className={cell}>{row.last_update_status || '—'}</td><td className={`${cell} whitespace-pre-wrap`}>{row.last_update_remarks || '—'}</td><td className={cell}><div className="flex gap-1"><button type="button" className={iconButton} title="View" aria-label="View" onClick={()=>showTask(row)}><Eye size={17}/></button><button type="button" className={iconButton} title="History" aria-label="History" onClick={()=>setHistory(row)}><History size={17}/></button><button type="button" className={iconButton} title="Update" aria-label="Update" onClick={()=>setUpdating(row)}><SquareCheck size={17}/></button>{section === 'master' && <button type="button" className={iconButton} title="Edit" aria-label="Edit" onClick={()=>setEdit(row)}><Pencil size={17}/></button>}{section === 'master' && isAdmin && <button type="button" className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Delete" aria-label="Delete" onClick={()=>remove(row)}><Trash2 size={17}/></button>}</div></td></tr>)}</tbody></table>{!filtered.length && <p className="p-6 text-center text-gray-500">No tasks found.</p>}</div>}
    {section === 'pending' && view === 'cards' && !filtered.length && <p className="p-6 text-center text-gray-500">No pending tasks found.</p>}
    {detail && <Modal open title="Task Details" onClose={()=>setDetail(null)}><div className="space-y-2 text-sm"><p className="text-base font-semibold">{detail.task}</p><p>Assigned by {detail.assigned_by_name || '—'}</p><p>Assigned to {detail.assigned_to_name || '—'}</p><p>Date {fmtDate(detail.task_date)}</p><p>Due {detail.due_date ? fmtDate(detail.due_date) : '—'}</p><p>Status {detail.status}</p><p>Last Update Date {lastDate(detail.last_update_at)}</p><p>Last Update Status {detail.last_update_status || '—'}</p><p className="whitespace-pre-wrap">Last Update Remarks {detail.last_update_remarks || '—'}</p>{detail.completed_at && <p>Completed by {detail.completed_by_name || '—'} on {fmtDate(detail.completed_at.slice(0,10))} {detail.completed_at.slice(11,16)}</p>}<p className="whitespace-pre-wrap">Notes {detail.notes || '—'}</p><div className="flex gap-2"><button type="button" className={iconButton} title="History" aria-label="History" onClick={()=>{setHistory(detail);setDetail(null);}}><History size={17}/></button><button type="button" className={iconButton} title="Update" aria-label="Update" onClick={()=>{setUpdating(detail);setDetail(null);}}><SquareCheck size={17}/></button></div></div></Modal>}
    {history && <TaskHistory task={history} onClose={()=>setHistory(null)} />}
    {updating && <TaskUpdate task={updating} user={user} onClose={()=>setUpdating(null)} onSaved={()=>{setUpdating(null);load();}} />}
    {edit && <Modal open wide="xl" title="Edit Task" onClose={()=>setEdit(null)}><TaskForm record={edit} users={users} user={user} onCancel={()=>setEdit(null)} onSaved={()=>{setEdit(null);load();}} /></Modal>}
  </div>;
}

function ActionDetails({ value }) {
  if (!value) return '—';
  try {
    const parsed = JSON.parse(value);
    return <div className="space-y-1">{Object.entries(parsed).map(([key,change]) => <p key={key}>{key.replaceAll('_',' ')}{change && typeof change === 'object' && 'from' in change ? `: ${change.from ?? '—'} → ${change.to ?? '—'}` : `: ${String(change ?? '—')}`}</p>)}</div>;
  } catch { return value; }
}

function TaskForm({ record, users, user, onCancel, onSaved }) {
  const [form,setForm] = useState(() => ({ task:record?.task || '', task_date:record?.task_date || today(), assigned_to:record?.assigned_to || '', due_date:record?.due_date || '', due_time:record?.due_time?.slice(0,5) || '', notes:record?.notes || '', revision:record?.revision, request_key:newKey() }));
  const [errors,setErrors] = useState({});
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const set = (key,value) => { setForm(current=>({...current,[key]:value})); setErrors(current=>({...current,[key]:undefined})); };
  const fields = [
    ['task','Task',true],['task_date','Date',true],['assigned_by','Assigned By',false],['assigned_to','Assigned To',true],
    ['due_date','Due Date',true],['notes','Notes',false],
  ];
  async function save(event) {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { if (record) await tasksApi.update(record.id,form); else await tasksApi.create(form); onSaved(); }
    catch (e) { setErrors(e.fields || {}); setError(e.message); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="mx-auto max-w-5xl space-y-4 rounded-xl border bg-white p-5">
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(([key,label,required])=><div key={key} className={key === 'task' || key === 'notes' ? 'sm:col-span-2 lg:col-span-3' : ''}>
        <label htmlFor={'task-'+key} className="mb-1 block text-sm font-medium">{label}{required && <span className="text-red-600"> *</span>}</label>
        {key === 'assigned_by' ? <p className="py-2 text-sm">{record?.assigned_by_name || user?.name}</p> : key === 'assigned_to' ? <SearchSelect id="task-assigned_to" value={form.assigned_to} onChange={v=>set(key,v)} options={users.filter(u=>u.is_active || String(u.id)===String(form.assigned_to)).map(u=>({value:u.id,label:u.name}))} placeholder="Select user" />
          : key === 'notes' || key === 'task' ? <textarea id={'task-'+key} className={input} rows={key === 'task' ? 2 : 3} value={form[key]} onChange={e=>set(key,e.target.value)} />
          : <input id={'task-'+key} className={input} type={key.endsWith('date') ? 'date' : 'time'} value={form[key]} onChange={e=>set(key,e.target.value)} />}
        {errors[key] && <p className="mt-1 text-sm text-red-600">{errors[key]}</p>}
      </div>)}
    </div>
    <div className="flex justify-end gap-2"><button type="button" className={button} onClick={onCancel}>Cancel</button><button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save Task'}</button></div>
  </form>;
}

function Calendar({ month, onMonth, rows, onOpen }) {
  const [year,mon]=month.split('-').map(Number);
  const first=new Date(year,mon-1,1).getDay();
  const days=new Date(year,mon,0).getDate();
  const grouped=rows.reduce((acc,row)=>{ if(row.due_date)(acc[row.due_date] ||= []).push(row);return acc;},{});
  const undated=rows.filter(row=>!row.due_date);
  return <div className="space-y-4"><div className="flex items-center gap-2"><label htmlFor="task-month">Month</label><input id="task-month" type="month" className={input+' !w-auto'} value={month} onChange={e=>e.target.value && onMonth(e.target.value)}/></div><div className="overflow-auto rounded-xl border"><div className="grid min-w-[700px] grid-cols-7 bg-brand-600 text-center text-sm font-semibold text-white">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=><div key={day} className="p-2">{day}</div>)}</div><div className="grid min-w-[700px] grid-cols-7">{Array.from({length:first},(_,i)=><div key={'blank'+i} className="min-h-24 border"/>) }{Array.from({length:days},(_,i)=>{const date=month+'-'+String(i+1).padStart(2,'0');return <div key={date} className="min-h-24 border p-2 text-sm"><div className="font-semibold">{i+1}</div>{(grouped[date]||[]).map(row=><button key={row.id} onClick={()=>onOpen(row)} className="mt-1 block w-full truncate rounded bg-blue-50 p-1 text-left text-brand-700">{row.task}</button>)}</div>})}</div></div>{undated.length>0 && <div className="rounded-xl border bg-white p-4"><h3 className="font-semibold">No Due Date</h3>{undated.map(row=><button key={row.id} className="mt-2 block text-left text-brand-600" onClick={()=>onOpen(row)}>{row.task}</button>)}</div>}</div>;
}

function TaskUpdate({ task, user, onClose, onSaved }) {
  const [status, setStatus] = useState(task.status === 'Completed' ? 'Completed' : 'In Progress');
  const [remarks, setRemarks] = useState('');
  const [key] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await tasksApi.progress(task.id, { status, remarks, revision: task.revision, request_key: key });
      onSaved();
    } catch (e) { setError(e.message); setErrors(e.fields || {}); }
    finally { setBusy(false); }
  }
  return <Modal open title="Update Task" onClose={()=>!busy && onClose()}>
    <form onSubmit={save} className="space-y-4">
      <p className="font-semibold">{task.task}</p>
      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div><label htmlFor="update-status" className="mb-1 block text-sm font-medium">Status *</label>
        <select id="update-status" className={input} value={status} onChange={e=>setStatus(e.target.value)}><option>In Progress</option><option>Completed</option></select>
        {errors.status && <p className="text-sm text-red-600">{errors.status}</p>}
      </div>
      <div><label htmlFor="update-remarks" className="mb-1 block text-sm font-medium">Remarks</label>
        <textarea id="update-remarks" className={input} rows={3} value={remarks} onChange={e=>setRemarks(e.target.value)} maxLength={5000}/>
        {errors.remarks && <p className="text-sm text-red-600">{errors.remarks}</p>}
      </div>
      <div><span className="mb-1 block text-sm font-medium">Update By</span><p className="text-sm">{user?.name}</p></div>
      <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>Cancel</button><button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save Update'}</button></div>
    </form>
  </Modal>;
}

function TaskHistory({ task, onClose }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active=true;
    tasksApi.history(task.id).then(result=>{if(active)setItems(result.data);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  }, [task.id]);
  return <Modal open wide="xl" title="Task History" onClose={onClose}>
    <p className="mb-3 font-semibold">{task.task}</p>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!items && !error && <p>Loading…</p>}
    {items && <div className="overflow-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr>{['Date and Time','Action','Update By','Details'].map(label=><th key={label} className={heading}>{label}</th>)}</tr></thead><tbody>{items.map(item=><tr key={item.id}><td className={cell}>{fmtDate(String(item.created_at).slice(0,10))} {String(item.created_at).slice(11,16)}</td><td className={cell}>{item.action}</td><td className={cell}>{item.actor_name}</td><td className={cell}><ActionDetails value={item.details}/></td></tr>)}</tbody></table>{!items.length && <p className="p-4 text-gray-500">No history found.</p>}</div>}
  </Modal>;
}

function TaskEntry(props) {
  const [mode,setMode]=useState('single');
  return <div className="mx-auto max-w-6xl space-y-3">
    <div className="inline-flex overflow-hidden rounded-lg border bg-white" role="group" aria-label="Task entry mode">
      {[['single','Single Task'],['bulk','Bulk Tasks']].map(([value,label])=><button key={value} type="button" aria-pressed={mode===value} onClick={()=>setMode(value)} className={'px-4 py-2 text-sm font-medium '+(mode===value?'bg-brand-600 text-white':'text-gray-700 hover:bg-gray-50')}>{label}</button>)}
    </div>
    {mode==='single' ? <TaskForm {...props}/> : <BulkTaskForm {...props}/>}
  </div>;
}
