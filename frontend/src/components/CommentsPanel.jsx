import { useEffect, useState } from 'react';
import { MessageCircle, Send, Trash2, Check, EyeOff, Reply } from 'lucide-react';
import { api } from '../api.js';

const hhmm = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function CommentsPanel({ docId, canEdit, meId, toast, isOwner }) {
  const [comments, setComments] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [loadError,setLoadError]=useState('');
  useEffect(()=>{let alive=true;const refresh=()=>api.listComments(docId).then(cs=>{if(alive){setComments(cs||[]);setLoadError('');}}).catch(e=>{if(alive)setLoadError(e.message);});refresh();const timer=setInterval(refresh,8000);return()=>{alive=false;clearInterval(timer);};},[docId]);

  const buildTree = (cs) => {
    const byId = new Map();
    const roots = [];
    for (const c of cs) { byId.set(c.id, { ...c, replies: [] }); }
    for (const c of cs) {
      if (c.parentId && byId.has(c.parentId)) byId.get(c.parentId).replies.push(byId.get(c.id));
      else roots.push(byId.get(c.id));
    }
    return roots;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const c = await api.addComment(docId, { text: text.trim(), parentId: replyTo || null });
      setComments((cs) => [c, ...cs]);
      setText(''); setReplyTo(null);
      toast(replyTo ? 'Reply added' : 'Comment added', 'ok');
    } catch (err) { toast(err.message, 'warn'); }
    finally { setBusy(false); }
  };

  const saveEdit = async (id, newText) => {
    if (!newText.trim()) return;
    setBusy(true);
    try {
      const c = await api.editComment(docId, id, { text: newText.trim() });
      setComments((cs) => cs.map((x) => (x.id === id ? c : x)));
      setEditingId(null);
      toast('Comment updated', 'ok');
    } catch (err) { toast(err.message, 'warn'); }
    finally { setBusy(false); }
  };

  const removeComment = async (id) => {
    if (!confirm('Delete this comment? Replies will be removed too.')) return;
    try {
      await api.deleteComment(docId, id);
      setComments((cs) => cs.filter((x) => x.id !== id && x.parentId !== id));
      if (editingId === id) setEditingId(null);
      toast('Comment deleted', 'ok');
    } catch (err) { toast(err.message, 'warn'); }
  };

  const toggleResolve = async (id, current) => {
    try {
      const c = await api.resolveComment(docId, id, !current);
      setComments((cs) => cs.map((x) => (x.id === id ? c : x)));
      toast(c.resolved ? 'Resolved' : 'Reopened', 'ok');
    } catch (err) { toast(err.message, 'warn'); }
  };

  const authorName = (id) => {
    const c = comments.find((x) => x.id === id);
    return c ? c.authorName : 'Someone';
  };

  const tree = buildTree(comments);

  return (
    <div className="comments-panel">
      <div className="comments-header">
        <MessageCircle size={14} /> <span className="comments-title">Comments</span>
        {replyTo && (
          <button type="button" className="bare-icon" onClick={() => setReplyTo(null)} title="Cancel reply"><span>✕</span></button>
        )}
      </div>

      <form onSubmit={submit} className="comment-form">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={replyTo ? 'Write a reply…' : 'Add a comment…'}
          rows={2}
          maxLength={4000}
          disabled={!canEdit || busy}
          aria-label={replyTo ? 'Reply text' : 'Comment text'}
        />
        <div className="comment-form-actions">
          {replyTo && <span className="muted small">Replying to {authorName(replyTo)}</span>}
          <button type="button" className="bare-icon" onClick={() => setReplyTo(null)} disabled={!canEdit || busy}><span>✕</span></button>
          <button type="submit" className="primary-btn comment-send" disabled={!canEdit || !text.trim() || busy}><Send size={14} /> {busy ? 'Sending…' : (replyTo ? 'Reply' : 'Comment')}</button>
        </div>
      </form>

      {loadError&&<p className="error" role="alert">{loadError}</p>}
      <div className="comments-list">
        {tree.length === 0 && <div className="muted small pad">No comments yet. Select text and add a comment to start a discussion.</div>}
        {tree.map((c) => (
          <div key={c.id} className={`comment-thread ${c.resolved ? 'resolved' : ''}`}>
            <CommentItem c={c} canEdit={canEdit} isOwner={isOwner} meId={meId} editingId={editingId} onEdit={() => setEditingId(c.id)} onSave={(id, t) => saveEdit(id, t)} onDelete={removeComment} onResolve={toggleResolve} onReply={() => setReplyTo(c.id)} setEditingId={setEditingId} />
            {c.replies.length > 0 && (
              <div className="comment-replies">
                {c.replies.map((r) => (
                  <CommentItem key={r.id} c={r} canEdit={canEdit} isOwner={isOwner} meId={meId} editingId={editingId} onEdit={() => setEditingId(r.id)} onSave={(id, t) => saveEdit(id, t)} onDelete={removeComment} onResolve={toggleResolve} comments={comments} setEditingId={setEditingId} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CommentItem({ c, canEdit, isOwner, meId, editingId, onEdit, onSave, onDelete, onResolve, onReply, setEditingId }) {
  const isAuthor = c.authorId === meId;
  const isEditing = editingId === c.id;
  const [localText, setLocalText] = useState(c.text);

  const startEdit = () => { if (isAuthor && canEdit) { setLocalText(c.text); onEdit(c.id); } };

  const save = async () => {
    await onSave(c.id, localText);
  };

  return (
    <div className={`comment-item ${isEditing ? 'editing' : ''} ${c.resolved ? 'resolved' : ''}`}>
      <div className="comment-meta">
        <span className="comment-author">{c.authorName}</span>
        <span className="comment-time muted small">{hhmm(c.createdAt)}</span>
        {c.resolved && <span className="chip resolved-chip">Resolved</span>}
        <span className="comment-actions">
          {isAuthor && canEdit && !isEditing && (
            <>
              <button type="button" className="bare-icon" onClick={startEdit} title="Edit">✎</button>
              <button type="button" className="bare-icon danger" onClick={() => onDelete(c.id)} title="Delete"><Trash2 size={13} /></button>
            </>
          )}
          {(isAuthor || isOwner) && (
            <button type="button" className="bare-icon" onClick={() => onResolve(c.id, c.resolved)} title={c.resolved ? 'Reopen' : 'Resolve'}>
              {c.resolved ? <EyeOff size={13} /> : <Check size={13} />}
            </button>
          )}
          {canEdit && onReply && <button type="button" className="bare-icon" onClick={onReply} title="Reply"><Reply size={13} /></button>}
        </span>
      </div>
      <div className="comment-body">
        {isEditing ? (
          <textarea value={localText} onChange={(e) => setLocalText(e.target.value)} rows={2} autoFocus />
        ) : (
          <div className="comment-text">{c.text}</div>
        )}
        <div className="comment-item-actions">
          {isEditing && (
            <>
              <button type="button" className="secondary-btn" onClick={save} disabled={!canEdit}>Save</button>
              <button type="button" className="bare-icon" onClick={() => setEditingId(null)} disabled={!canEdit}>Cancel</button>
            </>
          )}
          {!isEditing && isAuthor && canEdit && <button type="button" className="bare-icon" onClick={startEdit}>Edit</button>}
        </div>
      </div>
    </div>
  );
}
