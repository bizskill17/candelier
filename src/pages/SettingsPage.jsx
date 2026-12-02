import { useEffect, useState } from 'react';
import { settingsApi } from '../api/client';

const series = [
  ['order_next', 'Next Order No.', 'ORD'],
  ['dispatch_next', 'Next Dispatch No.', 'DSP'],
  ['receipt_next', 'Next Receipt No.', 'MIN'],
  ['issue_next', 'Next Issue No.', 'ISS'],
];

export default function SettingsPage() {
  const [original, setOriginal] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    settingsApi.get().then(data => { setForm(data); setOriginal(data); }).catch(e => setError(e.message));
  }, []);
  function change(key, value) {
    setForm(prev => ({ ...prev, [key]: value }));
    setSaved(false);
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const changes = Object.fromEntries(Object.entries(form).filter(([k, v]) => String(v) !== String(original[k])));
      const data = await settingsApi.save({ changes, original });
      setOriginal(data);
      setForm(data);
      setSaved(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const input = 'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2';
  return <section className="rounded-xl border bg-white p-5">
    {error && <p role="alert" className="mb-3 text-red-600">{error}</p>}
    {form ? <form onSubmit={save}>
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="sm:col-span-2 lg:col-span-4">Org. Name
          <input className={input} maxLength={150} value={form.org_name} onChange={e => change('org_name', e.target.value)} />
        </label>
        {series.map(([key, label, prefix]) => <label key={key}>{label}
          <input className={input} type="number" required min="1" max="999999999999" step="1" value={form[key]} onChange={e => change(key, e.target.value)} />
          {form[key] && <small className="text-gray-500">{prefix}-{String(form[key]).padStart(4, '0')}</small>}
        </label>)}
      </fieldset>
      <div className="mt-5 flex items-center justify-end gap-3">
        {saved && <span role="status">Settings saved.</span>}
        <button disabled={busy} className="rounded-lg bg-brand-600 px-4 py-2 text-white">{busy ? 'Saving…' : 'Save Settings'}</button>
      </div>
    </form> : !error && <p>Loading settings…</p>}
  </section>;
}
