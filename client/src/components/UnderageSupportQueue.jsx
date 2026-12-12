import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flag,
  HeartHandshake,
  LogOut,
  PhoneCall,
  Send,
  ShieldCheck,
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
  const [queueState, setQueueState] = useState('idle');
  const [roomData, setRoomData] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [alertBanner, setAlertBanner] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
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
          text: 'Connected to text-only Safe Space.',
        },
      ]);
      setAlertBanner(null);
    };
    const onMessage = (msg) => setMessages((prev) => [...prev, msg]);
    const onAlert = (alert) => setAlertBanner(alert);
    const onPartnerLeft = () => {
      setMessages((prev) => [
        ...prev,
        { id: `sys-${Date.now()}`, system: true, text: 'Partner disconnected.' },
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

  function joinSupportQueue(soloMode = false) {
    if (!socket) return;
    setAlertBanner(null);
    socket.emit('matchmaking:join', {
      mode: 'normal',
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
      <div className="amoled-panel p-3.5 flex items-start gap-3 shrink-0">
        <ShieldCheck className="w-5 h-5 text-[#C084FC] shrink-0 mt-0.5" />
        <div>
          <h2 className="font-dot text-xs text-[#F4F4F5]">SAFE SPACE // TEXT ONLY</h2>
          <p className="text-xs text-[#8E8A9E] mt-1">{rules.underageBanner}</p>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid lg:grid-cols-3 gap-4 overflow-hidden">
        <div className="lg:col-span-2 amoled-panel flex flex-col min-h-0 overflow-hidden">
          <div className="p-3.5 border-b border-[#1E1B29] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <HeartHandshake className="w-4 h-4 text-[#C084FC]" />
              <div>
                <h3 className="text-sm font-semibold text-[#F4F4F5]">
                  {queueState === 'matched' ? 'Active Chat' : 'Peer Support'}
                </h3>
                <p className="text-[11px] text-[#8E8A9E]">
                  Topic: {selectedTopic} · {presence?.queues?.normal ?? 0} waiting
                </p>
              </div>
            </div>

            {queueState !== 'idle' && (
              <div className="flex items-center gap-2">
                {queueState === 'matched' && !roomData?.isSolo && (
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="rounded-[4px] border border-[#F43F5E] bg-[#000000] px-2.5 py-1.5 text-xs text-[#F43F5E] flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveSupportRoom}
                  className="amoled-btn px-2.5 py-1.5 text-xs flex items-center gap-1"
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
                <h4 className="font-dot text-sm text-[#F4F4F5]">CHOOSE A TOPIC</h4>
                <p className="text-xs text-[#8E8A9E]">
                  Connect in a text-only space.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                {YOUTH_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className={`rounded-[4px] border px-3 py-1.5 text-xs font-medium transition-snap ${
                      selectedTopic === topic
                        ? 'border-[#C084FC] bg-[rgba(192,132,252,0.14)] text-[#F4F4F5]'
                        : 'border-[#1E1B29] bg-[#000000] text-[#8E8A9E] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!connected}
                onClick={() => joinSupportQueue(false)}
                className="btn-accent disabled:opacity-50 px-5 py-2.5 text-xs"
              >
                Start Text Chat
              </button>
            </div>
          )}

          {queueState === 'queued' && (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-4">
              <div className="h-10 w-10 rounded-full border-2 border-[#C084FC] border-t-transparent animate-spin" />
              <div className="text-xs text-[#8E8A9E]">Finding peer...</div>
            </div>
          )}

          {queueState === 'matched' && (
            <>
              {alertBanner && (
                <div className="mx-4 mt-3 rounded-[4px] border border-[#F43F5E] bg-[#000000] p-3 text-xs text-[#F4F4F5] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" />
                  <span>{alertBanner.reason}</span>
                </div>
              )}

              <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3">
                {messages.map((msg) =>
                  msg.system ? (
                    <div
                      key={msg.id}
                      className="text-center text-[11px] text-[#8E8A9E] bg-[#000000] border border-[#1E1B29] rounded-[4px] py-1.5 px-3"
                    >
                      {msg.text}
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.senderId === user?.id ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[10px] font-tech text-[#8E8A9E] mb-1">
                        {msg.senderId === user?.id ? 'YOU' : 'PARTNER'}
                      </span>
                      <div
                        className={`max-w-[80%] rounded-[4px] px-3 py-2 text-sm border ${
                          msg.senderId === user?.id
                            ? 'bg-[rgba(192,132,252,0.14)] border-[#C084FC] text-[#F4F4F5]'
                            : 'bg-[#000000] border-[#1E1B29] text-[#F4F4F5]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  )
                )}
                <div ref={messagesEndRef} />
              </div>

              <form onSubmit={sendMessage} className="p-3 border-t border-[#1E1B29] flex gap-2 shrink-0">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                />
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 flex items-center gap-1.5 text-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          )}
        </div>

        <aside className="amoled-panel p-4 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-2 text-[#C084FC]">
            <PhoneCall className="w-4 h-4" />
            <h3 className="font-dot text-xs text-[#F4F4F5]">HELPLINES</h3>
          </div>
          <div className="space-y-2">
            {rules.helplines.map((line, idx) => (
              <div
                key={idx}
                className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-3 text-xs"
              >
                <div className="font-tech text-[10px] uppercase text-[#C084FC]">{line.region}</div>
                <div className="font-semibold text-[#F4F4F5] mt-0.5">{line.name}</div>
                <div className="text-[#8E8A9E] mt-0.5">{line.info}</div>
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
        roomType="normal"
        recentMessages={messages}
        onSubmitted={() => leaveSupportRoom()}
      />
    </div>
  );
}
