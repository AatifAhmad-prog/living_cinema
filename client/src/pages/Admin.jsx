import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, FileJson, UploadCloud } from 'lucide-react';
import { Button, Topbar } from '../components/DesignSystem';
import { api } from '../lib/api';
import { useDemo } from '../context/DemoContext';

// A small, authenticated editor makes the timeline manageable without editing JSON in source code.
export default function Admin() {
  const { viewer } = useDemo();
  const navigate = useNavigate();
  const [json, setJson] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [preview, setPreview] = useState([]);

  function validateAndPreview(text) {
    const parsed = JSON.parse(text);
    const events = Array.isArray(parsed) ? parsed : parsed.events;
    if (!Array.isArray(events)) throw new Error('Provide an array or an object with an events array.');
    if (!events.length) throw new Error('Timeline is empty.');
    for (const [index, event] of events.entries()) {
      if (!Number.isFinite(event?.time) || event.time < 0 || event.time > 72) throw new Error(`Entry ${index + 1}: time must be between 0 and 72 seconds.`);
      if (!event.title || !event.text || !event.id) throw new Error(`Entry ${index + 1}: id, title and text required.`);
    }
    setPreview(events);
    setError('');
    return events;
  }
  async function upload() {
    try {
      setSuccess('');
      const events = validateAndPreview(json);
      const response = await api('/api/admin/timeline', { method: 'POST', body: JSON.stringify({ events }) });
      setSuccess(`${response.count} timeline markers saved in MongoDB.`);
    } catch (cause) { setError(cause.message); }
  }
  async function onFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 150_000) return setError('The timeline file must be smaller than 150 KB.');
    const text = await file.text();
    setJson(text);
    try { validateAndPreview(text); } catch (cause) { setError(cause.message); }
  }

  if (viewer?.role !== 'admin') return <div className="live-empty"><h1>Admin access required.</h1><p>The timeline uploader is restricted by the backend to administrators.</p><Button onClick={() => navigate('/dashboard')}>Return to Discover</Button></div>;
  return <div className="admin-page"><div className="ambient-background"/><Topbar/><main className="page-container admin-content">
    <button className="button button-ghost" onClick={() => navigate('/dashboard')}><ArrowLeft size={17}/> Back</button>
    <span className="eyebrow">CONTENT STUDIO · ADMIN</span><h1>Author the moments.</h1><p>Upload an approved timeline for Afterglow. The server rejects malformed events and prevents unapproved variations.</p>
    <div className="admin-grid"><section className="admin-card"><h2><FileJson size={20}/> Timeline JSON</h2><label className="admin-drop"><UploadCloud size={23}/><span>Choose a JSON file</span><input type="file" accept=".json,application/json" onChange={onFile}/></label>
      <textarea aria-label="Timeline JSON" value={json} onChange={event => setJson(event.target.value)} rows={15} placeholder='{"events":[{"id":"evt-one","time":0,"type":"scene","title":"Opening scene","text":"Original authored context."}]}'/>
      <div className="admin-actions"><Button onClick={() => { try { validateAndPreview(json); } catch (cause) { setError(cause.message); } }}>Preview markers</Button><Button onClick={upload}>Save timeline</Button></div>{error && <p className="admin-error">{error}</p>}{success && <p className="admin-success"><Check size={16}/>{success}</p>}
    </section><section className="admin-card"><h2>Scene markers</h2>{preview.length ? preview.map(item => <div className="admin-event" key={item.id}><strong>{item.time}s · {item.title}</strong><span>{item.type}</span></div>) : <p className="shelf-status">Validate your JSON to preview its markers here.</p>}</section></div>
  </main></div>;
}
