import React, { useState } from 'react';
import { api } from '../services/api';
import { Mail, Lock, LogIn, UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';

export function Login({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // login, register, recover, reset
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [logoSrc, setLogoSrc] = useState(() => localStorage.getItem('mach3_company_logo') || '');
  const isDesktop = typeof window !== 'undefined' && Boolean(window.mach3Desktop?.isDesktop);
  const [showServerBox, setShowServerBox] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() =>
    (typeof window !== 'undefined' && window.mach3Desktop?.apiBaseUrl) || 'http://localhost:3000'
  );

  const handleApplyServerUrl = async () => {
    if (!window.mach3Desktop?.saveConfig) return;
    const cleanUrl = serverUrlInput.trim().replace(/\/$/, '') || 'http://localhost:3000';
    await window.mach3Desktop.saveConfig({ apiBaseUrl: cleanUrl });
    window.location.reload();
  };

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('reset');
    if (token) {
      setMode('reset');
      setResetToken(token);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      let data;
      if (mode === 'login') data = await api.login(email, password);
      else if (mode === 'register') data = await api.register(email, password);
      else if (mode === 'recover') data = await api.recoverPassword(email);
      else if (mode === 'reset') data = await api.resetPassword(resetToken, password);

      if (data.success) {
        if (mode === 'login') {
          localStorage.setItem('mach3_token', data.token);
          onLoginSuccess();
        } else if (mode === 'register') {
          setSuccess('Conta criada! Agora faça login.');
          setMode('login');
        } else if (mode === 'recover') {
          setSuccess('Se o e-mail existir, você receberá um link em instantes.');
          setMode('login');
        } else if (mode === 'reset') {
          setSuccess('Senha redefinida com sucesso! Faça login.');
          setMode('login');
          window.history.replaceState({}, document.title, '/');
        }
      } else {
        setError(data.error || 'Erro na autenticação');
      }
    } catch (err) {
      setError(err.message || 'Erro na autenticação. Verifique seu e-mail e senha.');
    }
    setLoading(false);
  };

  return (
    <div className="h-screen w-full flex items-center justify-center bg-bg-main relative overflow-hidden font-inter">
      {/* Background Animated Particles (CSS Only) */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none opacity-20">
        <div className="absolute w-[800px] h-[800px] bg-accent-cyan/10 rounded-full blur-[120px] -top-1/4 -left-1/4 animate-pulse"></div>
        <div className="absolute w-[600px] h-[600px] bg-accent-blue/10 rounded-full blur-[100px] -bottom-1/4 -right-1/4 animate-pulse duration-[5s]"></div>
      </div>

      <div className="relative z-10 w-full max-w-[440px] px-6">
        <div className="glass p-10 rounded-[48px] border-white/5 border shadow-[0_32px_64px_-16px_rgba(0,0,0,0.5)]">
           <div className="text-center mb-10 space-y-4">
              {logoSrc && (
                <div className="inline-flex items-center justify-center w-16 h-16 bg-white/5 border border-white/10 rounded-[20px] shadow-xl shadow-accent-cyan/10 p-2.5 overflow-hidden">
                  <img 
                    src={logoSrc} 
                    alt="Logo" 
                    onError={() => setLogoSrc('')}
                    className="w-full h-full object-contain" 
                  />
                </div>
              )}
              <div>
                <h1 className="text-3xl font-black text-white uppercase italic tracking-tighter">MACH3 TRACKER</h1>
                <p className="text-sm text-text-muted font-medium">Gestão Premium de Produção CNC</p>
              </div>
           </div>

           {/* Tabs */}
           {(mode === 'login' || mode === 'register' || mode === 'recover') && (
             <div className="flex bg-white/5 p-1 rounded-2xl mb-8 border border-white/5">
                <button 
                  type="button"
                  onClick={() => setMode('login')}
                  className={`flex-1 py-3 text-sm font-black uppercase tracking-widest rounded-xl transition-all ${mode === 'login' ? 'bg-white/10 text-accent-cyan shadow-lg' : 'text-text-muted hover:text-white'}`}
                >
                  Login
                </button>
                <button 
                  type="button"
                  onClick={() => setMode('register')}
                  className={`flex-1 py-3 text-sm font-black uppercase tracking-widest rounded-xl transition-all ${mode === 'register' ? 'bg-white/10 text-accent-cyan shadow-lg' : 'text-text-muted hover:text-white'}`}
                >
                  Registro
                </button>
             </div>
           )}

           {mode === 'reset' && (
              <div className="text-center mb-8">
                 <h2 className="text-xl font-bold text-white">Nova Senha</h2>
                 <p className="text-sm text-text-muted mt-2">Digite sua nova senha de acesso.</p>
              </div>
           )}

           <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="flex items-center gap-3 p-4 bg-accent-danger/10 border border-accent-danger/20 rounded-2xl text-accent-danger text-sm font-bold">
                  <AlertCircle size={18} /> {error}
                </div>
              )}
              {success && (
                <div className="flex items-center gap-3 p-4 bg-accent-success/10 border border-accent-success/20 rounded-2xl text-accent-success text-sm font-bold">
                  <CheckCircle2 size={18} /> {success}
                </div>
              )}

              {mode !== 'reset' && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-text-muted px-2">E-mail Corporativo</label>
                  <div className="relative group">
                    <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-accent-cyan transition-colors" />
                    <input 
                      type="email" 
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ex@empresa.com" 
                      className="w-full bg-white/5 border border-border px-11 py-4 rounded-2xl outline-none focus:border-accent-cyan/50 focus:bg-white/[0.08] transition-all text-white text-sm font-medium"
                      required
                    />
                  </div>
                </div>
              )}

              {(mode === 'login' || mode === 'register' || mode === 'reset') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-text-muted">Senha de Acesso</label>
                    {mode === 'login' && (
                      <button type="button" onClick={() => setMode('recover')} className="text-[10px] font-bold text-accent-cyan hover:underline">Esqueci minha senha</button>
                    )}
                  </div>
                  <div className="relative group">
                    <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-accent-cyan transition-colors" />
                    <input 
                      type="password" 
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••" 
                      className="w-full bg-white/5 border border-border px-11 py-4 rounded-2xl outline-none focus:border-accent-cyan/50 focus:bg-white/[0.08] transition-all text-white text-sm font-medium"
                      required
                      minLength={6}
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <p className="text-[10px] font-black text-accent-cyan bg-accent-cyan/10 px-4 py-2 rounded-xl text-center uppercase tracking-[0.1em]">
                  ✨ Ganhe 31 dias de Trial Business ao criar sua conta!
                </p>
              )}

              <button 
                type="submit" 
                disabled={loading}
                className="w-full py-4.5 bg-accent-cyan text-black font-black uppercase tracking-widest text-xs rounded-2xl hover:scale-[1.02] active:scale-[0.98] transition-all shadow-xl shadow-accent-cyan/30 flex items-center justify-center gap-3 cursor-pointer"
              >
                {loading ? 'Processando...' : 
                 mode === 'login' ? <><LogIn size={18} /> Entrar no Dashboard</> : 
                 mode === 'register' ? <><UserPlus size={18} /> Criar Minha Conta</> : 
                 mode === 'recover' ? <><Mail size={18} /> Enviar Link de Recuperação</> :
                 <><Lock size={18} /> Salvar Nova Senha</>}
              </button>

            </form>

           {isDesktop && (
             <div className="mt-6 pt-4 border-t border-white/10">
               <button
                 type="button"
                 onClick={() => setShowServerBox((v) => !v)}
                 className="w-full text-[11px] font-bold text-text-muted hover:text-accent-cyan transition-colors cursor-pointer"
               >
                 Servidor: <span className="font-mono text-slate-300">{window.mach3Desktop.apiBaseUrl}</span> (alterar)
               </button>
               {showServerBox && (
                 <div className="mt-3 flex gap-2">
                   <input
                     type="url"
                     value={serverUrlInput}
                     onChange={(e) => setServerUrlInput(e.target.value)}
                     placeholder="http://localhost:3000"
                     className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-accent-cyan"
                   />
                   <button
                     type="button"
                     onClick={handleApplyServerUrl}
                     className="px-3.5 py-2 bg-accent-cyan text-black rounded-xl text-xs font-black uppercase cursor-pointer"
                   >
                     Aplicar
                   </button>
                 </div>
               )}
             </div>
           )}

           <div className="mt-6 text-center text-[11px] text-text-muted font-medium opacity-50">
             © 2026 Mach3 Tracker Pro. Todos os direitos reservados.
           </div>
        </div>
      </div>
    </div>
  );
}
