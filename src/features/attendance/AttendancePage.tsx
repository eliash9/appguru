import { useEffect, useMemo, useRef, useState } from 'react';
import { db, AttendanceSession, AttendanceRow, Student } from '@db/db';
import { enqueue } from '@sync/outbox';
import jsPDF from 'jspdf';

type Status = 'H'|'I'|'S'|'A'|'T';

function today(){
  const d = new Date();
  return d.toISOString().slice(0,10);
}

export default function AttendancePage(){
  const [kelas, setKelas] = useState('XI-IPA-1');
  const [mapel, setMapel] = useState('Matematika');
  const [jam, setJam] = useState(1);
  const [tanggal, setTanggal] = useState(today());
  const [students, setStudents] = useState<Student[]>([]);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Record<string, Status>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [jamMulai, setJamMulai] = useState('');
  const [jamAkhir, setJamAkhir] = useState('');
  const [catatan, setCatatan] = useState('');
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const searchRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

  useEffect(() => { db.students.where('kelas').equals(kelas).toArray().then(setStudents); }, [kelas]);

  // Precompute options and filtered students before effects that depend on them
  const jamOptions = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 1), []);
  const [kelasOptions, setKelasOptions] = useState<string[]>(['XI-IPA-1','XI-IPA-2']);
  const viewStudents = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return students;
    return students.filter(s => s.nama.toLowerCase().includes(term) || s.nis.toLowerCase().includes(term));
  }, [q, students]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const tag = (active?.tagName || '').toLowerCase();
      const isTyping = !!active && (tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable);

      // Save: Ctrl+S
      if (e.ctrlKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void save();
        return;
      }
      // Focus search: F
      if (!e.ctrlKey && !e.metaKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }

      const keyToStatus: Record<string, Status> = { '1':'H','2':'I','3':'S','4':'A','5':'T' };
      const st = keyToStatus[e.key];

      if (!isTyping && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        setSelectedIndex((idx) => {
          const n = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
          return Math.max(0, Math.min(n, viewStudents.length - 1));
        });
        return;
      }

      if (!isTyping && (e.key === ' ' || e.key === 'Enter')) {
        if (selectedIndex >= 0 && viewStudents[selectedIndex]) {
          e.preventDefault();
          const sid = viewStudents[selectedIndex].id;
          const order: Status[] = ['H','I','S','A','T'];
          const current = rows[sid] || 'H';
          const next = order[(order.indexOf(current) + 1) % order.length];
          toggle(sid, next);
        }
        return;
      }

      if (st) {
        if (!isTyping) {
          if (selectedIndex >= 0 && viewStudents[selectedIndex]) {
            e.preventDefault();
            const sid = viewStudents[selectedIndex].id;
            toggle(sid, st);
            return;
          }
          // Bulk-fill only visible rows without status
          const ids = viewStudents.map(s => s.id);
          setRows(prev => {
            const next = { ...prev } as Record<string, Status>;
            for (const id of ids) if (!next[id]) next[id] = st;
            return next;
          });
          setDirty(true);
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewStudents, selectedIndex, rows]);

  // Load kelas options dynamically from classes + students
  useEffect(() => {
    (async () => {
      const cls = await db.classes.toArray().catch(()=>[]);
      const studs = await db.students.orderBy('kelas').toArray();
      const names = Array.from(new Set([ ...cls.map((c:any)=>c.name), ...studs.map(s=>s.kelas) ].filter(Boolean))).sort();
      if (names.length) setKelasOptions(names);
    })();
  }, []);

  // Auto-detect existing session for the same key
  useEffect(() => {
    (async () => {
      const existing = await db.attendanceSessions
        .where('kelas').equals(kelas)
        .and(s => s.mapel === mapel && s.tanggal === tanggal && s.jamKe === jam)
        .first();
      if (existing) {
        setSessionId(existing.id);
        setJamMulai(existing.jamMulai || '');
        setJamAkhir(existing.jamAkhir || '');
        setCatatan((existing as any).catatan || '');
        const atts = await db.attendanceRows.where('sessionId').equals(existing.id).toArray();
        const next: Record<string, Status> = {};
        const nextNotes: Record<string, string> = {};
        for (const r of atts) { next[r.studentId] = r.status; if ((r as any).note) nextNotes[r.studentId] = (r as any).note as string; }
        setRows(next);
        setNotes(nextNotes);
        setDirty(false);
      } else {
        setSessionId(null);
        setRows({});
        setNotes({});
        setCatatan('');
      }
    })();
  }, [kelas, mapel, tanggal, jam]);

  const startSession = async () => {
    if (starting) return;
    setStarting(true);
    try {
      // Reuse if already started for same key
      const existing = await db.attendanceSessions
        .where('kelas').equals(kelas)
        .and(s => s.mapel === mapel && s.tanggal === tanggal && s.jamKe === jam)
        .first();
      if (existing) {
        setSessionId(existing.id);
        setJamMulai(existing.jamMulai || '');
        setJamAkhir(existing.jamAkhir || '');
        setCatatan((existing as any).catatan || '');
        const atts = await db.attendanceRows.where('sessionId').equals(existing.id).toArray();
        const next: Record<string, Status> = {};
        const nextNotes: Record<string, string> = {};
        for (const r of atts) { next[r.studentId] = r.status; if ((r as any).note) nextNotes[r.studentId] = (r as any).note as string; }
        setRows(next);
        setNotes(nextNotes);
        setDirty(false);
        return;
      }
      const sess: AttendanceSession = {
        id: crypto.randomUUID(), kelas, mapel, tanggal, jamKe: jam, jamMulai, jamAkhir, catatan, synced: false, updatedAt: Date.now()
      };
      await db.attendanceSessions.add(sess);
      setSessionId(sess.id);
    } catch (e) {
      console.error('Gagal memulai sesi:', e);
      alert('Gagal memulai sesi. Coba lagi.');
    } finally {
      setStarting(false);
    }
  };

  const toggle = (studentId: string, st: Status) => {
    setRows(prev => ({ ...prev, [studentId]: st }));
    setDirty(true);
  };

  const setNote = (studentId: string, text: string) => {
    setNotes(prev => ({ ...prev, [studentId]: text }));
    setDirty(true);
  };

  const save = async () => {
    if (!sessionId) return;
    const now = Date.now();
    // update session times if changed
    await db.attendanceSessions.update(sessionId, { jamMulai, jamAkhir, catatan, updatedAt: now, synced: false }).catch(()=>{});

    // Upsert attendance rows (avoid duplicates)
    const existing = await db.attendanceRows.where('sessionId').equals(sessionId).toArray();
    const byStudent = new Map(existing.map(r => [r.studentId, r]));
    const toPut: AttendanceRow[] = students.map(s => {
      const base = byStudent.get(s.id);
      const status = rows[s.id] || 'H';
      const note = (notes[s.id] ?? (base as any)?.note) as any;
      if (base) {
        return { ...(base as any), status, note, synced: false, updatedAt: now } as any;
      }
      return { id: crypto.randomUUID(), sessionId, studentId: s.id, status, note, synced: false, updatedAt: now } as any;
    });
    await db.attendanceRows.bulkPut(toPut as any);
    // enqueue for sync
    const session = await db.attendanceSessions.get(sessionId);
    await enqueue('attendance/batch', { session, rows: toPut });
    alert('Absensi tersimpan (offline). Akan sinkron saat online.');
    setDirty(false);
  };

  // Persist pilihan terakhir (kelas/mapel/jam/tanggal) ke IndexedDB (kv)
  useEffect(() => {
    db.kv?.put({ key: 'attendance.prefs', value: { kelas, mapel, jam, tanggal, jamMulai, jamAkhir } }).catch(()=>{});
  }, [kelas, mapel, jam, tanggal, jamMulai, jamAkhir]);

  useEffect(() => {
    (async () => {
      try {
        const kv = await db.kv?.get('attendance.prefs');
        if (kv?.value) {
          setKelas(kv.value.kelas ?? kelas);
          setMapel(kv.value.mapel ?? mapel);
          setJam(kv.value.jam ?? jam);
          setTanggal(kv.value.tanggal ?? tanggal);
          setJamMulai(kv.value.jamMulai ?? '');
          setJamAkhir(kv.value.jamAkhir ?? '');
        }
      } catch {}
    })();
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const endSession = async () => {
    if (!sessionId) return;
    if (dirty) {
      const ok = confirm('Data absensi belum disimpan. Yakin akhiri sesi dan buang perubahan?');
      if (!ok) return;
    }
    setSessionId(null);
    setRows({});
    setNotes({});
    setDirty(false);
  };

  const counts = useMemo(() => {
    const c: Record<Status, number> = { H:0, I:0, S:0, A:0, T:0 };
    Object.values(rows).forEach(st => { c[st] = (c[st]||0)+1; });
    return c;
  }, [rows]);

  useEffect(() => {
    // Ensure selected row is in view
    if (selectedIndex >= 0) {
      const el = rowRefs.current[selectedIndex];
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const mapelOptions = ['Matematika','Bahasa Indonesia','Bahasa Inggris','Fisika','Kimia','Biologi','Sejarah','Geografi','Ekonomi','Sosiologi','Informatika'];

  const exportCurrentCSV = () => {
    const header = ['kelas','mapel','tanggal','jamKe','nis','nama','status','keterangan'];
    const lines = students.map(s => [
      kelas, mapel, tanggal, String(jam), s.nis, s.nama, (rows[s.id] || 'H'), (notes[s.id] || '')
    ]);
    const csv = [header, ...lines].map(r => r.map(x => `"${String(x).replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `absensi_${kelas}_${mapel}_${tanggal}_jam${jam}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const exportCurrentPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(12);
    doc.text(`Absensi ${kelas} - ${mapel}`, 10, 10);
    doc.setFontSize(10);
    const header2 = `Tanggal ${tanggal} • Jam ${jam}${jamMulai?` (${jamMulai}`:''}${jamAkhir?`-${jamAkhir})`:jamMulai?')':''}`;
    doc.text(header2, 10, 16);
    if (catatan) { doc.text(`Catatan: ${catatan}`, 10, 22); }
    let y = catatan ? 30 : 26;
    students.slice(0, 45).forEach((s, i) => {
      const status = rows[s.id] || 'H';
      const ket = notes[s.id] || '';
      doc.text(`${i+1}. ${s.nis} ${s.nama} - ${status}${ket?` (${ket})`:''}`, 10, y);
      y += 6;
    });
    if (students.length > 45) doc.text(`(+${students.length - 45} lainnya)`, 10, y);
    doc.save(`absensi_${kelas}_${mapel}_${tanggal}_jam${jam}.pdf`);
  };

  return (
    <div className="grid">
      <div className="card" style={{gridColumn:'1/-1'}}>
        <h3>Mulai Absen</h3>
        <div className="row" style={{marginTop:8}}>
          <label>Kelas <select value={kelas} onChange={e=>setKelas(e.target.value)}>
            {kelasOptions.map(k => <option key={k} value={k}>{k}</option>)}
          </select></label>
          <label>Mapel <select value={mapel} onChange={e=>setMapel(e.target.value)}>
            {mapelOptions.map(m => <option key={m} value={m}>{m}</option>)}
          </select></label>
          <label>Jam ke <select value={jam} onChange={e=>setJam(parseInt(e.target.value))} disabled={!!sessionId}>
            {jamOptions.map(j => <option key={j} value={j}>{j}</option>)}
          </select></label>
          <label>Tanggal <input type="date" value={tanggal} onChange={e=>setTanggal(e.target.value)} /></label>
          <label>Mulai <input type="time" value={jamMulai} onChange={e=>setJamMulai(e.target.value)} /></label>
          <label>Akhir <input type="time" value={jamAkhir} onChange={e=>setJamAkhir(e.target.value)} /></label>
          <label style={{flex:1}}>Berita acara <input style={{width:'100%'}} placeholder="Catatan global (opsional)" value={catatan} onChange={e=>setCatatan(e.target.value)} /></label>
          <button onClick={startSession} disabled={!!sessionId || starting}>{starting ? '...' : 'Start'}</button>
          {sessionId && <button onClick={endSession} style={{background:'#7f1d1d',borderColor:'#7f1d1d'}}>Akhiri Sesi</button>}
        </div>
        {sessionId && <p className="badge" style={{marginTop:8}}>Sesi aktif: {kelas} · {mapel} · {tanggal} · Jam {jam}</p>}
        <p className="muted" style={{marginTop:8}}>Shortcut: <span className="kbd">1</span>=H, <span className="kbd">2</span>=I, <span className="kbd">3</span>=S, <span className="kbd">4</span>=A, <span className="kbd">5</span>=T</p>
      </div>
      <div className="card" style={{gridColumn:'1/-1'}}>
        <div className="row" style={{justifyContent:'space-between', alignItems:'center'}}>
          <strong>Daftar Siswa ({viewStudents.length}/{students.length})</strong>
          <input ref={searchRef} placeholder="Cari nama/NIS..." value={q} onChange={e=>setQ(e.target.value)} />
          <div className="row">
            <span className="badge">H: {counts.H}</span>
            <span className="badge">I: {counts.I}</span>
            <span className="badge">S: {counts.S}</span>
            <span className="badge">A: {counts.A}</span>
            <span className="badge">T: {counts.T}</span>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table" style={{marginTop:8}}>
            <thead><tr><th>NIS</th><th>Nama</th><th>Status</th><th>Keterangan</th></tr></thead>
            <tbody>
              {viewStudents.map((s, i) => (
                <tr key={s.id} ref={el => (rowRefs.current[i] = el)} onClick={()=> setSelectedIndex(i)} style={{background: i===selectedIndex? '#0ea5e922' : undefined}}>
                  <td data-label="NIS">{s.nis}</td>
                  <td data-label="Nama">{s.nama}</td>
                  <td data-label="Status">
                    {(['H','I','S','A','T'] as Status[]).map(st => (
                      <button key={st} className="status-btn" onClick={()=>toggle(s.id, st)} style={{marginRight:6, background: rows[s.id]===st? '#0ea5e955': undefined}}>{st}</button>
                    ))}
                  </td>
                  <td data-label="Keterangan">
                    <input placeholder="ket.." value={notes[s.id] || ''} onChange={e=>setNote(s.id, e.target.value)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{justifyContent:'flex-end', marginTop:8}}>
          <button onClick={exportCurrentCSV}>Ekspor CSV</button>
          <button onClick={exportCurrentPDF}>Ekspor PDF</button>
          <button onClick={save} disabled={!sessionId}>Simpan & Antri Sync</button>
        </div>
      </div>
    </div>
  );
}
