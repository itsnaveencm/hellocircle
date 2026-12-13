import { useState } from 'react';
import { Flag, X, ShieldAlert } from 'lucide-react';

const REPORT_CATEGORIES = [
  { id: 'harassment', label: 'Harassment or Bullying' },
  { id: 'nsfw_explicit', label: 'Non-Consensual / Explicit Content' },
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
  guestSocket,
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
      if (guestSocket) {
        const data = await guestSocket.timeout(10000).emitWithAck('guest:report', { roomId, category, details });
        if (!data?.ok) throw new Error(data?.error || 'Failed to submit report');
        onSubmitted?.(data.report, blockUser);
        setDetails('');
        onClose();
        return;
      }
      const res = await fetch(`${apiUrl}/api/reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reportedUserId: partner?.userId || null,
          reportedAlias: 'Partner',
          roomId,
          roomType,
          category,
          details,
          blockUser,
          transcriptSnippet: recentMessages
            .filter((m) => !m.isSystem && !m.system)
            .slice(-8)
            .map((m) => ({
              senderAlias: m.senderId === partner?.userId || m.senderSocketId === partner?.socketId ? 'Partner' : 'You',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/90 p-4">
      <div className="w-full max-w-md bg-[#0C0B10] border border-[#1E1B29] rounded-[6px] p-5">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#1E1B29]">
          <div className="flex items-center gap-2 text-[#F43F5E]">
            <Flag className="w-4 h-4" />
            <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-[#F4F4F5]">
              REPORT SAFETY CONCERN
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-1 text-[#8E8A9E] hover:text-[#F4F4F5] transition-colors duration-[120ms]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2.5 text-xs text-[#8E8A9E] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#C084FC] shrink-0" />
            <span>
              Reporting <strong className="text-[#F4F4F5]">Partner</strong> for immediate safety review and session disconnect.
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#8E8A9E] mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] focus:outline-none focus:border-[#C084FC]"
            >
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id} className="bg-[#0C0B10] text-[#F4F4F5]">
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#8E8A9E] mb-1.5">
              Details
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Briefly describe what happened..."
              className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-xs text-[#F4F4F5]">
            <input
              type="checkbox"
              checked={blockUser}
              onChange={(e) => setBlockUser(e.target.checked)}
              className="rounded-[4px] border-[#1E1B29] bg-[#000000] accent-[#C084FC]"
            />
            Block future matches with this user
          </label>

          {error && (
            <div className="rounded-[4px] bg-[#F43F5E]/15 border border-[#F43F5E] px-3 py-2 text-xs text-[#F4F4F5]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#1E1B29]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#C084FC] px-3.5 py-2 text-xs font-mono text-[#8E8A9E] hover:text-[#F4F4F5] transition-colors duration-[120ms]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-[4px] bg-[#F43F5E] hover:opacity-90 disabled:opacity-50 px-4 py-2 text-xs font-mono font-bold text-[#000000] active:translate-y-px transition-all duration-[120ms]"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
