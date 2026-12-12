import { useState } from 'react';
import { Flag, X, ShieldAlert } from 'lucide-react';

const REPORT_CATEGORIES = [
  { id: 'harassment', label: 'Harassment or Bullying' },
  { id: 'nsfw_explicit', label: 'Inappropriate / Explicit Content' },
  { id: 'underage_safety', label: 'Minor Safety Concern' },
  { id: 'self_harm_concern', label: 'Self-Harm / Crisis Concern' },
  { id: 'spam_scam', label: 'Spam, Phishing, or Scam' },
  { id: 'other', label: 'Other Safety Issue' },
];

export default function ReportModal({
  isOpen,
  onClose,
  apiUrl,
  token,
  partner,
  roomId,
  roomType,
  recentMessages = [],
  onSubmitted,
}) {
  const [category, setCategory] = useState('harassment');
  const [details, setDetails] = useState('');
  const [blockUser, setBlockUser] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${apiUrl}/api/reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reportedUserId: partner?.userId || null,
          reportedAlias: 'Stranger',
          roomId,
          roomType,
          category,
          details,
          blockUser,
          transcriptSnippet: recentMessages.slice(-8).map((m) => ({
            senderAlias: m.senderId === partner?.userId ? 'Stranger' : 'You',
            text: m.text,
            timestamp: m.timestamp,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit report');
      onSubmitted?.(data.report, blockUser);
      setDetails('');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
      <div className="w-full max-w-md glass-panel-strong p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-rose-400">
            <Flag className="w-5 h-5" />
            <h3 className="text-base font-bold text-white">Report Safety Concern</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Reporting <strong className="text-white">Stranger</strong>{' '}
              for immediate trust &amp; safety review.
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Context / Details
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe what happened so our moderation team can take action..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-300">
            <input
              type="checkbox"
              checked={blockUser}
              onChange={(e) => setBlockUser(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-indigo-500"
            />
            Block this peer from future matchmaking
          </label>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
