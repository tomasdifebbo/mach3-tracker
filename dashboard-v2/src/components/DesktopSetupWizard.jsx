import React, { useState, useEffect } from 'react';
import {
  FolderOpen,
  Cpu,
  Monitor,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  X,
  FileSearch,
  Wand2,
  Usb
} from 'lucide-react';

export function DesktopSetupWizard({ isOpen, onClose, onCompleted }) {
  const desktop = typeof window !== 'undefined' ? window.mach3Desktop : null;
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  // Passo 1: Assistente de Pastas
  const [sourceDir, setSourceDir] = useState('');
  const [destDir, setDestDir] = useState('');
  const [oficinaPattern, setOficinaPattern] = useState('3 - OFICINA');
  const [autoCopyNew, setAutoCopyNew] = useState(true);
  const [patchGcodeMacros, setPatchGcodeMacros] = useState(true);
  const [targetSpindleSpeed, setTargetSpindleSpeed] = useState('18000');

  // Passo 2: Máquinas CNC (Mach3)
  const [routers, setRouters] = useState([
    { name: 'Router Central', logFile: '' }
  ]);
  const [pathTests, setPathTests] = useState({});
  const [macroFeedback, setMacroFeedback] = useState({});

  // Passo 3: Preferências Windows
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [notifyPopup, setNotifyPopup] = useState(true);
  const [pipelineEnabled, setPipelineEnabled] = useState(true);

  useEffect(() => {
    if (!isOpen || !desktop) return;
    desktop.getConfig().then((cfg) => {
      if (!cfg) return;
      setSourceDir(cfg.folderAssistant?.sourceDir || '');
      setDestDir(cfg.folderAssistant?.destDir || '');
      const rawPat = cfg.folderAssistant?.oficinaFolderPattern;
      setOficinaPattern(rawPat === '^\\s*3\\s*-\\s*OFICINA\\s*$' ? '3 - OFICINA' : (rawPat ?? '3 - OFICINA'));
      setAutoCopyNew(cfg.folderAssistant?.autoCopyNew !== false);
      setPatchGcodeMacros(cfg.folderAssistant?.patchGcodeMacros !== false);
      setTargetSpindleSpeed(cfg.folderAssistant?.targetSpindleSpeed || '18000');
      setNotifyPopup(cfg.folderAssistant?.notifyPopup !== false);
      if (Array.isArray(cfg.mach3Monitor?.routers) && cfg.mach3Monitor.routers.length > 0) {
        setRouters(cfg.mach3Monitor.routers);
      }
      setAutoLaunch(cfg.autoLaunch !== false);
      setMinimizeToTray(cfg.minimizeToTray !== false);
      setPipelineEnabled(cfg.pipelineSync?.enabled !== false);
    }).catch(() => {});
  }, [isOpen, desktop]);

  if (!isOpen || !desktop) return null;

  const handleBrowseFolder = async (setter, title, current) => {
    const picked = await desktop.selectFolder(title, current);
    if (picked) setter(picked);
  };

  const handleBrowseRouterFile = async (index) => {
    const picked = await desktop.selectFile('Selecionar log_oficial.csv do Mach3', routers[index]?.logFile);
    if (picked) {
      setRouters((prev) => prev.map((r, i) => (i === index ? { ...r, logFile: picked } : r)));
      handleTestPath(`router-${index}`, picked);
    }
  };

  const handleTestPath = async (key, targetPath) => {
    const res = await desktop.testPath(targetPath);
    setPathTests((prev) => ({ ...prev, [key]: res }));
  };

  const handleInstallMacros = async (idx) => {
    const router = routers[idx];
    const res = await desktop.installMach3Macros(null, router?.name || `Router ${idx + 1}`);
    if (res?.canceled) return;
    if (res?.ok) {
      if (res.suggestedLogFile) {
        setRouters((prev) => prev.map((r, i) => (i === idx ? { ...r, logFile: res.suggestedLogFile } : r)));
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
    const router = routers[idx];
    const res = await desktop.exportMach3Macros(router?.name || `Router ${idx + 1}`);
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

  const addRouter = () => {
    setRouters((prev) => [...prev, { name: `Router ${prev.length + 1}`, logFile: '' }]);
  };

  const removeRouter = (index) => {
    setRouters((prev) => prev.filter((_, i) => i !== index));
  };

  const handleFinish = async (skip = false) => {
    setSaving(true);
    try {
      const cleanRouters = routers
        .map((r) => ({ name: r.name.trim(), logFile: r.logFile.trim() }))
        .filter((r) => r.name && r.logFile);

      const payload = skip
        ? { setupCompleted: true }
        : {
            setupCompleted: true,
            autoLaunch,
            minimizeToTray,
            folderAssistant: {
              enabled: Boolean(sourceDir && destDir),
              sourceDir: sourceDir.trim(),
              destDir: destDir.trim(),
              oficinaFolderPattern: oficinaPattern.trim(),
              autoCopyNew,
              patchGcodeMacros,
              targetSpindleSpeed: String(targetSpindleSpeed || '18000').trim(),
              notifyPopup,
            },
            mach3Monitor: {
              enabled: cleanRouters.length > 0,
              routers: cleanRouters,
            },
            pipelineSync: {
              enabled: pipelineEnabled && Boolean(destDir.trim()),
            },
          };

      await desktop.completeSetup(payload);
      onCompleted?.();
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="glass w-full max-w-2xl rounded-[32px] border border-accent-cyan/30 bg-[#0d1324] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-8 py-6 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-accent-cyan/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-accent-cyan/20 text-accent-cyan">
              <Sparkles size={22} />
            </div>
            <div>
              <h2 className="text-lg font-black text-white tracking-tight">Configuração Inicial — App Windows</h2>
              <p className="text-xs text-text-muted">Configure as pastas e máquinas deste computador para ativar a automação</p>
            </div>
          </div>
          <button
            onClick={() => handleFinish(true)}
            className="p-2 rounded-xl hover:bg-white/10 text-text-muted hover:text-white transition-colors cursor-pointer"
            title="Configurar depois em Configurações"
          >
            <X size={18} />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-8 pt-5 flex items-center gap-2">
          {[
            { id: 1, label: '1. Assistente de Pastas', icon: FolderOpen },
            { id: 2, label: '2. Máquinas Mach3', icon: Cpu },
            { id: 3, label: '3. Windows & Finalizar', icon: Monitor },
          ].map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                onClick={() => setStep(s.id)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-accent-cyan/15 border-accent-cyan/50 text-accent-cyan'
                    : done
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-white/5 border-white/10 text-text-muted hover:text-white'
                }`}
              >
                <Icon size={14} />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-8 overflow-y-auto space-y-5 flex-1">
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Pasta de Origem (Projetos / OneDrive / SharePoint)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sourceDir}
                    onChange={(e) => setSourceDir(e.target.value)}
                    placeholder="Ex: C:\Users\Oficina\OneDrive\Jobs Ativos"
                    className="flex-1 bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-accent-cyan"
                  />
                  <button
                    onClick={() => handleBrowseFolder(setSourceDir, 'Escolher Pasta de Origem (Jobs)', sourceDir)}
                    className="px-4 py-2.5 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen size={15} /> Procurar
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Pasta de Destino CNC (Arquivos da Router)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={destDir}
                    onChange={(e) => setDestDir(e.target.value)}
                    placeholder="Ex: E:\arquivos 2026\ROUTER"
                    className="flex-1 bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-accent-cyan"
                  />
                  <button
                    onClick={() => handleBrowseFolder(setDestDir, 'Escolher Pasta de Destino CNC', destDir)}
                    className="px-4 py-2.5 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen size={15} /> Procurar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                    Nome da Subpasta de Produção (opcional)
                  </label>
                  <input
                    type="text"
                    value={oficinaPattern}
                    onChange={(e) => setOficinaPattern(e.target.value)}
                    placeholder="Ex: 3 - OFICINA (ou vazio p/ pasta inteira)"
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-accent-cyan"
                  />
                  <p className="text-[10px] text-text-muted">
                    Deixe em branco para copiar a pasta inteira do projeto. Aceita vários nomes separados por vírgula.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                    RPM Padrão do Spindle (Patch G-code)
                  </label>
                  <input
                    type="text"
                    value={targetSpindleSpeed}
                    onChange={(e) => setTargetSpindleSpeed(e.target.value)}
                    placeholder="18000"
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white font-bold outline-none focus:border-accent-cyan"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCopyNew}
                    onChange={(e) => setAutoCopyNew(e.target.checked)}
                    className="accent-cyan-400 w-4 h-4"
                  />
                  <div>
                    <div className="text-xs font-bold text-white">Copiar novos arquivos automaticamente</div>
                    <div className="text-[11px] text-text-muted">Sincroniza a subpasta da oficina para o destino CNC</div>
                  </div>
                </label>
                <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={patchGcodeMacros}
                    onChange={(e) => setPatchGcodeMacros(e.target.checked)}
                    className="accent-cyan-400 w-4 h-4"
                  />
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Wand2 size={13} className="text-accent-cyan" /> Injetar M101/M102 no G-code
                    </div>
                    <div className="text-[11px] text-text-muted">Habilita rastreamento automático de início/fim no Mach3</div>
                  </div>
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Routers CNC (Logs do Mach3)</h3>
                  <p className="text-xs text-text-muted">Aponte o arquivo <code className="text-accent-cyan">log_oficial.csv</code> de cada máquina na rede local.</p>
                </div>
                <button
                  onClick={addRouter}
                  className="px-3.5 py-2 bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/40 text-accent-cyan rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} /> Adicionar Máquina
                </button>
              </div>

              <div className="space-y-3">
                {routers.map((router, idx) => {
                  const testRes = pathTests[`router-${idx}`];
                  return (
                    <div key={idx} className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={router.name}
                          onChange={(e) =>
                            setRouters((prev) => prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))
                          }
                          placeholder="Nome da Máquina (ex: Router 1)"
                          className="flex-1 bg-black/30 border border-white/15 rounded-xl px-3.5 py-2 text-xs font-bold text-white outline-none focus:border-accent-cyan"
                        />
                        {routers.length > 1 && (
                          <button
                            onClick={() => removeRouter(idx)}
                            className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                            title="Remover máquina"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={router.logFile}
                          onChange={(e) =>
                            setRouters((prev) => prev.map((r, i) => (i === idx ? { ...r, logFile: e.target.value } : r)))
                          }
                          placeholder="Ex: \\PC-ROUTER\Mach3\log_oficial.csv"
                          className="flex-1 bg-black/30 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-slate-200 outline-none focus:border-accent-cyan"
                        />
                        <button
                          onClick={() => handleBrowseRouterFile(idx)}
                          className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                        >
                          <FileSearch size={14} /> Procurar
                        </button>
                        <button
                          onClick={() => handleTestPath(`router-${idx}`, router.logFile)}
                          className="px-3 py-2 bg-accent-cyan/15 hover:bg-accent-cyan/25 text-accent-cyan rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Testar
                        </button>
                        <button
                          onClick={() => handleInstallMacros(idx)}
                          className="px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          title="Selecionar pasta Mach3 e instalar M101.m1s / M102.m1s automaticamente"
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
                      </div>
                      {macroFeedback[idx] && (
                        <div className={`text-[11px] font-bold flex items-center gap-1.5 ${macroFeedback[idx].ok ? 'text-emerald-400' : 'text-red-400'}`}>
                          {macroFeedback[idx].ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                          {macroFeedback[idx].text}
                        </div>
                      )}
                      {testRes && (
                        <div className={`text-[11px] font-bold flex items-center gap-1.5 ${testRes.exists ? 'text-emerald-400' : 'text-red-400'}`}>
                          {testRes.exists ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                          {testRes.exists ? 'Arquivo acessível e pronto para monitoramento!' : `Inacessível: ${testRes.error}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <label className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                <input type="checkbox" checked={autoLaunch} onChange={(e) => setAutoLaunch(e.target.checked)} className="accent-cyan-400 w-4 h-4" />
                <div>
                  <div className="text-sm font-bold text-white">Iniciar automaticamente com o Windows</div>
                  <div className="text-xs text-text-muted">Garante que o monitoramento das máquinas suba sozinho quando o PC ligar.</div>
                </div>
              </label>

              <label className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                <input type="checkbox" checked={minimizeToTray} onChange={(e) => setMinimizeToTray(e.target.checked)} className="accent-cyan-400 w-4 h-4" />
                <div>
                  <div className="text-sm font-bold text-white">Manter ativo na bandeja do Windows ao fechar a janela</div>
                  <div className="text-xs text-text-muted">Os serviços continuam rodando em segundo plano mesmo se fecharem a tela do Dashboard.</div>
                </div>
              </label>

              <label className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                <input type="checkbox" checked={notifyPopup} onChange={(e) => setNotifyPopup(e.target.checked)} className="accent-cyan-400 w-4 h-4" />
                <div>
                  <div className="text-sm font-bold text-white">Notificações nativas do Windows</div>
                  <div className="text-xs text-text-muted">Alerta quando chegam novos arquivos na oficina ou um corte termina.</div>
                </div>
              </label>

              <label className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer">
                <input type="checkbox" checked={pipelineEnabled} onChange={(e) => setPipelineEnabled(e.target.checked)} className="accent-cyan-400 w-4 h-4" />
                <div>
                  <div className="text-sm font-bold text-white">Sincronizar catálogo de arquivos CNC (Pipeline)</div>
                  <div className="text-xs text-text-muted">Mantém a pasta CNC vinculada às configurações da sua conta SaaS na nuvem.</div>
                </div>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-8 py-5 border-t border-white/10 flex items-center justify-between bg-black/20">
          <button
            onClick={() => handleFinish(true)}
            className="text-xs font-bold text-text-muted hover:text-white transition-colors cursor-pointer"
          >
            Configurar depois
          </button>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft size={15} /> Voltar
              </button>
            )}
            {step < 3 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="px-5 py-2.5 rounded-xl bg-accent-cyan text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                Próximo <ChevronRight size={15} />
              </button>
            ) : (
              <button
                onClick={() => handleFinish(false)}
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-accent-cyan text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={15} /> {saving ? 'Ativando...' : 'Salvar e Ativar Automação'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
