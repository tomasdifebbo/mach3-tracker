import React, { useState, useEffect } from 'react';
import { 
  Zap, 
  Settings as SettingsIcon, 
  ShieldCheck, 
  Clock, 
  Save, 
  Info,
  CheckCircle2,
  ChevronRight,
  AlertCircle,
  Loader2,
  Database,
  FileText,
  Cpu,
  Upload,
  CreditCard,
  Calendar,
  Eye,
  Smartphone,
  Bell,
  BellRing,
  BellOff,
  Building2,
  Palette,
  Type,
  Check,
  Sliders,
  Mail,
  KeyRound
} from 'lucide-react';
import { api, API_URL } from '../services/api';
import { pushService } from '../services/pushService';
import { applyTheme, THEME_PRESETS, FONT_COLOR_PRESETS } from '../utils/themeUtils';

import { SubscriptionPlans } from '../components/SubscriptionPlans';
import { ManagePaymentModal } from '../components/ManagePaymentModal';
import { DesktopAutomationPanel } from '../components/DesktopAutomationPanel';

export function Settings({ user, onRefresh, isTrialExpired, onOpenDesktopWizard }) {
  const [costPerHour, setCostPerHour] = useState(user?.settings?.costPerHour || 50.0);
  const [plannedHours, setPlannedHours] = useState(user?.settings?.plannedHours || 8);
  const [webhookUrl, setWebhookUrl] = useState(user?.settings?.webhookUrl || '');
  const [companyRole, setCompanyRole] = useState(localStorage.getItem('mach3_device_role') || user?.company_role || 'gerente');
  const [, setSavingRole] = useState(false);
  const [loading, setLoading] = useState(false);

  const [status, setStatus] = useState(null);

  const [gerentePin, setGerentePin] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [savingPins, setSavingPins] = useState(false);

  // New States for Business Plan Sections
  const [jobsData, setJobsData] = useState([]);
  const [routersCount, setRoutersCount] = useState(0);
  const [companyLogo, setCompanyLogo] = useState(user?.company_logo || localStorage.getItem('mach3_company_logo') || '');
  const [theme, setTheme] = useState(() => localStorage.getItem('mach3_theme') || user?.theme || 'Escuro');
  const [customBgColor, setCustomBgColor] = useState(() => localStorage.getItem('mach3_custom_bg_color') || '#0a0e1a');
  const [customAccentColor, setCustomAccentColor] = useState(() => localStorage.getItem('mach3_custom_accent_color') || '#06b6d4');
  const [fontColorMode, setFontColorMode] = useState(() => localStorage.getItem('mach3_font_color_mode') || 'auto');
  const [customFontColor, setCustomFontColor] = useState(() => localStorage.getItem('mach3_custom_font_color') || '#ffffff');
  const [themeFeedback, setThemeFeedback] = useState(null);
  const [dailyReport, setDailyReport] = useState(user?.daily_report !== undefined ? user.daily_report : (localStorage.getItem('mach3_daily_report') !== 'false'));
  const [idleAlert, setIdleAlert] = useState(user?.idle_alert !== undefined ? user.idle_alert : (localStorage.getItem('mach3_idle_alert') !== 'false'));
  const [weeklyReport, setWeeklyReport] = useState(user?.weekly_report !== undefined ? user.weekly_report : (localStorage.getItem('mach3_weekly_report') === 'true'));
  const [reportEmail, setReportEmail] = useState(user?.report_email || localStorage.getItem('mach3_report_email') || user?.email || '');
  const [smtpUser, setSmtpUser] = useState(user?.smtp_user || '');
  const [smtpPass, setSmtpPass] = useState('');
  const [companyLegalName, setCompanyLegalName] = useState(user?.company_legal_name || '');
  const [defaultDayOp, setDefaultDayOp] = useState(user?.default_day_operator || '');
  const [defaultNightOp, setDefaultNightOp] = useState(user?.default_night_operator || '');
  const [pipelineLocalRoot, setPipelineLocalRoot] = useState(user?.pipeline_local_root || '');
  const [pipelineCloudRoot, setPipelineCloudRoot] = useState(user?.pipeline_cloud_root || '');
  const [savingWorkshop, setSavingWorkshop] = useState(false);
  const [workshopFeedback, setWorkshopFeedback] = useState(null);
  const [savingReports, setSavingReports] = useState(false);
  const [cycleLoading, setCycleLoading] = useState(false);
  const [cycleResult, setCycleResult] = useState(null);
  const [reportFeedback, setReportFeedback] = useState(null);
  const [isManagePaymentOpen, setIsManagePaymentOpen] = useState(false);

  // Web Push Notification States
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState('default');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushDevicesCount, setPushDevicesCount] = useState(0);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushTestLoading, setPushTestLoading] = useState(false);
  const [pushMessage, setPushMessage] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Check if running as installed standalone PWA
    const isApp = (typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true));
    setIsStandalone(isApp);

    // Capture install prompt event for Android/Chrome
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // Check Push Status
    const checkPush = async () => {
      const state = await pushService.getSubscriptionState();
      setPushSupported(state.supported);
      setPushPermission(state.permission);
      setPushSubscribed(state.subscribed);

      const token = localStorage.getItem('mach3_token');
      if (token) {
        try {
          const res = await fetch(`${API_URL}/api/push/status`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setPushDevicesCount(data.devicesCount || 0);
          }
        } catch { /* ignore */ }
      }
    };
    checkPush();

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleTogglePush = async () => {
    setPushLoading(true);
    setPushMessage(null);
    const token = localStorage.getItem('mach3_token');
    try {
      if (pushSubscribed) {
        await pushService.unsubscribe(token);
        setPushSubscribed(false);
        setPushMessage({ type: 'success', text: 'Notificações push desativadas neste aparelho.' });
        setPushDevicesCount(prev => Math.max(0, prev - 1));
      } else {
        await pushService.subscribe(token);
        setPushSubscribed(true);
        setPushPermission('granted');
        setPushMessage({ type: 'success', text: '🔔 Notificações ativadas! Seu celular tocará ao terminar qualquer corte.' });
        setPushDevicesCount(prev => prev + 1);
      }
    } catch (err) {
      console.error(err);
      setPushMessage({ type: 'error', text: err.message || 'Erro ao configurar notificações push.' });
      const state = await pushService.getSubscriptionState();
      setPushPermission(state.permission);
      setPushSubscribed(state.subscribed);
    } finally {
      setPushLoading(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushTestLoading(true);
    setPushMessage(null);
    const token = localStorage.getItem('mach3_token');
    try {
      // Dispara banner flutuante estilo WhatsApp no topo da tela para pré-visualização instantânea
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mach3:test-alert', {
          detail: {
            title: '🔔 Teste: Banner estilo WhatsApp',
            body: 'Corte finalizado na máquina! O alerta desce do topo e retrai sozinho.',
          }
        }));
        pushService.playChime();
      }

      await pushService.testNotification(token);
      setPushMessage({ type: 'success', text: '✅ Notificação enviada! Veja o banner flutuante descendo no topo da tela.' });
    } catch (err) {
      setPushMessage({ type: 'error', text: err.message || 'Erro ao enviar notificação de teste.' });
    } finally {
      setPushTestLoading(false);
    }
  };

  const handleInstallApp = async () => {
    if (installPromptEvent) {
      installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPromptEvent(null);
      }
    }
  };

  const isBusinessPlan = user?.plan === 'business' || user?.role === 'admin';

  useEffect(() => {
    if (user) {
      if (user.company_logo) setCompanyLogo(user.company_logo);
      if (user.theme) setTheme(user.theme);
      if (user.report_email) setReportEmail(user.report_email);
      if (user.smtp_user) setSmtpUser(user.smtp_user);
      if (user.daily_report !== undefined) setDailyReport(user.daily_report);
      if (user.idle_alert !== undefined) setIdleAlert(user.idle_alert);
      if (user.weekly_report !== undefined) setWeeklyReport(user.weekly_report);
    }
  }, [user]);

  useEffect(() => {
    if (isBusinessPlan) {
      const fetchData = async () => {
        try {
          const jobsResp = await api.getJobs();
          if (jobsResp && Array.isArray(jobsResp)) {
            setJobsData(jobsResp);
          } else if (jobsResp && jobsResp.data && Array.isArray(jobsResp.data)) {
            setJobsData(jobsResp.data);
          }

          const routersResp = await api.getRouters();
          if (routersResp && Array.isArray(routersResp)) {
            setRoutersCount(routersResp.length);
          } else if (routersResp && routersResp.data && Array.isArray(routersResp.data)) {
            setRoutersCount(routersResp.data.length);
          } else if (routersResp && typeof routersResp === 'object') {
             const items = routersResp.data || routersResp.routers || [];
             setRoutersCount(items.length);
          }
        } catch (err) {
          console.error("Error fetching data:", err);
        }
      };
      fetchData();
    }
  }, [isBusinessPlan]);

  const handleRoleChange = async (newRole) => {
    let pin = '';
    if (newRole === 'gerente' && user?.has_gerente_pin) {
      pin = prompt('Digite a Senha do Perfil Gerente:');
      if (pin === null) return;
    } else if (newRole === 'encarregado' && user?.has_supervisor_pin) {
      pin = prompt('Digite a Senha do Perfil Supervisor:');
      if (pin === null) return;
    }

    setSavingRole(true);
    try {
      const verifyResp = await api.verifyPin(newRole, pin);
      if (verifyResp && verifyResp.error) {
        alert(verifyResp.error);
        return;
      }
      localStorage.setItem('mach3_device_role', newRole);
      setCompanyRole(newRole);
      window.location.href = '/';
    } catch {
      alert('Erro ao alterar nível de acesso.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleSavePins = async (e) => {
    e.preventDefault();
    setSavingPins(true);
    try {
      await api.patch('/user/profile-pins', {
        gerente_pin: gerentePin,
        supervisor_pin: supervisorPin
      });
      if (onRefresh) await onRefresh();
      alert('Senhas de proteção dos perfis atualizadas com sucesso!');
      setGerentePin('');
      setSupervisorPin('');
    } catch {
      alert('Erro ao salvar senhas.');
    } finally {
      setSavingPins(false);
    }
  };

  const handleSaveWorkshopConfig = async (e) => {
    e.preventDefault();
    setSavingWorkshop(true);
    setWorkshopFeedback(null);
    try {
      const resp = await api.saveWorkshopConfig({
        company_legal_name: companyLegalName,
        default_day_operator: defaultDayOp,
        default_night_operator: defaultNightOp,
        pipeline_local_root: pipelineLocalRoot,
        pipeline_cloud_root: pipelineCloudRoot
      });
      if (resp && resp.error) {
        setWorkshopFeedback({ type: 'error', text: resp.error });
      } else {
        if (onRefresh) await onRefresh();
        setWorkshopFeedback({ type: 'success', text: 'Parametrização da oficina salva com sucesso!' });
      }
    } catch {
      setWorkshopFeedback({ type: 'error', text: 'Erro ao salvar parametrização da oficina.' });
    } finally {
      setSavingWorkshop(false);
    }
  };

  const handleSaveSettings = async () => {
    setLoading(true);
    setStatus(null);
    try {
      const resp = await api.updateUserSettings({ 
        costPerHour: parseFloat(costPerHour), 
        plannedHours: parseFloat(plannedHours),
        webhookUrl
      });
      
      if (resp && resp.success) {
        setStatus({ type: 'success', message: 'Configurações salvas na nuvem!' });
        onRefresh();
      } else {
        throw new Error(resp?.error || 'Erro ao salvar');
      }
    } catch (err) {
      setStatus({ type: 'error', message: err.message || 'Erro de conexão com o servidor.' });
    }
    setLoading(false);
    setTimeout(() => setStatus(null), 3000);
  };

  // Section Handlers
  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result;
        setCompanyLogo(base64);
        localStorage.setItem('mach3_company_logo', base64);
        try {
          await api.saveReportSettings({ company_logo: base64 });
          if (onRefresh) onRefresh();
          setReportFeedback({ type: 'success', message: 'Logo da empresa atualizada e salva com sucesso!' });
        } catch (err) {
          console.error("Erro ao salvar logo:", err);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleThemeChange = async (newTheme, newCustomColors = null, newFontConfig = null) => {
    setTheme(newTheme);
    localStorage.setItem('mach3_theme', newTheme);

    const colors = newCustomColors || {
      bg: customBgColor,
      accent: customAccentColor
    };
    const font = newFontConfig || {
      mode: fontColorMode,
      customColor: customFontColor
    };

    applyTheme(newTheme, colors, font);

    setThemeFeedback('✓ Tema aplicado e salvo com sucesso!');
    setTimeout(() => setThemeFeedback(null), 3000);

    try {
      await api.saveReportSettings({ 
        theme: newTheme,
        custom_theme_config: JSON.stringify({ ...colors, font }) 
      });
      if (onRefresh) onRefresh();
    } catch (err) {
      console.warn("Erro ao salvar tema:", err);
    }
  };

  const handleFontModeChange = async (mode, color = null) => {
    setFontColorMode(mode);
    localStorage.setItem('mach3_font_color_mode', mode);
    if (color) {
      setCustomFontColor(color);
      localStorage.setItem('mach3_custom_font_color', color);
    }

    const fontConfig = {
      mode,
      customColor: color || customFontColor
    };

    applyTheme(theme, { bg: customBgColor, accent: customAccentColor }, fontConfig);

    setThemeFeedback('✓ Cor da fonte atualizada!');
    setTimeout(() => setThemeFeedback(null), 3000);

    try {
      await api.saveReportSettings({
        theme,
        custom_theme_config: JSON.stringify({
          bg: customBgColor,
          accent: customAccentColor,
          font: fontConfig
        })
      });
      if (onRefresh) onRefresh();
    } catch (err) {
      console.warn("Erro ao salvar preferência de fonte:", err);
    }
  };

  const handleCustomColorChange = (type, val) => {
    if (type === 'bg') {
      setCustomBgColor(val);
      localStorage.setItem('mach3_custom_bg_color', val);
      applyTheme('Personalizado', { bg: val, accent: customAccentColor }, { mode: fontColorMode, customColor: customFontColor });
    } else if (type === 'accent') {
      setCustomAccentColor(val);
      localStorage.setItem('mach3_custom_accent_color', val);
      applyTheme('Personalizado', { bg: customBgColor, accent: val }, { mode: fontColorMode, customColor: customFontColor });
    }
  };

  const saveReportSettings = async () => {
    setSavingReports(true);
    setReportFeedback(null);
    try {
      localStorage.setItem('mach3_daily_report', dailyReport);
      localStorage.setItem('mach3_idle_alert', idleAlert);
      localStorage.setItem('mach3_weekly_report', weeklyReport);
      localStorage.setItem('mach3_report_email', reportEmail);
      
      await api.saveReportSettings({
        daily_report: dailyReport,
        idle_alert: idleAlert,
        weekly_report: weeklyReport,
        report_email: reportEmail,
        company_logo: companyLogo,
        smtp_user: smtpUser,
        ...(smtpPass.trim() ? { smtp_pass: smtpPass.trim() } : {})
      });
      setSmtpPass('');
      if (onRefresh) onRefresh();
      setReportFeedback({ type: 'success', message: 'Configurações de automação salvas com sucesso no banco de dados!' });
    } catch (err) {
      setReportFeedback({ type: 'error', message: 'Erro ao salvar configurações: ' + (err.message || 'tente novamente') });
    } finally {
      setSavingReports(false);
      setTimeout(() => setReportFeedback(null), 5000);
    }
  };

  const handleTriggerCycle = async (period = 'day') => {
    setCycleLoading(period);
    setCycleResult(null);
    setReportFeedback(null);
    try {
      // First persist current settings
      await api.saveReportSettings({
        daily_report: dailyReport,
        idle_alert: idleAlert,
        weekly_report: weeklyReport,
        report_email: reportEmail,
        company_logo: companyLogo,
        smtp_user: smtpUser,
        ...(smtpPass.trim() ? { smtp_pass: smtpPass.trim() } : {})
      });
      setSmtpPass('');

      const res = await api.triggerReportCycle({
        report_email: reportEmail,
        daily_report: dailyReport,
        idle_alert: idleAlert,
        company_logo: companyLogo,
        period: period,
        days: period === 'week' ? 7 : 1
      });

      setCycleResult(res);
      if (res?.emailSent === false) {
        setReportFeedback({
          type: 'error',
          message: `Relatório gerado, mas o e-mail NÃO foi enviado: ${res.sendError || 'configure o e-mail remetente e a Senha de App abaixo.'}`
        });
      } else {
        setReportFeedback({
          type: 'success',
          message: `${res.isWeekly ? 'Relatório Semanal (7 dias)' : 'Resumo Diário'} gerado e enviado com sucesso para ${res.recipient}!`
        });
      }
      if (onRefresh) onRefresh();
    } catch (err) {
      setReportFeedback({
        type: 'error',
        message: 'Falha ao executar relatório: ' + (err.message || 'tente novamente')
      });
    } finally {
      setCycleLoading(null);
    }
  };

  // Section 2 Data Processing
  const formatName = (str) => {
    if (!str || !str.trim()) return 'Desconhecido';
    return str.trim().toLowerCase().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  };

  const operatorStats = jobsData.reduce((acc, job) => {
    const op = formatName(job.operator_name);
    acc[op] = (acc[op] || 0) + (Number(job.duration_minutes) || 0);
    return acc;
  }, {});
  const operatorRanking = Object.entries(operatorStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxOpMinutes = operatorRanking.length > 0 ? operatorRanking[0][1] : 1;

  const materialStats = jobsData.reduce((acc, job) => {
    if (job.material_name && job.material_name.trim()) {
      const mat = job.material_name.trim().toUpperCase();
      acc[mat] = (acc[mat] || 0) + 1;
    }
    return acc;
  }, {});
  const totalMaterials = Object.values(materialStats).reduce((sum, count) => sum + count, 0) || 1;
  const materialColors = ['bg-cyan-400', 'bg-purple-400', 'bg-amber-400', 'bg-emerald-400', 'bg-rose-400'];
  const materialRanking = Object.entries(materialStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6 md:space-y-12 animate-in fade-in duration-500">
      {isTrialExpired && (
        <div className="mb-8 p-6 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-start gap-4 shadow-xl shadow-red-500/5">
          <div className="p-3 bg-red-500/20 text-red-400 rounded-xl">
            <AlertCircle size={28} />
          </div>
          <div>
            <h3 className="text-xl font-black text-red-400 uppercase tracking-widest mb-2">Período de Teste Expirado</h3>
            <p className="text-sm font-medium text-red-200/80 leading-relaxed">
              O seu período de degustação de 30 dias chegou ao fim e o acesso às métricas e históricos foi bloqueado. 
              Para restaurar o acesso imediato ao sistema, por favor assine um dos nossos planos abaixo.
            </p>
          </div>
        </div>
      )}

      <div className="mb-8">
        <h2 className="text-3xl font-black tracking-tighter text-white">Configurações e Assinatura</h2>
        <p className="text-sm font-medium text-text-muted mt-2">Gerencie seus custos de hora máquina e escolha seu plano</p>
      </div>

      {/* Central de Automação Local (App Windows / SaaS) */}
      <DesktopAutomationPanel onOpenWizard={onOpenDesktopWizard} />

      {/* Plans Section */}
      <section className="space-y-8">
        {!isBusinessPlan ? (
          <SubscriptionPlans user={user} />
        ) : (
          <div className="space-y-8">
            {/* 1. Plan Status Card */}
            <div className="glass p-8 md:p-10 rounded-[32px] md:rounded-[40px] flex flex-col md:flex-row md:items-center justify-between gap-6 border-l-4 border-l-accent-cyan">
              <div>
                <h3 className="text-3xl font-black text-white flex items-center gap-3">
                  <span className="text-4xl">💎</span> Plano Atual: BUSINESS Premium
                </h3>
                <div className="flex items-center gap-3 mt-4">
                  <span className="bg-accent-success/20 text-accent-success border border-accent-success/30 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1">
                    <CheckCircle2 size={14} /> Ativo
                  </span>
                  <span className="text-text-muted text-sm font-medium">Próxima renovação: {user?.plan_renewal || '—'}</span>
                </div>
              </div>
              <button 
                onClick={() => setIsManagePaymentOpen(true)}
                className="px-6 py-3.5 bg-gradient-to-r from-accent-cyan to-accent-blue text-black font-black text-xs uppercase tracking-wider rounded-2xl hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-accent-cyan/25 flex items-center gap-2 cursor-pointer shrink-0"
              >
                <CreditCard size={16} className="text-black" />
                <span>Gerenciar Pagamento</span>
              </button>
            </div>

            {/* 2. Efficiency Charts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card A */}
              <div className="glass p-8 rounded-[32px] space-y-6">
                <h4 className="text-xl font-bold text-white mb-2">Ranking de Eficiência dos Operadores</h4>
                <div className="space-y-4">
                  {operatorRanking.length > 0 ? operatorRanking.map(([op, mins]) => {
                    const hours = (mins / 60).toFixed(1);
                    const pct = Math.min(100, Math.round((mins / maxOpMinutes) * 100));
                    return (
                      <div key={op} className="space-y-1.5">
                        <div className="flex justify-between text-sm">
                          <span className="text-white font-medium">{op}</span>
                          <span className="text-text-muted font-bold">{hours}h</span>
                        </div>
                        <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                          <div className="h-full bg-accent-cyan rounded-full" style={{ width: `${pct}%` }}></div>
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="text-sm text-text-muted">Nenhum dado encontrado.</div>
                  )}
                </div>
              </div>

              {/* Card B */}
              <div className="glass p-8 rounded-[32px] space-y-6">
                <h4 className="text-xl font-bold text-white mb-2">Distribuição de Materiais</h4>
                {materialRanking.length > 0 ? (
                  <>
                    <div className="h-4 w-full flex rounded-full overflow-hidden mb-6">
                      {materialRanking.map(([mat, count], idx) => {
                        const pct = (count / totalMaterials) * 100;
                        return (
                          <div key={mat} className={`h-full ${materialColors[idx % materialColors.length]}`} style={{ width: `${pct}%` }}></div>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {materialRanking.map(([mat, count], idx) => {
                        const pct = Math.round((count / totalMaterials) * 100);
                        return (
                          <div key={mat} className="flex items-center gap-2 text-sm">
                            <div className={`w-3 h-3 rounded-full ${materialColors[idx % materialColors.length]}`}></div>
                            <span className="text-white truncate" title={mat}>{mat}</span>
                            <span className="text-text-muted font-bold ml-auto">{pct}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-text-muted">Nenhum dado encontrado.</div>
                )}
              </div>
            </div>

            {/* 3. System Usage */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="glass p-6 rounded-[32px] flex items-center gap-4">
                <div className="p-4 bg-accent-success/10 text-accent-success rounded-2xl">
                  <Database size={28} />
                </div>
                <div>
                  <div className="text-xs text-text-muted font-medium mb-1">Database Status</div>
                  <div className="text-xl font-bold text-white">Saudável</div>
                  <div className="text-[10px] text-text-muted mt-1">PostgreSQL + Supabase</div>
                </div>
              </div>
              <div className="glass p-6 rounded-[32px] flex items-center gap-4">
                <div className="p-4 bg-accent-cyan/10 text-accent-cyan rounded-2xl">
                  <FileText size={28} />
                </div>
                <div>
                  <div className="text-xs text-text-muted font-medium mb-1">Trabalhos Registrados</div>
                  <div className="text-xl font-bold text-white">{jobsData.length}</div>
                  <div className="text-[10px] text-text-muted mt-1">Desde o início</div>
                </div>
              </div>
              <div className="glass p-6 rounded-[32px] flex items-center gap-4">
                <div className="p-4 bg-purple-500/10 text-purple-400 rounded-2xl">
                  <Cpu size={28} />
                </div>
                <div>
                  <div className="text-xs text-text-muted font-medium mb-1">Máquinas Ativas</div>
                  <div className="text-xl font-bold text-white">{routersCount}</div>
                  <div className="text-[10px] text-text-muted mt-1">Conectadas ao sistema</div>
                </div>
              </div>
            </div>

            {/* 4. Company Personalization & Theme Colors */}
            <div className="glass p-6 sm:p-8 rounded-[32px] space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-4">
                <div>
                  <h4 className="text-xl font-bold text-white flex items-center gap-2">
                    <Palette size={22} className="text-accent-cyan" />
                    <span>Personalização da Empresa</span>
                  </h4>
                  <p className="text-xs text-text-muted mt-1">
                    Defina a identidade visual, logo, paleta de cores e contraste das letras para todas as telas
                  </p>
                </div>
                {themeFeedback && (
                  <div className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center gap-1.5 animate-in fade-in">
                    <Check size={14} className="stroke-[3]" />
                    <span>{themeFeedback}</span>
                  </div>
                )}
              </div>

              {/* Logo da Empresa */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-text-muted font-bold uppercase tracking-wider flex items-center gap-2">
                    <Building2 size={14} className="text-accent-cyan" />
                    <span>Logo da Empresa</span>
                  </label>
                  {companyLogo && (
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCompanyLogo('');
                        localStorage.removeItem('mach3_company_logo');
                        await api.saveReportSettings({ company_logo: '' }).catch(() => {});
                        if (onRefresh) onRefresh();
                      }}
                      className="text-[10px] font-bold text-red-400 hover:text-red-300 underline cursor-pointer"
                    >
                      Restaurar Logo Padrão
                    </button>
                  )}
                </div>
                <label className="border-2 border-dashed border-white/10 hover:border-accent-cyan/50 bg-white/5 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 cursor-pointer transition-all min-h-[140px] group relative">
                  <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} />
                  {companyLogo && (
                    <img 
                      src={companyLogo} 
                      alt="Logo Ativa" 
                      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.style.display = 'none'; }}
                      className="max-h-20 object-contain p-1 transition-transform group-hover:scale-105" 
                    />
                  )}
                  <span className="text-[11px] font-semibold text-text-muted group-hover:text-accent-cyan transition-colors text-center">
                    {companyLogo ? 'Logo do cliente ativa — Clique para alterar imagem' : 'Nenhuma logo enviada — Clique para enviar a logo da sua empresa'}
                  </span>
                </label>
              </div>

              {/* Tema do Sistema (Personalização por Cor) */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-text-muted font-bold uppercase tracking-wider flex items-center gap-2">
                    <Palette size={14} className="text-accent-cyan" />
                    <span>Tema do Sistema & Paleta de Cores</span>
                  </label>
                  <span className="text-[10px] font-bold text-accent-cyan bg-accent-cyan/10 px-2.5 py-0.5 rounded-full border border-accent-cyan/25">
                    Ativo: {theme}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {THEME_PRESETS.map(preset => {
                    const isSelected = theme === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => handleThemeChange(preset.id)}
                        className={`p-3 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-accent-cyan/15 border-accent-cyan text-white shadow-lg shadow-accent-cyan/10 ring-2 ring-accent-cyan/30'
                            : 'bg-white/5 border-white/5 text-text-muted hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div className="space-y-1.5">
                          {/* Mini visual preview */}
                          <div
                            className={`w-full h-8 rounded-xl p-1 flex items-center justify-between border ${preset.previewBadge}`}
                            style={{ backgroundColor: preset.bg }}
                          >
                            <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.accent }} />
                            <div className="h-1.5 w-7 rounded-full bg-white/20" />
                          </div>
                          <p className="text-xs font-black truncate">{preset.label}</p>
                        </div>
                        <p className="text-[10px] text-text-muted line-clamp-2 leading-tight">
                          {preset.desc}
                        </p>
                        {isSelected && (
                          <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-accent-cyan text-black flex items-center justify-center">
                            <Check size={10} className="stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Seletor Avançado quando 'Personalizado' estiver selecionado */}
                {theme === 'Personalizado' && (
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-orange-500/30 space-y-4 animate-in fade-in">
                    <div className="flex items-center gap-2">
                      <Sliders size={15} className="text-orange-400" />
                      <h5 className="text-xs font-black uppercase tracking-wider text-orange-400">
                        Configurar Cores Personalizadas da Marca
                      </h5>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Cor de Fundo Principal */}
                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-slate-300">
                          Cor de Fundo Principal:
                        </label>
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={customBgColor}
                            onChange={(e) => handleCustomColorChange('bg', e.target.value)}
                            className="w-10 h-10 rounded-xl cursor-pointer bg-transparent border border-white/20"
                          />
                          <input
                            type="text"
                            value={customBgColor}
                            onChange={(e) => handleCustomColorChange('bg', e.target.value)}
                            className="flex-1 px-3 py-2 text-xs font-mono font-bold rounded-xl bg-white/5 border border-white/10 text-white"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                          <span className="text-[10px] text-text-muted">Sugestões:</span>
                          {['#0a0e1a', '#061121', '#0b1329', '#0d1117', '#121212', '#18181b'].map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => handleCustomColorChange('bg', c)}
                              className="w-5 h-5 rounded-md border border-white/20 cursor-pointer transition-transform hover:scale-110"
                              style={{ backgroundColor: c }}
                              title={c}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Cor de Destaque / Accent */}
                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-slate-300">
                          Cor de Destaque (Botões, Ícones, Bordas):
                        </label>
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={customAccentColor}
                            onChange={(e) => handleCustomColorChange('accent', e.target.value)}
                            className="w-10 h-10 rounded-xl cursor-pointer bg-transparent border border-white/20"
                          />
                          <input
                            type="text"
                            value={customAccentColor}
                            onChange={(e) => handleCustomColorChange('accent', e.target.value)}
                            className="flex-1 px-3 py-2 text-xs font-mono font-bold rounded-xl bg-white/5 border border-white/10 text-white"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                          <span className="text-[10px] text-text-muted">Sugestões:</span>
                          {['#f97316', '#06b6d4', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#eab308'].map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => handleCustomColorChange('accent', c)}
                              className="w-5 h-5 rounded-md border border-white/20 cursor-pointer transition-transform hover:scale-110"
                              style={{ backgroundColor: c }}
                              title={c}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Cor da Fonte / Tipografia (Opcional) */}
              <div className="space-y-3 pt-2 border-t border-white/5">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs text-text-muted font-bold uppercase tracking-wider flex items-center gap-2">
                      <Type size={14} className="text-accent-cyan" />
                      <span>Cor da Fonte / Letras (Opcional)</span>
                    </label>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      Garante que nenhuma letra seja apagada e oferece opções de alto contraste para oficinas
                    </p>
                  </div>
                  <span className="text-[10px] font-bold text-accent-cyan bg-accent-cyan/10 px-2.5 py-0.5 rounded-full border border-accent-cyan/25">
                    Modo: {FONT_COLOR_PRESETS.find(f => f.id === fontColorMode)?.label || fontColorMode}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {FONT_COLOR_PRESETS.map(preset => {
                    const isSelected = fontColorMode === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => handleFontModeChange(preset.id)}
                        className={`p-3 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-accent-cyan/15 border-accent-cyan text-white shadow-lg shadow-accent-cyan/10 ring-2 ring-accent-cyan/30'
                            : 'bg-white/5 border-white/5 text-text-muted hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: preset.colorPreview }}
                            />
                            <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded bg-white/10">
                              {preset.badgeText}
                            </span>
                          </div>
                          <p className="text-xs font-black truncate">{preset.label}</p>
                        </div>

                        <p className="text-[10px] text-text-muted line-clamp-2 leading-tight">
                          {preset.desc}
                        </p>

                        {isSelected && (
                          <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-accent-cyan text-black flex items-center justify-center">
                            <Check size={10} className="stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Seletor Livre quando a Cor da Fonte for 'Personalizada' */}
                {fontColorMode === 'custom' && (
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-cyan-500/30 space-y-3 animate-in fade-in">
                    <label className="block text-xs font-bold text-slate-300">
                      Escolha a Cor Exata das Letras (Hexadecimal):
                    </label>
                    <div className="flex items-center gap-3 max-w-xs">
                      <input
                        type="color"
                        value={customFontColor}
                        onChange={(e) => handleFontModeChange('custom', e.target.value)}
                        className="w-10 h-10 rounded-xl cursor-pointer bg-transparent border border-white/20"
                      />
                      <input
                        type="text"
                        value={customFontColor}
                        onChange={(e) => handleFontModeChange('custom', e.target.value)}
                        placeholder="#ffffff"
                        className="flex-1 px-3 py-2 text-xs font-mono font-bold rounded-xl bg-white/5 border border-white/10 text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 5. Report Automation */}
            <div className="glass p-8 rounded-[32px] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-accent-cyan">⚡</span> Automação de Relatórios & Monitoramento
                  </h4>
                  <p className="text-xs text-text-muted mt-1">Disparo programado de resumos de produção e alertas de ociosidade por e-mail</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`${API_URL}/api/user/report-preview?period=week&token=${localStorage.getItem('mach3_token') || ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5"
                    title="Ver a prévia do relatório semanal no navegador"
                  >
                    <Eye size={14} className="text-accent-cyan" />
                    <span>Visualizar</span>
                  </a>

                  <button
                    onClick={() => handleTriggerCycle('day')}
                    disabled={Boolean(cycleLoading)}
                    className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title="Executa e envia o resumo diário de hoje por e-mail"
                  >
                    {cycleLoading === 'day' ? <Loader2 size={14} className="animate-spin text-accent-cyan" /> : <Zap size={14} className="text-accent-cyan" />}
                    <span>Ciclo de Hoje</span>
                  </button>

                  <button
                    onClick={() => handleTriggerCycle('week')}
                    disabled={Boolean(cycleLoading)}
                    className="px-5 py-2.5 bg-gradient-to-r from-accent-cyan to-accent-blue text-black font-black text-xs uppercase tracking-wider rounded-xl hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-accent-cyan/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title="Puxa os dados dos últimos 7 dias integrando usinagem, serviços externos e outros setores"
                  >
                    {cycleLoading === 'week' ? (
                      <>
                        <Loader2 size={14} className="animate-spin text-black" />
                        <span>Puxando 7 Dias...</span>
                      </>
                    ) : (
                      <>
                        <Calendar size={14} className="text-black" />
                        <span>Relatório Semanal (7 Dias)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Feedback Alert */}
              {reportFeedback && (
                <div className={`p-4 rounded-xl border text-sm font-medium flex items-center gap-3 animate-in fade-in duration-300 ${
                  reportFeedback.type === 'success' 
                    ? 'bg-accent-success/10 border-accent-success/30 text-accent-success' 
                    : 'bg-accent-danger/10 border-accent-danger/30 text-accent-danger'
                }`}>
                  {reportFeedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                  <span>{reportFeedback.message}</span>
                </div>
              )}

              {/* Cycle Execution Result Card */}
              {cycleResult && (
                <div className="p-6 bg-accent-cyan/5 border border-accent-cyan/30 rounded-2xl space-y-4 animate-in zoom-in-95 duration-300">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">📊</span>
                      <span className="font-bold text-white text-sm uppercase tracking-wider">
                        {cycleResult.isWeekly ? 'Resultado Semanal (7 Dias)' : 'Resultado do Ciclo Executado'}
                      </span>
                    </div>
                    {cycleResult.emailSent === false ? (
                      <span className="text-xs bg-amber-500/20 text-amber-400 font-bold px-3 py-1 rounded-full border border-amber-500/30 flex items-center gap-1">
                        <AlertCircle size={12} /> E-mail Pendente (SMTP)
                      </span>
                    ) : (
                      <span className="text-xs bg-accent-cyan/20 text-accent-cyan font-bold px-3 py-1 rounded-full border border-accent-cyan/30 flex items-center gap-1">
                        <CheckCircle2 size={12} /> E-mail Enviado
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-text-muted">{cycleResult.summary}</p>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                    <div className="bg-white/5 p-3 rounded-xl border border-white/5">
                      <div className="text-[10px] text-text-muted uppercase font-bold">Cortes Máquina</div>
                      <div className="text-lg font-black text-white mt-1">{cycleResult.totalJobs} peças</div>
                    </div>
                    <div className="bg-white/5 p-3 rounded-xl border border-white/5">
                      <div className="text-[10px] text-text-muted uppercase font-bold">Horas Máquina</div>
                      <div className="text-lg font-black text-accent-cyan mt-1">{cycleResult.totalMachineHours || cycleResult.totalHours}h</div>
                    </div>
                    <div className="bg-white/5 p-3 rounded-xl border border-white/5">
                      <div className="text-[10px] text-text-muted uppercase font-bold">Serviços Externos</div>
                      <div className="text-lg font-black text-amber-400 mt-1">{cycleResult.totalExternalHours || '0.0'}h</div>
                    </div>
                    <div className="bg-white/5 p-3 rounded-xl border border-white/5">
                      <div className="text-[10px] text-text-muted uppercase font-bold">Outros Setores</div>
                      <div className="text-lg font-black text-blue-400 mt-1">{cycleResult.totalOtherSectorHours || '0.0'}h</div>
                    </div>
                    <div className="bg-white/5 p-3 rounded-xl border border-white/5 col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-text-muted uppercase font-bold">Custo Máquina</div>
                      <div className="text-lg font-black text-accent-success mt-1">{cycleResult.totalCost}</div>
                    </div>
                  </div>

                  {cycleResult.idleMachines?.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <div className="text-xs font-bold text-accent-danger flex items-center gap-1.5">
                        <AlertCircle size={14} />
                        <span>Máquinas em alerta de ociosidade (&gt; 1 hora sem corte):</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cycleResult.idleMachines.map((m, i) => (
                          <div key={i} className="text-xs bg-red-500/10 border border-red-500/20 p-2.5 rounded-xl flex items-center justify-between">
                            <span className="font-semibold text-white truncate mr-2">{m.name}</span>
                            <span className="text-red-400 font-bold shrink-0">{m.idleFormatted}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-4 max-w-2xl">
                {[
                  { label: 'Resumo diário de produção por e-mail às 18:00', state: dailyReport, setter: setDailyReport },
                  { label: 'Alerta de máquina parada por mais de 1 hora', state: idleAlert, setter: setIdleAlert },
                  { label: 'Relatório semanal de custos (toda segunda-feira)', state: weeklyReport, setter: setWeeklyReport },
                ].map((item, idx) => (
                  <label key={idx} className="flex items-center gap-4 cursor-pointer group">
                    <div className={`w-12 h-6 rounded-full transition-colors relative ${item.state ? 'bg-accent-cyan' : 'bg-white/10'}`}>
                      <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${item.state ? 'translate-x-6' : ''}`}></div>
                    </div>
                    <input type="checkbox" className="hidden" checked={item.state} onChange={(e) => item.setter(e.target.checked)} />
                    <span className="text-sm font-medium text-white group-hover:text-accent-cyan transition-colors">{item.label}</span>
                  </label>
                ))}
                
                <div className="pt-4 space-y-2">
                  <label className="text-xs text-text-muted font-bold block uppercase tracking-wider">E-mail para receber os relatórios</label>
                  <div className="flex gap-3">
                    <input 
                      type="email" 
                      value={reportEmail}
                      onChange={(e) => setReportEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="flex-1 bg-white/5 border border-border px-4 py-3 rounded-xl outline-none focus:border-accent-cyan/50 text-white text-sm"
                    />
                    <button 
                      onClick={saveReportSettings}
                      disabled={savingReports}
                      className="px-6 py-3 bg-accent-cyan text-black font-bold text-sm uppercase tracking-wider rounded-xl hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-accent-cyan/20 cursor-pointer disabled:opacity-50"
                    >
                      {savingReports ? 'Salvando...' : 'Salvar'}
                    </button>
                  </div>
                </div>

                {/* Configuração SMTP Gmail (Remetente do disparo automático) */}
                <div className="pt-4 mt-4 border-t border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mail size={15} className="text-accent-cyan" />
                      <span className="text-xs font-bold uppercase tracking-wider text-white">Conta Gmail para Envio Automático (SMTP)</span>
                    </div>
                    {user?.smtp_configured ? (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        ✅ SMTP Configurado
                      </span>
                    ) : (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        ⚠️ SMTP Não Configurado
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted leading-relaxed">
                    Para o envio real às 18:00 funcionar no servidor local, informe o Gmail remetente e uma <strong>Senha de App</strong> de 16 caracteres (em Conta Google &gt; Segurança &gt; Verificação em duas etapas &gt; Senhas de app).
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                        <Mail size={12} /> Gmail Remetente
                      </label>
                      <input
                        type="email"
                        value={smtpUser}
                        onChange={(e) => setSmtpUser(e.target.value)}
                        placeholder="envio.oficina@gmail.com"
                        className="w-full bg-white/5 border border-border px-3.5 py-2.5 rounded-xl outline-none focus:border-accent-cyan/50 text-white text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                        <KeyRound size={12} /> Senha de App (16 dígitos)
                      </label>
                      <input
                        type="password"
                        value={smtpPass}
                        onChange={(e) => setSmtpPass(e.target.value)}
                        placeholder={user?.smtp_configured ? '•••• •••• •••• •••• (Salva — digite para alterar)' : 'abcd efgh ijkl mnop'}
                        className="w-full bg-white/5 border border-border px-3.5 py-2.5 rounded-xl outline-none focus:border-accent-cyan/50 text-white text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Nível de Acesso da Empresa */}
      <section className="glass p-6 md:p-10 rounded-[32px] md:rounded-[40px] space-y-6">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-purple-500/20 text-purple-400 rounded-2xl">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-white">Nível de Acesso da Empresa</h3>
            <p className="text-xs text-text-muted">Alterne o perfil da conta para limitar ou liberar funcionalidades conforme a função do usuário.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { id: 'gerente', title: 'Gerente da Fábrica', icon: '👑', desc: 'Acesso total a todas as áreas, relatórios e configurações financeiras' },
            { id: 'encarregado', title: 'Encarregado de Produção', icon: '👷', desc: 'Acesso a Dashboard, Kanban de O.S., Manutenção, Estoque e Gráficos' },
            { id: 'operador', title: 'Operador de Maquinário', icon: '🧑‍🔧', desc: 'Terminal do Operador focado no chão de fábrica, O.S. e checklists' },
          ].map(r => {
            const isSelected = companyRole === r.id;
            return (
              <div
                key={r.id}
                onClick={() => handleRoleChange(r.id)}
                className={`p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between select-none group hover:scale-[1.02] ${
                  isSelected 
                    ? 'bg-purple-500/15 border-purple-500 text-white shadow-xl shadow-purple-500/10 ring-2 ring-purple-500/30' 
                    : 'bg-white/5 border-white/5 text-text-muted hover:border-white/20'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-3xl">{r.icon}</span>
                    {isSelected ? (
                      <span className="text-[9px] font-black uppercase tracking-wider bg-purple-500 text-black px-2.5 py-1 rounded-full">ATIVO</span>
                    ) : (
                      <span className="text-[9px] font-bold uppercase text-text-muted opacity-60">Clique p/ Selecionar</span>
                    )}
                  </div>
                  <h4 className="font-extrabold text-white text-base mb-1.5 group-hover:text-purple-300 transition-colors">{r.title}</h4>
                  <p className="text-xs text-text-muted leading-relaxed">{r.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Form para Definir Senhas dos Perfis */}
        <form onSubmit={handleSavePins} className="pt-6 border-t border-white/10 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-purple-400" />
            <h4 className="text-sm font-bold text-white">Proteção por Senha dos Perfis</h4>
          </div>
          <p className="text-xs text-text-muted">Defina uma senha para restringir a mudança para os perfis de Gerente ou Supervisor, evitando que operadores alterem configurações.</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-text-muted block mb-1.5">
                Senha do Perfil Gerente (👑) {user?.has_gerente_pin && <span className="text-accent-success">(Protegido por Senha)</span>}
              </label>
              <input
                type="password"
                placeholder={user?.has_gerente_pin ? '•••• (Digite para alterar)' : 'Criar senha do Gerente (opcional)'}
                value={gerentePin}
                onChange={(e) => setGerentePin(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-text-muted block mb-1.5">
                Senha do Perfil Supervisor (👷) {user?.has_supervisor_pin && <span className="text-accent-success">(Protegido por Senha)</span>}
              </label>
              <input
                type="password"
                placeholder={user?.has_supervisor_pin ? '•••• (Digite para alterar)' : 'Criar senha do Supervisor (opcional)'}
                value={supervisorPin}
                onChange={(e) => setSupervisorPin(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-purple-500"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPins || (!gerentePin && !supervisorPin)}
              className="px-5 py-2.5 bg-purple-500 hover:bg-purple-600 disabled:opacity-40 text-black font-black uppercase text-xs rounded-xl transition-all shadow-lg shadow-purple-500/20 cursor-pointer"
            >
              {savingPins ? 'Salvação...' : 'Salvar Senhas dos Perfis'}
            </button>
          </div>
        </form>
      </section>

      {/* Parametrização Multi-Tenant da Oficina */}
      <section className="glass p-6 md:p-10 rounded-[32px] md:rounded-[40px] space-y-6 border border-orange-500/20 bg-gradient-to-br from-orange-500/5 via-transparent to-transparent">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xl font-black text-white flex items-center gap-2.5">
              <Building2 size={22} className="text-orange-400" />
              Parametrização da Oficina & Pastas CNC
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              Configure a identificação da empresa, operadores padrão por turno e os diretórios locais/nuvem exclusivos desta conta.
            </p>
          </div>
          <span className="self-start text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-orange-500/15 text-orange-400 border border-orange-500/30">
            Multi-Tenant
          </span>
        </div>

        {workshopFeedback && (
          <div className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
            workshopFeedback.type === 'success'
              ? 'bg-accent-success/15 border-accent-success/30 text-accent-success'
              : 'bg-red-500/15 border-red-500/30 text-red-400'
          }`}>
            {workshopFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{workshopFeedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSaveWorkshopConfig} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-text-muted tracking-wider block">Nome da Oficina / Razão Social</label>
              <input
                type="text"
                placeholder="Ex: Atelier CNC Ltda"
                value={companyLegalName}
                onChange={(e) => setCompanyLegalName(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-orange-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-text-muted tracking-wider block">Operador Padrão (Turno Dia)</label>
              <input
                type="text"
                placeholder="Ex: Operador Manhã/Tarde"
                value={defaultDayOp}
                onChange={(e) => setDefaultDayOp(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-orange-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-text-muted tracking-wider block">Operador Padrão (Turno Noite · 22h–06h)</label>
              <input
                type="text"
                placeholder="Ex: Operador Noite"
                value={defaultNightOp}
                onChange={(e) => setDefaultNightOp(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-text-muted tracking-wider block">Diretório Local de G-Codes (Router CNC)</label>
              <input
                type="text"
                placeholder="Ex: D:\CNC\Projetos"
                value={pipelineLocalRoot}
                onChange={(e) => setPipelineLocalRoot(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white font-mono outline-none focus:border-orange-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-text-muted tracking-wider block">Diretório Nuvem / Origem (OneDrive / Drive)</label>
              <input
                type="text"
                placeholder="Ex: C:\Users\Oficina\OneDrive\Jobs Ativos"
                value={pipelineCloudRoot}
                onChange={(e) => setPipelineCloudRoot(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white font-mono outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingWorkshop}
              className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-black font-black uppercase text-xs rounded-xl transition-all shadow-lg shadow-orange-500/20 cursor-pointer flex items-center gap-2"
            >
              <Save size={14} />
              {savingWorkshop ? 'Salvando...' : 'Salvar Parametrização da Oficina'}
            </button>
          </div>
        </form>
      </section>

      {/* Notificações Push no Celular (PWA Oficial) */}
      <section className="glass p-6 md:p-10 rounded-[32px] md:rounded-[40px] space-y-6 bg-gradient-to-br from-accent-cyan/10 via-white/5 to-transparent border border-accent-cyan/30 shadow-2xl shadow-accent-cyan/5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3.5 bg-accent-cyan/20 text-accent-cyan rounded-2xl shadow-lg shadow-accent-cyan/10 border border-accent-cyan/30">
              <Smartphone size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-xl font-black text-white tracking-wide">Notificações Push no Celular</h3>
                <span className="text-[10px] font-black uppercase tracking-wider bg-accent-cyan/20 text-accent-cyan px-2.5 py-0.5 rounded-full border border-accent-cyan/30">
                  PWA Nativo
                </span>
                {isStandalone && (
                  <span className="text-[10px] font-black uppercase tracking-wider bg-accent-success/20 text-accent-success px-2.5 py-0.5 rounded-full border border-accent-success/30 flex items-center gap-1">
                    <CheckCircle2 size={10} /> App Instalado
                  </span>
                )}
              </div>
              <p className="text-xs text-text-muted mt-1 leading-relaxed max-w-xl">
                Receba alertas sonoros e vibração direto no seu smartphone sempre que qualquer corte for finalizado na Router Central, Router 2, Laser ou Manual.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {pushSubscribed ? (
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-accent-success/15 border border-accent-success/30 text-accent-success text-xs font-bold shadow-lg shadow-accent-success/10">
                <span className="w-2.5 h-2.5 rounded-full bg-accent-success animate-pulse"></span>
                Ativo neste Aparelho
              </span>
            ) : pushPermission === 'denied' ? (
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold">
                <AlertCircle size={14} />
                Bloqueado no Navegador
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 border border-white/10 text-text-muted text-xs font-bold">
                Inativo neste Aparelho
              </span>
            )}
          </div>
        </div>

        {/* Mensagem de Feedback */}
        {pushMessage && (
          <div className={`p-4 rounded-2xl text-xs font-semibold flex items-center gap-2.5 border ${
            pushMessage.type === 'success' 
              ? 'bg-accent-success/15 border-accent-success/30 text-accent-success' 
              : 'bg-red-500/15 border-red-500/30 text-red-400'
          }`}>
            {pushMessage.type === 'success' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
            <span>{pushMessage.text}</span>
          </div>
        )}

        {/* Controles de Ação */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {/* Botão de Ativar / Desativar */}
          <button
            onClick={handleTogglePush}
            disabled={pushLoading || !pushSupported || pushPermission === 'denied'}
            className={`p-4 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all shadow-lg select-none cursor-pointer ${
              pushSubscribed
                ? 'bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30'
                : 'bg-accent-cyan text-black hover:bg-cyan-300 shadow-accent-cyan/20 hover:scale-[1.02]'
            } ${(!pushSupported || pushPermission === 'denied') ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {pushLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Configurando...</span>
              </>
            ) : pushSubscribed ? (
              <>
                <BellOff size={16} />
                <span>Desativar Notificações</span>
              </>
            ) : (
              <>
                <BellRing size={16} />
                <span>Ativar Notificações no Celular</span>
              </>
            )}
          </button>

          {/* Botão de Testar Notificação */}
          <button
            onClick={handleSendTestPush}
            disabled={pushTestLoading || !pushSubscribed}
            className={`p-4 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all border select-none cursor-pointer ${
              pushSubscribed
                ? 'bg-white/10 hover:bg-white/15 text-white border-white/20 hover:border-accent-cyan/50 hover:scale-[1.02]'
                : 'bg-white/5 text-text-muted border-white/5 opacity-50 cursor-not-allowed'
            }`}
          >
            {pushTestLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Disparando teste...</span>
              </>
            ) : (
              <>
                <Bell size={16} className="text-accent-cyan" />
                <span>Testar Notificação Agora</span>
              </>
            )}
          </button>

          {/* Botão de Instalar App PWA (se disponível no Android/Chrome) */}
          {installPromptEvent && !isStandalone && (
            <button
              onClick={handleInstallApp}
              className="p-4 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 bg-gradient-to-r from-purple-500/20 to-accent-cyan/20 hover:from-purple-500/30 hover:to-accent-cyan/30 text-white border border-purple-500/30 transition-all select-none cursor-pointer hover:scale-[1.02]"
            >
              <Smartphone size={16} className="text-purple-400" />
              <span>Instalar Aplicativo no Celular</span>
            </button>
          )}
        </div>

        {pushDevicesCount > 0 && (
          <div className="text-xs text-text-muted flex items-center gap-2 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan"></span>
            Total de aparelhos cadastrados para sua conta: <strong className="text-white">{pushDevicesCount}</strong> {pushDevicesCount === 1 ? 'dispositivo' : 'dispositivos'}
          </div>
        )}

        {/* Guia Prático de Instalação e Banner Flutuante */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-white/10">
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center gap-2 text-white font-bold text-xs">
              <span className="text-base">🤖</span>
              <span>1. Como Instalar no Android:</span>
            </div>
            <ol className="text-xs text-text-muted space-y-1 list-decimal list-inside leading-relaxed">
              <li>Abra o site no <strong>Google Chrome</strong> do seu celular.</li>
              <li>Toque nos <strong>três pontinhos (⋮)</strong> no canto superior direito.</li>
              <li>Selecione <strong>"Instalar aplicativo"</strong> ou <strong>"Adicionar à tela inicial"</strong>.</li>
              <li>Abra o app <strong>Mach3 Tracker</strong> criado e toque em <strong>"Ativar Notificações"</strong>.</li>
            </ol>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
              <span className="text-base">💬</span>
              <span>2. Pop-up Flutuante (Estilo WhatsApp):</span>
            </div>
            <p className="text-[11px] text-emerald-200/80 leading-relaxed">
              Para o alerta <strong>descer do topo da tela e recolher sozinho</strong> sobre qualquer aplicativo:
            </p>
            <ol className="text-xs text-text-muted space-y-1 list-decimal list-inside leading-relaxed">
              <li>Segure o ícone do <strong>Mach3 Tracker</strong> &gt; toque no <strong>(i)</strong>.</li>
              <li>Vá em <strong>Notificações</strong>.</li>
              <li>Marque <strong>"Permitir pop-up"</strong> (Samsung) ou <strong>"Notificações flutuantes"</strong> (Xiaomi/Motorola).</li>
            </ol>
          </div>

          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center gap-2 text-white font-bold text-xs">
              <span className="text-base">🍏</span>
              <span>3. Como Instalar no iPhone (iOS):</span>
            </div>
            <ol className="text-xs text-text-muted space-y-1 list-decimal list-inside leading-relaxed">
              <li>Abra o site no <strong>Safari</strong> do seu iPhone.</li>
              <li>Toque no botão de <strong>Compartilhar</strong> (quadrado com seta).</li>
              <li>Role para baixo e selecione <strong>"Adicionar à Tela de Início"</strong>.</li>
              <li>Abra o app criado na tela inicial e toque em <strong>"Ativar Notificações"</strong>.</li>
            </ol>
          </div>
        </div>
      </section>

      <hr className="border-border/50" />

      {/* Machine / Cost Settings */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="glass p-10 rounded-[40px] space-y-8 h-fit">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/10 text-white rounded-2xl">
              <SettingsIcon size={24} />
            </div>
            <div>
              <h3 className="text-xl font-bold">Configurações de Produção</h3>
              <p className="text-xs text-text-muted">Ajuste os valores base para cálculo de custos e metas.</p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-muted px-1">Valor da Hora Máquina (R$)</label>
              <div className="relative group">
                 <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted font-bold group-focus-within:text-accent-cyan">R$</span>
                 <input 
                    type="number" 
                    value={costPerHour}
                    onChange={(e) => setCostPerHour(e.target.value)}
                    className="w-full bg-white/5 border border-border px-12 py-3.5 rounded-2xl outline-none focus:border-accent-cyan/50 focus:bg-white/[0.08] transition-all text-white font-bold" 
                  />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-text-muted px-1">Horas Planejadas por Dia (Meta OEE)</label>
              <div className="relative group">
                 <Clock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-accent-cyan" />
                 <input 
                    type="number" 
                    value={plannedHours}
                    onChange={(e) => setPlannedHours(e.target.value)}
                    className="w-full bg-white/5 border border-border px-12 py-3.5 rounded-2xl outline-none focus:border-accent-cyan/50 focus:bg-white/[0.08] transition-all text-white font-bold" 
                  />
              </div>
            </div>

            <button 
              onClick={handleSaveSettings}
              disabled={loading}
              className="flex items-center justify-center gap-2 w-full py-4 bg-accent-cyan text-black rounded-2xl hover:scale-[1.02] active:scale-95 transition-all font-black uppercase tracking-widest text-xs shadow-lg shadow-accent-cyan/20 disabled:opacity-50"
            >
               <Save size={18} /> {loading ? 'Salvando...' : 'Salvar Parâmetros'}
            </button>

            {status && (
              <div className={`flex items-center gap-2 p-3 rounded-xl text-xs font-bold border animate-in fade-in duration-300 ${status.type === 'success' ? 'bg-accent-success/10 border-accent-success/30 text-accent-success' : 'bg-accent-danger/10 border-accent-danger/30 text-accent-danger'}`}>
                {status.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                {status.message}
              </div>
            )}
          </div>
        </div>

        <div className="glass p-10 rounded-[40px] space-y-6 h-fit bg-gradient-to-bl from-white/5 to-transparent">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-white/10 text-white rounded-2xl">
               <ShieldCheck size={24} />
            </div>
            <h3 className="text-xl font-bold">Segurança e Dados</h3>
          </div>
          
          <div className="space-y-4">
             <div className="flex flex-col gap-2 p-4 bg-white/5 rounded-2xl border border-border/50">
                <div className="space-y-0.5 mb-2">
                   <div className="text-sm font-bold text-white">Endpoint de Webhook</div>
                   <div className="text-[10px] font-medium text-text-muted">URL para receber POST quando um job terminar</div>
                </div>
                <div className="relative group">
                   <input 
                     type="url"
                     value={webhookUrl}
                     onChange={(e) => setWebhookUrl(e.target.value)}
                     placeholder="https://seu-erp.com.br/api/mach3-webhook"
                     className="w-full bg-white/5 border border-border px-4 py-3 rounded-xl outline-none focus:border-accent-cyan/50 focus:bg-white/[0.08] transition-all text-white text-sm font-medium"
                   />
                </div>
                <button 
                  onClick={handleSaveSettings}
                  disabled={loading}
                  className="mt-2 w-full py-3 bg-white/10 hover:bg-white/20 text-white rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
                >
                  Salvar Webhook
                </button>
             </div>
             
             <div className="bg-accent-blue/10 border border-accent-blue/30 rounded-2xl p-6 flex gap-4">
               <Info size={24} className="text-accent-blue shrink-0" />
               <p className="text-xs text-accent-blue leading-relaxed font-semibold">
                 Seus dados estão protegidos por criptografia AES-256 e backups diários automáticos. Os logs do Mach3 são transmitidos de forma segura via porta 3000.
               </p>
             </div>
          </div>
        </div>
      </section>

      {/* Subscription & Payment Management Modal */}
      <ManagePaymentModal 
        isOpen={isManagePaymentOpen} 
        onClose={() => setIsManagePaymentOpen(false)} 
        user={user} 
        onRefresh={onRefresh} 
      />
    </div>
  );
}
