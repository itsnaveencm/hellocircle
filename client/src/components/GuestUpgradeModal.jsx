import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { accountSignInAvailable, storeSupabaseSession, signInWithSupabaseGoogle, signInWithSupabasePassword, signUpWithSupabasePassword } from '../utils/supabaseClient';

export default function GuestUpgradeModal({ apiUrl, onClose, onUpgrade }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const channelRef = useRef(null);
  const onUpgradeRef = useRef(onUpgrade);
  useEffect(() => { onUpgradeRef.current = onUpgrade; }, [onUpgrade]);
  const [ready, setReady] = useState(false);
  useEffect(() => { let active = true; accountSignInAvailable(apiUrl).then(value => { if (active) setReady(value); }); return () => { active = false; }; }, [apiUrl]);

  useEffect(() => () => channelRef.current?.close(), []);

  async function finish(token) {
    try {
      await onUpgradeRef.current(token);
    } catch (error) {
      setNotice(error.message || 'Unable to upgrade. Your room is unchanged.');
    } finally { setBusy(false); }
  }

  async function handleEmail(event) {
    event.preventDefault();
    if (!confirmed || !ready) return;
    setBusy(true);
    setNotice('');
    try {
      const result = signup ? await signUpWithSupabasePassword(email.trim(), password) : await signInWithSupabasePassword(email.trim(), password);
      if (signup && result.needsConfirmation) {
        setNotice('Confirm your email in a separate tab, then sign in here. Your Normal Chat remains open.');
        setSignup(false);
        return;
      }
      await finish((signup ? result.session : result)?.access_token);
    } catch (error) { setNotice(error.message || 'Sign-in failed.'); }
    finally { setBusy(false); }
  }

  async function handleGoogle() {
    if (!confirmed || !ready) return;
    channelRef.current?.close();
    const name = `hc-upgrade-${crypto.randomUUID()}`;
    const channel = new BroadcastChannel(name);
    channelRef.current = channel;
    channel.onmessage = ({ data }) => {
      if (typeof data?.session?.access_token !== 'string') return;
      channel.close();
      setBusy(true);
      storeSupabaseSession(data.session);
      finish(data.session.access_token);
    };
    try {
      await signInWithSupabaseGoogle({ upgradeChannel: name });
      setNotice('Complete Google sign-in in the new tab, then return here. Your current room stays open.');
    } catch (error) { channel.close(); setNotice(error.message); }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="guest-upgrade-title" className="fixed inset-0 z-50 bg-[#000000]/90 flex items-center justify-center p-4 overflow-y-auto">
      <section className="w-full max-w-md amoled-panel p-5 space-y-4">
        <div className="flex justify-between items-start gap-3">
          <h2 id="guest-upgrade-title" className="font-dot text-sm text-[#C084FC]">Sign in &amp; verify 18+ to unlock Fling</h2>
          <button type="button" aria-label="Close" onClick={onClose} disabled={busy} className="text-[#8E8A9E]"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-xs text-[#8E8A9E]">Your current Normal Chat room stays connected while you sign in. Fling is only for consenting adults.</p>
        {!ready && <p className="text-xs text-[#F43F5E]">Account sign-in is currently unavailable. You can continue in Normal Chat.</p>}
        <label className="flex items-center gap-2 text-sm text-[#F4F4F5]"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="accent-[#C084FC]" />I confirm that I am 18 or older.</label>
        <button type="button" onClick={handleGoogle} disabled={!ready || !confirmed || busy} className="w-full btn-accent py-2.5 text-sm disabled:opacity-50">Continue with Google</button>
        <form onSubmit={handleEmail} className="space-y-3">
          <input aria-label="Email" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="Email" className="w-full bg-[#000000] border border-[#1E1B29] rounded-[4px] p-2 text-sm text-[#F4F4F5]" />
          <input aria-label="Password" type="password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Password" className="w-full bg-[#000000] border border-[#1E1B29] rounded-[4px] p-2 text-sm text-[#F4F4F5]" />
          <button type="submit" disabled={!ready || !confirmed || busy} className="w-full amoled-btn py-2 text-sm disabled:opacity-50">{busy ? 'Signing in…' : signup ? 'Create Account' : 'Sign in with Email'}</button>
          <button type="button" disabled={busy} onClick={() => setSignup(value => !value)} className="text-xs text-[#C084FC]">{signup ? 'Already have an account? Sign in' : 'Create an account'}</button>
        </form>
        {notice && <p role="status" className="text-xs text-[#F4F4F5]">{notice}</p>}
      </section>
    </div>
  );
}
