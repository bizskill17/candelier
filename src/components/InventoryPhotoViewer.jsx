import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Share2, X, ZoomIn, ZoomOut } from 'lucide-react';

const control = 'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-40';

export default function InventoryPhotoViewer({ src, title, details, onUpdate, onClose }) {
  const picker = useRef(null);
  const [uploading, setUploading] = useState(false);
  const dialog = useRef(null);
  const viewport = useRef(null);
  const [{ zoom, x, y }, setView] = useState({ zoom: 100, x: 0, y: 0 });
  const drag = useRef(null);

  const photo = useRef(null);
  function bounded(value, dimension, zoom, axis) {
    const img = photo.current;
    const area = viewport.current;
    if (!img?.naturalWidth || !img.naturalHeight || !area) return 0;
    const fit = Math.min(area.clientWidth / img.naturalWidth, area.clientHeight / img.naturalHeight);
    const length = axis === 'x' ? img.naturalWidth : img.naturalHeight;
    const limit = Math.max(0, (length * fit * zoom / 100 - dimension) / 2);
    return Math.min(limit, Math.max(-limit, value));
  }

  function zoomBy(step, anchorX = 0, anchorY = 0) {
    const { clientWidth, clientHeight } = viewport.current;
    setView(old => {
      const zoom = Math.max(50, Math.min(300, old.zoom + step));
      const ratio = zoom / old.zoom;
      return { zoom,
        x: bounded(anchorX + (old.x - anchorX) * ratio, clientWidth, zoom, 'x'),
        y: bounded(anchorY + (old.y - anchorY) * ratio, clientHeight, zoom, 'y'),
      };
    });
  }

  useEffect(() => {
    const area = viewport.current;
    const observer = new ResizeObserver(() => {
      setView(old => ({ ...old,
        x: bounded(old.x, area.clientWidth, old.zoom, 'x'),
        y: bounded(old.y, area.clientHeight, old.zoom, 'y'),
      }));
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  function startDrag(event) {
    if (zoom <= 100 || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function moveDrag(event) {
    const last = drag.current;
    if (!last || last.id !== event.pointerId) return;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    last.x = event.clientX;
    last.y = event.clientY;
    const { clientWidth, clientHeight } = event.currentTarget;
    setView(old => ({ ...old, x: bounded(old.x + dx, clientWidth, old.zoom, 'x'),
      y: bounded(old.y + dy, clientHeight, old.zoom, 'y') }));
  }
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
      const rect = area.getBoundingClientRect();
      zoomBy(step, event.clientX - rect.left - rect.width / 2,
        event.clientY - rect.top - rect.height / 2);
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
        {onUpdate && <>
          <input ref={picker} type="file" className="hidden" accept="image/jpeg,image/png,image/webp" onChange={async event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setUploading(true);
            setMessage('');
            try {
              await onUpdate(file);
              setView({ zoom: 100, x: 0, y: 0 });
              setShowLink(false);
              setMessage('Photo updated.');
            } catch (error) { setMessage(error.message || 'Could not update the photo.'); }
            finally { setUploading(false); }
          }}/>
          <button type="button" className={control} disabled={uploading} onClick={() => picker.current.click()}><Upload size={17}/>{uploading ? 'Uploading…' : 'Update Photo'}</button>
        </>}
        <button type="button" className={control} onClick={download}><Download size={17}/>Download</button>
        <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm text-white" onClick={share}><Share2 size={17}/>Share</button>
        <button type="button" autoFocus onClick={onClose} aria-label="Close photo" className="rounded p-2"><X size={20}/></button>
      </header>
      <div ref={viewport} className={`min-h-0 flex-1 overflow-hidden bg-gray-100 select-none touch-none ${zoom > 100 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onLostPointerCapture={() => { drag.current = null; }}
        aria-label="Photo viewing area">
        <img ref={photo} src={src} alt={label} draggable={false}
          className="pointer-events-none h-full w-full object-contain"
          style={{ transform: `translate(${x}px, ${y}px) scale(${zoom / 100})` }}/>
      </div>
      <footer className="flex flex-wrap items-center justify-center gap-3 border-t p-3">
        <button type="button" className={control} disabled={zoom <= 50} onClick={() => zoomBy(-25)}><ZoomOut size={17}/>Zoom out</button>
        <output className="w-14 text-center text-sm font-semibold">{zoom}%</output>
        <button type="button" className={control} disabled={zoom >= 300} onClick={() => zoomBy(25)}><ZoomIn size={17}/>Zoom in</button>
      </footer>
      {message && <p role="status" className="pb-2 text-center text-sm">{message}</p>}
      {showLink && <div className="flex items-center gap-2 px-4 pb-3"><a href={url} target="_blank" rel="noreferrer" className="text-sm text-brand-600">Open photo</a><input readOnly aria-label="Photo link" value={url} onFocus={e=>e.target.select()} className="min-w-0 flex-1 rounded border p-1 text-sm"/></div>}
    </div>
  </dialog>;
}
