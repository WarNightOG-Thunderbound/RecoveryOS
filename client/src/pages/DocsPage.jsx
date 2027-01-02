import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Upload, Camera, FileText, Trash2, RefreshCw, ExternalLink, Sparkles, FileSearch } from 'lucide-react';
import { useStore, mutate } from '../store';
import { Card, Empty, Skeleton } from '../components/ui';
import { analyzeDoc, rebuildAutoAlerts } from '../analyze';

export default function DocsPage() {
  const S = useStore();
  const docs = S.docs || [];
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const fin = useRef(), fcam = useRef();

  async function handleFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    setBusy(true);
    for (const f of files) {
      const doc = { id: 'd' + Date.now() + Math.random().toString(36).slice(2, 6), name: f.name, size: f.size, date: new Date().toLocaleDateString('en-CA'), _file: f, text: null, a: null, busy: true };
      mutate(s => ({ docs: [doc, ...(s.docs || [])] }));
      setStage('Reading ' + f.name + '…');
      try {
        const done = await analyzeDoc(doc, st => setStage(st === 'extract' ? 'Extracting text…' : 'Researching on the web…'));
        const { _file, ...rest } = done;
        mutate(s => {
          const docs = (s.docs || []).map(d => d.id === doc.id ? { ...rest, busy: false } : d);
          return { docs, alerts: [...rebuildAutoAlerts(docs), ...(s.alerts || []).filter(a => a.kind !== 'auto')] };
        });
      } catch (e) {
        mutate(s => ({ docs: (s.docs || []).map(d => d.id === doc.id ? { ...d, busy: false, err: e.message } : d) }));
      }
    }
    setBusy(false); setStage('');
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Documents</h1>
        <p className="page-sub">Upload discharge summaries, prescriptions and records from any illness, injury or surgery — processed on your device.</p>
      </div>

      <Card>
        <div className="dropzone" onClick={() => fin.current.click()}>
          <Upload size={26} />
          <b>Drop files or tap to choose</b>
          <span>PDF · TXT · MD · photos (JPG/PNG) — text never leaves your device</span>
        </div>
        <div className="row-gap">
          <input ref={fin} type="file" hidden multiple accept=".pdf,.txt,.md,.csv,.json,.jpg,.jpeg,.png,.webp,.bmp" onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
          <input ref={fcam} type="file" hidden accept="image/*" capture="environment" onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
          <button className="btn ghost" onClick={() => fcam.current.click()}><Camera size={16} /> Scan a document</button>
        </div>
        {busy && <div className="stage"><FileSearch size={15} className="spin" /> {stage}</div>}
      </Card>

      {docs.length === 0 && !busy && (
        <Empty icon={<FileText size={30} />} title="No documents yet" text="Your analysed conditions, medicines and alerts will appear here." />
      )}

      {docs.map((d, i) => (
        <DocCard key={d.id} d={d} />
      ))}
    </div>
  );
}

function DocCard({ d }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <Card>
        <div className="doc-head">
          <div className="doc-ic"><FileText size={18} /></div>
          <div className="doc-meta"><b>{d.name}</b><small>{Math.round((d.size || 0) / 1024)} KB · {d.date}{d.analyzed ? ' · analysed ' + d.analyzed : ''}</small></div>
          <div className="doc-actions">
            {!d.a && !d.busy && <button className="icon-btn" title="Analyse" onClick={() => reupload(d)}><RefreshCw size={16} /></button>}
            <button className="icon-btn danger" title="Delete" onClick={() => mutate(s => {
              const docs = (s.docs || []).filter(x => x.id !== d.id);
              return { docs, alerts: [...rebuildAutoAlerts(docs), ...(s.alerts || []).filter(a => a.kind !== 'auto')] };
            })}><Trash2 size={16} /></button>
          </div>
        </div>

        {d.busy && <div className="skel-wrap"><Skeleton h={16} /><Skeleton w="70%" h={16} /><Skeleton w="85%" h={16} /></div>}
        {d.err && <p className="err-text">Could not read: {d.err}</p>}

        {d.a && (
          <>
            <div className="chips">
              {d.a.conds.map(c => <span key={c.n} className="pill ok">{c.n}</span>)}
              {d.a.meds.map(m => <span key={m.n} className="pill info">{m.n}</span>)}
            </div>
            {d.a.avoids.length > 0 && <p className="find-line"><b>Avoid:</b> {d.a.avoids.join(' · ')}</p>}
            {d.a.takes.length > 0 && <p className="find-line"><b>Good habits:</b> {d.a.takes.join(' · ')}</p>}
            {d.a.reds.length > 0 && <div className="sev-urgent box-sm"><b>Warning signs:</b> {d.a.reds.join(' · ')}</div>}

            {d.research && Object.keys(d.research).length > 0 && (
              <button className="link-btn" onClick={() => setOpen(o => !o)}>
                <Sparkles size={14} /> What MaHaHealthHub found on the web ({Object.keys(d.research).length}) <ExternalLink size={12} />
              </button>
            )}
            {open && d.research && (
              <div className="research">
                {Object.entries(d.research).map(([k, r]) => (
                  <div key={k} className="res-item">
                    <b>{k}</b><p>{r.text}</p><a href={r.url} target="_blank" rel="noopener">Read more <ExternalLink size={11} /></a>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </motion.div>
  );
}

// Re-analyse a doc that still has its text (file is gone after reload)
async function reupload(d) {
  mutate(s => ({ docs: (s.docs || []).map(x => x.id === d.id ? { ...x, busy: true, err: null } : x) }));
  try {
    const done = await analyzeDoc(d);
    const { _file, ...rest } = done;
    mutate(s => ({ docs: (s.docs || []).map(x => x.id === d.id ? { ...rest, busy: false } : x) }));
  } catch (e) {
    mutate(s => ({ docs: (s.docs || []).map(x => x.id === d.id ? { ...x, busy: false, err: e.message } : x) }));
  }
}
