import { useState } from 'react';
import { enquiriesApi } from '../../api/client';
import Modal from '../../components/Modal';
import { inputCls } from '../../components/table';
import { useToast } from '../../components/Toast';
import { Field } from './CrmShared';

const fields = [
  { key: 'name', label: 'Name', required: true, max: 150 },
  { key: 'mobile', label: 'Mobile', type: 'tel', required: true, max: 40 },
  { key: 'email', label: 'Email', type: 'email', max: 150 },
  { key: 'city', label: 'City', max: 100 },
  { key: 'source_name', label: 'Source', max: 100 },
  { key: 'campaign', label: 'Campaign', max: 150 },
  { key: 'project_type', label: 'Project Type', max: 150 },
  { key: 'budget', label: 'Budget', max: 150 },
  { key: 'timeline', label: 'Timeline', max: 150 },
  { key: 'qty', label: 'Qty', type: 'number' },
];

export default function EnquiryForm({ sources = [], onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ request_key: crypto.randomUUID(), ...Object.fromEntries(fields.map(f => [f.key, f.key === 'source_name' ? 'Manual' : ''])) }));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [errors, setErrors] = useState({});
  const toast = useToast();
  const save = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setErrors({});
    try {
      const result = await enquiriesApi.create(form);
      toast(result.message); onSaved(result.data);
    } catch (err) {
      setError(err.message); setErrors(err.fields || {});
    } finally { setBusy(false); }
  };
  return <Modal open wide="xl" title="Add Enquiry" onClose={() => !busy && onClose()} footer={<>
    <button type="button" disabled={busy} onClick={onClose} className="btn-dismiss px-4 py-2">Cancel</button>
    <button type="submit" form="add-enquiry-form" disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save Enquiry'}</button>
  </>}>
    {error && <p role="alert" className="mb-3 text-red-600">{error}</p>}
    <form id="add-enquiry-form" onSubmit={save}>
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        {fields.map(field => <Field key={field.key} label={field.label} required={field.required}>
          <input aria-label={field.label} aria-invalid={Boolean(errors[field.key])} aria-describedby={errors[field.key] ? `enquiry-${field.key}-error` : undefined}
            type={field.type || 'text'} required={field.required} maxLength={field.max}
            {...(field.key === 'qty' ? { min: 1, max: 999999999, step: 1 } : {})}
            {...(field.key === 'source_name' ? { list: 'enquiry-source-options' } : {})}
            value={form[field.key]} onChange={event => {
              setForm(previous => ({ ...previous, [field.key]: event.target.value }));
              setErrors(previous => ({ ...previous, [field.key]: undefined }));
            }} className={inputCls(Boolean(errors[field.key]))} />
          {errors[field.key] && <p id={`enquiry-${field.key}-error`} className="mt-1 text-xs text-red-600">{errors[field.key]}</p>}
        </Field>)}
      </fieldset>
      <datalist id="enquiry-source-options">{[...new Set(['Manual', 'Instagram', 'Facebook', ...sources])].map(source => <option key={source} value={source} />)}</datalist>
    </form>
  </Modal>;
}
