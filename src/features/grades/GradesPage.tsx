import { useEffect, useMemo, useState } from 'react';
import { db, Grade, Student } from '@db/db';
import { enqueue } from '@sync/outbox';
import jsPDF from 'jspdf';

export default function GradesPage(){
  const [mapel, setMapel] = useState('Matematika');
  const [komponen, setKomponen] = useState('Tugas 1');
  const [tanggal, setTanggal] = useState(new Date().toISOString().slice(0,10));
  const [kelas, setKelas] = useState('XI-IPA-1');
  const [max, setMax] = useState(100);
  const [students, setStudents] = useState<Student[]>([]);
  const [nilai, setNilai] = useState<Record<string, number>>({});
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [kelasOptions, setKelasOptions] = useState<string[]>(['XI-IPA-1','XI-IPA-2']);
  const [mapelOptions, setMapelOptions] = useState<string[]>(['Matematika','Bahasa Indonesia','Bahasa Inggris','Fisika','Kimia','Biologi','Sejarah','Geografi','Ekonomi','Sosiologi','Informatika']);
  const [komponenOptions, setKomponenOptions] = useState<string[]>(['Tugas 1','Tugas 2','Ulangan Harian','UTS','UAS']);

  useEffect(() => { db.students.where('kelas').equals(kelas).toArray().then(setStudents); }, [kelas]);

  // dynamic kelas options
  useEffect(() => {
    (async () => {
      const cls = await db.classes.toArray().catch(()=>[] as any[]);
      const studs = await db.students.orderBy('kelas').toArray();
      const names = Array.from(new Set([ ...cls.map((c:any)=>c.name), ...studs.map(s=>s.kelas) ].filter(Boolean))).sort();
      if (names.length) setKelasOptions(names);
    })();
  }, []);

  // dynamic mapel and komponen suggestions based on existing grades
  useEffect(() => {
    (async () => {
      const all = await db.grades.toArray();
      const mapels = Array.from(new Set(all.map(g => g.mapel))).filter(Boolean) as string[];
      if (mapels.length) setMapelOptions(prev => Array.from(new Set([...prev, ...mapels])).sort());
      const ks = all.filter(g => g.mapel === mapel).map(g => g.komponen);
      const kset = Array.from(new Set(ks)).filter(Boolean) as string[];
      if (kset.length) setKomponenOptions(prev => Array.from(new Set([...prev, ...kset])).sort());
    })();
  }, [mapel]);

  const adjust = (id: string, delta: number) => setNilai(p => ({ ...p, [id]: Math.max(0, Math.min(max, (p[id]||0) + delta)) }));

  // Load existing grades for the selected combination and prefill
  useEffect(() => {
    (async () => {
      const studs = await db.students.where('kelas').equals(kelas).toArray();
      const ids = new Set(studs.map(s => s.id));
      const existing = await db.grades.where('mapel').equals(mapel).and(g => g.komponen === komponen && g.tanggal === tanggal).toArray();
      const values: Record<string, number> = {};
      const lock: Record<string, boolean> = {};
      for (const g of existing) {
        if (ids.has(g.studentId)) {
          values[g.studentId] = g.skor;
          if (g.synced) lock[g.studentId] = true;
        }
      }
      setNilai(values);
      setLocked(lock);
    })();
  }, [kelas, mapel, komponen, tanggal]);

  const save = async () => {
    const now = Date.now();
    // fetch current existing relevant grades
    const existing = await db.grades.where('mapel').equals(mapel).and(g => g.komponen === komponen && g.tanggal === tanggal).toArray();
    const byStudent = new Map(existing.map(r => [r.studentId, r]));
    const toPut: Grade[] = [];
    for (const s of students) {
      const base = byStudent.get(s.id);
      const skor = nilai[s.id] ?? 0;
      if (base) {
        if (base.synced) continue; // do not overwrite synced
        toPut.push({ ...base, skor, max, updatedAt: now, synced: false });
      } else {
        toPut.push({ id: crypto.randomUUID(), studentId: s.id, mapel, komponen, tanggal, skor, max, synced: false, updatedAt: now });
      }
    }
    if (!toPut.length) { alert('Tidak ada perubahan untuk disimpan.'); return; }
    await db.grades.bulkPut(toPut);
    await enqueue('grades/batch', { kelas, mapel, komponen, tanggal, rows: toPut });
    alert('Nilai disimpan offline. Akan disinkronkan saat online.');
  };

  const average = useMemo(() => {
    const nums = students.map(s => nilai[s.id] ?? 0);
    return nums.length ? (nums.reduce((a,b)=>a+b,0)/nums.length).toFixed(1) : '0.0';
  }, [nilai, students]);

  const exportCSV = () => {
    const header = ['kelas','mapel','komponen','tanggal','nis','nama','skor','max'];
    const lines = students.map(s => [kelas, mapel, komponen, tanggal, s.nis, s.nama, String(nilai[s.id] ?? 0), String(max)]);
    const csv = [header, ...lines].map(r => r.map(x => `"${String(x).replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `nilai_${kelas}_${mapel}_${komponen}_${tanggal}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(12);
    doc.text(`Nilai ${kelas} - ${mapel}`, 10, 10);
    doc.setFontSize(10);
    doc.text(`Komponen: ${komponen}`, 10, 16);
    doc.text(`Tanggal: ${tanggal} • Max: ${max} • Rata-rata: ${average}`, 10, 22);
    let y = 30;
    students.slice(0, 45).forEach((s, i) => {
      const sc = nilai[s.id] ?? 0;
      doc.text(`${i+1}. ${s.nis} ${s.nama} - ${sc}/${max}`, 10, y);
      y += 6;
    });
    if (students.length > 45) doc.text(`(+${students.length - 45} lainnya)`, 10, y);
    doc.save(`nilai_${kelas}_${mapel}_${komponen}_${tanggal}.pdf`);
  };

  return (
    <div className="grid">
      <div className="card">
        <h3>Input Nilai</h3>
        <div className="row" style={{marginTop:8}}>
          <label>Kelas <select value={kelas} onChange={e=>setKelas(e.target.value)}>
            {kelasOptions.map(k => <option key={k} value={k}>{k}</option>)}
          </select></label>
          <label>Mapel <select value={mapel} onChange={e=>setMapel(e.target.value)}>
            {mapelOptions.map(m => <option key={m} value={m}>{m}</option>)}
          </select></label>
          <label>Komponen <input list="komponen-list" value={komponen} onChange={e=>setKomponen(e.target.value)} />
            <datalist id="komponen-list">
              {komponenOptions.map(k => <option key={k} value={k} />)}
            </datalist>
          </label>
          <label>Tanggal <input type="date" value={tanggal} onChange={e=>setTanggal(e.target.value)} /></label>
          <label>Maks <input type="number" min={1} value={max} onChange={e=>setMax(parseInt(e.target.value||'100'))} /></label>
        </div>
      </div>
      <div className="card" style={{gridColumn:'1/-1'}}>
        <div className="row" style={{justifyContent:'space-between', alignItems:'center'}}>
          <strong>Daftar Siswa ({students.length})</strong>
          <span className="badge">Rata-rata: {average}</span>
          <div className="row">
            <button onClick={exportCSV}>Ekspor CSV</button>
            <button onClick={exportPDF}>Ekspor PDF</button>
          </div>
        </div>
        <div className="table-responsive">
          <table className="table" style={{marginTop:8}}>
            <thead><tr><th>NIS</th><th>Nama</th><th>Nilai</th></tr></thead>
            <tbody>
              {students.map(s => {
                const isLocked = !!locked[s.id];
                return (
                  <tr key={s.id}>
                    <td data-label="NIS">{s.nis}</td>
                    <td data-label="Nama">{s.nama}</td>
                    <td data-label="Nilai">
                      <div className="row">
                        <button disabled={isLocked} onClick={()=>adjust(s.id,-1)}>-</button>
                        <input style={{width:80,textAlign:'center'}} type="number" disabled={isLocked} value={nilai[s.id]??0} onChange={e=>setNilai(p=>({...p,[s.id]:parseInt(e.target.value||'0')}))} />
                        <button disabled={isLocked} onClick={()=>adjust(s.id,1)}>+</button>
                        <span className="muted">/ {max}{isLocked?' (terkunci)': ''}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row" style={{justifyContent:'flex-end', marginTop:8}}>
          <button onClick={save}>Simpan & Antri Sync</button>
        </div>
      </div>
    </div>
  );
}
