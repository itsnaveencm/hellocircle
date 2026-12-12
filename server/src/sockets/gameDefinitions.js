const TRUTH_OR_DARE_DECK = {
  standard: {
    truth: [
      'What is a small habit you have that nobody would guess from looking at you?',
      'What is the most spontaneous decision you made in the last year?',
      'Which song immediately changes your mood no matter where you are?',
      'What is a green flag you notice right away in a conversation?',
      'What is the funniest misunderstanding you have ever been part of?',
      'What is one thing on your bucket list you genuinely plan to do soon?',
    ],
    dare: [
      'Give your best 10-second movie trailer voice introducing this call.',
      'Show or describe the last photo you took on your phone.',
      'Hold a straight face while your partner tries to make you laugh for 10 seconds.',
      'Hum the chorus of your favorite song until your partner guesses it.',
      'Do your best impression of a morning radio host welcoming listeners.',
      'Describe your dream weekend using only 5 words.',
    ],
  },
  spicy: {
    truth: [
      'What is the quickest way someone can build instant chemistry with you?',
      'What is a bold first-date idea you have always wanted someone to suggest?',
      'Do you prefer slow tension or direct honesty when flirting?',
      'What kind of voice or look instantly catches your attention?',
      'What is a secret fantasy destination for a romantic getaway?',
      'What is the most daring text you have ever sent someone you liked?',
    ],
    dare: [
      'Look straight into the camera and give your partner a genuine, lingering 8-second compliment.',
      'Whisper your boldest weekend confession or type it in 6 words.',
      'Tell your partner what first impression they gave you in the first 5 seconds.',
      'Send a 3-emoji hint describing your current mood right now.',
      'Ask your partner one question you would normally be too shy to ask on a first call.',
      'Hold eye contact for 10 seconds with a slow smirk — no blinking first.',
    ],
  },
};

const NEVER_HAVE_I_EVER_DECK = {
  standard: [
    'Never have I ever booked a trip on less than 48 hours notice.',
    'Never have I ever stayed up until sunrise just talking to someone.',
    'Never have I ever pretended to understand a song lyric and sang it wrong for years.',
    'Never have I ever waved back at someone who was waving at the person behind me.',
    'Never have I ever binge-watched an entire season in one weekend.',
    'Never have I ever walked into a room and completely forgotten why I went in.',
  ],
  spicy: [
    'Never have I ever had instant chemistry with a complete stranger within 60 seconds.',
    'Never have I ever stayed on a late-night call way longer than I planned because of the vibe.',
    'Never have I ever sent a risky message and immediately turned my phone face-down.',
    'Never have I ever fallen for someone whose voice was even better than their profile.',
    'Never have I ever wished a casual hangout turned into something much more.',
    'Never have I ever kept a secret crush for months without saying anything.',
  ],
};

const HOT_SEAT_DECK = {
  standard: [
    ['Coffee or tea?', 'Sunrise or midnight?', 'City lights or quiet coast?', 'Texting or voice notes?', 'Spontaneous or planned?'],
    ['Sweet or savory?', 'Mountains or ocean?', 'Comedy or thriller?', 'Early bird or night owl?', 'Road trip or flight?'],
    ['Summer rain or crisp autumn?', 'Cook at home or dine out?', 'Dogs or cats?', 'Solo recharge or lively crowd?', 'Vinyl or live concert?'],
    ['First place you would teleport?', 'Your comfort meal at 1 AM?', 'Skill you want next?', 'Dream concert ticket?', 'Ideal Sunday ritual?'],
  ],
  spicy: [
    ['Eye contact or playful banter?', 'Slow burn or instant spark?', 'Candlelight or rooftop night?', 'Whisper or bold confession?', 'Midnight drive or cozy rain-in?'],
    ['First thing you notice on video?', 'Best compliment to receive?', 'Flirty tease or deep question?', 'Morning cuddles or late-night talks?', 'Secretive or open book?'],
    ['Ideal vibe for a 2 AM call?', 'Sweet charm or confident edge?', 'Dance floor or quiet corner?', 'Voice tone or smile?', 'Dare taker or truth teller?'],
    ['Most attractive energy someone can bring?', 'One word for your ideal night?', 'What breaks the ice fastest?', 'Biggest turn-on in conversation?', 'Would you make the first move?'],
  ],
};

const WOULD_YOU_RATHER_DECK = {
  standard: [
    { question: 'For a spontaneous weekend, would you rather...', optionA: 'Rent a quiet cabin in the pines', optionB: 'Fly to a buzzing new city' },
    { question: 'Would you rather have the ability to...', optionA: 'Speak every language fluently', optionB: 'Play every musical instrument' },
    { question: 'On a rainy evening, would you rather...', optionA: 'Cook something cozy from scratch', optionB: 'Order comfort food and binge a thriller' },
    { question: 'In a great conversation, would you rather...', optionA: 'Swap wild life stories', optionB: 'Debate big future ideas' },
    { question: 'Would you rather wake up to...', optionA: 'Ocean waves outside your window', optionB: 'Fresh snow in a mountain town' },
  ],
  spicy: [
    { question: 'On a late-night vibe, would you rather...', optionA: 'Hold intense eye contact with zero words', optionB: 'Trade unfiltered truths over voice' },
    { question: 'Would you rather a partner who is...', optionA: 'Playfully teasing and unpredictable', optionB: 'Warm, attentive, and deeply intense' },
    { question: 'For an unforgettable night in, would you rather...', optionA: 'Slow jazz, dim lighting, and deep talks', optionB: 'Spontaneous midnight drive with loud music' },
    { question: 'When chemistry hits, would you rather...', optionA: 'Drop subtle hints and build tension', optionB: 'Say exactly what you are thinking right away' },
    { question: 'Would you rather unlock...', optionA: 'A bold dare right now on camera', optionB: 'A secret confession nobody else knows' },
  ],
};

const VIBE_CHECK_PROMPTS = {
  standard: [
    'Hold steady eye contact and breathe slowly together for 30 seconds.',
    'Stay completely calm without speaking — see who breaks into a smile first.',
    'Breathe with the circle and notice the quiet energy across the screen.',
  ],
  spicy: [
    'Hold lingering eye contact without speaking — let the tension build for 30 seconds.',
    'Keep a calm gaze while imagining what you would whisper across a candlelit table.',
    '30 seconds of uninterrupted eye contact — first one to smile owes a bold truth.',
  ],
};

module.exports = {
  TRUTH_OR_DARE_DECK,
  NEVER_HAVE_I_EVER_DECK,
  HOT_SEAT_DECK,
  WOULD_YOU_RATHER_DECK,
  VIBE_CHECK_PROMPTS,
};
