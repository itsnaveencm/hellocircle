export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'de', label: 'German', native: 'Deutsch' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

export const INTEREST_OPTIONS = [
  'Mental Wellness',
  'Study & Focus',
  'Tech & Coding',
  'Music & Arts',
  'Books & Film',
  'Language Exchange',
  'Career & Growth',
  'Mindful Gaming',
];

export const AVATAR_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
];

export const GENDER_OPTIONS = [
  { id: 'man', label: 'Man' },
  { id: 'woman', label: 'Woman' },
  { id: 'non-binary', label: 'Non-binary' },
  { id: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const SEEKING_OPTIONS = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'women', label: 'Women' },
  { id: 'men', label: 'Men' },
  { id: 'non-binary', label: 'Non-binary' },
];

export const I18N_RULES = {
  en: {
    welcomeTitle: 'Welcome to Kindred Safe Spaces',
    guidelinesTitle: 'Community Safety Charter',
    rules: [
      'Rule 1 — Treat every peer with dignity: harassment, hate speech, and coercion are strictly prohibited.',
      'Rule 2 — Protect personal privacy: never share phone numbers, addresses, or private credentials in moderated rooms.',
      'Rule 3 — Age boundaries are strictly enforced: under-18 users are routed exclusively to supervised youth support queues.',
      'Rule 4 — Safe media & mutual consent: explicit/NSFW content is prohibited and Tier 2 Open Chat requires mutual consent.',
      'Rule 5 — Authentic participation: no spam, phishing links, or automated flooding (enforced via rate limits).',
      'Rule 6 — Report & accountability: AI safety moderation monitors text in real time; report unsafe behavior with one click.',
    ],
    ageNotice:
      'For everyone’s safety, users under 18 cannot enter open adult chat or video rooms and are routed to a dedicated Youth Support Queue.',
    acceptLabel: 'I have read and agree to uphold the Community Safety Charter',
    underageBanner:
      'You are in the Youth Safe Space (Text-Only Moderated Queue). Audio/video calls and adult rooms are disabled for your protection.',
    helplines: [
      { region: 'US & Canada', name: '988 Suicide & Crisis Lifeline', info: 'Call or text 988 (24/7)' },
      { region: 'US Teens', name: 'Teen Line', info: 'Text TEEN to 839863' },
      { region: 'India', name: 'Tele-MANAS / Kiran', info: 'Call 14416 or 1800-599-0019' },
      { region: 'UK', name: 'Childline', info: 'Call 0800 1111' },
      { region: 'Global', name: 'Find A Helpline', info: 'findahelpline.com' },
    ],
  },
  es: {
    welcomeTitle: 'Bienvenido a Espacios Seguros Kindred',
    guidelinesTitle: 'Carta de Seguridad Comunitaria',
    rules: [
      'Regla 1 — Trata a cada persona con respeto: el acoso, los discursos de odio y la coerción están prohibidos.',
      'Regla 2 — Protege tu privacidad: no compartas números de teléfono, direcciones ni datos personales.',
      'Regla 3 — Límites de edad estrictos: menores de 18 años acceden solo a colas juveniles moderadas.',
      'Regla 4 — Medios seguros y consentimiento: el contenido explícito está prohibido y el Nivel 2 requiere consentimiento mutuo.',
      'Regla 5 — Participación auténtica: sin spam, enlaces sospechosos ni abuso automatizado.',
      'Regla 6 — Reporte y moderación: la IA protege el chat en tiempo real; puedes salir o reportar con un clic.',
    ],
    ageNotice:
      'Por seguridad, los menores de 18 años no acceden a salas abiertas de adultos y pasan a la Cola de Apoyo Juvenil.',
    acceptLabel: 'He leído y acepto cumplir la Carta de Seguridad Comunitaria',
    underageBanner:
      'Estás en el Espacio Seguro Juvenil (solo texto moderado). Audio, video y salas de adultos están deshabilitados.',
    helplines: [
      { region: 'España', name: 'Teléfono de la Esperanza', info: 'Llama al 717 003 717' },
      { region: 'México', name: 'Línea de la Vida', info: 'Llama al 800 911 2000' },
      { region: 'EE. UU.', name: 'Línea 988 en Español', info: 'Llama o envía texto al 988' },
      { region: 'Global', name: 'Find A Helpline', info: 'findahelpline.com' },
    ],
  },
  fr: {
    welcomeTitle: 'Bienvenue dans les Espaces Sûrs Kindred',
    guidelinesTitle: 'Charte de Sécurité Communautaire',
    rules: [
      'Règle 1 — Traitez chaque pair avec dignité : le harcèlement et les discours haineux sont strictement interdits.',
      'Règle 2 — Protégez votre vie privée : ne partagez jamais de numéro de téléphone ou d’adresse.',
      'Règle 3 — Limites d’âge strictes : les moins de 18 ans sont orientés vers l’espace jeunesse modéré.',
      'Règle 4 — Médias sûrs et consentement : aucun contenu explicite ; le Niveau 2 exige un consentement mutuel.',
      'Règle 5 — Participation authentique : aucun spam, lien d’hameçonnage ou envoi automatisé.',
      'Règle 6 — Signalement actif : la modération IA surveille le texte en temps réel ; signalez en un clic.',
    ],
    ageNotice:
      'Par sécurité, les moins de 18 ans sont dirigés exclusivement vers la file de soutien jeunesse (texte modéré).',
    acceptLabel: 'J’ai lu et j’accepte la Charte de Sécurité Communautaire',
    underageBanner:
      'Vous êtes dans l’Espace Jeunesse Protégé (texte uniquement, modéré). L’audio/vidéo est désactivé.',
    helplines: [
      { region: 'France', name: 'Fil Santé Jeunes', info: '0 800 235 236 (anonyme et gratuit)' },
      { region: 'France', name: '3114 Prévention Suicide', info: 'Appelez le 3114 (24/7)' },
      { region: 'Global', name: 'Find A Helpline', info: 'findahelpline.com' },
    ],
  },
  de: {
    welcomeTitle: 'Willkommen bei Kindred Safe Spaces',
    guidelinesTitle: 'Sicherheitscharta der Community',
    rules: [
      'Regel 1 — Respektvoller Umgang: Belästigung, Hassrede und Nötigung sind streng verboten.',
      'Regel 2 — Privatsphäre schützen: Teile keine Telefonnummern oder privaten Adressen.',
      'Regel 3 — Strikte Altersgrenzen: Unter 18-Jährige nutzen ausschließlich moderierte Jugendräume.',
      'Regel 4 — Sichere Medien & Zustimmung: Keine expliziten Inhalte; Stufe 2 erfordert beiderseitige Zustimmung.',
      'Regel 5 — Echte Teilnahme: Kein Spam, Phishing oder automatisiertes Fluten.',
      'Regel 6 — Melden & Schutz: KI-Moderation schützt den Chat in Echtzeit; melde Verstöße mit einem Klick.',
    ],
    ageNotice:
      'Aus Sicherheitsgründen werden Personen unter 18 Jahren ausschließlich an den moderierten Jugendsupport weitergeleitet.',
    acceptLabel: 'Ich habe die Sicherheitscharta gelesen und stimme ihr zu',
    underageBanner:
      'Du befindest dich im moderierten Jugendbereich (nur Text). Audio-/Videoanrufe sind deaktiviert.',
    helplines: [
      { region: 'Deutschland', name: 'Nummer gegen Kummer', info: '116 111 (Kinder- und Jugendtelefon)' },
      { region: 'Deutschland', name: 'TelefonSeelsorge', info: '0800 111 0 111' },
      { region: 'Global', name: 'Find A Helpline', info: 'findahelpline.com' },
    ],
  },
  hi: {
    welcomeTitle: 'Kindred सुरक्षित स्पेस में आपका स्वागत है',
    guidelinesTitle: 'समुदाय सुरक्षा नियम',
    rules: [
      'नियम 1 — सम्मानजनक व्यवहार: उत्पीड़न और नफरत भरी भाषा सख्त वर्जित है।',
      'नियम 2 — निजता की रक्षा: फोन नंबर, पता या निजी जानकारी साझा न करें।',
      'नियम 3 — सख्त आयु सीमा: 18 से कम उम्र के उपयोगकर्ता केवल सुरक्षित युवा सहायता कतार में जाते हैं।',
      'नियम 4 — सुरक्षित मीडिया और सहमति: अश्लील सामग्री वर्जित है और ओपन चैट के लिए आपसी सहमति आवश्यक है।',
      'नियम 5 — प्रामाणिक भागीदारी: स्पैम, संदिग्ध लिंक या ऑटोमेटेड फ्लडिंग की अनुमति नहीं है।',
      'नियम 6 — रिपोर्ट और सुरक्षा: AI मॉडरेशन रीयल-टाइम में सुरक्षा करता है; एक क्लिक में रिपोर्ट करें।',
    ],
    ageNotice:
      'सुरक्षा के लिए, 18 वर्ष से कम उम्र के उपयोगकर्ता वयस्क या वीडियो चैट में नहीं जा सकते और युवा सहायता कतार से जुड़ते हैं।',
    acceptLabel: 'मैंने समुदाय सुरक्षा नियम पढ़ लिए हैं और उनसे सहमत हूँ',
    underageBanner:
      'आप सुरक्षित युवा सहायता क्षेत्र (केवल टेक्स्ट, मॉडरेटेड) में हैं। ऑडियो/वीडियो कॉल बंद हैं।',
    helplines: [
      { region: 'भारत', name: 'Tele-MANAS', info: '14416 या 1800-891-4416 पर कॉल करें' },
      { region: 'भारत', name: 'CHILDLINE India', info: '1098 पर कॉल करें (24/7)' },
      { region: 'वैश्विक', name: 'Find A Helpline', info: 'findahelpline.com' },
    ],
  },
};

export function getRulesForLanguage(lang = 'en') {
  return I18N_RULES[lang] || I18N_RULES.en;
}
