import { useEffect, useState } from 'react';
import Modal from '../../components/Modal';
import { imageUrl } from '../../api/client';
import { describePhoto, visualDistance } from '../../lib/imageSimilarity';

const catalogueFeatures = new Map();

export default function MaterialImageSearch({rows,onOpen,onClose,initialCategory=''}) {
  const [photo,setPhoto]=useState('');
  const [category,setCategory]=useState(initialCategory);
  const [results,setResults]=useState([]);
  const [status,setStatus]=useState('');
  const categories=[...new Set(rows.map(r=>r.category_name).filter(Boolean))].sort();
  useEffect(()=>()=>{if(photo) URL.revokeObjectURL(photo);},[photo]);
  useEffect(()=>{
    if (!photo) return;
    let active=true;
    async function search() {
      setResults([]);
      setStatus('Comparing material photos…');
      const query=await describePhoto(photo);
      const candidates=rows.filter(r=>r.photo_path && (!category || r.category_name===category));
      const matches=[];
      let missed=0;
      for (let start=0; active && start<candidates.length; start+=4) {
        await Promise.all(candidates.slice(start,start+4).map(async material=>{
          const url=imageUrl(material.photo_path);
          try {
            let features=catalogueFeatures.get(url);
            if (!features) { features=await describePhoto(url); catalogueFeatures.set(url,features); }
            matches.push({material,distance:visualDistance(query,features)});
          } catch { missed++; }
        }));
      }
      if (!active) return;
      matches.sort((a,b)=>a.distance-b.distance || a.material.id-b.material.id);
      setResults(matches.slice(0,12).map(m=>m.material));
      setStatus(candidates.length ? 'Compared '+matches.length+' material photos.'+(missed?' Could not read '+missed+'.':'') : 'No material photos in this selection.');
    }
    search().catch(()=>{if(active) setStatus('Could not read this photo. Choose a JPG, PNG or WebP image.');});
    return ()=>{active=false;};
  },[photo,category,rows]);
  return <Modal open wide="xl" title="Search by Image" onClose={onClose} footer={<button type="button" className="btn-dismiss px-4 py-2" onClick={onClose}>Close</button>}>
    <div className="grid gap-4 sm:grid-cols-2">
      <label>Search photo<input className="mt-1 block w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const file=e.target.files?.[0]; if(file) setPhoto(URL.createObjectURL(file));
      }}/></label>
      <label>Material Category<select className="mt-1 block w-full rounded border p-2" value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    </div>
    {photo && <img src={photo} alt="Search photo" className="my-3 h-24 max-w-full object-contain"/>}
    <p role="status" className="my-2 text-sm">{status}</p>
    <ol className="grid gap-2 sm:grid-cols-2">{results.map(m=><li key={m.id}><button type="button" onClick={()=>onOpen(m)} className="flex w-full items-center gap-3 rounded-lg border p-2 text-left hover:bg-blue-50">
      <img src={imageUrl(m.photo_path)} alt="" className="h-16 w-16 object-contain"/>
      <span><strong>{m.name}</strong><br/>{[m.material_code,m.category_name,m.size].filter(Boolean).join(' · ')}</span>
    </button></li>)}</ol>
  </Modal>;
}
