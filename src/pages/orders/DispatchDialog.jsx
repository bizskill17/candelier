import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { DrawingViewer } from '../../components/Drawing';
import { api, ordersApi, itemsApi } from '../../api/client';
import { useToast } from '../../components/Toast';
import Modal from '../../components/Modal';
import SearchSelect from '../../components/SearchSelect';
import DateInput from '../../components/DateInput';
import { inputCls, tdCls, thCls, theadCls } from '../../components/table';
import { today } from '../../lib/util';
import { ContactForm } from '../crm/CrmShared';

// Dispatch one order item (or edit / undo its dispatch).
//   item: { id, line_no, item_title, dispatch }   label: shown in the title
export default function DispatchDialog({ item, label, direct = false, onClose, onDone }) {
  const toast = useToast();
  const { user, isAdmin, canCreateSales } = useAuth();
  const d = item?.dispatch;
  const [requestKey] = useState(() => direct && !d ? crypto.randomUUID() : null);
  const blankItem = () => ({ name: '', quantity: '1', remarks: '', values: {} });
  const [fields, setFields] = useState(null);
  const [lines, setLines] = useState(() => d?.items?.map(line => ({
    ...line, values: Object.fromEntries(line.details.map(field => [field.field_id, field.value])),
  })) || [blankItem()]);
  const updateLine = (index, update) => {
    setLines(current => current.map((line, i) => i === index ? { ...line, ...update } : line));
    const label = { name: 'Area', quantity: 'Quantity', remarks: 'Item Remarks' }[Object.keys(update)[0]];
    if (label) setErrors(current => ({ ...current, [`row ${index + 1} ${label}`]: undefined }));
  };
  useEffect(() => {
    if (!direct) return;
    itemsApi.fields().then(result => setFields(result.data.filter(field => field.is_active))).catch(error => toast(error.message, 'error'));
  }, [direct]);
  const [form, setForm] = useState({
    direct_recipient: d?.direct_recipient || '', direct_address: d?.direct_address || '',
    dispatch_by: d?.dispatch_by || user?.name || '', dispatch_document: d?.dispatch_document || '', dispatch_document_name: d?.dispatch_document_name || '', dispatch_lr_copy: d?.dispatch_lr_copy || '', dispatch_lr_copy_name: d?.dispatch_lr_copy_name || '',
    dispatch_date: d?.dispatch_date || today(), transporter_id: d?.transporter_id || '', vehicle_no: d?.vehicle_no || '', docket_no: d?.docket_no || '', remarks: d?.remarks || '',
  });
  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(direct);
  const [customerOpen, setCustomerOpen] = useState(false);
  useEffect(() => {
    if (!direct) return;
    api.lookup('contacts').then(result => setContacts(result.data))
      .catch(error => toast(error.message, 'error'))
      .finally(() => setContactsLoading(false));
  }, [direct]);
  const [transporters, setTransporters] = useState(null);
  const [dispatchUsers, setDispatchUsers] = useState(null);
  const [errors, setErrors] = useState({});
  const [uploading, setUploading] = useState(false);
  const [viewDocument, setViewDocument] = useState('');
  const [adding, setAdding] = useState(false);
  const [newTransporter, setNewTransporter] = useState({ name: '', phone: '' });
  const [transporterError, setTransporterError] = useState('');
  const [addingBusy, setAddingBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.lookup('transporters').then((r) => setTransporters(r.data)).catch(() => setTransporters([])); }, []);
  useEffect(() => { ordersApi.users().then((r) => setDispatchUsers(r.data)).catch((e) => { setDispatchUsers([]); toast(e.message, 'error'); }); }, []);
  const userNames = [...new Set([...(dispatchUsers || []).filter((u) => u.is_active || u.name === form.dispatch_by).map((u) => u.name), ...(form.dispatch_by ? [form.dispatch_by] : [])])];
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  const recipientOptions = contacts.filter(contact => contact.is_active || contact.name === form.direct_recipient)
    .map(contact => ({ value: contact.name, label: contact.mobile ? `${contact.name} · ${contact.mobile}` : contact.name }));
  if (form.direct_recipient && !recipientOptions.some(option => option.value === form.direct_recipient)) {
    recipientOptions.push({ value: form.direct_recipient, label: form.direct_recipient });
  }
  function selectRecipient(name, contact = contacts.find(row => row.name === name)) {
    setForm(current => ({
      ...current,
      direct_recipient: name,
      direct_address: contact?.address && contact.address.length <= 255 ? contact.address : '',
    }));
  }

  const addTransporter = async () => {
    setAddingBusy(true); setTransporterError('');
    try {
      const r = await api.create('transporters', newTransporter);
      setTransporters((prev) => [...(prev || []), r.data]);
      set('transporter_id', r.data.id); setAdding(false); setNewTransporter({ name: '', phone: '' }); toast(r.message);
    } catch (e) { setTransporterError(e.fields?.name || e.fields?.phone || e.message); }
    finally { setAddingBusy(false); }
  };
  const uploadDocument = async (e, field) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { setErrors((prev) => ({ ...prev, [field]: 'Use a document under 25 MB.' })); return; }
    setUploading(true); setErrors((prev) => ({ ...prev, [field]: undefined }));
    try {
      const r = await itemsApi.upload(file, 'drawing');
      const prefix = field === 'dispatch_document' ? 'dispatch_document' : 'dispatch_lr_copy';
      setForm((prev) => ({ ...prev, [prefix]: r.data.path, [`${prefix}_name`]: r.data.name || file.name }));
    } catch (e) { setErrors((prev) => ({ ...prev, [field]: e.message })); }
    finally { setUploading(false); }
  };
  const save = async () => {
    if (uploading || addingBusy || busy) return;
    setBusy(true);
    try { const r = direct ? await ordersApi.saveDirectDispatch(d?.id, { ...form, items: lines, request_key: requestKey }) : await ordersApi.dispatch(item.id, form); toast(r.message); onDone(r.data); }
    catch (e) { setErrors(e.fields || {}); if (!e.fields || !Object.keys(e.fields).length) toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  const undo = async () => {
    setBusy(true);
    try { const r = await ordersApi.undoDispatch(item.id); toast(r.message); onDone(r.data); }
    catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const specifications = new Map((fields || []).map(field => [String(field.id), field.name]));
  for (const line of lines) {
    for (const field of line.details || []) {
      if (field.field_id != null) specifications.set(String(field.field_id), field.name);
    }
  }

  return (
    <>
    <Modal open wide fullScreen={direct} title={direct ? "Direct Dispatch" : "Dispatch Form"} onClose={() => { if (!busy && !uploading && !addingBusy) onClose(); }}
      footer={<>
        {!direct && d && isAdmin && <button onClick={undo} disabled={busy || uploading || addingBusy} className="mr-auto rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">Undo dispatch</button>}
        <button onClick={onClose} disabled={busy || uploading || addingBusy} className="btn-dismiss px-3 py-2">Cancel</button>
        <button onClick={save} disabled={busy || uploading || addingBusy || (direct && (!fields || !form.direct_recipient))} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60">{busy ? 'Saving…' : d ? 'Save' : 'Dispatch'}</button>
      </>}>
      {!direct && <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3">
        <p className="text-sm"><span className="font-semibold">Client Name:</span> {item.customer_name || '—'}</p>
        <p className="break-words text-xs text-gray-500">{d?.dispatch_no && `${d.dispatch_no} · `}{String(label || '').split(' · ').map((part, index) => {
          const colon = part.indexOf(':');
          return <span key={index}>{index > 0 && ' · '}{colon > 0 ? <><strong className="font-semibold text-gray-700">{part.slice(0, colon + 1)}</strong>{part.slice(colon + 1)}</> : part}</span>;
        })}</p>
      </div>}
      <div className={direct ? 'mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4' : 'mb-3 grid grid-cols-2 gap-3'}>
        {direct && <>
        <div>
          <label htmlFor="dp-recipient" className="mb-1 block">Recipient <span className="text-red-600">*</span></label>
          <div className="flex items-stretch gap-2">
            <div className="min-w-0 flex-1"><SearchSelect id="dp-recipient" options={recipientOptions} value={form.direct_recipient}
              onChange={name => selectRecipient(name)} disabled={contactsLoading || busy} placeholder="Select contact" /></div>
            {canCreateSales && <button type="button" onClick={() => setCustomerOpen(true)} disabled={busy || contactsLoading}
              className="rounded-lg border border-gray-300 px-3 text-brand-600" aria-label="Add new customer" title="Add new customer"><Plus size={16} /></button>}
          </div>
        </div>
        <label className="block">Delivery Address
          <input className={inputCls()} value={form.direct_address} maxLength={255} onChange={e => set('direct_address', e.target.value)} />
        </label>
        </>}
        <div>
          <label htmlFor="dp-date" className="mb-1 block text-sm font-medium text-gray-700">Dispatch Date <span className="text-red-500">*</span></label>
          <DateInput id="dp-date" max={today()} value={form.dispatch_date} onChange={(v) => set('dispatch_date', v)} error={errors.dispatch_date} />
          {errors.dispatch_date && <p className="mt-1 text-xs text-red-600">{errors.dispatch_date}</p>}
        </div>
        <div>
          <label htmlFor="dp-transporter" className="mb-1 block text-sm font-medium text-gray-700">Transporter</label>
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><SearchSelect id="dp-transporter" options={[{ value: '', label: 'None' }, ...(transporters || []).filter((t) => t.is_active || String(t.id) === String(form.transporter_id)).map((t) => ({ value: t.id, label: t.name }))]}
            value={form.transporter_id} onChange={(v) => set('transporter_id', v)} disabled={!transporters || busy || addingBusy} placeholder="Select transporter" /></div>
          <button type="button" aria-label="Add transporter" title="Add transporter" onClick={() => setAdding((v) => !v)} disabled={busy || addingBusy} className="rounded-lg border border-gray-300 p-2.5 text-brand-600 hover:bg-brand-50"><Plus size={16} /></button></div>
          {adding && <div className="mt-2 space-y-2 rounded-lg border border-gray-200 p-2">
            <label className="block text-xs font-medium">Transporter Name<input aria-label="New transporter name" value={newTransporter.name} onChange={(e) => setNewTransporter((v) => ({ ...v, name: e.target.value }))} className={inputCls(false)} /></label>
            <label className="block text-xs font-medium">Phone<input aria-label="New transporter phone" value={newTransporter.phone} onChange={(e) => setNewTransporter((v) => ({ ...v, phone: e.target.value }))} className={inputCls(false)} /></label>
            {transporterError && <p role="alert" className="text-xs text-red-600">{transporterError}</p>}
            <div className="flex gap-2"><button type="button" disabled={addingBusy} onClick={addTransporter} className="rounded bg-brand-600 px-2 py-1 text-xs text-white">{addingBusy ? 'Saving…' : 'Save Transporter'}</button><button type="button" disabled={addingBusy} onClick={() => setAdding(false)} className="text-xs text-gray-600">Cancel add</button></div>
          </div>}
        </div>
      </div>
      {direct && (
        <section className="mb-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
            <h3 className="font-semibold text-gray-900">Items</h3>
            <button type="button" disabled={busy || lines.length >= 100} className="text-brand-700 disabled:opacity-50"
              onClick={() => setLines(current => [...current, blankItem()])}>+ Add item</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className={theadCls}><tr>
                {['#', 'Area', 'Quantity', ...specifications.values(), 'Item Remarks', 'Action'].map((name, index) =>
                  <th key={index} scope="col" className={thCls}>{name}</th>
                )}
              </tr></thead>
              <tbody>{lines.map((line, index) => (
                <tr key={index}>
                  <td className={tdCls}>{index + 1}</td>
                  <td className={`${tdCls} min-w-44`}><input aria-label={`Item ${index + 1} Area`} disabled={busy} aria-invalid={Boolean(errors[`row ${index + 1} Area`])} className={inputCls(errors[`row ${index + 1} Area`])} value={line.name} maxLength={150} onChange={e => updateLine(index, { name: e.target.value })} />{errors[`row ${index + 1} Area`] && <p className="mt-1 text-xs text-red-700">{errors[`row ${index + 1} Area`]}</p>}</td>
                  <td className={`${tdCls} w-28 min-w-24`}><input aria-label={`Item ${index + 1} quantity`} disabled={busy} aria-invalid={Boolean(errors[`row ${index + 1} Quantity`])} className={inputCls(errors[`row ${index + 1} Quantity`])} type="number" min="0.001" step="0.001" value={line.quantity} onChange={e => updateLine(index, { quantity: e.target.value })} />{errors[`row ${index + 1} Quantity`] && <p className="mt-1 text-xs text-red-700">{errors[`row ${index + 1} Quantity`]}</p>}</td>
                  {[...specifications].map(([id, name]) => <td key={id} className={`${tdCls} min-w-32`}>
                    <input aria-label={`Item ${index + 1} ${name}`} disabled={busy} className={inputCls()} maxLength={150} value={line.values[id] ?? ''} onChange={e => updateLine(index, { values: { ...line.values, [id]: e.target.value } })} />
                  </td>)}
                  <td className={`${tdCls} min-w-48`}><input aria-label={`Item ${index + 1} remarks`} disabled={busy} aria-invalid={Boolean(errors[`row ${index + 1} Item Remarks`])} className={inputCls(errors[`row ${index + 1} Item Remarks`])} maxLength={255} value={line.remarks} onChange={e => updateLine(index, { remarks: e.target.value })} />{errors[`row ${index + 1} Item Remarks`] && <p className="mt-1 text-xs text-red-700">{errors[`row ${index + 1} Item Remarks`]}</p>}</td>
                  <td className={tdCls}><button type="button" disabled={busy || lines.length === 1} title="Remove item" aria-label={`Remove item ${index + 1}`} className="text-red-600 disabled:opacity-40" onClick={() => setLines(current => current.filter((_, i) => i !== index))}><Trash2 size={16} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
      <div className={direct ? 'grid grid-cols-2 gap-3 lg:grid-cols-3' : 'grid grid-cols-2 gap-3'}>
        <div>
          <label htmlFor="dp-vehicle" className="mb-1 block text-sm font-medium text-gray-700">Vehicle No.</label>
          <input id="dp-vehicle" value={form.vehicle_no} onChange={(e) => set('vehicle_no', e.target.value.toUpperCase())} className={inputCls(errors.vehicle_no)} placeholder="AS01AB1234" />
        </div>
        <div>
          <label htmlFor="dp-docket" className="mb-1 block text-sm font-medium text-gray-700">Docket / LR No.</label>
          <input id="dp-docket" value={form.docket_no} onChange={(e) => set('docket_no', e.target.value)} className={inputCls(errors.docket_no)} />
        </div>
        <div className={direct ? 'col-span-2 lg:col-span-1' : 'col-span-2'}>
          <label htmlFor="dp-by" className="mb-1 block text-sm font-medium text-gray-700">Dispatch By</label>
          <SearchSelect id="dp-by" value={form.dispatch_by} onChange={(value) => set('dispatch_by', value)}
            options={[{ value: '', label: 'Select user' }, ...userNames.map((name) => ({ value: name, label: name }))]}
            placeholder="Select user" disabled={dispatchUsers === null || busy} error={errors.dispatch_by} />
          {errors.dispatch_by && <p className="mt-1 text-xs text-red-600">{errors.dispatch_by}</p>}
        </div>
        <div className="col-span-full">
          <label htmlFor="dp-lr-copy" className="mb-1 block text-sm font-medium text-gray-700">LR Copy (PDF or image)</label>
          {form.dispatch_lr_copy && <div className="mb-2 flex items-center justify-between gap-2"><button type="button" onClick={() => setViewDocument('lr')} className="truncate text-brand-600 underline">{form.dispatch_lr_copy_name || 'View LR Copy'}</button><button type="button" disabled={busy || uploading} onClick={() => setForm((prev) => ({ ...prev, dispatch_lr_copy: '', dispatch_lr_copy_name: '' }))} className="text-xs text-red-600">Remove LR Copy</button></div>}
          <input id="dp-lr-copy" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy || uploading} onChange={(e) => uploadDocument(e, 'dispatch_lr_copy')} className="block w-full text-sm" />
          {uploading && <p className="mt-1 text-xs text-gray-500">Uploading…</p>}
          {errors.dispatch_lr_copy && <p className="mt-1 text-xs text-red-600">{errors.dispatch_lr_copy}</p>}
          <label htmlFor="dp-document" className="mb-1 mt-3 block text-sm font-medium text-gray-700">Dispatch Document</label>
          {form.dispatch_document && <div className="mb-2 flex items-center justify-between gap-2"><button type="button" onClick={() => setViewDocument('document')} className="truncate text-brand-600 underline">{form.dispatch_document_name || 'View document'}</button><button type="button" disabled={busy || uploading} onClick={() => setForm((prev) => ({ ...prev, dispatch_document: '', dispatch_document_name: '' }))} className="text-xs text-red-600">Remove document</button></div>}
          <input id="dp-document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy || uploading} onChange={(e) => uploadDocument(e, 'dispatch_document')} className="block w-full text-sm" />
          {errors.dispatch_document && <p className="mt-1 text-xs text-red-600">{errors.dispatch_document}</p>}
        </div>
        <div className="col-span-full">
          <label htmlFor="dp-remarks" className="mb-1 block text-sm font-medium text-gray-700">Remarks</label>
          <textarea id="dp-remarks" rows={2} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} className={inputCls(errors.remarks)} />
        </div>
      </div>
      {viewDocument && <DrawingViewer path={viewDocument === 'lr' ? form.dispatch_lr_copy : form.dispatch_document} name={viewDocument === 'lr' ? form.dispatch_lr_copy_name : form.dispatch_document_name} title={viewDocument === 'lr' ? 'LR Copy' : 'Dispatch Document'} onClose={() => setViewDocument('')} />}
    </Modal>
    {customerOpen && <ContactForm onClose={() => setCustomerOpen(false)} onSaved={customer => {
      setContacts(current => [...current.filter(contact => contact.id !== customer.id), customer].sort((a, b) => a.name.localeCompare(b.name)));
      selectRecipient(customer.name, customer);
    }} />}
    </>
  );
}
