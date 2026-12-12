const TRUTH_OR_DARE_DECK = {
  truth: [
    'What is the boldest move you have ever made on someone you just met?',
    'What is the first physical or energy detail you noticed about your partner in the first 5 seconds?',
    'What is a late-night confession you would only admit on an anonymous call?',
    'Do you prefer slow tension or direct honesty when there is chemistry?',
    'What is the most impulsive text you have ever sent at 2 AM?',
    'What is a secret turn-on in a conversation that instantly hooks you?',
    'What is one thing on your bucket list you want to try with someone adventurous?',
    'Have you ever caught feelings for a complete stranger after one unforgettable conversation?',
  ],
  lightDare: [
    'Give your best 8-second movie trailer voice introducing this call.',
    'Do your best impression of a morning radio host welcoming your partner.',
    'Describe your ideal weekend in exactly 5 words without pausing.',
    'Hold a completely straight face for 8 seconds while your partner tries to make you smile.',
    'Hum the chorus of the last song stuck in your head until your partner guesses the vibe.',
    'Give your partner a genuine 5-second compliment looking straight into the camera.',
  ],
};

const WOULD_YOU_RATHER_DECK = [
  {
    question: 'On a spontaneous weekend, would you rather...',
    optionA: 'Rent a quiet cabin in the pines with zero cell signal',
    optionB: 'Fly to a buzzing new city with zero itinerary',
  },
  {
    question: 'When chemistry hits on a late-night call, would you rather...',
    optionA: 'Drop subtle hints and let tension build',
    optionB: 'Say exactly what you are thinking right away',
  },
  {
    question: 'For an unforgettable night out, would you rather...',
    optionA: 'Rooftop jazz, dim lighting, and deep conversation',
    optionB: 'Midnight drive with loud music and city lights',
  },
  {
    question: 'Would you rather have a partner who is...',
    optionA: 'Playfully teasing and unpredictable',
    optionB: 'Warm, attentive, and deeply intense',
  },
  {
    question: 'Right now, would you rather unlock...',
    optionA: 'A bold dare on camera',
    optionB: 'An unfiltered secret confession',
  },
  {
    question: 'Would you rather wake up to...',
    optionA: 'Ocean waves right outside your window',
    optionB: 'Fresh snow in a quiet mountain town',
  },
];

const NEVER_HAVE_I_EVER_DECK = [
  'Never have I ever felt instant chemistry with a stranger within 60 seconds.',
  'Never have I ever stayed on a late-night call until sunrise just because of the vibe.',
  'Never have I ever sent a risky message and immediately turned my phone face-down.',
  'Never have I ever booked a spontaneous trip with less than 48 hours notice.',
  'Never have I ever kept a secret crush for months without saying a word.',
  'Never have I ever fallen for someone whose voice alone completely hooked me.',
  'Never have I ever pretended to understand a song lyric and sang it wrong for years.',
  'Never have I ever wished a casual hangout turned into something much more.',
];

const KISS_MARRY_SKIP_ARCHETYPES = [
  'The Midnight Rooftop DJ',
  'The Spontaneous Solo Traveler',
  'The Charming Coffee Barista',
  'The Quiet Bookstore Poet',
  'The Golden-Retriever Best Friend',
  'The Mysterious Motorcycle Rider',
  'The 2 AM Comfort-Food Chef',
  'The Chaotic Road-Trip Planner',
  'The Smooth Jazz Saxophonist',
  'The Sarcastic Indie Filmmaker',
  'The Sunrise Beach Surfer',
  'The Overdressed Art-Gallery Stranger',
];

const HOT_SEAT_QUESTIONS = [
  'Coffee or midnight tea?',
  'First thing you notice on video?',
  'Slow burn or instant spark?',
  'City lights or quiet coast?',
  'Biggest green flag in 3 words?',
  'Whisper or bold confession?',
  'Sweet charm or confident edge?',
  'Spontaneous flight or planned getaway?',
  'Most attractive energy someone brings?',
  'One word for your mood right now?',
  'Voice notes or live calls?',
  'Night owl or early riser?',
  'Truth teller or dare taker?',
  'Ideal 2 AM snack?',
  'What breaks the ice fastest?',
];

const HOT_SEAT_PENALTIES = [
  'Light Penalty: Give your partner a sincere 5-second compliment right now.',
  'Light Penalty: Share the most recent emoji in your keyboard and explain why.',
  'Light Penalty: Do a 5-second dramatic slow-motion wave to the camera.',
  'Light Penalty: Name one song that matches your vibe tonight.',
  'Light Penalty: Answer your partner’s next yes/no question with total honesty.',
];

module.exports = {
  TRUTH_OR_DARE_DECK,
  WOULD_YOU_RATHER_DECK,
  NEVER_HAVE_I_EVER_DECK,
  KISS_MARRY_SKIP_ARCHETYPES,
  HOT_SEAT_QUESTIONS,
  HOT_SEAT_PENALTIES,
};
