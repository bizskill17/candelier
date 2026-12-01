import Pagination, { usePagination } from '../../components/Pagination';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Search, Upload, Download, Trash2 } from 'lucide-react';
import { materialsApi, api as mastersApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import { useCatalog } from '../../lib/catalog';
import MaterialPhoto from '../../components/MaterialPhoto';
import { PhotoThumb } from '../../components/Photo';
import Toggle from '../../components/Toggle';
import SearchSelect from '../../components/SearchSelect';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import { tableWrap, theadCls, thCls, tdCls, inputCls } from '../../components/table';
import { parseMaterialCsv } from '../../lib/materialCsv';
import { parseMaterialXlsx } from '../../lib/materialXlsx';
import { itemsApi } from '../../api/client';
import { shrinkImage } from '../../components/Photo';

const UNITS = ['Nos', 'Pcs', 'Set', 'Pair', 'Mtr', 'Ft', 'Kg', 'g', 'Box', 'Pkt', 'Roll', 'Coil', 'Ltr'];
export default function MaterialsPage() {
  const { canEdit, canCreateStock, isAdmin } = useAuth();
  const toast = useToast();
  const cat = useCatalog();
  const [clearing, setClearing] = useState(null); // { text, busy, error }: typed confirmation before deleting every material
  const file = useRef(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [upload, setUpload] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setError(''); materialsApi.list().then((r) => setRows(r.data)).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);
  const refresh = () => { load(); cat.refresh(); };
  const toggle = async (m) => { try { const r = await materialsApi.setStatus(m.id, !m.is_active); toast(r.message); refresh(); } catch (e) { toast(e.message, 'error'); } };
  const template = () => {
    const blob = new Blob(['\uFEFFName,Code,Colour,Size,Category,Photo,Unit,Opening Qty\r\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'materials-template.csv'; a.click(); URL.revokeObjectURL(url);
  };
  const readUpload = async (e) => {
    const selected = e.target.files?.[0]; e.target.value = '';
    if (!selected) return;
    try {
      if (/\.xlsx$/i.test(selected.name)) {
        if (selected.size > 60 * 1024 * 1024) throw new Error('Use an Excel file up to 60 MB.');
        const data = parseMaterialXlsx(await selected.arrayBuffer());
        const glass = cat.categories.find((c) => Number(c.is_active) && c.name.toLowerCase() === 'glass');
        setUpload({ rows: data.rows, errors: Object.fromEntries(data.problems.map((p, i) => [`Check ${i + 1}`, p])), blocked: data.problems.length > 0, excel: true, needCategory: !data.hasCategory, category_id: glass?.id || '', progress: '' });
      } else {
        if (selected.size > 1024 * 1024) throw new Error('Use a CSV file up to 1 MB.');
        setUpload({ rows: parseMaterialCsv(await selected.text()), errors: {} });
      }
    } catch (err) { toast(err.message, 'error'); }
  };
  const importRows = async () => {
    if (upload.needCategory && !upload.category_id) { setUpload((u) => ({ ...u, errors: { Category: 'Choose the category for these materials.' } })); return; }
    setBusy(true);
    try {
      const rows = upload.rows;
      // Photos go up first, two at a time; a retry skips the ones already uploaded.
      const pending = rows.filter((r) => r.image && !r.photo_path);
      let done = rows.filter((r) => r.image).length - pending.length; const total = done + pending.length; let next = 0; let failed = false;
      const worker = async () => {
        while (next < pending.length) {
          const row = pending[next++];
          // Shared hosting sometimes refuses a request when several arrive together: wait and try again.
          for (let attempt = 1; !row.photo_path; attempt++) {
            if (failed) return;
            try { row.photo_path = (await itemsApi.upload(await shrinkImage(row.image))).data.path; }
            catch (e) {
              const retry = attempt < 5 && (e.status === 0 || e.status >= 500 || e.status === 429);
              if (!retry) { failed = true; throw Object.assign(new Error(e.message), { fields: { [`Row ${row.row}`]: `Photo could not be uploaded: ${e.message} Click Import again to continue from here.` } }); }
              await new Promise((ok) => setTimeout(ok, 1500 * attempt));
            }
          }
          setUpload((u) => ({ ...u, progress: `Uploading photos ${++done} of ${total}…` }));
        }
      };
      if (pending.length) await Promise.all([worker(), worker()]);
      setUpload((u) => ({ ...u, progress: 'Saving materials…' }));
      const category = upload.needCategory ? cat.categories.find((c) => String(c.id) === String(upload.category_id))?.name : null;
      const r = await materialsApi.bulk(rows.map(({ image, row, ...m }) => (category ? { ...m, category } : m)));
      toast(r.message); setUpload(null); refresh();
    }
    catch (e) { setUpload((u) => ({ ...u, progress: '', errors: e.fields || { Import: e.message } })); }
    finally { setBusy(false); }
  };
  const clearAll = async () => {
    setClearing((c) => ({ ...c, busy: true, error: '' }));
    try { const r = await materialsApi.clear(clearing.text.trim()); toast(r.message); setClearing(null); refresh(); }
    catch (e) { setClearing((c) => ({ ...c, busy: false, error: e.fields?.confirm || e.message })); }
  };
  const q = search.trim().toLowerCase();
  const list = (rows || []).filter((m) => `${m.material_code || ''} ${m.name} ${m.color || ''} ${m.size || ''} ${m.category_name} ${m.unit}`.toLowerCase().includes(q));
  const pagination = usePagination(list, q);
  return <div className="mx-auto max-w-6xl space-y-4">
    <div className="flex flex-wrap gap-2">
      <label className="flex min-w-52 flex-1 items-center gap-2 rounded-lg border bg-white px-3 py-2"><Search size={16} /><input aria-label="Search materials" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, material, size or category…" className="w-full text-sm outline-none" /></label>
      {canCreateStock && <><button onClick={template} className="flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm"><Download size={15} /> Template</button><button onClick={() => file.current.click()} className="flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-sm"><Upload size={15} /> Bulk Upload</button><input ref={file} type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={readUpload} /><button onClick={() => setEditing({})} className="flex items-center gap-1 rounded-lg bg-brand-600 px-4 py-2 text-sm text-white"><Plus size={16} /> Add</button></>}
      {isAdmin && rows?.length > 0 && <button onClick={() => setClearing({ text: '', error: '' })} className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-red-700"><Trash2 size={15} /> Clear All</button>}
    </div>
    <div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-sm"><thead className={theadCls}><tr>{['Material Code', 'Photo', 'Material Category', 'Material', 'Color', 'Size', 'Opening Qty', 'Unit', 'Status', 'Action'].map((t) => <th key={t} className={`${thCls} ${t === 'Opening Qty' ? 'text-right' : ''}`}>{t}</th>)}</tr></thead><tbody>
      {error && <tr><td colSpan={10} className={`${tdCls} text-red-600`}>{error} <button onClick={load}>Retry</button></td></tr>}
      {!rows && !error && <tr><td colSpan={10} className={tdCls}>Loading…</td></tr>}
      {rows && !list.length && <tr><td colSpan={10} className={`${tdCls} py-10 text-center text-gray-500`}>No materials found.</td></tr>}
      {pagination.rows.map((m) => <tr key={m.id}><td className={tdCls}>{m.material_code || <span className="text-xs text-amber-700">Code required</span>}</td><td className={tdCls}>{m.photo_path ? <PhotoThumb path={m.photo_path} title={m.name}/> : <span className="text-xs text-amber-700">Photo pending</span>}</td><td className={tdCls}>{m.category_name}</td><td className={`${tdCls} font-medium`}>{m.name}</td><td className={tdCls}>{m.color || '—'}</td><td className={tdCls}>{m.size || '—'}</td><td className={`${tdCls} text-right tabular-nums`}>{Number(m.opening_qty) || 0}</td><td className={tdCls}>{m.unit}</td><td className={tdCls}><Toggle checked={m.is_active} onChange={() => toggle(m)} disabled={!canEdit} label={m.is_active ? 'Active' : 'Inactive'} /></td><td className={tdCls}><button onClick={() => setEditing(m)} className="inline-flex items-center gap-1 text-brand-600"><Pencil size={14} /> {canEdit ? 'Edit' : 'Open'}</button></td></tr>)}
    </tbody></table></div><Pagination {...pagination} /></div>
    {editing && <MaterialForm material={editing} readOnly={editing.id ? !canEdit : !canCreateStock} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    {clearing && <Modal open title="Clear All Materials" onClose={() => !clearing.busy && setClearing(null)} footer={<><button disabled={clearing.busy} onClick={() => setClearing(null)} className="rounded-lg border px-3 py-2">Cancel</button><button disabled={clearing.busy || clearing.text.trim() !== 'DELETE ALL MATERIALS'} onClick={clearAll} className="btn-dismiss px-3 py-2 disabled:opacity-50">{clearing.busy ? 'Deleting…' : 'Delete everything'}</button></>}>
      <p className="text-sm text-gray-700">This deletes all {rows?.length} materials and every record that uses them: BOQs, bookings, Material In, material issues, damage, samples, opening quantities and inventory. Orders stay, with their BOQ back to Pending. This cannot be undone.</p>
      <label htmlFor="clear-confirm" className="mb-1 mt-4 block text-sm">Type <strong>DELETE ALL MATERIALS</strong> to confirm</label>
      <input id="clear-confirm" autoComplete="off" value={clearing.text} onChange={(e) => setClearing({ ...clearing, text: e.target.value, error: '' })} className={inputCls(clearing.error)} />
      {clearing.error && <p role="alert" className="mt-1 text-xs text-red-600">{clearing.error}</p>}
    </Modal>}
    {upload && <Modal open wide title="Import Materials" onClose={() => !busy && setUpload(null)} footer={<><button disabled={busy} onClick={() => setUpload(null)} className="btn-dismiss px-3 py-2">Cancel</button><button disabled={busy || upload.blocked} onClick={importRows} className="rounded-lg bg-brand-600 px-4 py-2 text-white disabled:opacity-50">{busy ? (upload.progress || 'Importing…') : `Import ${upload.rows.length} materials`}</button></>}>
      <p className="mb-3 text-sm text-gray-600">Create the categories first. Unit must be one of: {UNITS.join(', ')}. Up to 500 rows per upload. Every row requires a unique Material Code. Photos can be added later by editing the material. Size and Opening Qty are optional; an Opening Qty goes into Inventory.</p>
      {upload.excel && <p className="mb-3 text-sm text-gray-600">Excel file: {upload.rows.filter((r) => r.image).length} of {upload.rows.length} rows have a photo. Rows without a Unit are saved as Pcs.</p>}
      {upload.needCategory && <div className="mb-3 max-w-xs"><label htmlFor="upload-category" className="mb-1 block text-sm">Material Category for all rows <span className="text-red-500">*</span></label><SearchSelect id="upload-category" options={cat.categories.filter((c) => Number(c.is_active)).map((c) => ({ value: c.id, label: c.name }))} value={upload.category_id} onChange={(v) => setUpload((u) => ({ ...u, category_id: v, errors: {} }))} disabled={busy} placeholder="Select material category" /></div>}
      {Object.entries(upload.errors).map(([row, message]) => <p key={row} className="text-sm text-red-600">{row}: {message}</p>)}
      <div className="max-h-80 overflow-auto"><table className="w-full text-sm"><thead><tr><th>Row</th><th>Material Code</th><th>Material Category</th><th>Material Name</th><th>Color</th><th>Size</th><th>Unit</th><th>Opening Qty</th></tr></thead><tbody>{upload.rows.map((r, i) => <tr key={i}><td className={tdCls}>{r.row || i + 2}</td><td className={tdCls}>{r.material_code}</td><td className={tdCls}>{r.category || (upload.needCategory ? cat.categories.find((c) => String(c.id) === String(upload.category_id))?.name : '') || '—'}</td><td className={tdCls}>{r.name}</td><td className={tdCls}>{r.color || '—'}</td><td className={tdCls}>{r.size || '—'}</td><td className={tdCls}>{r.unit}</td><td className={tdCls}>{r.opening_qty || '—'}</td></tr>)}</tbody></table></div>
    </Modal>}
  </div>;
}
export function MaterialForm({ material, readOnly, onClose, onSaved }) {
  const cat = useCatalog(); const toast = useToast();
  const [f, setF] = useState({ material_code: material.material_code || '', photo_path: material.photo_path || '', name: material.name || '', color: material.color || '', size: material.size || '', opening_qty: material.id ? String(Number(material.opening_qty) || 0) : '', category_id: material.category_id || '', unit: material.unit || 'Pcs' });
  const [photoBusy, setPhotoBusy] = useState(false);
  const [quickCat, setQuickCat] = useState(null); // { name, error, busy }: add a category without leaving the form
  const addCategory = async () => {
    if (!quickCat?.name.trim() || quickCat.busy) return;
    setQuickCat((q) => ({ ...q, busy: true, error: '' }));
    try {
      const r = await mastersApi.create('material_categories', { name: quickCat.name.trim() });
      await cat.refresh();
      setF((x) => ({ ...x, category_id: r.data.id }));
      setErrors((e) => ({ ...e, category_id: undefined }));
      toast(r.message);
      setQuickCat(null);
    } catch (e) { setQuickCat((q) => ({ ...q, busy: false, error: e.fields?.name || e.message })); }
  };
  const [errors, setErrors] = useState({}); const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false);
  const save = async () => { if (photoBusy || busy) return; const required = {}; if (!f.material_code.trim()) required.material_code = 'Enter the material code.'; if (!f.photo_path) required.photo_path = 'Upload or take a material photo.'; if (Object.keys(required).length) { setErrors(required); return; } setBusy(true); try { const r = material.id ? await materialsApi.update(material.id, f) : await materialsApi.create(f); toast(r.message); onSaved(r.data); } catch (e) { setErrors(e.fields || {}); toast(e.message, 'error'); } finally { setBusy(false); } };
  const remove = async () => { try { await materialsApi.remove(material.id); onSaved(); } catch (e) { toast(e.message, 'error'); setConfirm(false); } };
  return <Modal open title={material.id ? 'Edit Material' : 'New Material'} onClose={() => !busy && !photoBusy && onClose()} footer={<>{material.id && !readOnly && <button onClick={() => setConfirm(true)} className="mr-auto text-red-600"><Trash2 size={16} /></button>}<button disabled={busy || photoBusy} onClick={onClose} className="btn-dismiss px-3 py-2">Cancel</button>{!readOnly && <button onClick={save} disabled={busy || photoBusy} className="rounded-lg bg-brand-600 px-4 py-2 text-white">{busy ? 'Saving…' : 'Save'}</button>}</>}>
    <div className="space-y-4">
      <div><label htmlFor="m-code" className="mb-1 block text-sm">Material Code <span className="text-red-500">*</span></label><input id="m-code" maxLength={50} value={f.material_code} onChange={e => setF({ ...f, material_code: e.target.value })} disabled={readOnly || busy} className={inputCls(errors.material_code)}/>{errors.material_code && <p className="text-xs text-red-600">{errors.material_code}</p>}</div>
      <div><label htmlFor="m-category" className="mb-1 block text-sm">Material Category <span className="text-red-500">*</span></label><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><SearchSelect id="m-category" options={cat.categories.filter((c) => Number(c.is_active) || String(c.id) === String(f.category_id)).map((c) => ({ value: c.id, label: c.name }))} value={f.category_id} onChange={(v) => setF({ ...f, category_id: v })} disabled={readOnly || !cat.loaded} error={errors.category_id} placeholder="Select material category" /></div>{!readOnly && <button type="button" onClick={() => setQuickCat({ name: '', error: '' })} title="Add a new material category" aria-label="Add material category" className="flex h-[42px] w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:border-brand-500 hover:text-brand-600"><Plus size={16} /></button>}</div>{errors.category_id && <p className="text-xs text-red-600">{errors.category_id}</p>}</div>
      <div><label htmlFor="m-name" className="mb-1 block text-sm">Material Name <span className="text-red-500">*</span></label><input id="m-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={readOnly} className={inputCls(errors.name)} />{errors.name && <p className="text-xs text-red-600">{errors.name}</p>}</div>
      <div><label htmlFor="m-color" className="mb-1 block text-sm">Color</label><input id="m-color" maxLength={100} value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} disabled={readOnly} className={inputCls(errors.color)} />{errors.color && <p className="text-xs text-red-600">{errors.color}</p>}</div>
      <div><label htmlFor="m-size" className="mb-1 block text-sm">Size</label><input id="m-size" maxLength={100} value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} disabled={readOnly} className={inputCls(errors.size)} />{errors.size && <p className="text-xs text-red-600">{errors.size}</p>}</div>
      <div><label htmlFor="m-opening" className="mb-1 block text-sm">Opening Qty</label><input id="m-opening" type="text" inputMode="decimal" value={f.opening_qty} onChange={(e) => setF({ ...f, opening_qty: e.target.value.replace(/[^0-9.]/g, '') })} disabled={readOnly} className={`${inputCls(errors.opening_qty)} text-right tabular-nums`} /><p className="mt-1 text-xs text-gray-500">Stock on hand when you start. Saving puts this quantity into Inventory.</p>{errors.opening_qty && <p className="text-xs text-red-600">{errors.opening_qty}</p>}</div>
      <div><label htmlFor="m-unit" className="mb-1 block text-sm">Unit <span className="text-red-500">*</span></label><SearchSelect id="m-unit" options={UNITS.map((u) => ({ value: u, label: u }))} value={f.unit} onChange={(v) => setF({ ...f, unit: v })} disabled={readOnly} error={errors.unit} />{errors.unit && <p className="text-xs text-red-600">{errors.unit}</p>}</div>
      <div><div className="mb-1 text-sm">Material Photo <span className="text-red-500">*</span></div><MaterialPhoto value={f.photo_path} onChange={photo_path => {setF(x => ({...x, photo_path}));setErrors(x => ({...x, photo_path: null}));}} disabled={readOnly || busy} error={errors.photo_path} onBusyChange={setPhotoBusy}/></div>
    </div><ConfirmDialog open={confirm} title="Delete material?" message="Materials in use can only be deactivated." onConfirm={remove} onCancel={() => setConfirm(false)} />
  {quickCat && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4" onClick={() => !quickCat.busy && setQuickCat(null)}>
      <div role="dialog" aria-label="Add Material Category" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-3 font-semibold text-gray-900">Add Material Category</h3>
        <label htmlFor="quick-category" className="mb-1 block text-sm font-medium text-gray-700">Category name</label>
        <input id="quick-category" autoFocus value={quickCat.name} onChange={(e) => setQuickCat({ ...quickCat, name: e.target.value, error: '' })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addCategory(); } if (e.key === 'Escape') { e.stopPropagation(); setQuickCat(null); } }} placeholder="e.g. Glass" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
        {quickCat.error && <p className="mt-1 text-xs text-red-600">{quickCat.error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setQuickCat(null)} className="btn-dismiss px-3 py-2">Cancel</button>
          <button type="button" onClick={addCategory} disabled={quickCat.busy || !quickCat.name.trim()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">{quickCat.busy ? 'Adding…' : 'Add'}</button>
        </div>
      </div>
    </div>}
    </Modal>;
}
