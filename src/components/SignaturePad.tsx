import { useEffect, useRef } from 'react';
import SignaturePadLib from 'signature_pad';

export default function SignaturePad({ onSave }: { onSave: (blob: Blob) => void }){
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const resize = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      canvas.width = canvas.offsetWidth * ratio;
      canvas.height = canvas.offsetHeight * ratio;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.scale(ratio, ratio);
    };
    resize();
    window.addEventListener('resize', resize);
    padRef.current = new SignaturePadLib(canvas);
    return () => { window.removeEventListener('resize', resize); padRef.current?.off(); };
  }, []);

  const handleSave = async () => {
    const dataUrl = padRef.current?.toDataURL('image/png');
    if (!dataUrl) return;
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    onSave(blob);
  };

  return (
    <div className="card" style={{width:'100%'}}>
      <div style={{width:'100%',height:200,border:'1px dashed #1f2937',borderRadius:8,background:'#0b1225'}}>
        <canvas ref={canvasRef} style={{width:'100%',height:'100%'}}/>
      </div>
      <div className="row" style={{marginTop:8}}>
        <button onClick={()=> padRef.current?.clear()}>Bersihkan</button>
        <button onClick={handleSave}>Simpan TTD</button>
      </div>
    </div>
  );
}

