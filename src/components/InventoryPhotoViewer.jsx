import { useEffect, useRef, useState } from 'react';
import { Download, Share2, X, ZoomIn, ZoomOut } from 'lucide-react';

const control = 'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-40';

export default function InventoryPhotoViewer({ src, title, details, onClose }) {
  const dialog = useRef(null);
  const viewport = useRef(null);
  const [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState('');
  const [showLink, setShowLink] = useState(false);
  const url = new URL(src, window.location.href).href;
  const label = [title, details].filter(Boolean).join(' · ');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const area = viewport.current;
    let distance = 0;
    const wheel = event => {
      if (!event.deltaY) return;
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? event.deltaY * 16
        : event.deltaMode === 2 ? event.deltaY * area.clientHeight : event.deltaY;
      if (Math.sign(distance) !== Math.sign(pixels)) distance = 0;
      distance += pixels;
      if (Math.abs(distance) < 12) return;
      const step = distance < 0 ? 25 : -25;
      distance = 0;
      setZoom(value => Math.max(50, Math.min(300, value + step)));
    };
    area.addEventListener('wheel', wheel, { passive: false });
    return () => area.removeEventListener('wheel', wheel);
  }, []);

  async function share() {
    setMessage('');
    try {
      if (navigator.share) await navigator.share({ title: label, url });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setMessage('Photo link copied.');
      } else setShowLink(true);
    } catch (error) {
      if (error.name !== 'AbortError') setShowLink(true);
    }
  }

  async function download() {
    setMessage('');
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = label.replace(/[^\p{L}\p{N} ._-]/gu, '-')
        + '.' + blob.type.split('/')[1].replace('jpeg', 'jpg').split('+')[0];
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch {
      setMessage('Download unavailable in this browser.');
      setShowLink(true);
    }
  }

  return <dialog ref={dialog} aria-label={label} onCancel={onClose}
    onClick={event => { if (event.target === dialog.current) onClose(); }}
    className="m-auto w-[96vw] max-w-6xl rounded-xl bg-transparent p-0 shadow-xl backdrop:bg-black/65">
    <div className="flex h-[90dvh] flex-col bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <div className="mr-auto min-w-0"><h2 className="font-semibold">{title}</h2><p className="text-sm text-gray-600">{details}</p></div>
        <button type="button" className={control} onClick={download}><Download size={17}/>Download</button>
        <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm text-white" onClick={share}><Share2 size={17}/>Share</button>
        <button type="button" autoFocus onClick={onClose} aria-label="Close photo" className="rounded p-2"><X size={20}/></button>
      </header>
      <div ref={viewport} className="min-h-0 flex-1 overflow-auto bg-gray-100" tabIndex={0} aria-label="Photo viewing area">
        <div style={{ width: zoom + '%', height: zoom + '%' }} className="mx-auto">
          <img src={src} alt={label} className="h-full w-full object-contain"/>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-center gap-3 border-t p-3">
        <button type="button" className={control} disabled={zoom <= 50} onClick={() => setZoom(z => z - 25)}><ZoomOut size={17}/>Zoom out</button>
        <output className="w-14 text-center text-sm font-semibold">{zoom}%</output>
        <button type="button" className={control} disabled={zoom >= 300} onClick={() => setZoom(z => z + 25)}><ZoomIn size={17}/>Zoom in</button>
      </footer>
      {message && <p role="status" className="pb-2 text-center text-sm">{message}</p>}
      {showLink && <div className="flex items-center gap-2 px-4 pb-3"><a href={url} target="_blank" rel="noreferrer" className="text-sm text-brand-600">Open photo</a><input readOnly aria-label="Photo link" value={url} onFocus={e=>e.target.select()} className="min-w-0 flex-1 rounded border p-1 text-sm"/></div>}
    </div>
  </dialog>;
}
