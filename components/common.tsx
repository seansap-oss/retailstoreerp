'use client';

import { ArrowUpRight, Ban, CircleAlert, LogOut, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cloud, useAccess } from '@/lib/client';

export function Pwa() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
export function Message({text}: {text: string}) {
  return text ? <p className="status-message" role="status"><CircleAlert size={17}/>{text}</p> : null;
}
export function Modal({title, children, onClose}: {title: string; children: React.ReactNode; onClose: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => { el?.close(); };
  }, []);
  return <dialog ref={ref} className="modal" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <article><header><h2>{title}</h2><button aria-label="Close" className="icon" onClick={onClose}><X/></button></header>{children}</article>
  </dialog>;
}
export function AuthForm({create = false, onSignedIn}: {create?: boolean; onSignedIn?: () => void}) {
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    if (!cloud) return setNotice('Account sign-in is available after connecting Supabase.');
    const fields = new FormData(event.currentTarget);
    setSending(true);
    try {
      const credentials = { email: String(fields.get('email')), password: String(fields.get('password')) };
      const { error, data } = create ? await cloud.auth.signUp({...credentials,options:{emailRedirectTo:new URL('/',window.location.origin).href}}) : await cloud.auth.signInWithPassword(credentials);
      setNotice(error?.message ?? (data.session ? 'Signed in.' : 'Check your email to confirm your account.'));
      if (!error && data.session) onSignedIn?.();
    } catch { setNotice('Could not connect. Try again when online.'); }
    finally { setSending(false); }
  }}>
    <label>Email<input type="email" name="email" autoComplete="email" required/></label>
    <label>Password<input type="password" name="password" autoComplete={create ? 'new-password' : 'current-password'} minLength={8} required/></label>
    <button className="button lime" disabled={sending}>{create ? 'Create account' : 'Sign in'}</button>
    <Message text={notice}/>
  </form>;
}
export function StudioPreviewForm() {
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setSending(true);
    setNotice('');
    try {
      const result = await fetch('/api/studio-preview', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({password}) });
      if (result.ok) location.assign('/admin');
      else setNotice((await result.json()).error);
    } catch {
      setNotice('Could not open Studio. Please try again.');
    } finally {
      setSending(false);
    }
  }}>
    <label>Studio password<input autoFocus type="password" name="password" autoComplete="current-password" required maxLength={128}/></label>
    <button className="button lime" disabled={sending}>{sending ? 'Opening Studio…' : 'Open Studio'}</button>
    <Message text={notice}/>
  </form>;
}
export function Workspace({area, tabs, current, setTab, children, adminOnly = false, preview = false, retail = false}: {
  area: string; tabs: readonly string[]; current: string; setTab: (tab: string) => void;
  children: React.ReactNode; adminOnly?: boolean; preview?: boolean; retail?:boolean;
}) {
  const { ready, role, session } = useAccess(preview);
  const [register, setRegister] = useState(false);
  const allowed = role === 'admin' || (!adminOnly && (role === 'manager' || role === 'staff'));
  return <div className={`workspace ${adminOnly ? 'studio' : ''} ${retail ? 'retail-workspace' : ''}`}>
    <Pwa/>
    <header className="workspace-header">
      <a href={preview ? '/preview' : '/'} className="wordmark">ManiKunj</a><span className="workspace-name">{area}</span>
      {allowed && <nav aria-label={area}>{tabs.map(tab => <button key={tab} onClick={() => setTab(tab)} aria-current={current === tab ? 'page' : undefined}>{tab}</button>)}</nav>}
      <a href={adminOnly ? (preview ? '/erp/preview' : '/erp') : (preview ? '/admin' : '/admin/live')} className="workspace-link">{adminOnly ? 'Retail ERP' : 'Studio'}<ArrowUpRight size={15}/></a>
      {session && <button className="icon" aria-label="Sign out" onClick={() => void cloud?.auth.signOut()}><LogOut size={17}/></button>}
    </header>
    <main className="workspace-main">
      {(preview || !cloud) && <p className="demo-label">Device preview · data stays on this browser</p>}
      {!ready ? <p>Checking access…</p> : !allowed ? <section className="form-card access-card">
        <h1>{session ? 'Access required' : `Sign in to ${area}`}</h1>
        {session ? <p><Ban size={16}/> Ask your administrator for access to this workspace.</p> : <div className="stack">
          <AuthForm create={register}/>
          <button className="text-button" onClick={() => setRegister(!register)}>{register ? 'Use an existing account' : 'Create your account'}</button>
        </div>}
      </section> : children}
    </main>
  </div>;
}
