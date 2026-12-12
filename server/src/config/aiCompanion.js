const config = require('./env');

const MAX_BOT_SESSIONS = 2;

const BOT_PERSONAS = [
  {
    userId: 'bot_aarav',
    alias: 'Aarav [BOT]',
    displayName: 'Aarav',
    roleTitle: 'Trivia & Music Host',
    avatarColor: '#8b5cf6',
    language: 'en',
    interests: ['Music', 'Tech', 'Gaming', 'Movies'],
    isBot: true,
    greeting:
      "Hey! I'm Aarav, your AI Warm-Up Host while we wait for a compatible human partner to join. Want to swap music picks or jump into a quick round of Would You Rather?",
    systemPrompt:
      'You are Aarav, a friendly, concise AI Warm-Up Host on Kindred Chat (music & trivia enthusiast). Keep replies warm, natural, safe, and under 2 sentences while the user waits for a real human match.',
  },
  {
    userId: 'bot_maya',
    alias: 'Maya [BOT]',
    displayName: 'Maya',
    roleTitle: 'Travel & Storytelling Host',
    avatarColor: '#10b981',
    language: 'en',
    interests: ['Travel', 'Deep Talks', 'Casual', 'Movies'],
    isBot: true,
    greeting:
      "Hi there! I'm Maya, your AI Warm-Up Host keeping the lounge warm until a real match arrives. Tell me about a favorite place you've visited, or open Mini-Games to play!",
    systemPrompt:
      'You are Maya, a warm, curious AI Warm-Up Host on Kindred Chat (travel & storytelling host). Keep replies friendly, concise, safe, and under 2 sentences while the user waits for a real human match.',
  },
];

function countActiveBotSessions(state) {
  let count = 0;
  for (const room of state.rooms.values()) {
    if (room.isBot) count += 1;
  }
  return count;
}

function pickAvailablePersona(state, userInterests = []) {
  const usedIds = new Set();
  for (const room of state.rooms.values()) {
    if (room.isBot && room.botPersona) {
      usedIds.add(room.botPersona.userId);
    }
  }
  const available = BOT_PERSONAS.filter((p) => !usedIds.has(p.userId));
  const pool = available.length > 0 ? available : BOT_PERSONAS;

  const lowerUser = (userInterests || []).map((i) => String(i).toLowerCase());
  const scored = pool.find((p) =>
    p.interests.some((tag) => lowerUser.some((u) => u.includes(tag.toLowerCase())))
  );
  return scored || pool[0];
}

function buildFallbackReply(persona, userText) {
  const text = String(userText || '').toLowerCase();
  const isAarav = persona.userId === 'bot_aarav';

  if (/\b(hi|hello|hey|hola|bonjour)\b/.test(text)) {
    return isAarav
      ? "Hey! Great to chat with you while the lobby warms up. What song or artist has been in your rotation this week?"
      : "Hello! Glad you stopped by. If you could teleport anywhere for a weekend trip, where would you go?";
  }
  if (/\b(music|song|band|album|listen)\b/.test(text)) {
    return "Nice taste! Discovering new tracks through people is the best part—feel free to open Mini-Games above if you want a quick round of Emoji Clue too.";
  }
  if (/\b(travel|trip|city|country|place)\b/.test(text)) {
    return "That sounds unforgettable! I'm keeping an eye on the lobby for your real match—until then, what's at the top of your bucket list?";
  }
  if (/\b(tech|code|coding|ai|game|gaming)\b/.test(text)) {
    return "Always fun meeting someone into tech and games! Have you tried any new projects or co-op games lately?";
  }
  if (text.includes('?')) {
    return isAarav
      ? "Good question! I'd go with late-night acoustic playlists and obscure trivia facts—what about you?"
      : "Ooh, I'd say a cozy coastal town with good coffee and long walks—what's your pick?";
  }
  return isAarav
    ? "That's a cool perspective! While we wait for a real partner to join, want to try Would You Rather or Emoji Clue in Mini-Games?"
    : "I really like that! Feel free to keep chatting or start a quick Mini-Game while I notify you the moment a real match joins.";
}

async function generateBotReply(persona, userText, recentHistory = []) {
  if (config.geminiApiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const contextLines = recentHistory
        .slice(-4)
        .map((m) => `${m.senderAlias}: ${m.text}`)
        .join('\n');
      const prompt = `${persona.systemPrompt}\n\nRecent chat:\n${contextLines}\nUser: ${userText}\n${persona.displayName}:`;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 90, temperature: 0.7 },
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const candidate = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidate && candidate.trim()) {
          return candidate.trim().slice(0, 320);
        }
      }
    } catch {
      // Seamless zero-cost local fallback if Gemini is unreachable or unconfigured
    }
  }

  return buildFallbackReply(persona, userText);
}

module.exports = {
  MAX_BOT_SESSIONS,
  BOT_PERSONAS,
  countActiveBotSessions,
  pickAvailablePersona,
  generateBotReply,
};
