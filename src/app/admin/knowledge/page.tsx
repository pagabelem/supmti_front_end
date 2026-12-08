/* eslint-disable react/no-unescaped-entities */
// src/app/admin/knowledge/page.tsx
'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Database, Upload, Trash2, Loader2, Plus, CheckCircle2, Search, RefreshCw, X, AlertCircle, Brain, Zap, Info, XCircle, Pin, Eye, Download, Pencil, Save, FilePlus } from 'lucide-react';
import { cn } from '@/lib/utils';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
function getUid() { try { return JSON.parse(localStorage.getItem('supmti-auth')||'{}')?.state?.user?.id||''; } catch { return ''; } }
function headers(): HeadersInit { const u = getUid(); const h: Record<string,string> = {}; if (u) h['X-User-Id'] = String(u); return h; }

interface Doc {
  id: string; title: string; source?: string; filename?: string;
  uploaded_at?: string | null; chunks_count?: number;
  file_type?: string; file_size?: number | null;
  etat?: 'indexe' | 'a_reindexer' | 'vide' | 'illisible' | 'orphelin';
  pinned?: boolean; systeme?: boolean;
}

interface IndexInfo {
  total_documents: number; total_chunks: number;
  derniere_indexation?: string | null; a_jour: boolean;
}

// Extrait le message d'erreur renvoyé par l'API ({detail: "..."} ou {error: "..."})
async function errText(res: Response): Promise<string> {
  if (res.status === 401 || res.status === 403) {
    return "Accès réservé aux administrateurs. Reconnectez-vous avec un compte admin.";
  }
  const raw = await res.text().catch(() => '');
  try {
    const j = JSON.parse(raw);
    return String(j.detail || j.error || raw || `Erreur ${res.status}`);
  } catch {
    return raw || `Erreur ${res.status}`;
  }
}

