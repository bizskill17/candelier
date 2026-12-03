import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { CircleCheck, Eye, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { inventoryApi, jobWorkApi, ordersApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { materialLabel, useCatalog } from '../../lib/catalog';
import { fmtDate, fmtQty, today } from '../../lib/util';
import { useToast } from '../../components/Toast';
import SearchSelect from '../../components/SearchSelect';
import DateInput from '../../components/DateInput';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import Pagination from '../../components/Pagination';
import { PhotoThumb } from '../../components/Photo';
import { inputCls, tableWrap, tdCls, thCls, theadCls } from '../../components/table';

const button = 'rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50';
const blank = () => ({ key: crypto.randomUUID(), category: '', variant_id: '', quantity: '' });
const label = row => materialLabel(row.material_name, row.material_code, row.color, row.size);
const userOptions = users => users.map(u => ({ value: u.id, label: u.name }));
const ErrorText = ({ error }) => error ? <p role="alert" className="my-3 text-sm text-red-600">{error}</p> : null;

export default function JobWorkPage() {
  const { pathname } = useLocation();
  if (pathname === '/job-work/new') return <AddForm />;
  if (!['/job-work/pending', '/job-work/all'].includes(pathname)) return <Navigate to="/job-work/pending" replace />;
  return <JobWorkList key={pathname} pending={pathname.endsWith('/pending')} />;
}

function HeaderFields({ date, setDate, recipient, setRecipient, issuer, setIssuer, users, max = today() }) {
  return <div className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-2 lg:grid-cols-3">
    <div>Date *<DateInput aria-label="Issue date" value={date} max={max} onChange={setDate} /></div>
    <label>Issued To *<input aria-label="Issued To" required maxLength={255} value={recipient} onChange={e => setRecipient(e.target.value)} className={inputCls()} placeholder="Enter recipient name" /></label>
    <div>Issued By *<SearchSelect aria-label="Issued By" value={issuer} options={userOptions(users)} onChange={setIssuer} /></div>
  </div>;
}

function AddForm() {
  const { user } = useAuth();
  const cat = useCatalog();
  const navigate = useNavigate();
  const toast = useToast();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(today);
  const [recipient, setRecipient] = useState('');
  const [issuer, setIssuer] = useState(user.id);
  const [users, setUsers] = useState([]);
  const [stock, setStock] = useState([]);
  const [rows, setRows] = useState(() => [blank()]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [u, s] = await Promise.all([ordersApi.users(), inventoryApi.list({ only: 'instock' })]);
      setUsers(u.data.filter(x => Number(x.is_active)));
      setStock(s.data.filter(x => x.available > 0));
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const update = (key, patch) => setRows(old => old.map(r => r.key === key ? { ...r, ...patch } : r));
  async function submit(e) {
    e.preventDefault(); setError('');
    if (!date || !recipient.trim() || !issuer || !rows.length) { setError('Enter the date, recipient, issuer and at least one material.'); return; }
    const seen = new Set();
    for (const row of rows) {
      const v = stock.find(x => String(x.id) === String(row.variant_id));
      if (!v || !(Number(row.quantity) > 0)) { setError('Choose each material and enter Quantity Out.'); return; }
      if (seen.has(String(v.id))) { setError('Each material may appear only once.'); return; }
      if (Number(row.quantity) > v.available) { setError(`${label(v)}: only ${fmtQty(v.available)} ${v.unit} available to issue.`); return; }
      seen.add(String(v.id));
    }
    setBusy(true);
    try {
      const r = await jobWorkApi.create({ request_key: requestKey, issue_date: date, issued_to: recipient, issued_by: issuer, lines: rows.map(r => ({ variant_id: r.variant_id, quantity: r.quantity })) });
      toast(r.message); navigate('/job-work/pending');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={busy || loading} className="min-w-0 space-y-4">
      <HeaderFields {...{ date, setDate, recipient, setRecipient, issuer, setIssuer, users }} />
      <div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-sm"><thead className={theadCls}><tr>
        {['#', 'Material Category', 'Material', 'Photo', 'Available to Issue', 'Quantity Out', 'Unit', 'Action'].map(h => <th className={thCls} key={h}>{h}</th>)}
      </tr></thead><tbody>{rows.map((row, index) => {
        const v = stock.find(x => String(x.id) === String(row.variant_id));
        const choices = stock.filter(x => String(cat.material(x.material_id)?.category_id) === String(row.category) && Number(cat.material(x.material_id)?.is_active) && !rows.some(other => other.key !== row.key && String(other.variant_id) === String(x.id)));
        return <tr key={row.key}>
          <td className={tdCls}>{index + 1}</td>
          <td className={`${tdCls} min-w-[190px]`}><SearchSelect aria-label={`Category, row ${index + 1}`} options={cat.categories.filter(c => Number(c.is_active)).map(c => ({ value: c.id, label: c.name }))} value={row.category} onChange={category => update(row.key, { category, variant_id: '' })} /></td>
          <td className={`${tdCls} min-w-[300px]`}><SearchSelect aria-label={`Material, row ${index + 1}`} options={choices.map(x => ({ value: x.id, label: cat.labelOfVariant(x.id, x) }))} value={row.variant_id} onChange={variant_id => update(row.key, { variant_id })} /></td>
          <td className={tdCls}><PhotoThumb path={cat.material(v?.material_id)?.photo_path} title={v?.material_name} /></td>
          <td className={tdCls}>{v ? fmtQty(v.available) : '—'}</td>
          <td className={tdCls}><input aria-label={`Quantity Out, row ${index + 1}`} type="number" min="0.001" step="0.001" max={v?.available} required value={row.quantity} className={inputCls()} onChange={e => update(row.key, { quantity: e.target.value })} /></td>
          <td className={tdCls}>{v?.unit || '—'}</td>
          <td className={tdCls}><button type="button" aria-label={`Remove row ${index + 1}`} onClick={() => setRows(old => old.filter(r => r.key !== row.key))}><Trash2 size={16} /></button></td>
        </tr>;
      })}</tbody></table></div><button type="button" className="p-3 text-brand-600" disabled={rows.length >= 500} onClick={() => setRows(old => [...old, blank()])}>+ Add Row</button></div>
      <div className="flex justify-end gap-3"><button type="button" className="btn-dismiss px-4" onClick={() => navigate('/job-work/pending')}>Cancel</button><button className={button}>{busy ? 'Saving…' : 'Save Job Worked'}</button></div>
    </fieldset>
    {loading && <p role="status">Loading stock…</p>}
    <ErrorText error={error} />
    {error && <button type="button" disabled={busy || loading} className="text-brand-600" onClick={load}>Refresh stock and users</button>}
  </form>;
}

function JobWorkList({ pending }) {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ data: [], page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const timer = setTimeout(() => jobWorkApi.list({ view: pending ? 'pending' : 'all', page, q, from, to })
      .then(r => { if (active) setData(r); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }), 200);
    return () => { active = false; clearTimeout(timer); };
  }, [pending, page, q, from, to, revision]);
  async function open(id, mode) {
    setBusy(true); setError('');
    try { const r = await jobWorkApi.get(id); setDialog({ doc: r.data, mode }); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const saved = message => { toast(message); setDialog(null); setRevision(r => r + 1); };
  async function remove() {
    setBusy(true); setError('');
    try { const r = await jobWorkApi.remove(deleting.doc_id); toast(r.message); setDeleting(null); setRevision(r => r + 1); }
    catch (e) { setDeleting(null); setError(e.message); } finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[240px] flex-1">Search<input aria-label="Search job work" className={inputCls()} placeholder="Recipient, material, code or job work no…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} /></label>
      <div>From<DateInput aria-label="From date" value={from} max={to || today()} onChange={v => { setFrom(v); setPage(1); }} /></div>
      <div>To<DateInput aria-label="To date" value={to} min={from} max={today()} onChange={v => { setTo(v); setPage(1); }} /></div>
      <button type="button" aria-label="Refresh job work" disabled={busy} className="rounded-lg border bg-white p-2" onClick={() => setRevision(r => r + 1)}><RefreshCw size={20} /></button>
      <Link className={button} to="/job-work/new">+ Add Form</Link>
    </div>
    <ErrorText error={error} />
    <div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[1450px] text-sm"><thead className={theadCls}><tr>
      {['Job Work No.', 'Date', 'Issued To', 'Issued By', 'Category', 'Material', 'Photo', 'Quantity Out', 'Returned', 'Pending', 'Unit', 'Status', 'Action'].map(h => <th className={thCls} key={h}>{h}</th>)}
    </tr></thead><tbody>{loading ? <tr><td colSpan={13} className="p-6 text-center" role="status">Loading…</td></tr> : data.data.length ? data.data.map((r, index) => <Fragment key={r.id}>
      {pending && (index === 0 || r.issued_to.trim().toLowerCase() !== data.data[index-1].issued_to.trim().toLowerCase()) && <tr className="bg-blue-50"><th colSpan={13} className="py-2 text-left text-blue-900"><span className="sticky left-0 px-3">Issued To · {r.issued_to}</span></th></tr>}
      <tr>
      <td className={tdCls}>{r.job_work_no}</td><td className={tdCls}>{fmtDate(r.issue_date)}</td><td className={tdCls}>{r.issued_to}</td><td className={tdCls}>{r.issued_by_name}</td><td className={tdCls}>{r.category_name}</td>
      <td className={`${tdCls} min-w-[300px]`}>{label(r)}</td><td className={tdCls}><PhotoThumb path={r.photo_path} title={label(r)} /></td>
      <td className={tdCls}>{fmtQty(r.quantity)}</td><td className={tdCls}>{fmtQty(r.returned_qty)}</td><td className={tdCls}>{fmtQty(r.pending_qty)}</td><td className={tdCls}>{r.unit}</td>
      <td className={tdCls}><span className={r.status === 'Returned' ? 'text-green-700' : r.status === 'Partially Returned' ? 'text-amber-700' : ''}>{r.status}</span></td>
      <td className={tdCls}><div className="flex gap-3">
        <button disabled={busy} type="button" title="View details and return history" aria-label={`View ${r.job_work_no}`} onClick={() => open(r.doc_id, 'view')}><Eye size={17} /></button>
        {r.pending_qty > 0 && <button disabled={busy} type="button" title="Update received return" aria-label={`Receive return for ${r.job_work_no}`} className="text-brand-600" onClick={() => open(r.doc_id, 'return')}><CircleCheck size={17} /></button>}
        {isAdmin && <><button disabled={busy} type="button" title="Edit" aria-label={`Edit ${r.job_work_no}`} onClick={() => open(r.doc_id, 'edit')}><Pencil size={17} /></button><button disabled={busy} type="button" title="Delete" aria-label={`Delete ${r.job_work_no}`} className="text-red-600" onClick={() => setDeleting(r)}><Trash2 size={17} /></button></>}
      </div></td>
    </tr></Fragment>) : <tr><td colSpan={13} className="p-6 text-center text-gray-500">{pending ? 'No materials pending return.' : 'No job work records.'}</td></tr>}</tbody></table></div>
      <Pagination page={data.page} pages={data.pages} total={data.total} setPage={setPage} />
    </div>
    {dialog && <JobWorkDialog {...dialog} onClose={() => setDialog(null)} onSaved={saved} />}
    <ConfirmDialog open={Boolean(deleting)} title={`Delete ${deleting?.job_work_no}?`} message="This deletes the whole issue and its return history, reversing all associated stock movements." busy={busy} onCancel={() => { if (!busy) setDeleting(null); }} onConfirm={remove} />
  </div>;
}

function JobWorkDialog({ doc, mode, onClose, onSaved }) {
  const { user } = useAuth();
  const [returnRemarks, setReturnRemarks] = useState({});
  const [requestKey] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(mode === 'return' ? today : () => doc.issue_date);
  const [recipient, setRecipient] = useState(doc.issued_to);
  const [issuer, setIssuer] = useState(doc.issued_by);
  const [users, setUsers] = useState([{ id: doc.issued_by, name: doc.issued_by_name }]);
  const [quantities, setQuantities] = useState(() => Object.fromEntries(doc.lines.map(l => [l.id, mode === 'edit' ? l.quantity : ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mode === 'edit') ordersApi.users().then(r => setUsers(r.data.filter(u => Number(u.is_active) || String(u.id) === String(doc.issued_by)))).catch(e => setError(e.message));
  }, [mode, doc.issued_by]);
  async function save(e) {
    e.preventDefault(); setError('');
    if (!date) { setError('Enter a valid date.'); return; }
    const lines = doc.lines.filter(l => mode === 'edit' || Number(quantities[l.id]) > 0).map(l => ({ line_id: l.id, quantity: quantities[l.id], ...(mode === 'return' ? { return_remarks: returnRemarks[l.id] || '' } : {}) }));
    if (!lines.length) { setError('Enter at least one quantity to return.'); return; }
    setBusy(true);
    try {
      const r = mode === 'return'
        ? await jobWorkApi.receive(doc.id, { request_key: requestKey, return_date: date, lines })
        : await jobWorkApi.update(doc.id, { issue_date: date, issued_to: recipient, issued_by: issuer, lines });
      onSaved(r.message);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const editable = mode !== 'view';
  const rows = mode === 'return' ? doc.lines.filter(l => l.pending_qty > 0) : doc.lines;
  return <Modal open wide="xl" title={`${mode === 'return' ? 'Receive Return' : mode === 'edit' ? 'Edit Job Worked' : 'Job Worked'} — ${doc.job_work_no}`} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-4"><fieldset disabled={busy} className="min-w-0 space-y-4">
      {mode === 'edit' ? <HeaderFields {...{ date, setDate, recipient, setRecipient, issuer, setIssuer, users }} /> : <div className="flex flex-wrap gap-x-8 gap-y-2"><span><b>Date:</b> {fmtDate(doc.issue_date)}</span><span><b>Issued To:</b> {doc.issued_to}</span><span><b>Issued By:</b> {doc.issued_by_name}</span></div>}
      {mode === 'return' && <div className="grid gap-3 sm:grid-cols-2"><div>Return Date *<DateInput aria-label="Return date" value={date} onChange={setDate} min={doc.issue_date} max={today()} /></div>
        <label>Return By<input className={inputCls()} readOnly value={user.name} /></label>
      </div>}
      <div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[740px] text-sm"><thead className={theadCls}><tr>
        {['Material', 'Quantity Out', 'Returned', 'Pending', 'Unit', ...(mode === 'return' ? ['Return Now', 'Return Remarks'] : editable ? ['Correct Quantity Out'] : [])].map(h => <th key={h} className={thCls}>{h}</th>)}
      </tr></thead><tbody>{rows.map(l => <tr key={l.id}>
        <td className={`${tdCls} min-w-[260px]`}>{label(l)}</td><td className={tdCls}>{fmtQty(l.quantity)}</td><td className={tdCls}>{fmtQty(l.returned_qty)}</td><td className={tdCls}>{fmtQty(l.pending_qty)}</td><td className={tdCls}>{l.unit}</td>
        {editable && <td className={tdCls}><input aria-label={`${mode === 'return' ? 'Return' : 'Quantity Out'} ${label(l)}`} type="number" step="0.001" min={mode === 'return' ? '0' : Math.max(0.001, l.returned_qty)} max={mode === 'return' ? l.pending_qty : undefined} required={mode === 'edit'} value={quantities[l.id]} className={inputCls()} onChange={e => setQuantities(old => ({ ...old, [l.id]: e.target.value }))} /></td>}
        {mode === 'return' && <td className={tdCls}><textarea aria-label={`Return remarks for ${label(l)}`} className={inputCls()} rows={2} maxLength={2000} value={returnRemarks[l.id] || ''} onChange={e => setReturnRemarks(old => ({ ...old, [l.id]: e.target.value }))} /></td>}
      </tr>)}</tbody></table></div></div>
      {mode === 'view' && <><h3 className="font-semibold">Return History</h3><div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead className={theadCls}><tr>{['Return Date', 'Material', 'Quantity', 'Unit', 'Return By', 'Return Remarks'].map(h => <th className={thCls} key={h}>{h}</th>)}</tr></thead><tbody>
        {doc.returns.length ? doc.returns.map(r => <tr key={`${r.id}-${r.line_id}`}><td className={tdCls}>{fmtDate(r.return_date)}</td><td className={`${tdCls} min-w-[260px]`}>{label(r)}</td><td className={tdCls}>{fmtQty(r.quantity)}</td><td className={tdCls}>{r.unit}</td><td className={tdCls}>{r.returned_by_name}</td><td className={`${tdCls} whitespace-pre-wrap`}>{r.return_remarks || '—'}</td></tr>) : <tr><td colSpan={6} className="p-5 text-center text-gray-500">No returns received.</td></tr>}
      </tbody></table></div></div></>}
      <ErrorText error={error} />
      <div className="flex justify-end gap-3"><button type="button" className="btn-dismiss px-4 py-2" onClick={onClose}>{editable ? 'Cancel' : 'Close'}</button>{editable && <button className={button}>{busy ? 'Saving…' : mode === 'return' ? 'Save Return' : 'Save Changes'}</button>}</div>
    </fieldset></form>
  </Modal>;
}
