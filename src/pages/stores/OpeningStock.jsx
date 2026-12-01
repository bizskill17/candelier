import { useEffect, useRef, useState } from 'react';
import { Download, Pencil, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { docsApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import { useCatalog } from '../../lib/catalog';
import StockLines, { toStockLines } from '../../components/StockLines';
import { today } from '../../lib/util';
import Modal from '../../components/Modal';
import { thCls, tdCls } from '../../components/table';
import { openingStockCsvHeader, parseOpeningStockCsv } from '../../lib/openingStockCsv';


// Opening stock recorded before normal inventory movements.
export default function OpeningStock() {
  const { canEdit, canCreateStock } = useAuth();
  const toast = useToast();
  const cat = useCatalog();
  const [savedRows,setSavedRows]=useState(null);
  const [lines, setLines] = useState(null);
  const [editId, setEditId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [reading, setReading] = useState(false);
  const inputRef = useRef(null);

  const formLines = () => toStockLines([], { entry_date: today() });
  const load = () => {
    setLoadError('');
    docsApi.opening().then((r) => setSavedRows(r.data)).catch((e) => setLoadError(e.message));
  };

  function openForm(row) {
    setErrors({});
    setFormError('');
    setEditId(row?.id ?? null);
    setLines(row ? toStockLines([row]) : formLines());
  }

  function closeForm() {
    setErrors({});
    setFormError('');
    setLines(null);
    setEditId(null);
  }
  useEffect(load, []);

  const save = async (deleteId = null) => {
    setSaving(true); setFormError('');
    try {
      const payload = deleteId === null
        ? lines.map(({ entry_date, material_id, values, quantity, remarks }) => ({ entry_date, material_id, values, quantity, remarks }))
        : [];
      const id = deleteId ?? editId;
      const r = id === null ? await docsApi.addOpening(payload) : await docsApi.saveOpening(payload, id);
      toast(r.message);
      setSavedRows(r.data);
      closeForm();
      setDeleting(null);
      cat.refresh();
    } catch (e) { setErrors(e.fields || {}); setFormError(e.fields?.lines || e.message); } finally { setSaving(false); }
  };

  function downloadTemplate() {
    const blob = new Blob(['\uFEFF', openingStockCsvHeader, '\r\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'opening-stock-template.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function readUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Use a CSV file up to 2 MB.');
      setPreview(parseOpeningStockCsv(await file.text(), today()));
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setReading(false);
    }
  }

  const materialsByCode = new Map(cat.materials.filter(material => material.is_active && material.material_code)
    .map(material => [material.material_code.toLowerCase(), material]));
  const existingRows = [...(savedRows || []), ...(lines || [])];
  const existingIds = new Set(existingRows.map(row => String(row.material_id)));
  const fileIds = new Set();
  const importRows = (preview || []).map(row => {
    const material = materialsByCode.get(row.code.toLowerCase());
    const reasons = [...row.errors];
    if (!material && row.code) reasons.push('Material code not found or inactive.');
    if (material) {
      const id = String(material.id);
      if (existingIds.has(id)) reasons.push('This material already has an opening stock row.');
      else if (fileIds.has(id)) reasons.push('This material appears more than once in the CSV.');
      fileIds.add(id);
    }
    return { ...row, material, reasons };
  });
  const canAddRows = importRows.length > 0 && importRows.every(row => !row.reasons.length);

  function addRows() {
    if (!canAddRows) return;
    const rows = importRows.map(row => ({
      entry_date: row.entryDate, material_id: row.material.id, quantity: row.quantity, remarks: row.remarks,
    }));
    setLines(current => [...(current || formLines()).filter(row => row.id || row.material_id || row.quantity || row.remarks?.trim()), ...toStockLines(rows)]);
    setErrors({});
    setFormError('');
    setPreview(null);
  }

  if (loadError) return <div className="mx-auto max-w-5xl rounded-xl border border-gray-200 bg-white p-10 text-center"><p className="text-red-600">{loadError}</p><button onClick={load} className="mt-2 inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"><RefreshCw size={14} /> Try again</button></div>;
  if (!savedRows) return <div className="mx-auto max-w-6xl h-40 animate-pulse rounded-xl bg-gray-100" />;
  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-24">
      {canCreateStock && (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm"><Download size={16} /> CSV Template</button>
          <button type="button" disabled={!cat.loaded || saving || reading || editId !== null} onClick={() => inputRef.current.click()}
            className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-brand-700 disabled:opacity-50"><Upload size={16} /> Bulk Upload</button>
          {!lines && <button type="button" onClick={() => openForm()} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"><Plus size={16} /> Add Opening Stock</button>}
          <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={readUpload} />
        </div>
      )}
      {preview && (
        <Modal open wide="xl" title="Bulk Upload Opening Stock" onClose={() => setPreview(null)} footer={<>
          <button type="button" onClick={() => setPreview(null)} className="btn-dismiss px-3 py-2">Cancel</button>
          <button type="button" disabled={!canAddRows} onClick={addRows} className="rounded-lg bg-brand-600 px-4 py-2 text-white disabled:opacity-50">Add to Opening Stock</button>
        </>}>
          <p className="mb-3">Review the rows, then click Add to Opening Stock. Use Save Opening Stock to post them.</p>
          <div className="max-h-64 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr>{['Row', 'Date', 'Material Code', 'Material', 'Quantity', 'Remarks', 'Reason'].map(label => <th key={label} className={thCls}>{label}</th>)}</tr></thead>
              <tbody>{importRows.map(row => <tr key={row.rowNumber}>
                {[row.rowNumber, row.date, row.code, row.material?.name, row.quantity, row.remarks].map((value, i) => <td key={i} className={tdCls}>{value || '—'}</td>)}
                <td className={`${tdCls} ${row.reasons.length ? 'text-red-700' : 'text-green-700'}`}>{row.reasons.join(' ') || 'Ready'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal open title="Delete Opening Stock" onClose={() => { if (!saving) { setDeleting(null); setFormError(''); } }} footer={<>
          <button type="button" disabled={saving} onClick={() => { setDeleting(null); setFormError(''); }} className="rounded-lg border px-3 py-2">Cancel</button>
          <button type="button" disabled={saving} onClick={() => save(deleting.id)} className="btn-dismiss px-3 py-2">{saving ? 'Deleting…' : 'Delete'}</button>
        </>}>
          <p>Delete the opening stock entry for <strong>{deleting.material_name}</strong>?</p>
          {formError && <p role="alert" className="mt-2 text-red-700">{formError}</p>}
        </Modal>
      )}
      {formError && !deleting && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
      {!lines && (savedRows.length > 0
        ? <StockLines title="Saved Opening Stock" lines={toStockLines(savedRows)} readOnly showDate showPhoto renderRowActions={canEdit ? row => (
            <div className="inline-flex gap-1">
              <button type="button" title="Edit opening stock" aria-label={`Edit opening stock for ${row.material_name}`} onClick={() => openForm(row)} className="rounded-md p-1.5 text-brand-600 hover:bg-brand-50"><Pencil size={16} /></button>
              <button type="button" title="Delete opening stock" aria-label={`Delete opening stock for ${row.material_name}`} onClick={() => { setFormError(''); setDeleting(row); }} className="rounded-md p-1.5 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>
            </div>
          ) : undefined} />
        : !lines && <p className="rounded-xl border bg-white p-6 text-center text-sm text-gray-600">No opening stock has been saved.</p>)}
      {lines && <StockLines title={editId === null ? "Add Opening Stock" : "Edit Opening Stock"} singleLine={editId !== null} lines={lines} onChange={(ls) => { setLines(ls); setErrors({}); }} errors={errors} showDate showPhoto />}
      {lines && canCreateStock && (
        <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur lg:-mx-6 lg:px-6">
          <button onClick={closeForm} disabled={saving || reading} className="btn-dismiss px-3 py-2 disabled:opacity-60">Cancel</button>
          <button onClick={() => save()} disabled={saving || reading} className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">{saving ? 'Saving…' : 'Save Opening Stock'}</button>
        </div>
      )}
    </div>
  );
}
