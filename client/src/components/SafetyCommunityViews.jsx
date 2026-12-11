import { Link } from 'react-router-dom';
import {
  Gamepad2,
  Heart,
  Lock,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { getRulesForLanguage } from '../utils/i18nRules';
import { getCountryMeta } from '../utils/countries';

export function MiniGamesLobbyView({ connected, onLaunchIcebreaker }) {
  const games = [
    {
      title: '2 Truths & 1 Lie',
      badge: 'Social Bluff',
      desc: 'Submit two real stories and one clever bluff. The server shuffles your cards and tracks points live.',
    },
    {
      title: 'Would You Rather',
      badge: 'Wavelength Check',
      desc: 'Vote privately on fun dilemmas and reveal choices simultaneously to discover shared vibes.',
    },
    {
      title: 'Emoji Clue (30s)',
      badge: 'Speed Round',
      desc: 'Send up to 3 emojis to hint a secret word before the 30-second timer expires, then swap roles.',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="glass-panel p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 border border-violet-400/40 px-3 py-1 text-xs font-semibold text-violet-200 mb-2">
            <Gamepad2 className="w-3.5 h-3.5" />
            Synchronized Socket.IO Mini-Games
          </span>
          <h2 className="text-2xl font-bold text-white">Break the Ice Without Awkward Silences</h2>
          <p className="text-sm text-slate-400 mt-1">
            Available inside every Tier 1 Icebreaker and Tier 2 Live Video session — 100% free.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!connected}
            onClick={() => onLaunchIcebreaker(false)}
            className="glow-cyan-btn disabled:opacity-50 rounded-xl px-4 py-2.5 text-xs font-bold"
          >
            Play with Live Partner
          </button>
          <button
            type="button"
            disabled={!connected}
            onClick={() => onLaunchIcebreaker(true)}
            className="glass-pill hover:bg-white/10 disabled:opacity-50 rounded-xl px-4 py-2.5 text-xs font-semibold text-white"
          >
            Try Solo Mode
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-5">
        {games.map((g) => (
          <div key={g.title} className="glass-panel p-5 space-y-3">
            <span className="inline-block rounded-full bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-200">
              {g.badge}
            </span>
            <h3 className="text-base font-bold text-white">{g.title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{g.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SafetyHubView({ user }) {
  const rules = getRulesForLanguage(user?.language || 'en');

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="glass-panel p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 border border-teal-400/35 px-3 py-1 text-xs font-semibold text-teal-200 mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-300" />
            Verified Mod / Safe Architecture
          </span>
          <h2 className="text-2xl font-bold text-white">{rules.guidelinesTitle}</h2>
          <p className="text-sm text-slate-400 mt-1">
            Zero-recording P2P WebRTC, real-time AI safety filters, strict Under-18 isolation, and
            one-click Rule 6 reporting.
          </p>
        </div>
        <div className="glass-pill rounded-2xl px-4 py-3 text-right shrink-0">
          <div className="text-[11px] text-slate-400">Your Trust Score</div>
          <div className="text-2xl font-bold text-cyan-300">{user?.trustScore ?? 100}</div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="glass-panel p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-cyan-300" />
            The 6 Community Safety Rules
          </h3>
          <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
            {rules.rules.map((r, idx) => (
              <li key={idx} className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                {r}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-5">
          <div className="glass-panel p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-teal-400" />
              24/7 Confidential Crisis Helplines
            </h3>
            <div className="space-y-2">
              {rules.helplines.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-white/[0.03] border border-white/10 p-3 text-xs"
                >
                  <div className="text-[10px] font-bold uppercase text-teal-300">{line.region}</div>
                  <div className="font-semibold text-white">{line.name}</div>
                  <div className="text-slate-300">{line.info}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">Disclosures &amp; Policies</h3>
            <div className="flex flex-wrap gap-2 text-xs">
              <Link
                to="/privacy"
                className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-cyan-200 font-medium"
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-cyan-200 font-medium"
              >
                Terms of Service
              </Link>
              <Link
                to="/safety"
                className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-cyan-200 font-medium"
              >
                Safety Charter
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CommunityView({ user, presence, onBackToLobby }) {
  const country = getCountryMeta(user?.country || 'GLOBAL');
  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="glass-panel p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 px-3 py-1 text-xs font-semibold text-cyan-200 mb-2">
            <Users className="w-3.5 h-3.5" />
            Hello Circle Community Pulse
          </span>
          <h2 className="text-2xl font-bold text-white">Live Network &amp; Session Karma</h2>
          <p className="text-sm text-slate-400 mt-1">
            Real-time room activity, your saved Favorites priority count, and Good Vibes karma.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToLobby}
          className="glow-cyan-btn rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-1.5"
        >
          <Video className="w-4 h-4" />
          Jump Into Live Video
        </button>
      </div>

      <div className="grid sm:grid-cols-4 gap-4">
        {[
          { label: 'Online Now', value: presence?.onlineCount ?? 0, icon: Users, cls: 'text-emerald-300' },
          { label: 'Active Rooms', value: presence?.activeRooms ?? 0, icon: Sparkles, cls: 'text-cyan-300' },
          { label: 'Your Good Vibes', value: user?.karma ?? 0, icon: Heart, cls: 'text-rose-300' },
          { label: 'Saved Favorites', value: user?.favoriteUserIds?.length ?? 0, icon: ShieldCheck, cls: 'text-amber-300' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="glass-panel p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{stat.label}</span>
                <Icon className={`w-4 h-4 ${stat.cls}`} />
              </div>
              <div className="text-2xl font-bold text-white mt-2">{stat.value}</div>
            </div>
          );
        })}
      </div>

      <div className="glass-panel p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
        <div className="space-y-1">
          <div className="text-sm font-bold text-white">Your Profile Snapshot</div>
          <div>
            Account: <strong className="text-white">Verified Anonymous Member</strong> · Region:{' '}
            <strong className="text-white">
              {country.flag} {country.name}
            </strong>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(user?.interests || []).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-teal-500/15 border border-teal-400/30 px-2.5 py-0.5 text-[11px] text-teal-200"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
        <div className="text-right text-[11px] text-slate-400">
          Favorites automatically receive a +8 priority boost in weighted matchmaking.
        </div>
      </div>
    </div>
  );
}
