import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, GraduationCap, Building2, Mail, LockKeyhole, ShieldCheck, KeyRound, Info } from 'lucide-react';
import supabase from '../lib/supabase';
import { authConfigured } from '../lib/supabase';
import { get, post, ApiError } from '../lib/api';
import { signInWithGoogle, googleAuthConfigured } from '../lib/googleAuth';
import { useAuth } from '../contexts/AuthContext';
import { useToast, Button, Field, Input, Card, Badge } from '../components/ui';
import { isValidEmail, cn } from '../lib/utils';
import { homeForRole } from '../lib/access';
import type { MeResponse } from '../lib/types';

function AuthFrame({ title, subtitle, children, back }: { title: string; subtitle: string; children: React.ReactNode; back?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-app flex flex-col">
      <header className="max-w-6xl mx-auto w-full px-5 sm:px-8 h-[70px] flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[var(--brand)] to-[var(--brand-2)] text-white flex items-center justify-center font-extrabold">E</span><span className="font-extrabold tracking-tight">EVENTORA</span></Link>
        {back || <Link to="/" className="btn btn-ghost btn-sm"><ArrowLeft size={15} /> Back to home</Link>}
      </header>
      <div className="flex-1 flex items-center justify-center px-5 pb-14">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-[440px]">
          <div className="text-center mb-7"><h1 className="text-[28px] font-extrabold tracking-tight">{title}</h1><p className="text-muted text-sm mt-2">{subtitle}</p></div>
          {!authConfigured && <div className="card p-4 mb-4 text-danger text-xs font-semibold">Supabase public credentials are missing from this build. Authentication cannot work until VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set.</div>}
          <Card className="p-6 sm:p-7">{children}</Card>
        </motion.div>
      </div>
    </div>
  );
}

function GoogleButton() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => { if (!signInWithGoogle('EVENTORA')) toast.push('Google sign-in is not configured in this deployment. Use email and password.', 'error'); }}
      className="btn btn-secondary w-full mt-3">
      <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.9 24.6c0-1.6-.2-3.2-.5-4.6H24v9.1h12.9c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7.2-10.1 7.2-17.6z"/><path fill="#FBBC05" d="M10.4 28.7a14.5 14.5 0 0 1 0-9.4l-7.8-6.1a24 24 0 0 0 0 21.6l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.2-8.3 2.2-6.3 0-11.7-3.7-13.6-9.2l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
      Continue with Google
    </button>
  );
}

