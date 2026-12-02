import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { api, inventoryApi, ordersApi, samplesApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useCatalog } from '../../lib/catalog';
import { today, fmtQty } from '../../lib/util';
import { useToast } from '../../components/Toast';
import SearchSelect from '../../components/SearchSelect';
import DateInput from '../../components/DateInput';
import { PhotoThumb } from '../../components/Photo';
import { ContactForm } from '../crm/CrmShared';
import { inputCls, tableWrap, tdCls, thCls, theadCls } from '../../components/table';

const blank = () => ({ key: crypto.randomUUID(), category: '', variant_id: '', quantity: '', remarks: '' });
const options = rows => rows.map(r => ({ value: r.id, label: r.name }));

export default function SampleOut() {
  const { user, canCreateSales } = useAuth();
  const cat = useCatalog();
  const navigate = useNavigate();
  const toast = useToast();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(today);
  const [issuer, setIssuer] = useState(user.id);
  const [recipient, setRecipient] = useState('');
  const [contacts, setContacts] = useState([]);
  const [users, setUsers] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [lines, setLines] = useState(() => [blank()]);
  const [addContact, setAddContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(null);
  useEffect(() => {
    Promise.all([api.lookup('contacts'), ordersApi.users(), inventoryApi.list({ only: 'instock' })])
      .then(([c,u,i]) => { setContacts(c.data.filter(x => Number(x.is_active))); setUsers(u.data.filter(x => Number(x.is_active))); setInventory(i.data); })
      .catch(e => setError(e.message));
  }, []);
  const variant = id => inventory.find(v => String(v.id) === String(id));
  const label = v => [v.material_name + (v.material_code ? ' - (' + v.material_code + ')' : ''), v.spec_text].filter(Boolean).join(' · ');
  function update(key, patch) {
    setInvalid(null);
    setLines(prev => prev.map(row => row.key === key ? { ...row, ...patch } : row));
  }
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!date || !issuer || !recipient || !lines.length) { setError('Select the date, contact, user and at least one material.'); return; }
    const totals = new Map();
    for (const row of lines) {
      const material = variant(row.variant_id);
      if (!material || !(Number(row.quantity) > 0)) { setError('Choose a material and enter Quantity Out on every row.'); return; }
      totals.set(material, Math.round(((totals.get(material) || 0) + Number(row.quantity)) * 1000) / 1000);
    }
    for (const [v,qty] of totals) {
      if (qty > v.available) { setInvalid(v.id); setError(label(v) + ' exceeds available stock (' + fmtQty(v.available) + ').'); return; }
    }
    const summary = Array.from(totals, ([v,q]) => fmtQty(q) + ' ' + v.unit + ' of ' + label(v)).join(', ');
    const name = contacts.find(c => String(c.id) === String(recipient))?.name;
    if (!window.confirm('Issue ' + summary + ' from regular inventory to ' + name + '?')) return;
    setBusy(true);
    try {
      const r = await samplesApi.out({ request_key: requestKey, issued_to: recipient, issued_by: issuer, issue_date: date, lines });
      toast(r.message);
      navigate('/sample-issues');
    } catch (e) {
      setInvalid(e.fields?.variant_id);
      setError(e.message);
      if (e.fields?.variant_id) inventoryApi.list({only:'instock'}).then(r => setInventory(r.data)).catch(() => {});
    } finally { setBusy(false); }
  }
  return <form onSubmit={submit}><fieldset disabled={busy} className="space-y-4">
    <div className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
      <label>Sample Out No.<input readOnly placeholder="Assigned on save" className={inputCls()} /></label>
      <label>Date *<DateInput value={date} max={today()} onChange={setDate} /></label>
      <div>Issued To *<div className="flex gap-2"><SearchSelect aria-label="Issued To" className="min-w-0 flex-1" value={recipient} onChange={setRecipient} options={options(contacts)} placeholder="Select contact" />
        {canCreateSales && <button type="button" aria-label="Add contact" onClick={() => setAddContact(true)}><Plus size={18}/></button>}</div></div>
      <div>Issued By *<SearchSelect aria-label="Issued By" value={issuer} options={options(users)} onChange={setIssuer}/></div>
    </div>
    <div className={tableWrap}><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-sm"><thead className={theadCls}><tr>
      {['#','Material Category','Material','Photo','Available to Issue','Quantity Out','Unit','Remarks','Action'].map(h => <th className={thCls} key={h}>{h}</th>)}
    </tr></thead><tbody>{lines.map((row,index) => {
      const v = variant(row.variant_id);
      const choices = inventory.filter(item => row.category && String(cat.material(item.material_id)?.category_id) === String(row.category));
      return <tr key={row.key}><td className={tdCls}>{index+1}</td>
        <td className={tdCls}><SearchSelect aria-label="Material category" options={options(cat.categories)} value={row.category} onChange={category => update(row.key,{category,variant_id:''})}/></td>
        <td className={tdCls}><SearchSelect aria-label="Material" options={choices.map(item => ({value:item.id,label:label(item)}))} value={row.variant_id} onChange={variant_id => update(row.key,{variant_id})}/></td>
        <td className={tdCls}><PhotoThumb path={cat.material(v?.material_id)?.photo_path} title={v?.material_name}/></td>
        <td className={tdCls}>{v ? fmtQty(v.available) : '—'}</td>
        <td className={tdCls}><input aria-label="Quantity Out" type="number" min="0.001" step="0.001" required className={inputCls(Boolean(invalid) && String(invalid)===String(row.variant_id))} value={row.quantity} onChange={e=>update(row.key,{quantity:e.target.value})}/></td>
        <td className={tdCls}>{v?.unit || '—'}</td>
        <td className={tdCls}><input aria-label="Remarks" maxLength={255} className={inputCls()} value={row.remarks} onChange={e=>update(row.key,{remarks:e.target.value})}/></td>
        <td className={tdCls}><button type="button" aria-label="Remove row" onClick={()=>setLines(prev=>prev.filter(x=>x.key!==row.key))}><Trash2 size={16}/></button></td>
      </tr>;
    })}</tbody></table></div><button type="button" className="p-3 text-brand-600" onClick={()=>setLines(prev=>[...prev,blank()])}>+ Add Row</button></div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <div className="flex justify-end gap-3"><button type="button" className="btn-dismiss px-4" onClick={()=>navigate('/sample-issues')}>Cancel</button>
      <button className="rounded-lg bg-brand-600 px-4 py-2 text-white">{busy?'Saving…':'Save Sample Material Out'}</button></div>
  </fieldset>{addContact && <ContactForm onClose={()=>setAddContact(false)} onSaved={c=>{setContacts(prev=>[...prev,c]);setRecipient(c.id);setAddContact(false);}}/>}</form>;
}
