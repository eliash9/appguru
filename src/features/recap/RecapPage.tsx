import { useEffect, useState } from 'react';
import { db, AttendanceRow, AttendanceSession, Grade, Student } from '@db/db';
import jsPDF from 'jspdf';

export default function RecapPage(){
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0,10));
  const [kelas, setKelas] = useState('XI-IPA-1');
  const [rows, setRows] = useState<(AttendanceRow & { nama: string; nis: string })[]>([]);

  useEffect(() => { (async () => {
    const sessions = await db.attendanceSessions.where('kelas').equals(kelas).toArray();
    const sessionIds = sessions.filter(s => s.tanggal === date).map(s => s.id);
    const atts = await db.attendanceRows.where('sessionId').anyOf(sessionIds).toArray();
    const byId: Record<string, Student> = Object.fromEntries((await db.students.where('kelas').equals(kelas).toArray()).map(s=>[s.id,s]));
    setRows(atts.map(a => ({...a, nama: byId[a.studentId]?.nama || '-', nis: byId[a.studentId]?.nis || '-'})));
  })(); }, [date, kelas]);

  const exportCSV = () => {
    const header = ['nis','nama','status'];
    const lines = rows.map(r => [r.nis, r.nama, r.status]);
    const csv = [header, ...lines].map(r => r.map(x => `"${String(x).replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `rekap_${kelas}_${date}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text(`Rekap Kehadiran ${kelas} ${date}`, 10, 10);
    let y = 20;
    doc.setFontSize(10);
    rows.slice(0, 40).forEach((r, i) => { doc.text(`${i+1}. ${r.nis} ${r.nama} - ${r.status}`, 10, y); y += 6; });
    if (rows.length > 40) doc.text(`(+${rows.length - 40} lainnya)`, 10, y);
    doc.save(`rekap_${kelas}_${date}.pdf`);
  };

  return (
    <div className="grid">
      <div className="card">
        <h3>Rekap Hari Ini</h3>
        <div className="row" style={{marginTop:8}}>
          <label>Kelas <select value={kelas} onChange={e=>setKelas(e.target.value)}>
            <option>XI-IPA-1</option>
            <option>XI-IPA-2</option>
          </select></label>
          <label>Tanggal <input type="date" value={date} onChange={e=>setDate(e.target.value)} /></label>
          <button onClick={exportCSV}>Ekspor CSV</button>
          <button onClick={exportPDF}>Ekspor PDF</button>
        </div>
      </div>
      <div className="card" style={{gridColumn:'1/-1'}}>
        <table className="table">
          <thead><tr><th>NIS</th><th>Nama</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r,i) => (
              <tr key={r.id}><td>{r.nis}</td><td>{r.nama}</td><td>{r.status}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