// Composant Modal stylé
function Modal({ isOpen, onClose, title, message, type = 'info', onConfirm }: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  message: string;
  type?: 'success' | 'error' | 'warning' | 'info';
  onConfirm?: () => void;
}) {
  if (!isOpen) return null;

  const colors = {
    success: { bg: 'bg-emerald-50 dark:bg-emerald-500/10', border: 'border-emerald-200 dark:border-emerald-500/30', icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400' },
    error: { bg: 'bg-red-50 dark:bg-red-500/10', border: 'border-red-200 dark:border-red-500/30', icon: XCircle, color: 'text-red-600 dark:text-red-400' },
    warning: { bg: 'bg-amber-50 dark:bg-amber-500/10', border: 'border-amber-200 dark:border-amber-500/30', icon: AlertCircle, color: 'text-amber-600 dark:text-amber-400' },
    info: { bg: 'bg-blue-50 dark:bg-blue-500/10', border: 'border-blue-200 dark:border-blue-500/30', icon: Info, color: 'text-blue-600 dark:text-blue-400' },
  };

  const Icon = colors[type].icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className={cn("relative max-w-md w-full rounded-2xl border shadow-2xl animate-in zoom-in-95 duration-200", colors[type].bg, colors[type].border)}>
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={cn("w-10 h-10 rounded-full flex items-center justify-center", colors[type].bg, colors[type].border)}>
              <Icon size={20} className={colors[type].color} />
            </div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">{title}</h3>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-6 whitespace-pre-line">{message}</p>
          <div className="flex gap-3 justify-end">
            {onConfirm ? (
              <>
                <button onClick={onClose} className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300 text-sm font-medium hover:bg-gray-200 dark:hover:bg-slate-600 transition-all">
                  Annuler
                </button>
                <button onClick={onConfirm} className={cn("px-4 py-2 rounded-lg text-white text-sm font-medium transition-all", 
                  type === 'error' ? "bg-red-600 hover:bg-red-700" : "bg-[#006666] hover:bg-[#004d4d]"
                )}>
                  Confirmer
                </button>
              </>
            ) : (
              <button onClick={onClose} className={cn("px-4 py-2 rounded-lg text-white text-sm font-medium transition-all", 
                type === 'error' ? "bg-red-600 hover:bg-red-700" : "bg-[#006666] hover:bg-[#004d4d]"
              )}>
                Fermer
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const TYPE_COLORS: Record<string,string> = {
  pdf:  'bg-red-50 dark:bg-red-500/10 text-red-500 dark:text-red-400',
  txt:  'bg-blue-50 dark:bg-blue-500/10 text-blue-500 dark:text-blue-400',
  md:   'bg-blue-50 dark:bg-blue-500/10 text-blue-500 dark:text-blue-400',
  docx: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 dark:text-indigo-400',
};

type ModalType = 'success' | 'error' | 'warning' | 'info';

export default function AdminKnowledge() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [indexInfo, setIndexInfo] = useState<IndexInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [title, setTitle] = useState('');
  const [pinNew, setPinNew] = useState(false);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string|null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<Doc | null>(null);
  // Aperçu du contenu d'un document
  const [viewer, setViewer] = useState<{ doc: Doc; content: string | null } | null>(null);
  // Édition du texte (document existant ou nouveau document)
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftPinned, setDraftPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  // États pour les modales
  const [modal, setModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: ModalType;
    onConfirm?: () => void;
  }>({ isOpen: false, title: '', message: '', type: 'info' });

  const showModal = (title: string, message: string, type: ModalType = 'info', onConfirm?: () => void) => {
    setModal({ isOpen: true, title, message, type, onConfirm });
  };
  const closeModal = () => setModal(prev => ({ ...prev, isOpen: false }));

  // Applique la réponse du serveur (liste réelle des documents + état de l'index)
  const applyState = (data: { documents?: Doc[]; index?: IndexInfo }) => {
    if (Array.isArray(data.documents)) setDocs(data.documents);
    if (data.index) setIndexInfo(data.index);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/admin/documents`, { credentials:'include', headers:headers() });
      if (!res.ok) {
        setDocs([]);
        showModal('Erreur de chargement', await errText(res), 'error');
        return;
      }
      applyState(await res.json());
    } catch (err) {
      console.error('Load error:', err);
      setDocs([]);
      showModal('Erreur de chargement', 'Impossible de charger les documents. Vérifiez que le serveur est démarré.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(()=>{ load(); },[load]);

  // Message affiché après une opération qui déclenche une réindexation automatique
  const reportIndex = (okTitle: string, okMessage: string, data: { index_ok?: boolean; index_message?: string }) => {
    if (data.index_ok === false) {
      showModal(
        'Enregistré, mais indexation échouée',
        `${okMessage}\n\nL'index vectoriel n'a pas pu être reconstruit :\n${data.index_message || 'erreur inconnue'}\n\nCliquez sur "Reconstruire l'index" pour réessayer.`,
        'warning'
      );
    } else {
      showModal(okTitle, `${okMessage}\n\n${data.index_message || ''}`.trim(), 'success');
    }
  };

  const handleReindex = () => {
    showModal(
      'Reconstruire l\'index vectoriel',
      'Tous les documents vont être relus, redécoupés en chunks, ré-encodés (embeddings) et l\'index vectoriel sera entièrement régénéré. Cela peut prendre de quelques secondes à une minute.',
      'warning',
      async () => {
        closeModal();
        setReindexing(true);
        try {
          const res = await fetch(`${API}/api/admin/reindex`, { method:'POST', credentials:'include', headers:headers() });
          if (res.ok) {
            const data = await res.json();
            applyState(data);
            showModal('Index reconstruit', data.message || 'L\'index vectoriel a été reconstruit avec succès.', 'success');
          } else {
            showModal('Erreur', `Impossible de reconstruire l'index : ${await errText(res)}`, 'error');
          }
        } catch (error) {
          console.error('Reindex error:', error);
          showModal('Erreur', 'Impossible de contacter le serveur. Vérifiez que le backend est démarré.', 'error');
        } finally {
          setReindexing(false);
        }
      }
    );
  };

  const handleInvalidateCache = () => {
    showModal(
      'Vider le cache SAMI',
      'Cette action vide la mémoire cache de SAMI (contexte, prompts, audios générés) et recharge l\'index depuis le disque. Les documents ne sont pas modifiés.',
      'info',
      async () => {
        closeModal();
        setClearing(true);
        try {
          const res = await fetch(`${API}/api/admin/cache/invalidate`, { method:'POST', credentials:'include', headers:headers() });
          if (res.ok) {
            const data = await res.json();
            showModal(
              'Cache vidé',
              `Le cache de SAMI a été vidé.\n\n${data.chunks_charges ?? 0} chunks rechargés · ${data.audios_supprimes ?? 0} audio(s) supprimé(s).`,
              'success'
            );
            load();
          } else {
            showModal('Erreur', `Impossible de vider le cache : ${await errText(res)}`, 'error');
          }
        } catch (error) {
          console.error('Cache invalidate error:', error);
          showModal('Erreur', 'Impossible de contacter le serveur. Vérifiez que le backend est démarré.', 'error');
        } finally {
          setClearing(false);
        }
      }
    );
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    if (!title.trim()) {
      showModal('Titre manquant', 'Veuillez renseigner un titre pour le document avant de l\'ajouter.', 'warning');
      input.value = '';
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim());
      fd.append('pinned', pinNew ? 'true' : 'false');
      const res = await fetch(`${API}/api/admin/documents/upload`, {
        method:'POST', credentials:'include', headers:headers(), body:fd,
      });
      if (!res.ok) {
        showModal('Erreur d\'ajout', await errText(res), 'error');
        return;
      }
      const data = await res.json();
      applyState(data);
      reportIndex('Document ajouté', `"${title.trim()}" a été ajouté à la base de connaissance.`, data);
      setTitle('');
      setPinNew(false);
    } catch (err) {
      console.error('Upload error:', err);
      showModal('Erreur technique', 'Impossible de joindre le serveur. Vérifiez que le backend est démarré.', 'error');
    } finally {
      setUploading(false);
      input.value = '';
    }
  };

  const handleDelete = (doc: Doc) => {
    showModal(
      'Confirmer la suppression',
      `Voulez-vous vraiment supprimer "${doc.title}" ?\n\nLe fichier sera définitivement supprimé du serveur et l'index sera reconstruit : SAMI ne pourra plus utiliser son contenu.`,
      'error',
      async () => {
        closeModal();
        setBusyId(doc.id);
        try {
          const res = await fetch(`${API}/api/admin/documents/${encodeURIComponent(doc.id)}`, {
            method:'DELETE', credentials:'include', headers:headers(),
          });
          if (res.ok) {
            const data = await res.json();
            applyState(data);
            reportIndex('Document supprimé', `"${doc.title}" a été supprimé.`, data);
          } else {
            showModal('Erreur', `Impossible de supprimer le document : ${await errText(res)}`, 'error');
          }
        } catch (err) {
          console.error('Delete error:', err);
          showModal('Erreur', 'Impossible de contacter le serveur.', 'error');
        } finally {
          setBusyId(null);
        }
      }
    );
  };

  const closeViewer = () => { setViewer(null); setEditing(false); setSaving(false); };

  // Un document est modifiable en ligne s'il est stocké en texte et que son fichier existe
  const canEdit = (doc: Doc) => doc.id === '' || ((doc.filename || doc.id).toLowerCase().endsWith('.txt') && doc.etat !== 'orphelin');

  const startEdit = () => {
    if (!viewer || viewer.content === null) return;
    setDraft(viewer.content);
    setDraftTitle(viewer.doc.title);
    setDraftPinned(!!viewer.doc.pinned);
    setEditing(true);
  };

  const openNew = () => {
    setViewer({ doc: { id: '', title: '' }, content: '' });
    setDraft('');
    setDraftTitle('');
    setDraftPinned(false);
    setEditing(true);
  };

  const saveDraft = async () => {
    if (!viewer) return;
    const isNew = viewer.doc.id === '';
    if (!draftTitle.trim()) { showModal('Titre manquant', 'Veuillez renseigner un titre.', 'warning'); return; }
    if (draft.trim().length < 20) { showModal('Contenu trop court', 'Le contenu doit faire au moins 20 caractères.', 'warning'); return; }
    setSaving(true);
    try {
      const h = new Headers(headers());
      h.set('Content-Type', 'application/json');
      const res = isNew
        ? await fetch(`${API}/api/admin/documents/text`, {
            method:'POST', credentials:'include', headers:h,
            body: JSON.stringify({ title: draftTitle.trim(), content: draft, pinned: draftPinned }),
          })
        : await fetch(`${API}/api/admin/documents/${encodeURIComponent(viewer.doc.id)}/content`, {
            method:'PUT', credentials:'include', headers:h,
            body: JSON.stringify({ title: draftTitle.trim(), content: draft }),
          });
      if (!res.ok) {
        showModal('Erreur', `Impossible d'enregistrer : ${await errText(res)}`, 'error');
        return;
      }
      const data = await res.json();
      applyState(data);
      closeViewer();
      reportIndex(
        isNew ? 'Document créé' : 'Document modifié',
        isNew ? `"${draftTitle.trim()}" a été ajouté à la base de connaissance.` : `"${draftTitle.trim()}" a été enregistré.`,
        data
      );
    } catch (err) {
      console.error('Save error:', err);
      showModal('Erreur', 'Impossible de contacter le serveur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleView = async (doc: Doc) => {
    setEditing(false);
    setViewer({ doc, content: null });
    try {
      const res = await fetch(`${API}/api/admin/documents/${encodeURIComponent(doc.id)}/content`, {
        credentials:'include', headers:headers(),
      });
      if (!res.ok) {
        setViewer(null);
        showModal('Erreur', `Impossible d'ouvrir le document : ${await errText(res)}`, 'error');
        return;
      }
      const data = await res.json();
      setViewer({ doc, content: String(data.content ?? '') });
    } catch (err) {
      console.error('View error:', err);
      setViewer(null);
      showModal('Erreur', 'Impossible de contacter le serveur.', 'error');
    }
  };

  const downloadViewer = () => {
    if (!viewer || viewer.content === null) return;
    const url = URL.createObjectURL(new Blob([viewer.content], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = (viewer.doc.filename || viewer.doc.id).replace(/\.pdf$/i, '.txt');
    a.click();
    URL.revokeObjectURL(url);
  };

  const askReplace = (doc: Doc) => {
    replaceTarget.current = doc;
    replaceInput.current?.click();
  };

  const handleReplaceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    const doc = replaceTarget.current;
    input.value = '';
    if (!file || !doc) return;
    showModal(
      'Remplacer le document',
      `Remplacer "${doc.title}" par le fichier "${file.name}" ?\n\nL'ancien contenu sera définitivement supprimé et l'index sera reconstruit.`,
      'warning',
      async () => {
        closeModal();
        setBusyId(doc.id);
        try {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch(`${API}/api/admin/documents/${encodeURIComponent(doc.id)}/replace`, {
            method:'POST', credentials:'include', headers:headers(), body:fd,
          });
          if (res.ok) {
            const data = await res.json();
            applyState(data);
            reportIndex('Document remplacé', `"${doc.title}" a été remplacé par "${file.name}".`, data);
          } else {
            showModal('Erreur', `Impossible de remplacer le document : ${await errText(res)}`, 'error');
          }
        } catch (err) {
          console.error('Replace error:', err);
          showModal('Erreur', 'Impossible de contacter le serveur.', 'error');
        } finally {
          setBusyId(null);
        }
      }
    );
  };

  const togglePin = async (doc: Doc) => {
    setBusyId(doc.id);
    try {
      const h = new Headers(headers());
      h.set('Content-Type', 'application/json');
      const res = await fetch(`${API}/api/admin/documents/${encodeURIComponent(doc.id)}`, {
        method:'PATCH', credentials:'include', headers:h,
        body: JSON.stringify({ pinned: !doc.pinned }),
      });
      if (res.ok) applyState(await res.json());
      else showModal('Erreur', await errText(res), 'error');
    } catch (err) {
      console.error('Pin error:', err);
      showModal('Erreur', 'Impossible de contacter le serveur.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = docs.filter(d=>
    !search ||
    d.title.toLowerCase().includes(search.toLowerCase()) ||
    (d.source||'').toLowerCase().includes(search.toLowerCase())
  );

  const totalChunks = indexInfo?.total_chunks ?? docs.reduce((s,d)=>s+(d.chunks_count||0), 0);
  const indexAJour = indexInfo ? indexInfo.a_jour : true;
  const working = uploading || reindexing || busyId !== null;

  return (
    <div className="p-8 bg-gray-50 dark:bg-slate-900 min-h-full">
      {/* Modal */}
      <Modal
        isOpen={modal.isOpen}
        onClose={closeModal}
        title={modal.title}
        message={modal.message}
        type={modal.type}
        onConfirm={modal.onConfirm}
      />

      {/* Aperçu / édition du contenu d'un document */}
      {viewer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => { if (!editing) closeViewer(); }}>
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 p-5 border-b border-gray-100 dark:border-slate-700">
              <div className="flex-1 min-w-0">
                {editing ? (
                  <input value={draftTitle} onChange={e => setDraftTitle(e.target.value)} placeholder="Titre du document…"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-xl text-gray-900 dark:text-white text-sm font-bold outline-none focus:border-[#006666]"/>
                ) : (
                  <>
                    <h3 className="text-base font-black text-gray-900 dark:text-white truncate">{viewer.doc.title}</h3>
                    <p className="text-[11px] text-gray-400 dark:text-slate-500 truncate">
                      {viewer.doc.filename || viewer.doc.id}
                      {viewer.content !== null ? ` · ${viewer.content.length.toLocaleString('fr-FR')} caractères` : ''}
                    </p>
                  </>
                )}
              </div>
              {!editing && canEdit(viewer.doc) && (
                <button onClick={startEdit} disabled={viewer.content === null}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-[#006666] hover:bg-[#004d4d] transition-all disabled:opacity-40">
                  <Pencil size={13}/> Modifier
                </button>
              )}
              {!editing && (
                <button onClick={downloadViewer} disabled={viewer.content === null}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-slate-300 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 transition-all disabled:opacity-40">
                  <Download size={13}/> Télécharger
                </button>
              )}
              {!editing && (
                <button onClick={closeViewer} title="Fermer"
                  className="p-2 rounded-xl text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-gray-700 dark:hover:text-white transition-all">
                  <X size={16}/>
                </button>
              )}
            </div>
            <div className="flex-1 overflow-auto p-5">
              {editing ? (
                <textarea value={draft} onChange={e => setDraft(e.target.value)} spellCheck={false}
                  placeholder="Saisissez ou collez ici les informations que SAMI doit connaître…"
                  className="w-full h-[55vh] p-4 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-600 rounded-xl text-xs leading-relaxed text-gray-800 dark:text-slate-100 font-mono outline-none focus:border-[#006666] resize-none"/>
              ) : viewer.content === null ? (
                <div className="flex items-center justify-center gap-3 h-32 text-gray-400 dark:text-slate-400">
                  <Loader2 size={18} className="animate-spin"/> Chargement du contenu…
                </div>
              ) : viewer.content.trim() === '' ? (
                <p className="text-sm text-gray-400 dark:text-slate-500 text-center py-10">Ce fichier est vide.</p>
              ) : (
                <pre className="text-xs leading-relaxed text-gray-700 dark:text-slate-200 whitespace-pre-wrap break-words font-mono">{viewer.content}</pre>
              )}
            </div>
            {editing && (
              <div className="flex flex-wrap items-center gap-3 p-5 border-t border-gray-100 dark:border-slate-700">
                {viewer.doc.id === '' ? (
                  <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={draftPinned} onChange={e => setDraftPinned(e.target.checked)} className="accent-[#006666]"/>
                    Document principal (envoyé en entier à SAMI)
                  </label>
                ) : (
                  <span className="text-[11px] text-gray-400 dark:text-slate-500">{draft.length.toLocaleString('fr-FR')} caractères · l'index sera reconstruit à l'enregistrement</span>
                )}
                <div className="flex-1"/>
                <button onClick={() => { if (viewer.doc.id === '') closeViewer(); else setEditing(false); }} disabled={saving}
                  className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300 text-sm font-medium hover:bg-gray-200 dark:hover:bg-slate-600 transition-all disabled:opacity-50">
                  Annuler
                </button>
                <button onClick={saveDraft} disabled={saving}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#006666] text-white text-sm font-bold hover:bg-[#004d4d] transition-all disabled:opacity-50">
                  {saving ? <Loader2 size={14} className="animate-spin"/> : <Save size={14}/>}
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Input fichier partagé pour "Remplacer" */}
      <input ref={replaceInput} type="file" accept=".pdf,.txt,.docx,.md" className="hidden" onChange={handleReplaceFile}/>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-2 h-6 bg-cyan-500 rounded-full"/>
            <h1 className="text-2xl font-black text-gray-900 dark:text-white">Base de Connaissance RAG</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 ml-5">
            <span className="px-2.5 py-1 rounded-full bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/20 text-cyan-600 dark:text-cyan-400 text-xs font-bold">
              {docs.length} document{docs.length>1?'s':''}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-bold">
              {totalChunks} chunks indexés
            </span>
            {!loading && (
              <span className={cn("px-2.5 py-1 rounded-full border text-xs font-bold",
                indexAJour
                  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                  : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400"
              )}>
                {indexAJour ? 'Index à jour' : 'Index à reconstruire'}
                {indexInfo?.derniere_indexation ? ` · ${indexInfo.derniere_indexation.replace('T',' ').slice(0,16)}` : ''}
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleInvalidateCache}
            disabled={clearing || working}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-sm font-semibold transition-all shadow-sm disabled:opacity-50"
            title="Vider le cache mémoire de SAMI"
          >
            {clearing ? <Loader2 size={14} className="animate-spin"/> : <Zap size={14}/>} Vider le cache
          </button>
          <button
            onClick={handleReindex}
            disabled={working}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-sm font-semibold transition-all shadow-sm disabled:opacity-50"
            title="Régénérer chunks, embeddings et base vectorielle"
          >
            {reindexing ? <Loader2 size={14} className="animate-spin"/> : <Brain size={14}/>}
            {reindexing ? 'Reconstruction...' : 'Reconstruire l\'index'}
          </button>
          <button onClick={load} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white text-sm font-semibold transition-all shadow-sm">
            <RefreshCw size={14} className={loading?'animate-spin':''}/> Actualiser
          </button>
        </div>
      </div>

      {/* Alert info */}
      <div className="mb-6 p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-500/10 dark:to-indigo-500/10 border border-blue-200 dark:border-blue-500/20">
        <div className="flex items-start gap-3">
          <Brain size={20} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
              Comment fonctionne la base de connaissance ?
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-400 mt-1">
              Cette liste montre <strong className="font-bold">tous les fichiers réellement utilisés par SAMI</strong>, sans exception : plus aucune information n'est cachée dans le code. Chaque document peut être consulté, modifié, remplacé ou supprimé.
              Après chaque ajout, remplacement ou suppression, l'index (chunks, embeddings, base vectorielle) est <strong className="font-bold">reconstruit automatiquement</strong>.
              Un document marqué <strong className="font-bold">Principal</strong> est envoyé en entier à SAMI à chaque question ; les autres sont consultés par recherche vectorielle.
            </p>
          </div>
        </div>
      </div>

      {/* Upload zone */}
      <div className="mb-8 p-6 rounded-2xl bg-white dark:bg-slate-800/50 border-2 border-dashed border-gray-200 dark:border-slate-600 hover:border-[#006666] dark:hover:border-[#006666] transition-all">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#006666]/10">
            <Upload size={18} className="text-[#006666]"/>
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-black text-gray-900 dark:text-white">Ajouter un document à la base RAG</h3>
            <p className="text-[10px] text-gray-400 dark:text-slate-500">
              PDF, DOCX, TXT · 10 Mo max · Le document est découpé en chunks et indexé automatiquement
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            value={title} onChange={e=>setTitle(e.target.value)}
            placeholder="Titre du document (ex: Guide filières SUPMTI 2026)…"
            className="flex-1 min-w-[240px] px-4 py-2.5 bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-xl text-gray-900 dark:text-white text-sm placeholder:text-gray-400 dark:placeholder:text-slate-500 outline-none focus:border-[#006666] transition-all"
          />
          <label className={cn(
            "flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm cursor-pointer transition-all shadow-sm shrink-0",
            working
              ? "bg-gray-100 dark:bg-slate-700 text-gray-400 cursor-not-allowed"
              : "bg-[#006666] text-white hover:bg-[#004d4d] shadow-[#006666]/20"
          )}>
            {uploading ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}
            {uploading ? 'Indexation…' : 'Choisir un fichier'}
            <input type="file" accept=".pdf,.txt,.docx,.md" className="hidden" onChange={handleUpload} disabled={working}/>
          </label>
          <button onClick={openNew} disabled={working}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm shrink-0 bg-white dark:bg-slate-700 border border-[#006666] text-[#006666] dark:text-teal-300 hover:bg-[#006666]/10 disabled:opacity-50">
            <FilePlus size={15}/> Rédiger un texte
          </button>
        </div>
        <label className="flex items-center gap-2 mt-3 text-xs text-gray-600 dark:text-slate-300 cursor-pointer w-fit">
          <input type="checkbox" checked={pinNew} onChange={e=>setPinNew(e.target.checked)} className="accent-[#006666]"/>
          Document principal (envoyé en entier à SAMI à chaque question — à réserver au document de référence)
        </label>
        {uploading && (
          <div className="flex items-center gap-2 mt-3 text-xs text-[#006666] font-medium animate-pulse">
            <Loader2 size={12} className="animate-spin"/>
            Extraction du texte, découpage en chunks et indexation vectorielle en cours…
          </div>
        )}
      </div>

      {/* Barre de recherche */}
      {docs.length > 0 && (
        <div className="relative mb-5">
          <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher dans les documents…"
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl text-gray-900 dark:text-white text-sm placeholder:text-gray-400 dark:placeholder:text-slate-500 outline-none focus:border-[#006666] transition-all shadow-sm"/>
          {search && (
            <button onClick={()=>setSearch('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors">
              <X size={14}/>
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48 gap-3 text-gray-400 dark:text-slate-400">
          <Loader2 size={20} className="animate-spin"/><span>Chargement de la base RAG…</span>
        </div>
      ) : filtered.length === 0 && docs.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-20 h-20 rounded-3xl bg-gray-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-4">
            <Database size={32} className="text-gray-300 dark:text-slate-600"/>
          </div>
          <p className="text-gray-700 dark:text-slate-300 font-black text-lg mb-1">Base RAG vide</p>
          <p className="text-gray-400 dark:text-slate-500 text-sm">Ajoutez des documents PDF, DOCX ou TXT pour alimenter SAMI</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400 dark:text-slate-500">
          <Search size={24} className="mx-auto mb-2 opacity-30"/>
          <p>Aucun document pour "{search}"</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(doc => {
            const ext = (doc.file_type || 'txt').toLowerCase();
            const tc = TYPE_COLORS[ext] || TYPE_COLORS.txt;
            const busy = busyId === doc.id;
            return (
              <div key={doc.id} className={cn(
                "flex items-center gap-4 p-5 rounded-2xl bg-white dark:bg-slate-800/50 border hover:shadow-md transition-all",
                doc.pinned
                  ? "border-[#006666]/40 dark:border-[#006666]/60"
                  : "border-gray-100 dark:border-slate-700 hover:border-cyan-200 dark:hover:border-cyan-700/40"
              )}>
                <div className={cn("w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-black text-[10px]", tc)}>
                  {ext.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black text-gray-900 dark:text-white text-sm truncate">{doc.title}</p>
                    {doc.pinned && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#006666]/10 text-[#006666] dark:text-teal-300 border border-[#006666]/20">
                        Principal
                      </span>
                    )}
                    {doc.systeme && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-slate-300 border border-gray-200 dark:border-slate-600">
                        Fichier initial
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {doc.source && doc.source !== doc.title && (
                      <span className="text-xs text-gray-400 dark:text-slate-500 truncate max-w-[220px]">{doc.source}</span>
                    )}
                    {doc.uploaded_at && (
                      <span className="text-[10px] text-gray-400 dark:text-slate-500">
                        {doc.uploaded_at.slice(0,10)}
                      </span>
                    )}
                    <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border",
                      doc.etat === 'indexe'
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-500/20"
                        : doc.etat === 'vide'
                          ? "bg-gray-50 dark:bg-slate-700 text-gray-500 dark:text-slate-300 border-gray-200 dark:border-slate-600"
                          : "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-500/20"
                    )}>
                      {doc.etat === 'indexe'
                        ? `✓ ${doc.chunks_count ?? 0} chunks`
                        : doc.etat === 'vide'
                          ? 'Fichier vide'
                          : doc.etat === 'illisible'
                            ? 'Fichier illisible — ignoré par SAMI'
                            : doc.etat === 'orphelin'
                              ? `Fichier absent — ${doc.chunks_count ?? 0} chunks encore dans l'index`
                              : 'À réindexer'}
                    </span>
                    {doc.file_size != null && (
                      <span className="text-[10px] text-gray-400 dark:text-slate-500">
                        {Math.max(1, Math.round(doc.file_size/1024))} Ko
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {busy ? (
                    <Loader2 size={16} className="animate-spin text-[#006666] mx-3"/>
                  ) : (
                    <>
                      {doc.etat !== 'orphelin' && <button onClick={() => togglePin(doc)} disabled={working}
                        title={doc.pinned ? 'Ne plus envoyer en entier à SAMI' : 'Définir comme document principal'}
                        className={cn("p-2 rounded-xl transition-all disabled:opacity-40",
                          doc.pinned
                            ? "text-[#006666] dark:text-teal-300 bg-[#006666]/10 hover:bg-[#006666]/20"
                            : "text-gray-400 dark:text-slate-500 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-[#006666]"
                        )}>
                        <Pin size={15}/>
                      </button>}
                      <button onClick={() => handleView(doc)}
                        title="Voir le contenu du document"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-gray-500 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-[#006666] transition-all">
                        <Eye size={13}/> {canEdit(doc) ? 'Voir / Modifier' : 'Voir'}
                      </button>
                      {doc.etat !== 'orphelin' && <button onClick={() => askReplace(doc)} disabled={working}
                        title="Remplacer par un nouveau fichier"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-gray-500 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-[#006666] transition-all disabled:opacity-40">
                        <RefreshCw size={13}/> Remplacer
                      </button>}
                      <button onClick={() => handleDelete(doc)} disabled={working}
                        title="Supprimer ce document"
                        className="p-2 rounded-xl text-gray-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-500 transition-all disabled:opacity-40">
                        <Trash2 size={15}/>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-gray-400 dark:text-slate-600 text-center pt-2">
            {filtered.length} document{filtered.length>1?'s':''} · {totalChunks} chunks indexés au total
          </p>
        </div>
      )}
    </div>
  );
}
