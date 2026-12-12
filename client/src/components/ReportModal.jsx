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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#131118]/90 p-4">
      <div className="w-full max-w-md matte-panel p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-[#D66868]">
            <Flag className="w-5 h-5" />
            <h3 className="text-base font-bold text-[#EDEAEF]">Report Safety Concern</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#968FA1] hover:bg-[#262230] hover:text-[#EDEAEF]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 px-3.5 py-2.5 text-xs text-[#968FA1] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#B87D9B] shrink-0" />
            <span>
              Reporting <strong className="text-[#EDEAEF]">Stranger</strong> for immediate Trust &amp; Safety review.
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#968FA1] mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl bg-[#262230] border border-[#EDEAEF]/10 px-3 py-2 text-sm text-[#EDEAEF] focus:outline-none focus:border-[#B87D9B]"
            >
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#968FA1] mb-1.5">
              Context / Details
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe what happened so our safety team can review..."
              className="w-full rounded-xl bg-[#262230] border border-[#EDEAEF]/10 px-3 py-2 text-sm text-[#EDEAEF] placeholder:text-[#968FA1]/60 focus:outline-none focus:border-[#B87D9B]"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-xs text-[#EDEAEF]">
            <input
              type="checkbox"
              checked={blockUser}
              onChange={(e) => setBlockUser(e.target.checked)}
              className="rounded border-[#EDEAEF]/20 bg-[#262230] accent-[#B87D9B]"
            />
            Block this person from future matches
          </label>

          {error && (
            <div className="rounded-xl bg-[#D66868]/15 border border-[#D66868]/40 px-3 py-2 text-xs text-[#EDEAEF]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="matte-pill rounded-xl px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-spicy rounded-xl disabled:opacity-50 px-4 py-2 text-xs"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
