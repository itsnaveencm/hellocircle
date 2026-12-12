import { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  HeartHandshake,
  PhoneCall,
  Send,
  Flag,
  LogOut,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { getRulesForLanguage } from '../utils/i18nRules';
import ReportModal from './ReportModal';

const YOUTH_TOPICS = [
  'Study Stress & Exams',
  'Peer Friendships',
  'Creative Hobbies',
  'Calm Reflection',
];

export default function UnderageSupportQueue({
  apiUrl,
  token,
  user,
  socket,
  connected,
  presence,
}) {
  const rules = getRulesForLanguage(user?.language || 'en');
  const [selectedTopic, setSelectedTopic] = useState(YOUTH_TOPICS[0]);
  const [queueState, setQueueState] = useState('idle'); // idle | queued | matched
  const [roomData, setRoomData] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [alertBanner, setAlertBanner] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [ticketSaved, setTicketSaved] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!socket) return;

    const onQueued = () => setQueueState('queued');
    const onMatched = (payload) => {
      if (payload.roomType !== 'underage_support') return;
      setQueueState('matched');
      setRoomData(payload);
      setMessages([
        {
          id: 'sys-youth-welcome',
          system: true,
          text: payload.isSolo
            ? 'Connected to moderated Youth Safe Space (Youth Safety Guide). Text-only & PII-protected.'
            : 'Connected to moderated Youth Safe Space with Stranger. Text-only & PII-protected.',
        },
      ]);
      setAlertBanner(null);
    };
    const onMessage = (msg) => setMessages((prev) => [...prev, msg]);
    const onAlert = (alert) => setAlertBanner(alert);
    const onPartnerLeft = () => {
      setMessages((prev) => [
        ...prev,
        { id: `sys-${Date.now()}`, system: true, text: 'Your peer left the support room.' },
      ]);
      setQueueState('idle');
      setRoomData(null);
    };

    socket.on('matchmaking:queued', onQueued);
    socket.on('matchmaking:matched', onMatched);
    socket.on('chat:message', onMessage);
    socket.on('chat:moderation-alert', onAlert);
    socket.on('matchmaking:partner-left', onPartnerLeft);

    return () => {
      socket.off('matchmaking:queued', onQueued);
      socket.off('matchmaking:matched', onMatched);
      socket.off('chat:message', onMessage);
      socket.off('chat:moderation-alert', onAlert);
      socket.off('matchmaking:partner-left', onPartnerLeft);
    };
  }, [socket]);

  async function joinSupportQueue(soloMode = false) {
    if (!socket) return;
    setAlertBanner(null);
    try {
      await fetch(`${apiUrl}/api/support/ticket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ topic: selectedTopic }),
      });
      setTicketSaved(true);
    } catch {
      // non-blocking
    }
    socket.emit('matchmaking:join', {
      tier: 'underage_support',
      topic: selectedTopic,
      soloMode,
    });
  }

  function leaveSupportRoom() {
    if (!socket) return;
    if (queueState === 'queued') {
      socket.emit('matchmaking:leave-queue');
    } else {
      socket.emit('chat:leave-room');
    }
    setQueueState('idle');
    setRoomData(null);
  }

  function sendMessage(e) {
    e.preventDefault();
    if (!input.trim() || !roomData?.roomId || !socket) return;
    socket.emit('chat:message', { roomId: roomData.roomId, text: input.trim() });
    setInput('');
  }

  return (
    <div className="flex-1 min-h-0 max-w-5xl w-full mx-auto px-4 py-4 flex flex-col gap-4 overflow-hidden">
      <div className="matte-panel p-3.5 flex items-start gap-3 shrink-0">
        <ShieldCheck className="w-5 h-5 text-[#B87D9B] shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-[#EDEAEF]">
            Youth Support Queue · Protected Text Space
          </h2>
          <p className="text-xs text-[#968FA1] mt-0.5">{rules.underageBanner}</p>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid lg:grid-cols-3 gap-4 overflow-hidden">
        <div className="lg:col-span-2 matte-panel flex flex-col min-h-0 overflow-hidden">
          <div className="p-3.5 border-b border-[#EDEAEF]/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <HeartHandshake className="w-5 h-5 text-[#B87D9B]" />
              <div>
                <h3 className="text-sm font-bold text-[#EDEAEF]">
                  {queueState === 'matched'
                    ? roomData?.isSolo
                      ? 'Chatting with Youth Safety Guide'
                      : 'Chatting with Stranger'
                    : 'Moderated Youth Peer Support'}
                </h3>
                <p className="text-[11px] text-[#968FA1]">
                  Topic: {selectedTopic} · {presence?.queues?.underage_support ?? 0} peers waiting
                </p>
              </div>
            </div>

            {queueState !== 'idle' && (
              <div className="flex items-center gap-2">
                {queueState === 'matched' && !roomData?.isSolo && (
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="rounded-lg border border-[#D66868]/40 bg-[#D66868]/15 px-2.5 py-1.5 text-xs text-[#D66868] flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveSupportRoom}
                  className="matte-pill rounded-lg px-2.5 py-1.5 text-xs flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave
                </button>
              </div>
            )}
          </div>

          {queueState === 'idle' && (
            <div className="flex-1 p-6 flex flex-col justify-center items-center text-center space-y-5">
              <div className="max-w-md space-y-2">
                <h4 className="text-lg font-bold text-[#EDEAEF]">Choose a Safe Topic</h4>
                <p className="text-xs text-[#968FA1]">
                  Connect with another verified youth peer in a text-only moderated room, or start a
                  guided reflection session immediately.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                {YOUTH_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      selectedTopic === topic
                        ? 'border-[#B87D9B] bg-[#B87D9B] text-[#131118]'
                        : 'border-[#EDEAEF]/10 bg-[#262230] text-[#968FA1] hover:text-[#EDEAEF]'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => joinSupportQueue(false)}
                  className="btn-rose disabled:opacity-50 rounded-xl px-5 py-2.5 text-sm"
                >
                  Join Youth Support Queue
                </button>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => joinSupportQueue(true)}
                  className="matte-pill disabled:opacity-50 rounded-xl px-4 py-2.5 text-xs font-medium flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-[#B87D9B]" />
                  Talk with Safety Guide Now
                </button>
              </div>
              {ticketSaved && (
                <p className="text-[11px] text-[#B87D9B]">
                  Support queue request logged safely.
                </p>
              )}
            </div>
          )}

          {queueState === 'queued' && (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-4">
              <div className="h-12 w-12 rounded-full border-2 border-[#B87D9B] border-t-transparent animate-spin" />
              <div>
                <h4 className="text-base font-semibold text-[#EDEAEF]">
                  Finding a verified youth peer...
                </h4>
                <p className="text-xs text-[#968FA1] mt-1">
                  Topic: {selectedTopic}. Only age-verified peers in the support queue can match here.
                </p>
              </div>
              <button
                type="button"
                onClick={() => joinSupportQueue(true)}
                className="matte-pill rounded-xl px-4 py-2 text-xs font-medium"
              >
                Switch to Guided Reflection Mode
              </button>
            </div>
          )}

          {queueState === 'matched' && (
            <>
              {alertBanner && (
                <div className="mx-4 mt-3 rounded-xl border border-[#D66868]/40 bg-[#D66868]/15 p-3 text-xs text-[#EDEAEF] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#D66868] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{alertBanner.reason}</p>
                    {alertBanner.supportResources && (
                      <p className="mt-1 text-[#968FA1]">
                        {alertBanner.supportResources.title} — see verified helplines on the right.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3">
                {messages.map((msg) =>
                  msg.system ? (
                    <div
                      key={msg.id}
                      className="text-center text-[11px] text-[#968FA1] bg-[#262230] rounded-lg py-1.5 px-3"
                    >
                      {msg.text}
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.senderId === user.id ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[11px] text-[#968FA1] mb-1">
                        {msg.senderId === user.id
                          ? 'You'
                          : msg.isGuide
                            ? 'Youth Safety Guide'
                            : 'Stranger'}
                      </span>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                          msg.senderId === user.id
                            ? 'bg-[#B87D9B] text-[#131118] font-medium'
                            : 'bg-[#262230] text-[#EDEAEF]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  )
                )}
                <div ref={messagesEndRef} />
              </div>

              <form onSubmit={sendMessage} className="p-3 border-t border-[#EDEAEF]/10 flex gap-2 shrink-0">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Say something supportive..."
                  className="flex-1 rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-4 py-2 text-sm text-[#EDEAEF] placeholder:text-[#968FA1] focus:outline-none focus:border-[#B87D9B]"
                />
                <button
                  type="submit"
                  className="btn-rose rounded-full px-4 py-2 flex items-center gap-1.5 text-xs"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>

        <aside className="matte-panel p-4 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-2 text-[#B87D9B]">
            <PhoneCall className="w-4 h-4" />
            <h3 className="text-sm font-bold text-[#EDEAEF]">Verified Youth Helplines</h3>
          </div>
          <p className="text-xs text-[#968FA1]">
            Free, confidential support from trained counselors is available 24/7:
          </p>
          <div className="space-y-2">
            {rules.helplines.map((line, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[#EDEAEF]/10 bg-[#131118] p-3 text-xs"
              >
                <div className="text-[10px] uppercase tracking-wider text-[#B87D9B] font-semibold">
                  {line.region}
                </div>
                <div className="font-semibold text-[#EDEAEF] mt-0.5">{line.name}</div>
                <div className="text-[#968FA1] mt-0.5">{line.info}</div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <ReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        apiUrl={apiUrl}
        token={token}
        partner={roomData?.partner}
        roomId={roomData?.roomId}
        roomType="underage_support"
        recentMessages={messages}
        onSubmitted={() => leaveSupportRoom()}
      />
    </div>
  );
}
