import { useEffect, useMemo, useRef, useState } from 'react';
import { db, Plan } from '@db/db';
import * as XLSX from 'xlsx';
// mammoth browser bundle
// @ts-ignore
import mammoth from 'mammoth/mammoth.browser';

export default function PlansPage(){
  const [mapel, setMapel] = useState('Matematika');
  const [kelas, setKelas] = useState('XI-IPA-1');
  const [title, setTitle] = useState('RPP Pertemuan 1');
  const [body, setBody] = useState<string>('<h2>Tujuan Pembelajaran</h2><ul><li>…</li></ul>');
  const [saved, setSaved] = useState(false);
  const [kelasOptions, setKelasOptions] = useState<string[]>(['XI-IPA-1','XI-IPA-2']);
  const [mapelOptions, setMapelOptions] = useState<string[]>(['Matematika','Bahasa Indonesia','Bahasa Inggris','Fisika','Kimia','Biologi','Sejarah','Geografi','Ekonomi','Sosiologi','Informatika']);
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => { const t = setTimeout(()=> setSaved(false), 1200); return ()=> clearTimeout(t); }, [saved]);

  // load kelas options from classes + students
  useEffect(() => {
    (async () => {
      const cls = await db.classes.toArray().catch(()=>[] as any[]);
      const studs = await db.students.orderBy('kelas').toArray();
      const names = Array.from(new Set([ ...cls.map((c:any)=>c.name), ...studs.map(s=>s.kelas) ].filter(Boolean))).sort();
      if (names.length) setKelasOptions(names);
    })();
  }, []);

  // mapel options from existing plans/grades
  useEffect(() => {
    (async () => {
      const p = await db.plans.toArray();
      const g = await db.grades.toArray();
      const names = Array.from(new Set([ ...p.map(x=>x.mapel), ...g.map(x=>x.mapel) ].filter(Boolean))).sort() as string[];
      if (names.length) setMapelOptions(prev => Array.from(new Set([...prev, ...names])).sort());
    })();
  }, []);

  // title options for selected mapel+kelas
  useEffect(() => {
    (async () => {
      const plans = await db.plans.where('mapel').equals(mapel).and(pl=> pl.kelas === kelas).toArray();
      const ts = Array.from(new Set(plans.map(p => p.title))).sort();
      setTitleOptions(ts);
      // if there's a plan with same title, load it
      const match = plans.find(p => p.title === title);
      if (match) {
        setCurrentPlanId(match.id);
        setBody(match.body);
      } else {
        setCurrentPlanId(null);
      }
    })();
  }, [mapel, kelas, title]);

  // persist last selection
  useEffect(() => {
    db.kv?.put({ key: 'plans.prefs', value: { kelas, mapel, title } }).catch(()=>{});
  }, [kelas, mapel, title]);
  useEffect(() => {
    (async () => {
      try {
        const kv = await db.kv?.get('plans.prefs');
        if (kv?.value) {
          setKelas(kv.value.kelas ?? kelas);
          setMapel(kv.value.mapel ?? mapel);
          setTitle(kv.value.title ?? title);
        }
      } catch {}
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exec = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    // sync back to state
    const html = editorRef.current?.innerHTML || '';
    setBody(html);
  };

  const onEditorInput = () => {
    const html = editorRef.current?.innerHTML || '';
    setBody(html);
  };

  const sanitizeHTML = (html: string) => {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const walk = (node: Element) => {
        node.removeAttribute('dir');
        const style = node.getAttribute('style') || '';
        if (/direction\s*:\s*rtl/i.test(style)) {
          const cleaned = style.replace(/direction\s*:\s*rtl\s*;?/ig, '').trim();
          if (cleaned) node.setAttribute('style', cleaned); else node.removeAttribute('style');
        }
        Array.from(node.children).forEach((c: any) => walk(c));
      };
      Array.from(doc.body.children).forEach((el: any) => walk(el));
      doc.body.setAttribute('dir','ltr');
      return doc.body.innerHTML;
    } catch { return html; }
  };

  // sanitize on load of existing plan
  useEffect(() => {
    setBody(prev => sanitizeHTML(prev));
  }, []);

  const newDoc = () => {
    setCurrentPlanId(null);
    setBody('<h2>Tujuan Pembelajaran</h2><ul><li>…</li></ul>');
  };

  const save = async () => {
    const now = Date.now();
    if (currentPlanId) {
      await db.plans.update(currentPlanId, { body, updatedAt: now, synced:false });
      setSaved(true);
      return;
    }
    // check if exists for same key
    const exists = await db.plans.where('mapel').equals(mapel).and(p => p.kelas === kelas && p.title === title).first();
    if (exists) {
      await db.plans.update(exists.id, { body, updatedAt: now, synced:false });
      setCurrentPlanId(exists.id);
      setSaved(true);
      return;
    }
    const plan: Plan = { id: crypto.randomUUID(), mapel, kelas, title, body, synced:false, updatedAt: now };
    await db.plans.add(plan);
    setCurrentPlanId(plan.id);
    setSaved(true);
  };

  return (
    <div className="grid" style={{gridTemplateColumns:'1fr 1fr'}}>
      <div className="card" style={{gridColumn:'1/-1'}}>
        <h3>RPP / Silabus</h3>
        <div className="row" style={{marginTop:8}}>
          <label>Kelas <select value={kelas} onChange={e=>setKelas(e.target.value)}>
            {kelasOptions.map(k => <option key={k} value={k}>{k}</option>)}
          </select></label>
          <label>Mapel <select value={mapel} onChange={e=>setMapel(e.target.value)}>
            {mapelOptions.map(m => <option key={m} value={m}>{m}</option>)}
          </select></label>
          <label>Judul <input list="judul-rpp" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Judul RPP" />
            <datalist id="judul-rpp">
              {titleOptions.map(t => <option key={t} value={t} />)}
            </datalist>
          </label>
          <button onClick={newDoc}>Baru</button>
          <button onClick={save}>Simpan</button>
          {saved && <span className="badge">Tersimpan offline</span>}
        </div>
      </div>
      <div className="card">
        <h4>Editor (WYSIWYG)</h4>
        <div className="row" style={{marginTop:8, flexWrap:'wrap'}}>
          <button onClick={()=>exec('bold')}><b>B</b></button>
          <button onClick={()=>exec('italic')}><i>I</i></button>
          <button onClick={()=>exec('underline')}><u>U</u></button>
          <button onClick={()=>exec('insertUnorderedList')}>• List</button>
          <button onClick={()=>exec('insertOrderedList')}>1. List</button>
          <button onClick={()=>{ const url=prompt('Link URL'); if(url) exec('createLink', url); }}>🔗 Link</button>
          <button onClick={()=>exec('formatBlock','H2')}>H2</button>
          <button onClick={()=>exec('formatBlock','H3')}>H3</button>
          <button onClick={()=>exec('undo')}>↶ Undo</button>
          <button onClick={()=>exec('redo')}>↷ Redo</button>
        </div>
        <div ref={editorRef} contentEditable suppressContentEditableWarning dir="ltr"
             onInput={onEditorInput}
             onPaste={(e)=>{
               e.preventDefault();
               const dt = e.clipboardData;
               const html = dt?.getData('text/html');
               const text = dt?.getData('text/plain');
               let incoming = html && html.trim().length ? html : (text ? `<p>${text.replace(/\n/g,'</p><p>')}</p>` : '');
               const sanitized = sanitizeHTML(incoming);
               if (editorRef.current) {
                 const sel = window.getSelection();
                 if (sel && sel.getRangeAt && sel.rangeCount) {
                   const range = sel.getRangeAt(0);
                   range.deleteContents();
                   const el = document.createElement('div'); el.innerHTML = sanitized;
                   const frag = document.createDocumentFragment();
                   while (el.firstChild) frag.appendChild(el.firstChild);
                   range.insertNode(frag);
                   range.collapse(false);
                 } else {
                   editorRef.current.innerHTML += sanitized;
                 }
                 setBody(editorRef.current.innerHTML);
               }
             }}
             style={{minHeight:280, marginTop:8, padding:8, border:'1px solid #1f2937', borderRadius:8, background:'#0b1225', direction:'ltr', textAlign:'left', unicodeBidi:'plaintext' as any}}
             dangerouslySetInnerHTML={{__html: body}}/>
      </div>
      <div className="card">
        <h4>Preview</h4>
        <div dir="ltr" style={{marginTop:8, padding:8, border:'1px solid #1f2937', borderRadius:8, direction:'ltr', textAlign:'left'}} dangerouslySetInnerHTML={{__html: body}} />
      </div>
      <div className="card" style={{gridColumn:'1/-1'}}>
        <h4>Impor / Ekspor</h4>
        <div className="row" style={{marginTop:8, flexWrap:'wrap'}}>
          <label className="badge" style={{cursor:'pointer'}}>
            Impor DOCX
            <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style={{display:'none'}} onChange={async (e)=>{
              const f = e.target.files?.[0]; if (!f) return; e.currentTarget.value='';
              const buf = await f.arrayBuffer();
              try {
                const res = await mammoth.convertToHtml({ arrayBuffer: buf });
                const html = sanitizeHTML(res.value || '');
                setBody(html);
                editorRef.current && (editorRef.current.innerHTML = html);
              } catch { alert('Gagal impor DOCX'); }
            }} />
          </label>
          <label className="badge" style={{cursor:'pointer'}}>
            Impor CSV
            <input type="file" accept=".csv,text/csv" style={{display:'none'}} onChange={async (e)=>{
              const f = e.target.files?.[0]; if (!f) return; e.currentTarget.value='';
              const text = await f.text();
              const lines = text.replace(/\r\n?/g,'\n').split('\n').filter(l=>l.trim().length>0);
              const html = '<ul>' + lines.map(l=>`<li>${l.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</li>`).join('') + '</ul>';
              const sanitized = sanitizeHTML(html);
              setBody(sanitized);
              if (editorRef.current) editorRef.current.innerHTML = sanitized;
            }} />
          </label>
          <label className="badge" style={{cursor:'pointer'}}>
            Impor XLSX
            <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{display:'none'}} onChange={async (e)=>{
              const f = e.target.files?.[0]; if (!f) return; e.currentTarget.value='';
              const buf = await f.arrayBuffer();
              try {
                const wb = XLSX.read(buf, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const html = XLSX.utils.sheet_to_html(ws);
                const sanitized = sanitizeHTML(html);
                setBody(sanitized);
                if (editorRef.current) editorRef.current.innerHTML = sanitized;
              } catch { alert('Gagal impor XLSX'); }
            }} />
          </label>
          <button onClick={()=>{
            // Export DOC (HTML-based)
            try {
              const html = `<!DOCTYPE html><html><head><meta charset='UTF-8'></head><body dir='ltr' style='direction:ltr;text-align:left'>${body}</body></html>`;
              const blob = new Blob([html], { type: 'application/msword' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a'); a.href=url; a.download = `RPP_${kelas}_${mapel}_${title}.doc`; a.click(); URL.revokeObjectURL(url);
            } catch { alert('Gagal ekspor DOC'); }
          }}>Ekspor DOC</button>
          <button onClick={()=>{
            // Export CSV: each block-level as a line
            const div = document.createElement('div'); div.innerHTML = body;
            const text = div.innerText.replace(/\r\n?/g,'\n');
            const lines = text.split('\n').map(l=>l.trim()).filter(Boolean);
            const csv = ['"baris"', ...lines.map(l=>`"${l.replace(/"/g,'""')}"`)].join('\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href=url; a.download = `RPP_${kelas}_${mapel}_${title}.csv`; a.click(); URL.revokeObjectURL(url);
          }}>Ekspor CSV</button>
          <button onClick={()=>{
            // Export XLSX: single-column lines
            const div = document.createElement('div'); div.innerHTML = body;
            const text = div.innerText.replace(/\r\n?/g,'\n');
            const lines = text.split('\n').map(l=>[l.trim()]).filter(r=>r[0]);
            const ws = XLSX.utils.aoa_to_sheet([['RPP']], { origin: 0 });
            XLSX.utils.sheet_add_aoa(ws, lines, { origin: 1 });
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'RPP');
            XLSX.writeFile(wb, `RPP_${kelas}_${mapel}_${title}.xlsx`);
          }}>Ekspor XLSX</button>
        </div>
      </div>
    </div>
  );
}