const DEMO = [
  { role: 'Organizer', email: 'organizer@eventora.app', pw: 'Eventora@2026', icon: Building2 },
  { role: 'Student', email: 'student@eventora.app', pw: 'Eventora@2026', icon: GraduationCap },
  { role: 'Scanner staff', email: 'scanner@eventora.app', pw: 'Eventora@2026', icon: ShieldCheck },
  { role: 'Administrator', email: 'admin@eventora.app', pw: 'Eventora@2026', icon: LockKeyhole },
];

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demoOpen, setDemoOpen] = useState(false);
  const toast = useToast();
  const { refresh } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!isValidEmail(email)) { setError('Enter a valid email address.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    setBusy(true);
    try {
      // Clear any previous session so switching from a student account to an
      // organizer account never inherits the old role or a stale profile.
      const { data: existing } = await supabase.auth.getSession();
      if (existing.session) await supabase.auth.signOut();
      const { data, error: authErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authErr) throw authErr;
      if (!data.session) { setError('Sign-in did not create a session. Verify your email first.'); return; }
      await refresh();
      const me = await get<MeResponse>('/api/me');
      toast.push(`Welcome back, ${me.profile.full_name}.`, 'success');
      navigate(homeForRole(me.profile.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Sign-in failed.');
    } finally { setBusy(false); }
  };

  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to your EVENTORA workspace">
      <form onSubmit={submit} noValidate>
        <Field label="Email address" error={error && !isValidEmail(email) ? error : undefined}>
          <div className="relative"><Mail size={16} className="absolute left-3.5 top-3 text-muted" /><Input type="email" autoComplete="email" placeholder="you@college.edu" className="pl-10" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        </Field>
        <div className="mt-4">
          <Field label="Password" error={error && isValidEmail(email) ? error : undefined}>
            <div className="relative"><LockKeyhole size={16} className="absolute left-3.5 top-3 text-muted" /><Input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" className="pl-10 pr-10" value={password} onChange={(e) => setPassword(e.target.value)} required /><button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-2.5 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
          </Field>
        </div>
        <div className="flex justify-end mt-2"><Link to="/forgot-password" className="text-xs font-bold brand-text">Forgot password?</Link></div>
        <Button type="submit" className="w-full mt-5" loading={busy} disabled={!authConfigured}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <div className="flex items-center gap-3 my-5"><div className="h-px flex-1 bg-line" /><span className="text-muted text-[11px] font-bold">OR</span><div className="h-px flex-1 bg-line" /></div>
      <GoogleButton />
      {!googleAuthConfigured() && <p className="text-muted text-[10.5px] mt-2 text-center">Google OAuth credentials are not configured for this deployment.</p>}
      <p className="text-center text-sm text-muted mt-6">New here? <Link to="/signup" className="font-bold brand-text">Create an account</Link></p>
      <div className="mt-6 border-t border-line pt-4">
        <button onClick={() => setDemoOpen((o) => !o)} className="text-[11.5px] font-bold text-muted hover:brand-text w-full text-center">Demo accounts provisioned in the database</button>
        {demoOpen && <div className="mt-3 space-y-1.5">
          {DEMO.map((d) => (
            <button key={d.email} onClick={() => { setEmail(d.email); setPassword(d.pw); setError(''); }} className="w-full flex items-center gap-2.5 p-2.5 rounded-lg bg-surface-2 hover:bg-[color-mix(in_srgb,var(--brand)_8%,transparent)] text-left">
              <d.icon size={15} className="brand-text shrink-0" /><span className="text-[11px] font-bold flex-1">{d.role}</span><span className="mono text-[10px] text-muted">{d.email}</span>
            </button>
          ))}
          <p className="text-[10px] text-muted leading-relaxed pt-1">Click to fill credentials. Organizer/staff/admin roles come from trusted database records, not this form.</p>
        </div>}
      </div>
    </AuthFrame>
  );
}

export function Signup() {
  const [form, setForm] = useState({ full_name: '', email: '', password: '', organization: '', role: 'student' as 'student' | 'organizer' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState('');
  const [done, setDone] = useState(false);
  const toast = useToast();
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (form.full_name.trim().length < 2) next.full_name = 'Enter your full name';
    if (!isValidEmail(form.email)) next.email = 'Enter a valid email address';
    if (form.password.length < 8) next.password = 'Use at least 8 characters';
    if (form.role === 'organizer' && form.organization.trim().length < 2) next.organization = 'Enter your college or organization';
    setErrors(next); setGeneralError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const { data: existing } = await supabase.auth.getSession();
      if (existing.session) await supabase.auth.signOut();
      const { data, error: authErr } = await supabase.auth.signUp({
        email: form.email.trim(), password: form.password,
        options: {
          emailRedirectTo: `${window.location.origin}/?verify=1`,
          data: { full_name: form.full_name.trim(), requested_role: form.role, organization: form.organization.trim() || null },
        },
      });
      if (authErr) throw authErr;
      if (data.session) {
        await post('/api/me', { full_name: form.full_name.trim(), organization: form.organization.trim() || null, requested_role: form.role });
        await refresh();
        const me = await get<MeResponse>('/api/me');
        toast.push(form.role === 'organizer' ? 'Account created. Organizer approval is pending.' : 'Account created successfully.', 'success');
        navigate(homeForRole(me.profile.role), { replace: true });
      } else {
        setDone(true);
      }
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Could not create the account.');
    } finally { setBusy(false); }
  };

  if (done) return <VerifyEmail email={form.email} organizer={form.role === 'organizer'} />;

  return (
    <AuthFrame title="Create your account" subtitle="Choose how you will use EVENTORA">
      <form onSubmit={submit} noValidate>
        <div className="grid grid-cols-2 gap-3 mb-5">
          {[{ id: 'student', icon: GraduationCap, t: 'Student', d: 'Discover & register' }, { id: 'organizer', icon: Building2, t: 'Organizer', d: 'Run events' }].map((r) => (
            <button type="button" key={r.id} onClick={() => set('role', r.id)} className={cn('p-3.5 rounded-xl border-2 text-left transition', form.role === r.id ? 'border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_7%,transparent)]' : 'border-line hover:border-[var(--muted)]')}>
              <r.icon size={19} className={form.role === r.id ? 'brand-text' : 'text-muted'} /><p className="font-extrabold text-[13px] mt-2">{r.t}</p><p className="text-muted text-[10.5px] mt-0.5">{r.d}</p>
            </button>
          ))}
        </div>
        {form.role === 'organizer' && <div className="mb-3 p-3 rounded-lg bg-surface-2 flex gap-2.5"><Info size={15} className="text-muted shrink-0 mt-0.5" /><p className="text-[11.5px] text-muted leading-relaxed">Organizer access requires administrator approval. You can use the student portal while your request is reviewed.</p></div>}
        <Field label="Full name" error={errors.full_name}><Input placeholder="Alex Morgan" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <div className="mt-3"><Field label="Email address" error={errors.email}><Input type="email" autoComplete="email" placeholder="you@college.edu" value={form.email} onChange={(e) => set('email', e.target.value)} /></Field></div>
        {form.role === 'organizer' && <div className="mt-3"><Field label="College / organization" error={errors.organization}><Input placeholder="Northbridge University" value={form.organization} onChange={(e) => set('organization', e.target.value)} /></Field></div>}
        <div className="mt-3"><Field label="Password" error={errors.password} hint="Minimum 8 characters"><Input type="password" autoComplete="new-password" placeholder="••••••••" value={form.password} onChange={(e) => set('password', e.target.value)} /></Field></div>
        {generalError && <p className="field-error mt-3" role="alert">{generalError}</p>}
        <Button type="submit" className="w-full mt-5" loading={busy} disabled={!authConfigured}>{busy ? 'Creating account…' : 'Create account'}</Button>
      </form>
      <div className="flex items-center gap-3 my-5"><div className="h-px flex-1 bg-line" /><span className="text-muted text-[11px] font-bold">OR</span><div className="h-px flex-1 bg-line" /></div>
      <GoogleButton />
      <p className="text-center text-sm text-muted mt-6">Already registered? <Link to="/login" className="font-bold brand-text">Sign in</Link></p>
    </AuthFrame>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!isValidEmail(email)) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const { error: authErr } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/?reset=1` });
      if (authErr) throw authErr;
      setSent(true);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not send reset link.'); }
    finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Reset your password" subtitle="We will email you a secure recovery link">
      {sent ? <div className="text-center py-4"><Mail size={32} className="mx-auto brand-text mb-3" /><p className="font-bold text-sm">Check your inbox</p><p className="text-muted text-sm mt-2 leading-relaxed">If an account exists for <strong>{email}</strong>, a password reset link has been sent. Supabase Auth redirect URLs must allow this domain.</p><Link to="/login" className="btn btn-secondary mt-6">Back to sign in</Link></div>
        : <form onSubmit={submit} noValidate><Field label="Email address" error={error}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" /></Field><Button type="submit" className="w-full mt-5" loading={busy}>Send reset link</Button><Link to="/login" className="block text-center text-xs font-bold text-muted mt-5">Back to sign in</Link></form>}
    </AuthFrame>
  );
}

export function ResetPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error('Your recovery link has expired or was not opened in this browser. Request a new link.');
      const { error: authErr } = await supabase.auth.updateUser({ password });
      if (authErr) throw authErr;
      setDone(true);
      setTimeout(() => navigate('/login', { replace: true }), 2200);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update password.'); }
    finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Choose a new password" subtitle="Your recovery session is verified by Supabase Auth">
      {done ? <div className="text-center py-5"><ShieldCheck size={32} className="mx-auto text-[var(--ok)] mb-3" /><p className="font-bold text-sm">Password updated</p><p className="text-muted text-sm mt-2">Redirecting you to sign in…</p></div>
        : <form onSubmit={submit} noValidate><Field label="New password"><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></Field><div className="mt-3"><Field label="Confirm password" error={error}><Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" /></Field></div><Button type="submit" className="w-full mt-5" loading={busy}><KeyRound size={15} /> Update password</Button></form>}
    </AuthFrame>
  );
}

export function VerifyEmail({ email = '', organizer = false }: { email?: string; organizer?: boolean }) {
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resend = async () => {
    if (!isValidEmail(email)) { setError('No email address available to resend to. Return to sign up.'); return; }
    setBusy(true); setError('');
    try { const { error: e } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/?verify=1` } }); if (e) throw e; setResent(true); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not resend.'); }
    finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Verify your email" subtitle="One last step before your workspace is ready">
      <div className="text-center py-3">
        <div className="w-14 h-14 rounded-2xl bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] flex items-center justify-center mx-auto brand-text"><Mail size={26} /></div>
        <p className="font-bold text-sm mt-5">Check your inbox{email ? ` at ${email}` : ''}</p>
        <p className="text-muted text-sm mt-2 leading-relaxed">Supabase Auth sends the confirmation link. After verifying, sign in and your profile is provisioned automatically{organizer ? ' with your organizer approval request' : ''}.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2"><Badge tone="info">Email verification required</Badge><Badge tone="neutral">Role from trusted DB record</Badge></div>
        {resent && <p className="text-[12px] font-bold text-[var(--ok)] mt-4">Verification email resent.</p>}
        {error && <p className="field-error mt-4">{error}</p>}
        <div className="flex flex-wrap gap-2 justify-center mt-6"><Button variant="secondary" onClick={resend} loading={busy}>Resend email</Button><Link to="/login" className="btn btn-primary">Go to sign in</Link></div>
      </div>
    </AuthFrame>
  );
}
