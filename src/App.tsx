import { NavLink, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { usePendingCount } from '@sync/usePendingCount';
import { registerSyncAndOnline } from '@sync/register';

export default function App(){
  const pending = usePendingCount();
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    registerSyncAndOnline();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return (
    <>
      <header>
        <h1>GuruKelas</h1>
        <nav className="row">
          <NavLink to="/absen" className={({isActive})=> isActive? 'active':''}>Mulai Absen</NavLink>
          <NavLink to="/nilai" className={({isActive})=> isActive? 'active':''}>Input Nilai</NavLink>
          <NavLink to="/rpp" className={({isActive})=> isActive? 'active':''}>RPP & Materi</NavLink>
          <NavLink to="/rekap" className={({isActive})=> isActive? 'active':''}>Rekap</NavLink>
          <NavLink to="/master" className={({isActive})=> isActive? 'active':''}>Siswa & Kelas</NavLink>
        </nav>
        <div style={{marginLeft:'auto'}} className="row">
          <span className="badge">{online ? 'Online' : 'Offline'}</span>
          <span className="badge">{pending} perubahan menunggu</span>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      {/* Bottom Navigation for mobile */}
      <nav className="bottom-nav">
        <div className="row">
          <NavLink to="/absen" className={({isActive})=> isActive? 'active':''}>
            <span className="icon">🗒️</span>
            <span>Absen</span>
          </NavLink>
          <NavLink to="/nilai" className={({isActive})=> isActive? 'active':''}>
            <span className="icon">✅</span>
            <span>Nilai</span>
          </NavLink>
          <NavLink to="/rpp" className={({isActive})=> isActive? 'active':''}>
            <span className="icon">📚</span>
            <span>RPP</span>
          </NavLink>
          <NavLink to="/rekap" className={({isActive})=> isActive? 'active':''}>
            <span className="icon">📊</span>
            <span>Rekap</span>
          </NavLink>
          <NavLink to="/master" className={({isActive})=> isActive? 'active':''}>
            <span className="icon">👥</span>
            <span>Data</span>
          </NavLink>
        </div>
      </nav>
    </>
  );
}
