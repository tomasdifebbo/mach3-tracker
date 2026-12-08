import React, { useState, useEffect, useCallback } from 'react';
import {
  Monitor,
  FolderOpen,
  Cpu,
  RefreshCw,
  Play,
  Pause,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Terminal,
  Sparkles,
  FileSearch,
  Layers,
  Power,
  Download,
  Wand2,
  Usb
} from 'lucide-react';
import { API_URL } from '../services/api';

export function DesktopAutomationPanel({ onOpenWizard }) {
  const desktop = typeof window !== 'undefined' ? window.mach3Desktop : null;
  const isDesktop = Boolean(desktop?.isDesktop);

  const [statusData, setStatusData] = useState(null);
  const [config, setConfig] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [runningNow, setRunningNow] = useState(null);
  const [pathTests, setPathTests] = useState({});
  const [macroFeedback, setMacroFeedback] = useState({});

  const loadDesktopState = useCallback(async () => {
    if (!desktop) return;
    try {
      const st = await desktop.getStatus();
      setStatusData(st);
      if (st?.config) setConfig(st.config);
    } catch {
      // ignore
    }
  }, [desktop]);

  useEffect(() => {
    if (!isDesktop) return;
    loadDesktopState();
    const unsub = desktop.onStatusUpdate((payload) => {
      setStatusData(payload);
    });
    return () => unsub?.();
  }, [isDesktop, desktop, loadDesktopState]);

  if (!isDesktop) {
    return (
      <section className="glass p-8 md:p-10 rounded-[40px] border border-accent-cyan/25 bg-gradient-to-br from-accent-cyan/10 via-transparent to-transparent space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3.5 bg-accent-cyan/20 text-accent-cyan rounded-2xl">
              <Monitor size={26} />
            </div>
            <div>
              <h3 className="text-xl font-black text-white">Central de Automação Local (App Windows)</h3>
              <p className="text-xs text-text-muted mt-0.5">
                Você está acessando pelo navegador. Instale o aplicativo Windows (<code className="text-accent-cyan">.exe</code>) no PC da oficina para configurar o Assistente de Pastas, Patch M101/M102 e o Monitor das máquinas Mach3 diretamente aqui.
              </p>
            </div>
          </div>
          <a
            href={`${API_URL}/api/desktop/download`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-3 rounded-2xl bg-accent-cyan text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-accent-cyan/20 shrink-0"
          >
            <Download size={16} /> Baixar App Windows (.exe)
          </a>
        </div>
      </section>
    );
  }

  if (!config) {
    return (
      <section className="glass p-8 rounded-[40px] border border-white/10 text-xs text-text-muted">
        Carregando Central de Automação Local...
      </section>
    );
  }

  const updateFolderCfg = (patch) =>
    setConfig((prev) => ({ ...prev, folderAssistant: { ...prev.folderAssistant, ...patch } }));

  const updateMach3Cfg = (patch) =>
    setConfig((prev) => ({ ...prev, mach3Monitor: { ...prev.mach3Monitor, ...patch } }));

  const updatePipeCfg = (patch) =>
    setConfig((prev) => ({ ...prev, pipelineSync: { ...prev.pipelineSync, ...patch } }));

  const handleBrowseFolder = async (field, title) => {
    const picked = await desktop.selectFolder(title, config.folderAssistant?.[field]);
    if (picked) updateFolderCfg({ [field]: picked });
  };

  const handleBrowseRouterLog = async (idx) => {
    const picked = await desktop.selectFile('Selecionar log_oficial.csv', config.mach3Monitor?.routers?.[idx]?.logFile);
    if (picked) {
      const next = [...(config.mach3Monitor?.routers || [])];
      next[idx] = { ...next[idx], logFile: picked };
      updateMach3Cfg({ routers: next });
      handleTestPath(`router-${idx}`, picked);
    }
  };

  const handleTestPath = async (key, targetPath) => {
    const res = await desktop.testPath(targetPath);
    setPathTests((prev) => ({ ...prev, [key]: res }));
  };

  const handleInstallMacros = async (idx) => {
    const r = config.mach3Monitor?.routers?.[idx];
    const res = await desktop.installMach3Macros(null, r?.name || `Router ${idx + 1}`);
    if (res?.canceled) return;
    if (res?.ok) {
      if (res.suggestedLogFile) {
        const next = [...(config.mach3Monitor?.routers || [])];
        next[idx] = { ...next[idx], logFile: res.suggestedLogFile };
        updateMach3Cfg({ routers: next });
        handleTestPath(`router-${idx}`, res.suggestedLogFile);
      }
      setMacroFeedback((prev) => ({
        ...prev,
        [idx]: { ok: true, text: `Macros M101/M102 instaladas em: ${(res.profiles || []).join(', ')}` },
      }));
    } else {
      setMacroFeedback((prev) => ({
        ...prev,
        [idx]: { ok: false, text: res?.error || 'Erro ao instalar macros.' },
      }));
    }
  };

  const handleExportMacros = async (idx) => {
    const r = config.mach3Monitor?.routers?.[idx];
    const res = await desktop.exportMach3Macros(r?.name || `Router ${idx + 1}`);
    if (res?.canceled) return;
    if (res?.ok) {
      setMacroFeedback((prev) => ({
        ...prev,
        [idx]: { ok: true, text: `Kit Pen Drive salvo em: ${res.outDir} (rode INSTALAR_MACROS_NA_ROUTER.bat na router)` },
      }));
    } else {
      setMacroFeedback((prev) => ({
        ...prev,
        [idx]: { ok: false, text: res?.error || 'Erro ao exportar kit.' },
      }));
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await desktop.saveConfig(config);
      setConfig(saved);
      setFeedback({ type: 'success', text: 'Configurações de automação aplicadas e serviços atualizados!' });
      await loadDesktopState();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Erro ao salvar configurações locais.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleService = async (serviceName, enabled) => {
    const nextStatus = await desktop.toggleService(serviceName, enabled);
    setStatusData(nextStatus);
    if (nextStatus?.config) setConfig(nextStatus.config);
  };

  const handleRunNow = async (serviceName) => {
    setRunningNow(serviceName);
    try {
      await desktop.runNow(serviceName);
      await loadDesktopState();
    } finally {
      setRunningNow(null);
    }
  };

  const svcFolder = statusData?.services?.folderAssistant;
  const svcMach3 = statusData?.services?.mach3Monitor;
  const svcPipe = statusData?.services?.pipelineSync;
  const logs = statusData?.logs || [];

  return (
    <section className="glass p-8 md:p-10 rounded-[40px] border border-accent-cyan/30 bg-gradient-to-br from-accent-cyan/[0.07] via-transparent to-transparent space-y-8">
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-accent-cyan/20 text-accent-cyan rounded-2xl">
            <Monitor size={26} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-xl font-black text-white">Central de Automação Local (App Windows)</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                v{desktop.appVersion} · Ativo neste PC
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              Gerencie o Assistente de Pastas, o Monitor das máquinas Mach3 e o Sync de Pipeline diretamente no aplicativo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenWizard && (
            <button
              onClick={onOpenWizard}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles size={14} className="text-accent-cyan" /> Reabrir Assistente Inicial
            </button>
          )}
          <button
            onClick={() => handleRunNow('all')}
            disabled={runningNow !== null}
            className="px-4 py-2.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-xs font-bold text-accent-cyan flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={runningNow ? 'animate-spin' : ''} /> Sincronizar Tudo Agora
          </button>
        </div>
      </div>

      {/* Cards de Status dos 3 Motores */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            key: 'folderAssistant',
            title: 'Assistente de Pastas',
            icon: FolderOpen,
            state: svcFolder,
            detail: svcFolder?.lastError
              ? svcFolder.lastError
              : `${svcFolder?.stats?.jobsDetected || 0} job(s) · ${svcFolder?.stats?.filesCopiedSession || 0} copiado(s)`,
          },
          {
            key: 'mach3Monitor',
            title: 'Monitor Mach3 (Máquinas)',
            icon: Cpu,
            state: svcMach3,
            detail: `${svcMach3?.routersCount || 0} máquina(s) · ${svcMach3?.eventsSentSession || 0} evento(s) · Fila: ${svcMach3?.queuedEvents || 0}`,
          },
          {
            key: 'pipelineSync',
            title: 'Sync de Pipeline CNC',
            icon: Layers,
            state: svcPipe,
            detail: svcPipe?.lastError
              ? svcPipe.lastError
              : `${svcPipe?.summary?.gcode || 0} G-codes · ${svcPipe?.summary?.cad || 0} CAD · ${svcPipe?.summary?.jobsCount || 0} pastas`,
          },
        ].map((card) => {
          const Icon = card.icon;
          const isOn = Boolean(card.state?.running);
          return (
            <div key={card.key} className="p-5 rounded-3xl bg-white/5 border border-white/10 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl ${isOn ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/10 text-text-muted'}`}>
                    <Icon size={18} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">{card.title}</div>
                    <div className={`text-[10px] font-black uppercase tracking-wider ${isOn ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {isOn ? 'Rodando' : 'Pausado'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => handleToggleService(card.key, !card.state?.enabled)}
                  className={`p-2 rounded-xl border transition-all cursor-pointer ${
                    isOn
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                  title={isOn ? 'Pausar serviço' : 'Iniciar serviço'}
                >
                  {isOn ? <Pause size={14} /> : <Play size={14} />}
                </button>
              </div>
              <div className="text-[11px] text-text-muted leading-snug">{card.detail}</div>
              <button
                onClick={() => handleRunNow(card.key)}
                disabled={runningNow !== null}
                className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-50"
              >
                {runningNow === card.key ? 'Executando...' : 'Executar varredura agora'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Formulário: Assistente de Pastas */}
      <div className="p-6 rounded-3xl bg-black/25 border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
            <FolderOpen size={16} className="text-accent-cyan" /> 1. Configuração do Assistente de Pastas
          </h4>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Pasta de Origem (Jobs / Nuvem)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={config.folderAssistant?.sourceDir || ''}
                onChange={(e) => updateFolderCfg({ sourceDir: e.target.value })}
                placeholder="C:\Users\...\Jobs Ativos"
                className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-accent-cyan"
              />
              <button
                onClick={() => handleBrowseFolder('sourceDir', 'Selecionar Pasta de Origem')}
                className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white cursor-pointer"
              >
                Procurar
              </button>
              {config.folderAssistant?.sourceDir && (
                <button
                  onClick={() => desktop.openPath(config.folderAssistant.sourceDir)}
                  className="p-2.5 bg-white/5 hover:bg-white/15 rounded-xl text-accent-cyan cursor-pointer"
                  title="Abrir no Explorer"
                >
                  <ExternalLink size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Pasta de Destino CNC (Router)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={config.folderAssistant?.destDir || ''}
                onChange={(e) => updateFolderCfg({ destDir: e.target.value })}
                placeholder="E:\arquivos 2026\ROUTER"
                className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-accent-cyan"
              />
              <button
                onClick={() => handleBrowseFolder('destDir', 'Selecionar Pasta de Destino CNC')}
                className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white cursor-pointer"
              >
                Procurar
              </button>
              {config.folderAssistant?.destDir && (
                <button
                  onClick={() => desktop.openPath(config.folderAssistant.destDir)}
                  className="p-2.5 bg-white/5 hover:bg-white/15 rounded-xl text-accent-cyan cursor-pointer"
                  title="Abrir no Explorer"
                >
                  <ExternalLink size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Subpasta de Produção (opcional)</label>
            <input
              type="text"
              value={
                config.folderAssistant?.oficinaFolderPattern === '^\\s*3\\s*-\\s*OFICINA\\s*$'
                  ? '3 - OFICINA'
                  : (config.folderAssistant?.oficinaFolderPattern || '')
              }
              onChange={(e) => updateFolderCfg({ oficinaFolderPattern: e.target.value })}
              placeholder="Ex: 3 - OFICINA (ou vazio)"
              className="w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-accent-cyan"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">RPM Spindle (Patch)</label>
            <input
              type="text"
              value={config.folderAssistant?.targetSpindleSpeed || '18000'}
              onChange={(e) => updateFolderCfg({ targetSpindleSpeed: e.target.value })}
              className="w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-accent-cyan"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Intervalo Varredura (seg)</label>
            <input
              type="number"
              min={10}
              value={config.folderAssistant?.scanIntervalSeconds || 25}
              onChange={(e) => updateFolderCfg({ scanIntervalSeconds: Number(e.target.value) || 25 })}
              className="w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-accent-cyan"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-200">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.folderAssistant?.autoCopyNew)}
              onChange={(e) => updateFolderCfg({ autoCopyNew: e.target.checked })}
              className="accent-cyan-400"
            />
            Copiar arquivos novos automaticamente
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.folderAssistant?.patchGcodeMacros)}
              onChange={(e) => updateFolderCfg({ patchGcodeMacros: e.target.checked })}
              className="accent-cyan-400"
            />
            Aplicar patch M101/M102 + Spindle
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.folderAssistant?.notifyPopup)}
              onChange={(e) => updateFolderCfg({ notifyPopup: e.target.checked })}
              className="accent-cyan-400"
            />
            Notificações nativas do Windows
          </label>
        </div>
      </div>

      {/* Formulário: Automação das Máquinas Mach3 */}
      <div className="p-6 rounded-3xl bg-black/25 border border-white/10 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h4 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
            <Cpu size={16} className="text-accent-cyan" /> 2. Máquinas CNC Monitoradas (Mach3 CSV)
          </h4>
          <button
            onClick={() =>
              updateMach3Cfg({
                routers: [...(config.mach3Monitor?.routers || []), { name: `Router ${(config.mach3Monitor?.routers?.length || 0) + 1}`, logFile: '' }],
              })
            }
            className="px-3 py-1.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-accent-cyan text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus size={14} /> Nova Máquina
          </button>
        </div>

        {(config.mach3Monitor?.routers || []).length === 0 ? (
          <div className="text-xs text-text-muted p-4 rounded-2xl bg-white/5 border border-dashed border-white/10">
            Nenhuma máquina configurada ainda. Clique em <strong>Nova Máquina</strong> para vincular o <code className="text-accent-cyan">log_oficial.csv</code> do Mach3.
          </div>
        ) : (
          <div className="space-y-3">
            {(config.mach3Monitor?.routers || []).map((r, idx) => {
              const health = svcMach3?.routerHealth?.[r.name];
              const testRes = pathTests[`router-${idx}`];
              return (
                <div key={idx} className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) => {
                        const next = [...config.mach3Monitor.routers];
                        next[idx] = { ...next[idx], name: e.target.value };
                        updateMach3Cfg({ routers: next });
                      }}
                      placeholder="Nome da máquina"
                      className="w-52 bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-accent-cyan"
                    />
                    <input
                      type="text"
                      value={r.logFile}
                      onChange={(e) => {
                        const next = [...config.mach3Monitor.routers];
                        next[idx] = { ...next[idx], logFile: e.target.value };
                        updateMach3Cfg({ routers: next });
                      }}
                      placeholder="\\PC-ROUTER\Mach3\log_oficial.csv"
                      className="flex-1 min-w-[220px] bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-accent-cyan"
                    />
                    <button
                      onClick={() => handleBrowseRouterLog(idx)}
                      className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                    >
                      <FileSearch size={13} /> Procurar
                    </button>
                    <button
                      onClick={() => handleTestPath(`router-${idx}`, r.logFile)}
                      className="px-3 py-2 bg-accent-cyan/15 hover:bg-accent-cyan/25 text-accent-cyan rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Testar
                    </button>
                    <button
                      onClick={() => handleInstallMacros(idx)}
                      className="px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      title="Selecionar pasta Mach3 da router e instalar M101.m1s / M102.m1s"
                    >
                      <Wand2 size={13} /> Instalar Macros
                    </button>
                    <button
                      onClick={() => handleExportMacros(idx)}
                      className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      title="Exportar M101.m1s, M102.m1s e instalador .bat para levar no Pen Drive até a Router"
                    >
                      <Usb size={13} /> Pen Drive
                    </button>
                    <button
                      onClick={() => {
                        const next = config.mach3Monitor.routers.filter((_, i) => i !== idx);
                        updateMach3Cfg({ routers: next });
                      }}
                      className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                      title="Remover"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-4 flex-wrap text-[11px]">
                    {health && (
                      <span className={health.online ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        Status ao vivo: {health.online ? 'Conectada' : `Offline (${health.error})`}
                      </span>
                    )}
                    {testRes && (
                      <span className={testRes.exists ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        Teste: {testRes.exists ? 'OK (leitura confirmada)' : testRes.error}
                      </span>
                    )}
                    {macroFeedback[idx] && (
                      <span className={macroFeedback[idx].ok ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        {macroFeedback[idx].text}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preferências Windows + Servidor SaaS */}
      <div className="p-6 rounded-3xl bg-black/25 border border-white/10 space-y-4">
        <h4 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
          <Power size={16} className="text-accent-cyan" /> 3. Sistema Windows & Conexão SaaS
        </h4>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
          <div className="space-y-2.5 text-xs text-slate-200">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.autoLaunch)}
                onChange={(e) => setConfig((prev) => ({ ...prev, autoLaunch: e.target.checked }))}
                className="accent-cyan-400"
              />
              Iniciar automaticamente com o Windows
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.minimizeToTray)}
                onChange={(e) => setConfig((prev) => ({ ...prev, minimizeToTray: e.target.checked }))}
                className="accent-cyan-400"
              />
              Continuar rodando na bandeja ao fechar a janela
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.pipelineSync?.enabled)}
                onChange={(e) => updatePipeCfg({ enabled: e.target.checked })}
                className="accent-cyan-400"
              />
              Sincronizar pasta CNC com o Pipeline SaaS
            </label>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">URL do Servidor SaaS</label>
            <input
              type="url"
              value={config.apiBaseUrl || ''}
              onChange={(e) => setConfig((prev) => ({ ...prev, apiBaseUrl: e.target.value }))}
              className="w-full bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono outline-none focus:border-accent-cyan"
            />
          </div>
        </div>
      </div>

      {/* Botão Salvar + Feedback */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="px-8 py-4 bg-accent-cyan text-black rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 hover:scale-[1.01] active:scale-95 transition-all cursor-pointer disabled:opacity-50 shadow-lg shadow-accent-cyan/20"
        >
          <Save size={16} /> {saving ? 'Aplicando...' : 'Salvar e Aplicar Automação'}
        </button>

        {feedback && (
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-red-500/10 border-red-500/30 text-red-400'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            {feedback.text}
          </div>
        )}
      </div>

      {/* Logs recentes da automação */}
      {logs.length > 0 && (
        <div className="p-5 rounded-3xl bg-black/40 border border-white/10 space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-text-muted flex items-center gap-1.5">
            <Terminal size={13} className="text-accent-cyan" /> Atividade Recente da Automação
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-[11px] pr-1">
            {logs.slice(0, 20).map((log) => (
              <div key={log.id} className="flex items-start gap-2 text-slate-300">
                <span className="text-slate-500 shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString('pt-BR')}
                </span>
                <span className="text-accent-cyan shrink-0">[{log.service}]</span>
                <span className={log.level === 'error' ? 'text-red-400' : log.level === 'success' ? 'text-emerald-400' : ''}>
                  {log.message}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
