import { useEffect, useState } from 'react';

export default function FormValidation() {
  const [messages, setMessages] = useState([]);
  useEffect(() => {
    const server = event => setMessages(event.detail);
    const clear = () => setMessages([]);
    const invalid = event => {
      const field = event.target;
      const label = field.getAttribute('aria-label') || field.labels?.[0]?.textContent.trim() || field.name;
      const text = [label, field.validationMessage].filter(Boolean).join(' — ');
      if (text) setMessages(previous => [...new Set([...previous, text])]);
    };
    window.addEventListener('candelier:validation', server);
    window.addEventListener('candelier:data-changed', clear);
    document.addEventListener('invalid', invalid, true);
    document.addEventListener('input', clear);
    document.addEventListener('click', clear, true);
    return () => {
      window.removeEventListener('candelier:validation', server);
      window.removeEventListener('candelier:data-changed', clear);
      document.removeEventListener('invalid', invalid, true);
      document.removeEventListener('input', clear);
      document.removeEventListener('click', clear, true);
    };
  }, []);
  if (!messages.length) return null;
  return <aside role="alert" className="fixed inset-x-3 top-3 z-[100] mx-auto max-h-[35vh] max-w-xl overflow-auto rounded-lg border border-red-400 bg-red-50 p-4 text-sm text-red-900 shadow-lg">
    <div className="flex items-center justify-between gap-3"><strong>Please check the form</strong>
      <button type="button" aria-label="Dismiss validation errors" onClick={() => setMessages([])}>Dismiss</button></div>
    <ul className="mt-1 list-disc pl-5">{messages.map(text => <li key={text}>{text}</li>)}</ul>
  </aside>;
}
