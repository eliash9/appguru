import { useEffect, useMemo, useState } from 'react';
import { db, Student, Class } from '@db/db';

function now(){ return Date.now(); }

export default function MasterPage(){
  const [classes, setClasses] = useState<Class[]>([]);
  const [newClass, setNewClass] = useState('');
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editingClassName, setEditingClassName] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [q, setQ] = useState('');
  const [newNis, setNewNis] = useState('');
  const [newNama, setNewNama] = useState('');
  const [loading, setLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTab, setMobileTab] = useState<'kelas'|'siswa'>('kelas');

  const selectedClass = () => classes.find(c => c.id === selectedClassId) || null;

  // Load classes (union of stored classes + any from students)
  const loadClasses = async () => {
    const cls = await db.classes.toArray().catch(()=>[] as Class[]);
    const studs = await db.students.orderBy('kelas').toArray();
    const extra = Array.from(new Set(studs.map(s => s.kelas).filter(Boolean)))
      .filter(k => !cls.find(c => c.name === k))
      .map<Class>(k => ({ id: crypto.randomUUID(), name: k, updatedAt: now() }));
    const merged = [...cls, ...extra].sort((a,b)=> a.name.localeCompare(b.name));
    setClasses(merged);
    if (!selectedClassId && merged.length) setSelectedClassId(merged[0].id);
  };

  useEffect(() => { void loadClasses(); }, []);

  // detect viewport to switch layout controls on mobile
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const apply = () => setIsMobile(mq.matches);
    apply();
    const listener = () => apply();
    mq.addEventListener?.('change', listener);
    return () => mq.removeEventListener?.('change', listener);
  }, []);

  useEffect(() => {
    (async () => {
      const sel = classes.find(c => c.id === selectedClassId);
      if (!sel) { setStudents([]); return; }
      const list = await db.students.where('kelas').equals(sel.name).toArray();
      setStudents(list);
    })();
  }, [classes, selectedClassId]);

  const viewStudents = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return students;
    return students.filter(s => s.nama.toLowerCase().includes(term) || s.nis.toLowerCase().includes(term));
  }, [q, students]);

  const addClass = async () => {
    const name = newClass.trim();
    if (!name) return;
    if (classes.find(c => c.name.toLowerCase() === name.toLowerCase())) {
      alert('Nama kelas sudah ada.'); return;
    }
    const c: Class = { id: crypto.randomUUID(), name, updatedAt: now() };
    await db.classes.add(c);
    setNewClass('');
    await loadClasses();
    setSelectedClassId(c.id);
  };

  const beginRename = (c: Class) => { setEditingClassId(c.id); setEditingClassName(c.name); };
  const cancelRename = () => { setEditingClassId(null); setEditingClassName(''); };
  const saveRename = async () => {
    const id = editingClassId; if (!id) return;
    const old = classes.find(c => c.id === id); if (!old) return;
    const name = editingClassName.trim(); if (!name) return;
    if (classes.find(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== id)) { alert('Nama kelas sudah dipakai.'); return; }
    setLoading(true);
    try {
      const affected = await db.students.where('kelas').equals(old.name).count();
      const ok = confirm(`Ubah nama kelas "${old.name}" menjadi "${name}"?\nSiswa terdampak: ${affected}.`);
      if (!ok) return;
      await db.transaction('rw', db.classes, db.students, async () => {
        await db.classes.update(id, { name, updatedAt: now() });
        await db.students.where('kelas').equals(old.name).modify(s => { s.kelas = name; s.updatedAt = now(); });
      });
      await loadClasses();
      // keep selection on the renamed class id
    } finally { setLoading(false); cancelRename(); }
  };

  const deleteClass = async (c: Class) => {
    const count = await db.students.where('kelas').equals(c.name).count();
    if (count > 0) { alert('Tidak bisa hapus kelas yang berisi siswa. Pindahkan/hapus siswa terlebih dahulu.'); return; }
    if (!confirm(`Hapus kelas "${c.name}"?`)) return;
    await db.classes.delete(c.id);
    await loadClasses();
  };

  const addStudent = async () => {
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const nis = newNis.trim(); const nama = newNama.trim();
    if (!nis || !nama) { alert('Isi NIS dan Nama.'); return; }
    const dupe = await db.students.where('kelas').equals(sel.name).and(s => s.nis === nis).first();
    if (dupe) { alert('NIS sudah ada di kelas ini.'); return; }
    const s: Student = { id: crypto.randomUUID(), nis, nama, kelas: sel.name, updatedAt: now() };
    await db.students.add(s);
    setNewNis(''); setNewNama('');
    const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
  };

  const updateStudent = async (id: string, data: Partial<Student>) => {
    await db.students.update(id, { ...data, updatedAt: now() });
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
  };

  const deleteStudent = async (id: string) => {
    if (!confirm('Hapus siswa ini?')) return;
    await db.students.delete(id);
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
  };

  const moveStudent = async (id: string, targetClassName: string) => {
    await updateStudent(id, { kelas: targetClassName });
    // reload students handled by updateStudent
  };

  // Helpers: generate next NIS for selected class
  const nextNisForClass = async (): Promise<string> => {
    const sel = selectedClass(); if (!sel) return '';
    const list = await db.students.where('kelas').equals(sel.name).toArray();
    let maxNum = 0; let width = 0;
    for (const s of list) {
      const digits = (s.nis || '').replace(/\D/g,'');
      if (!digits) continue;
      const num = parseInt(digits, 10);
      if (!Number.isNaN(num)) {
        if (num > maxNum) maxNum = num;
        if (digits.length > width) width = digits.length;
      }
    }
    const next = maxNum + 1;
    const pad = (width || 4);
    return String(next).padStart(pad, '0');
  };

  const autoFillNewNis = async () => {
    const n = await nextNisForClass();
    if (n) setNewNis(n);
  };

  const fillMissingNis = async () => {
    const sel = selectedClass(); if (!sel) return;
    const list = await db.students.where('kelas').equals(sel.name).toArray();
    let next = parseInt(await nextNisForClass(), 10);
    if (Number.isNaN(next)) next = 1;
    let pad = 4;
    for (const s of list) {
      const digits = (s.nis || '').replace(/\D/g,'');
      if (digits.length > pad) pad = digits.length;
    }
    let updates = 0;
    for (const s of list) {
      if (!s.nis || !s.nis.trim()) {
        const nis = String(next++).padStart(pad,'0');
        await db.students.update(s.id, { nis, updatedAt: now() });
        updates++;
      }
    }
    const refreshed = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(refreshed);
    alert(updates ? `Terisi otomatis ${updates} NIS.` : 'Tidak ada siswa dengan NIS kosong.');
  };

  const clearClass = async () => {
    const sel = selectedClass(); if (!sel) return;
    const count = await db.students.where('kelas').equals(sel.name).count();
    if (!count) { alert('Kelas sudah kosong.'); return; }
    const ok = confirm(`Kosongkan kelas "${sel.name}"? Ini akan menghapus ${count} siswa.`);
    if (!ok) return;
    await db.students.where('kelas').equals(sel.name).delete();
    const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
  };

  // small CSV parser: supports comma/semicolon/tab, quotes, BOM
  function parseCSV(text: string): string[][] {
    const clean = text.replace(/\r\n?/g, '\n');
    const lines = clean.split('\n');
    // detect delimiter from first non-empty line
    let headerLine = lines.find(l => l.trim().length > 0) || '';
    headerLine = headerLine.replace(/^\uFEFF/, ''); // strip BOM
    const countOutsideQuotes = (line: string, ch: string) => {
      let c = 0, q = false;
      for (let i=0;i<line.length;i++){ const x=line[i]; if (x==='"') { q = !q; } else if (!q && x===ch) c++; }
      return c;
    };
    const candidates = [',',';','\t'];
    let delim = ',';
    let best = -1;
    for (const d of candidates){ const cnt = countOutsideQuotes(headerLine, d); if (cnt>best){ best=cnt; delim=d; } }
    const splitLine = (line: string): string[] => {
      const out: string[] = [];
      let cur = '';
      let q = false;
      let i = 0;
      // strip BOM if any on first char
      if (line.charCodeAt(0) === 0xFEFF) line = line.slice(1);
      while (i < line.length) {
        const ch = line[i];
        if (ch === '"') {
          if (q && line[i+1] === '"') { cur += '"'; i += 2; continue; }
          q = !q; i++; continue;
        }
        if (!q && ch === delim) { out.push(cur); cur=''; i++; continue; }
        cur += ch; i++;
      }
      out.push(cur);
      return out.map(s => s.trim());
    };
    return lines.filter(l => l.trim().length>0).map(splitLine);
  }

  const importCSV = async (file: File) => {
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const text = await file.text();
    const rows = parseCSV(text);
    if (!rows.length) { alert('CSV kosong atau format tidak sesuai. Gunakan kolom: nis,nama'); return; }
    // detect header
    const head = rows[0].map(h => h.toLowerCase().replace(/\s+/g,'').replace(/^\uFEFF/,''));
    const hasHeader = head.some(h => h.includes('nis')) || head.some(h => h.includes('nama'));
    let start = 0; let nisIdx = 0; let namaIdx = 1;
    if (hasHeader) {
      start = 1;
      nisIdx = Math.max(0, head.findIndex(h => h === 'nis'));
      namaIdx = Math.max(0, head.findIndex(h => h === 'nama'));
      if (nisIdx === -1) nisIdx = 0; if (namaIdx === -1) namaIdx = 1;
    }
    // avoid duplicate NIS within import batch and against existing class
    const existing = new Set((await db.students.where('kelas').equals(sel.name).toArray()).map(s => s.nis));
    const seen = new Set<string>();
    const out: Student[] = [];
    for (let i=start; i<rows.length; i++){
      const cols = rows[i];
      if (!cols.length) continue;
      const nis = (cols[nisIdx] || '').replace(/^\uFEFF/, '').trim();
      const nama = (cols[namaIdx] || '').trim();
      if (!nis || !nama) continue;
      if (seen.has(nis) || existing.has(nis)) continue;
      seen.add(nis);
      out.push({ id: crypto.randomUUID(), nis, nama, kelas: sel.name, updatedAt: now() });
    }
    if (!out.length) { alert('CSV kosong atau format tidak sesuai. Pastikan ada kolom nis,nama dan tidak duplikat.'); return; }
    await db.students.bulkAdd(out, { allKeys: true } as any);
    const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
    alert(`Import ${out.length} siswa ke ${sel.name} selesai.`);
  };

  const exportCSV = () => {
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const header = ['nis','nama'];
    const lines = students.map(s => [s.nis, s.nama]);
    const csv = [header, ...lines].map(r => r.map(x => `"${String(x).replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `siswa_${sel.name}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  // JSON export/import helpers
  const downloadJSON = (filename: string, data: any) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
  };

  const exportClassesJSON = async () => {
    const cls = await db.classes.toArray();
    downloadJSON('kelas_backup.json', { version: 1, exportedAt: Date.now(), classes: cls });
  };

  const importClassesJSON = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const arr: Class[] = Array.isArray(data) ? data : (Array.isArray(data?.classes) ? data.classes : []);
      if (!arr.length) { alert('File kelas JSON tidak valid.'); return; }
      let added = 0, updated = 0;
      for (const c of arr) {
        const name = String((c as any).name || '').trim();
        if (!name) continue;
        const existing = await db.classes.where('name').equals(name).first();
        if (existing) { await db.classes.update(existing.id, { name, updatedAt: Date.now() }); updated++; }
        else { await db.classes.add({ id: crypto.randomUUID(), name, updatedAt: Date.now() }); added++; }
      }
      await loadClasses();
      alert(`Impor kelas selesai. Tambah: ${added}, Update: ${updated}.`);
    } catch {
      alert('Gagal membaca file JSON kelas.');
    }
  };

  const exportStudentsJSON = async () => {
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    const list = await db.students.where('kelas').equals(sel.name).toArray();
    downloadJSON(`siswa_${sel.name}.json`, { version: 1, exportedAt: Date.now(), kelas: sel.name, students: list });
  };

  const importStudentsJSON = async (file: File) => {
    const sel = classes.find(c => c.id === selectedClassId); if (!sel) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const arr: any[] = Array.isArray(data) ? data : (Array.isArray(data?.students) ? data.students : []);
      if (!arr.length) { alert('File siswa JSON tidak valid.'); return; }
      let added = 0, updated = 0;
      for (const raw of arr) {
        const nis = String(raw?.nis || '').trim();
        const nama = String(raw?.nama || '').trim();
        if (!nis || !nama) continue;
        const found = await db.students.where('kelas').equals(sel.name).and(s => s.nis === nis).first();
        if (found) { await db.students.update(found.id, { nama, updatedAt: Date.now() }); updated++; }
        else { await db.students.add({ id: crypto.randomUUID(), nis, nama, kelas: sel.name, updatedAt: Date.now() }); added++; }
      }
      const list = await db.students.where('kelas').equals(sel.name).toArray(); setStudents(list);
      alert(`Impor siswa selesai. Tambah: ${added}, Update: ${updated}.`);
    } catch {
      alert('Gagal membaca file JSON siswa.');
    }
  };

  const exportBackupAll = async () => {
    const [cls, studs] = await Promise.all([
      db.classes.toArray(),
      db.students.toArray(),
    ]);
    downloadJSON('backup_master.json', { version: 1, exportedAt: Date.now(), classes: cls, students: studs });
  };

  const importBackupAll = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const classesIn = Array.isArray(data?.classes) ? data.classes as any[] : [];
      const studentsIn = Array.isArray(data?.students) ? data.students as any[] : [];
      if (!classesIn.length && !studentsIn.length) { alert('File backup JSON tidak valid.'); return; }
      for (const c of classesIn) {
        const name = String(c?.name || '').trim();
        if (!name) continue;
        const existing = await db.classes.where('name').equals(name).first();
        if (existing) await db.classes.update(existing.id, { name, updatedAt: Date.now() });
        else await db.classes.add({ id: crypto.randomUUID(), name, updatedAt: Date.now() });
      }
      for (const s of studentsIn) {
        const nis = String(s?.nis || '').trim();
        const nama = String(s?.nama || '').trim();
        const kelasName = String(s?.kelas || '').trim();
        if (!nis || !nama || !kelasName) continue;
        const found = await db.students.where('kelas').equals(kelasName).and(x => x.nis === nis).first();
        if (found) await db.students.update(found.id, { nama, kelas: kelasName, updatedAt: Date.now() });
        else await db.students.add({ id: crypto.randomUUID(), nis, nama, kelas: kelasName, updatedAt: Date.now() });
      }
      await loadClasses();
      const sel = classes.find(c => c.id === selectedClassId) || null;
      if (sel) setStudents(await db.students.where('kelas').equals(sel.name).toArray());
      alert('Restore backup selesai.');
    } catch {
      alert('Gagal membaca file backup JSON.');
    }
  };

  return (
    <div className="grid master-grid">
      {isMobile && (
        <div className="row seg" style={{marginTop:4}}>
          <button className={mobileTab==='kelas'?'active':''} onClick={()=>setMobileTab('kelas')}>Kelas</button>
          <button className={mobileTab==='siswa'?'active':''} onClick={()=>setMobileTab('siswa')}>Siswa</button>
        </div>
      )}
      <div className="card" style={{ display: isMobile && mobileTab!=='kelas' ? 'none' : undefined }}>
        <h3>Kelas</h3>
        <div className="row" style={{marginTop:8}}>
          <input placeholder="Nama kelas" value={newClass} onChange={e=>setNewClass(e.target.value)} />
          <button onClick={addClass}>Tambah</button>
        </div>
        <div className="row" style={{marginTop:8}}>
          <button onClick={exportClassesJSON}>Ekspor Kelas (JSON)</button>
          <label className="badge" style={{cursor:'pointer'}}>
            Impor Kelas JSON
            <input type="file" accept="application/json,.json" style={{display:'none'}} onChange={e=>{ const f=e.target.files?.[0]; if (f) importClassesJSON(f); e.currentTarget.value=''; }} />
          </label>
        </div>
        <div className="row" style={{marginTop:8}}>
          <button onClick={exportBackupAll}>Backup Semua (JSON)</button>
          <label className="badge" style={{cursor:'pointer'}}>
            Restore JSON
            <input type="file" accept="application/json,.json" style={{display:'none'}} onChange={e=>{ const f=e.target.files?.[0]; if (f) importBackupAll(f); e.currentTarget.value=''; }} />
          </label>
        </div>
        <div style={{marginTop:8, maxHeight:420, overflow:'auto'}}>
          {classes.map(c => (
            <div key={c.id} className="row" style={{justifyContent:'space-between', marginBottom:6}}>
              <label style={{display:'flex',alignItems:'center',gap:8}}>
                <input type="radio" checked={selectedClassId===c.id} onChange={()=>setSelectedClassId(c.id)} />
                {editingClassId===c.id ? (
                  <input value={editingClassName} onChange={e=>setEditingClassName(e.target.value)} />
                ) : (
                  <span>{c.name}</span>
                )}
              </label>
              <div className="row">
                {editingClassId===c.id ? (
                  <>
                    <button onClick={saveRename} disabled={loading}>Simpan</button>
                    <button onClick={cancelRename}>Batal</button>
                  </>
                ) : (
                  <>
                    <button onClick={()=>beginRename(c)}>Ubah</button>
                    <button onClick={()=>deleteClass(c)} style={{background:'#7f1d1d', borderColor:'#7f1d1d'}}>Hapus</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="card" style={{gridColumn:'2/3', display: isMobile && mobileTab!=='siswa' ? 'none' : undefined }}>
        <h3>Siswa</h3>
        <div className="row" style={{marginTop:8, justifyContent:'space-between'}}>
          <div className="row">
            <input placeholder="Cari nama/NIS" value={q} onChange={e=>setQ(e.target.value)} />
          </div>
          <div className="row">
            <input placeholder="NIS" value={newNis} onChange={e=>setNewNis(e.target.value)} />
            <button onClick={autoFillNewNis} title="Auto NIS berikutnya">Auto NIS</button>
            <input placeholder="Nama" value={newNama} onChange={e=>setNewNama(e.target.value)} />
            <button onClick={addStudent} disabled={!selectedClassId}>Tambah Siswa</button>
            <label className="badge" style={{cursor:'pointer'}}>
              Import CSV
              <input type="file" accept=".csv,text/csv" style={{display:'none'}} onChange={e=>{ const f=e.target.files?.[0]; if (f) importCSV(f); e.currentTarget.value=''; }} />
            </label>
            <button onClick={exportCSV} disabled={!students.length}>Ekspor CSV</button>
            <label className="badge" style={{cursor:'pointer'}}>
              Import JSON
              <input type="file" accept="application/json,.json" style={{display:'none'}} onChange={e=>{ const f=e.target.files?.[0]; if (f) importStudentsJSON(f); e.currentTarget.value=''; }} />
            </label>
            <button onClick={exportStudentsJSON} disabled={!students.length}>Ekspor JSON</button>
            <button onClick={fillMissingNis} title="Isi NIS kosong">Isi NIS</button>
            <button onClick={clearClass} style={{background:'#7f1d1d', borderColor:'#7f1d1d'}} title="Kosongkan kelas">Kosongkan</button>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table" style={{marginTop:8}}>
            <thead><tr><th>NIS</th><th>Nama</th><th>Kelas</th><th>Aksi</th></tr></thead>
            <tbody>
              {viewStudents.map(s => (
                <tr key={s.id}>
                  <td data-label="NIS"><input value={s.nis} onChange={e=>updateStudent(s.id, { nis: e.target.value })} /></td>
                  <td data-label="Nama"><input value={s.nama} onChange={e=>updateStudent(s.id, { nama: e.target.value })} /></td>
                  <td data-label="Kelas">
                    <select value={s.kelas} onChange={e=>moveStudent(s.id, e.target.value)}>
                      {classes.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
                  </td>
                  <td data-label="Aksi">
                    <button onClick={()=>deleteStudent(s.id)} style={{background:'#7f1d1d', borderColor:'#7f1d1d'}}>Hapus</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
