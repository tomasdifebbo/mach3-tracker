import React, { useState, useRef, useEffect } from 'react';
import { clsx } from 'clsx';
import { extractProjectName } from '../utils/tenantUtils';
import { 
  Filter, 
  Download, 
  Trash2, 
  ChevronDown,
  Search,
  Calendar,
  Layers,
  FileText,
  FileDown,
  Check,
  X,
  PlusCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { api } from '../services/api';
import { generateProductionReport } from '../utils/generateReport';
import { calculateInsumo } from '../utils/insumoCalculator';

const formatCurrency = (val) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
const formatTime = (iso) => iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-';
const formatDate = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR') : '-';

export function History({ jobs = [], materials = [], onRefresh, user }) {
  const costPerHour = user?.settings?.costPerHour || 50;
  const userCompanyRole = localStorage.getItem('mach3_device_role') || user?.company_role || 'gerente';
  const canEditOperator = userCompanyRole === 'gerente' || userCompanyRole === 'encarregado' || user?.role === 'admin';
  const [searchTerm, setSearchTerm] = useState('');
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [, setShowPdfMenu] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const pdfMenuRef = useRef(null);
  const [editingJobId, setEditingJobId] = useState(null);
  const [editingValue, setEditingValue] = useState('');
  
  // Operator & Quantity Editing States
  const [operatorsList, setOperatorsList] = useState([]);
  const [editingOperatorJobId, setEditingOperatorJobId] = useState(null);
  const [customOperatorValue, setCustomOperatorValue] = useState('');
  const [isCustomOperatorInput, setIsCustomOperatorInput] = useState(false);
  const [editingQtyJobId, setEditingQtyJobId] = useState(null);
  const [editingQtyValue, setEditingQtyValue] = useState('1');

  useEffect(() => {
    const fetchOperators = async () => {
      try {
        const list = await api.getOperators();
        if (Array.isArray(list)) setOperatorsList(list);
      } catch (err) {
        console.error('Failed to load operators list:', err);
      }
    };
    fetchOperators();
  }, []);

  const handleUpdateProjectName = async (job, newName) => {
    try {
      const targetIds = job.ids || [job.id];
      for (const id of targetIds) {
        await api.patch(`/jobs/${id}`, { folder: newName });
      }
      setEditingJobId(null);
      onRefresh();
    } catch {
      alert('Erro ao atualizar nome do projeto');
    }
  };

  const handleUpdateOperatorName = async (job, newOperatorName) => {
    try {
      const targetIds = job.ids || [job.id];
      for (const id of targetIds) {
        await api.patch(`/jobs/${id}`, { operator_name: newOperatorName });
      }
      setEditingOperatorJobId(null);
      setIsCustomOperatorInput(false);
      if (onRefresh) onRefresh();
    } catch {
      alert('Erro ao atualizar operador do job');
    }
  };

  const handleUpdateQuantity = async (job, newQuantity) => {
    try {
      const qtyNum = parseInt(newQuantity);
      if (isNaN(qtyNum) || qtyNum < 0) return;
      const targetIds = job.ids || [job.id];

      const mat = materials.find(m => String(m.id) === String(job.material_id) || (job.material_name && m.name.toLowerCase() === job.material_name.toLowerCase()));
      
      let unitInsumoCost = 0;
      if (mat) {
        const insumo = calculateInsumo({
          durationMinutes: (job.duration_minutes || 0) / (job.count || targetIds.length || 1),
          pricePerM2: mat.price || 0,
          maxXMm: job.max_x,
          maxYMm: job.max_y,
          boundingAreaM2: job.bounding_area_m2,
          sheetWidthMm: mat.sheet_width_mm,
          sheetHeightMm: mat.sheet_height_mm
        });
        unitInsumoCost = insumo.totalCost;
      } else if (job.material_price && (job.quantity || 1) > 0) {
        unitInsumoCost = job.material_price / (job.quantity || 1);
      }

      if (targetIds.length === 1) {
        await api.patch(`/jobs/${targetIds[0]}`, { 
          quantity: qtyNum,
          material_price: unitInsumoCost * qtyNum 
        });
      } else {
        const baseQty = Math.floor(qtyNum / targetIds.length);
        const remainder = qtyNum % targetIds.length;
        for (let i = 0; i < targetIds.length; i++) {
          const runQty = Math.max(1, baseQty + (i < remainder ? 1 : 0));
          await api.patch(`/jobs/${targetIds[i]}`, { 
            quantity: runQty,
            material_price: unitInsumoCost * runQty 
          });
        }
      }
      setEditingQtyJobId(null);
      if (onRefresh) onRefresh();
    } catch {
      alert('Erro ao atualizar quantidade do job');
    }
  };

  // Close PDF menu on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(e.target)) {
        setShowPdfMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleExportPdf = async (filterType) => {
    setExportingPdf(true);
    setShowPdfMenu(false);
    try {
      const routerStatusLog = await api.getRouterStatusLog();
      const maintenanceSchedule = await api.getMaintenance();
      const operators = await api.getOperators();
      const operatorTimeLogs = await api.getOperatorTimeLogs();
      generateProductionReport({ 
        jobs, 
        user, 
        filterType, 
        routerStatusLog, 
        maintenanceSchedule, 
        operators: Array.isArray(operators) ? operators : [],
        operatorTimeLogs: Array.isArray(operatorTimeLogs) ? operatorTimeLogs : []
      });
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      alert('Erro ao gerar PDF: ' + err.message);
    }
    setExportingPdf(false);
  };
  
  const [isConsolidated, setIsConsolidated] = useState(true);
  const [expandedGroupIds, setExpandedGroupIds] = useState(new Set());

  const toggleExpandGroup = (groupId) => {
    setExpandedGroupIds(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  // Classifica execuções do mesmo arquivo pela regra de > 80% do tempo previsto:
  // dur > previsto * 0.80 => +1 unidade válida; caso contrário => Erro (0 unidades)
  const classifyRunsByAvgDuration = (runs) => {
    const getRunDur = (j) => {
      const d = parseFloat(j.duration_minutes);
      if (!isNaN(d) && d > 0) return d;
      if (j.start_time && j.end_time) {
        return Math.max(0, (new Date(j.end_time) - new Date(j.start_time)) / 60000);
      }
      return 0;
    };

    const getRealEst = (j) => {
      const e = parseFloat(j?.estimated_minutes) || 0;
      if (e <= 0) return 0;
      const isLaser = String(j?.router_name || '').toLowerCase().includes('laser');
      if (isLaser && Math.abs(e - 5.5) < 0.01) return 0;
      return e;
    };

    const chronological = [...runs].sort((a, b) => new Date(a.start_time || 0) - new Date(b.start_time || 0));
    const finished = chronological.filter(r => r.end_time || parseFloat(r.duration_minutes) > 0);
    const groupEst = chronological.map(getRealEst).find(v => v > 0) || 0;
    const durs = finished.map(getRunDur).filter(d => d > 0);
    const maxDur = durs.length > 0 ? Math.max(...durs) : 0;

    const validDurs = [];
    const annotatedById = new Map();
    let validIndex = 0;

    for (const r of chronological) {
      const dur = getRunDur(r);
      if (!r.end_time && dur <= 0) {
        annotatedById.set(r.id, { ...r, _dur: 0, isOpError: false, isValidCut: false, isActiveRun: true, effectiveQuantity: 0 });
        continue;
      }
      const runEst = getRealEst(r);
      const currentAvg = validDurs.length > 0
        ? (validDurs.reduce((a, b) => a + b, 0) / validDurs.length)
        : maxDur;
      const expectedRef = runEst > 0 ? runEst : (groupEst > 0 ? groupEst : currentAvg);

      // Regra universal: demorou mais de 80% do tempo previsto => +1 unidade; caso contrário => Erro (0 unidades)
      const isValidCut = expectedRef > 0 ? (dur > expectedRef * 0.80) : (dur > 0);
      const isShortError = !isValidCut;
      const pctOfExpected = expectedRef > 0 ? Math.round((dur / expectedRef) * 100) : 100;

      if (isShortError) {
        annotatedById.set(r.id, {
          ...r,
          _dur: dur,
          isOpError: true,
          isValidCut: false,
          effectiveQuantity: 0,
          quantity: 0,
          pctOfExpected,
          expectedMinutes: Math.round(expectedRef * 10) / 10
        });
      } else {
        validIndex += 1;
        const unitQty = Math.max(1, parseInt(r.quantity, 10) || 1);
        annotatedById.set(r.id, {
          ...r,
          _dur: dur,
          isOpError: false,
          isValidCut: true,
          effectiveQuantity: unitQty,
          quantity: unitQty,
          pctOfExpected,
          validCutNumber: validIndex,
          expectedMinutes: Math.round(expectedRef * 10) / 10
        });
        if (dur > 0) validDurs.push(dur);
      }
    }

    const avgValidMinutes = validDurs.length > 0
      ? Math.round((validDurs.reduce((a, b) => a + b, 0) / validDurs.length) * 10) / 10
      : Math.round((groupEst || maxDur) * 10) / 10;

    return { annotatedById, avgValidMinutes };
  };

  // Helper to group jobs by File + Folder + Day (or return all individual cuts if not consolidated)
  const consolidateJobs = (jobList) => {
    const rawGroups = jobList.reduce((acc, j) => {
      const dateKey = j.start_time ? new Date(j.start_time).toLocaleDateString('en-CA') : 'und';
      const key = `${j.file_name}-${j.folder}-${dateKey}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(j);
      return acc;
    }, {});

    if (!isConsolidated) {
      const annotatedAll = [];
      Object.values(rawGroups).forEach(runs => {
        const { annotatedById, avgValidMinutes } = classifyRunsByAvgDuration(runs);
        runs.forEach(r => {
          const ann = annotatedById.get(r.id) || r;
          annotatedAll.push({
            ...ann,
            count: ann.isValidCut ? 1 : 0,
            validCount: ann.isValidCut ? 1 : 0,
            errorCount: ann.isOpError ? 1 : 0,
            hasOpError: Boolean(ann.isOpError),
            quantity: ann.isValidCut ? (ann.effectiveQuantity || 1) : 0,
            avgValidMinutes
          });
        });
      });
      return annotatedAll.sort((a, b) => new Date(b.start_time) - new Date(a.start_time));
    }

    const groups = {};
    Object.entries(rawGroups).forEach(([key, runs]) => {
      const { annotatedById, avgValidMinutes } = classifyRunsByAvgDuration(runs);
      const annotatedRuns = runs
        .map(r => annotatedById.get(r.id) || r)
        .sort((a, b) => new Date(b.start_time) - new Date(a.start_time));

      const validRuns = annotatedRuns.filter(r => r.isValidCut);
      const errorRuns = annotatedRuns.filter(r => r.isOpError);
      const activeRuns = annotatedRuns.filter(r => r.isActiveRun);
      const newest = annotatedRuns[0];
      const oldest = annotatedRuns[annotatedRuns.length - 1];

      const validDuration = validRuns.reduce((sum, r) => sum + Math.max(0, r._dur || 0), 0);
      const allDuration = annotatedRuns.reduce((sum, r) => sum + Math.max(0, r._dur || 0), 0);
      const effectiveValidCount = validRuns.length;
      const effectiveQty = validRuns.reduce((sum, r) => sum + (r.effectiveQuantity || 1), 0);

      groups[key] = {
        ...newest,
        groupKey: key,
        duration_minutes: validRuns.length > 0 ? validDuration : allDuration,
        total_raw_duration_minutes: allDuration,
        count: effectiveValidCount,
        rawCount: annotatedRuns.length,
        validCount: effectiveValidCount,
        errorCount: errorRuns.length,
        hasOpError: errorRuns.length > 0,
        isOpError: effectiveValidCount === 0 && errorRuns.length > 0 && activeRuns.length === 0,
        avgValidMinutes,
        quantity: effectiveQty,
        ids: annotatedRuns.map(r => r.id),
        allRuns: annotatedRuns,
        first_start_time: oldest?.start_time || newest?.start_time,
        isSomeActive: activeRuns.length > 0
      };
    });

    return Object.values(groups).sort((a, b) => new Date(b.start_time) - new Date(a.start_time));
  };
  const [selectedRouter, setSelectedRouter] = useState('all');
  const [selectedDateRange, setSelectedDateRange] = useState('all');
  const [selectedSpecificDate, setSelectedSpecificDate] = useState('');
  const [selectedOperator, setSelectedOperator] = useState('all');
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 40;

  const availableRouters = Array.from(new Set(jobs.map(j => j.router_name).filter(Boolean)));
  const availableOperators = Array.from(new Set(jobs.map(j => j.operator_name).filter(Boolean)));

  const activeFilterCount = (selectedRouter !== 'all' ? 1 : 0) + 
                            (selectedDateRange !== 'all' ? 1 : 0) + 
                            (selectedSpecificDate ? 1 : 0) + 
                            (selectedOperator !== 'all' ? 1 : 0) + 
                            (searchTerm.trim() ? 1 : 0);

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedRouter('all');
    setSelectedDateRange('all');
    setSelectedSpecificDate('');
    setSelectedOperator('all');
    setCurrentPage(1);
  };

  const filteredJobs = consolidateJobs(jobs).filter(j => {
    const matchesText = !searchTerm || 
      j.file_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      j.folder?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesRouter = selectedRouter === 'all' || 
      (j.router_name && j.router_name.toLowerCase().includes(selectedRouter.toLowerCase()));

    const matchesOperator = selectedOperator === 'all' || 
      (j.operator_name && j.operator_name.toLowerCase() === selectedOperator.toLowerCase());

    let matchesDate = true;
    if (selectedSpecificDate && j.start_time) {
      const d = new Date(j.start_time);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const jobDateStr = `${year}-${month}-${day}`;
      matchesDate = jobDateStr === selectedSpecificDate;
    } else if (selectedDateRange !== 'all' && j.start_time) {
      const jobDate = new Date(j.start_time);
      const now = new Date();
      if (selectedDateRange === 'today') {
        matchesDate = jobDate.toDateString() === now.toDateString();
      } else if (selectedDateRange === 'yesterday') {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        matchesDate = jobDate.toDateString() === yesterday.toDateString();
      } else if (selectedDateRange === '7days') {
        const diffDays = (now - jobDate) / (1000 * 3600 * 24);
        matchesDate = diffDays <= 7;
      } else if (selectedDateRange === '30days') {
        const diffDays = (now - jobDate) / (1000 * 3600 * 24);
        matchesDate = diffDays <= 30;
      }
    }

    return matchesText && matchesRouter && matchesOperator && matchesDate;
  });

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const paginatedJobs = filteredJobs.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    const start = Math.max(2, safePage - 2);
    const end = Math.min(totalPages - 1, safePage + 2);
    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < totalPages - 1) pages.push('...');
    pages.push(totalPages);
    return pages;
  };

  const handleExportCSV = () => {
    const headers = ['ID', 'Arquivo', 'Projeto', 'Router', 'Operador', 'Quantidade', 'Status', 'Inicio', 'Fim', 'Duracao (min)', 'Material', 'm2 Utilizado', 'Custo (R$)', 'Data'];
    const rows = filteredJobs.map(j => {
      const mat = materials.find(m => m.id === j.material_id);
      const qty = j.quantity ?? 0;
      const statusLabel = j.isSomeActive || !j.end_time ? 'Em andamento' : (qty > 0 ? 'Concluido' : 'Erro (<80% previsto)');
      const ins = mat ? calculateInsumo({
        durationMinutes: j.duration_minutes || 0,
        pricePerM2: mat.price || 0,
        maxXMm: j.max_x,
        maxYMm: j.max_y,
        boundingAreaM2: j.bounding_area_m2,
        sheetWidthMm: mat.sheet_width_mm,
        sheetHeightMm: mat.sheet_height_mm
      }) : null;
      return [
        j.id,
        j.file_name,
        extractProjectName(j.folder, '-', j.file_path),
        j.router_name || 'Central',
        j.operator_name || 'Desconhecido',
        qty,
        statusLabel,
        formatTime(j.start_time),
        j.end_time ? formatTime(j.end_time) : 'Ativo',
        (j.duration_minutes || 0).toFixed(2),
        j.material_name || '-',
        ins ? (ins.areaM2 * qty).toFixed(4) : '-',
        (((j.duration_minutes || 0) / 60 * costPerHour) + (qty > 0 ? (j.material_price || 0) : 0)).toFixed(2),
        formatDate(j.start_time)
      ];
    });

    const escapeCSV = (val) => {
      const str = String(val);
      return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" 
      + headers.join(",") + "\n"
      + rows.map(e => e.map(escapeCSV).join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `relatorio_mach3_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async (job) => {
    setDeletingId(job.id);
    try {
      // If consolidated, delete all IDs in the group
      const targetIds = job.ids || [job.id];
      for (const id of targetIds) {
        await api.deleteJob(id);
      }
      onRefresh();
      setConfirmDeleteId(null);
    } catch {
      alert('Erro ao excluir jobs');
    }
    setDeletingId(null);
  };

  const handleUpdateMaterial = async (job, mat) => {
    try {
      let payload = {
        material_id: null,
        material_name: null,
        material_price: 0
      };

      if (mat) {
        const insumo = calculateInsumo({
          durationMinutes: job.duration_minutes || 0,
          pricePerM2: mat.price || 0,
          maxXMm: job.max_x,
          maxYMm: job.max_y,
          boundingAreaM2: job.bounding_area_m2,
          sheetWidthMm: mat.sheet_width_mm,
          sheetHeightMm: mat.sheet_height_mm
        });

        payload = {
          material_id: mat.id,
          material_name: mat.name,
          material_price: insumo.totalCost * (job.quantity || 1)
        };
      }

      // Update all IDs if consolidated
      const targetIds = job.ids || [job.id];
      for (const id of targetIds) {
        await api.updateJobMaterial(id, payload);
      }
      setActiveDropdown(null);
      onRefresh();
    } catch {
      alert('Erro ao atualizar material');
    }
  };

  const handleCreateKanbanFromJob = async (job) => {
    try {
      await api.post('/kanban', {
        title: job.file_name,
        machine: job.router_name || 'Router CNC',
        operator: job.operator_name || 'Operador',
        priority: 'alta',
        column_id: 'doing',
        date: new Date().toISOString().split('T')[0]
      });
      alert(`Serviço "${job.file_name}" adicionado com sucesso como Ordem de Serviço no Kanban!`);
      if (onRefresh) onRefresh();
    } catch (err) {
      alert('Erro ao criar O.S. a partir do log: ' + err.message);
    }
  };

  return (
    <div className="p-3 md:p-5 space-y-3 md:space-y-4 max-w-full">
      {/* Filters Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 glass p-3 rounded-xl relative z-10">
          <div className="flex items-center gap-2 md:gap-4 flex-1 w-full md:min-w-[300px]">
            <div className="flex items-center gap-2 bg-white/5 border border-border px-4 py-2 rounded-xl focus-within:border-accent-cyan/50 flex-1">
              <Search size={18} className="text-text-muted" />
              <input 
                type="text" 
                placeholder="Filtrar por nome do arquivo ou projeto..." 
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                className="bg-transparent border-none outline-none text-sm w-full text-white placeholder-text-muted"
              />
              {searchTerm && (
                <button onClick={() => { setSearchTerm(''); setCurrentPage(1); }} className="text-text-muted hover:text-white">
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2 bg-white/5 border border-border px-3 py-2 rounded-xl focus-within:border-accent-cyan/50">
              <Calendar size={15} className="text-accent-cyan shrink-0" />
              <input 
                type="date" 
                value={selectedSpecificDate}
                onChange={(e) => {
                  setSelectedSpecificDate(e.target.value);
                  if (e.target.value) setSelectedDateRange('all');
                  setCurrentPage(1);
                }}
                title="Filtrar por data/dia específico"
                className="bg-transparent border-none outline-none text-xs text-white [color-scheme:dark] cursor-pointer"
              />
              {selectedSpecificDate && (
                <button 
                  onClick={() => setSelectedSpecificDate('')} 
                  title="Limpar data"
                  className="text-text-muted hover:text-white ml-0.5 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button 
              onClick={() => setShowFilterPanel(!showFilterPanel)}
              className={clsx(
                "flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer",
                showFilterPanel || activeFilterCount > 0
                  ? "bg-accent-cyan/20 border-accent-cyan text-accent-cyan shadow-lg shadow-accent-cyan/10"
                  : "bg-white/5 border-border text-text-muted hover:text-white"
              )}
            >
              <Filter size={18} />
              <span className="hidden sm:inline">Filtros</span>
              {activeFilterCount > 0 && (
                <span className="bg-accent-cyan text-black text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button 
              onClick={() => { setIsConsolidated(!isConsolidated); setCurrentPage(1); }}
              className={clsx(
                "flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                isConsolidated
                  ? "bg-purple-500/20 border-purple-500/50 text-purple-300 shadow-lg shadow-purple-500/10"
                  : "bg-accent-cyan/20 border-accent-cyan text-accent-cyan shadow-lg shadow-accent-cyan/10"
              )}
              title={isConsolidated ? "Clique para ver corte a corte individual com início e término" : "Clique para consolidar cortes repetidos"}
            >
              <Layers size={16} />
              <span className="hidden sm:inline">{isConsolidated ? "Repetidos Agrupados" : "Todos os Cortes (Detalhado)"}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 md:gap-3 justify-between w-full md:w-auto">
            <button 
              onClick={handleExportCSV}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-3 md:px-5 py-2 md:py-2.5 bg-white/5 border border-border text-white font-black uppercase tracking-widest text-[10px] md:text-[11px] rounded-xl hover:bg-white/10 hover:scale-105 active:scale-95 transition-all"
            >
              <Download size={16} /> CSV
            </button>
            <button 
              onClick={() => handleExportPdf('all')}
              disabled={exportingPdf}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-3 md:px-5 py-2 md:py-2.5 bg-gradient-to-r from-accent-blue to-accent-cyan text-white font-black uppercase tracking-widest text-[10px] md:text-[11px] rounded-xl hover:scale-105 active:scale-95 transition-all shadow-lg shadow-accent-cyan/20 disabled:opacity-50"
            >
              <FileDown size={16} />
              {exportingPdf ? 'Gerando...' : 'Exportar PDF'}
            </button>
          </div>
        </div>

        {/* Active Specific Date Pill */}
        {selectedSpecificDate && (
          <div className="flex items-center gap-2 px-3.5 py-1.5 bg-accent-cyan/10 border border-accent-cyan/30 rounded-xl text-xs text-accent-cyan w-fit font-bold animate-in fade-in duration-200">
            <Calendar size={14} />
            <span>Filtrando dia: <strong className="text-white">{new Date(selectedSpecificDate + 'T12:00:00').toLocaleDateString('pt-BR')}</strong> ({filteredJobs.length} {filteredJobs.length === 1 ? 'corte' : 'cortes'})</span>
            <button onClick={() => setSelectedSpecificDate('')} title="Remover filtro de dia" className="hover:text-white ml-1 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Collapsible Filter Panel */}
        {showFilterPanel && (
          <Motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="glass p-4 rounded-2xl border border-accent-cyan/30 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 items-end animate-in fade-in duration-200"
          >
            {/* Filter 1: Machine / Router */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-accent-cyan flex items-center gap-1.5">
                <Layers size={12} /> Máquina / Router
              </label>
              <select
                value={selectedRouter}
                onChange={(e) => { setSelectedRouter(e.target.value); setCurrentPage(1); }}
                className="w-full bg-slate-900 border border-border rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-accent-cyan cursor-pointer"
              >
                <option value="all">Todas as Máquinas</option>
                {availableRouters.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            {/* Filter 2: Specific Day (Data / Dia) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase tracking-widest text-accent-cyan flex items-center gap-1.5">
                  <Calendar size={12} /> Dia Específico
                </label>
                {selectedSpecificDate && (
                  <button 
                    onClick={() => setSelectedSpecificDate('')}
                    className="text-[10px] text-accent-cyan hover:underline cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
              <input
                type="date"
                value={selectedSpecificDate}
                onChange={(e) => {
                  setSelectedSpecificDate(e.target.value);
                  if (e.target.value) setSelectedDateRange('all');
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-900 border border-border rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-accent-cyan cursor-pointer [color-scheme:dark]"
              />
            </div>

            {/* Filter 3: Date Range */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-accent-cyan flex items-center gap-1.5">
                <Calendar size={12} /> Período Rápido
              </label>
              <select
                value={selectedDateRange}
                onChange={(e) => {
                  setSelectedDateRange(e.target.value);
                  if (e.target.value !== 'all') setSelectedSpecificDate('');
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-900 border border-border rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-accent-cyan cursor-pointer"
              >
                <option value="all">Todo o Histórico</option>
                <option value="today">Somente Hoje</option>
                <option value="yesterday">Ontem</option>
                <option value="7days">Últimos 7 Dias</option>
                <option value="30days">Últimos 30 Dias</option>
              </select>
            </div>

            {/* Filter 4: Operator */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-accent-cyan flex items-center gap-1.5">
                <FileText size={12} /> Operador
              </label>
              <select
                value={selectedOperator}
                onChange={(e) => { setSelectedOperator(e.target.value); setCurrentPage(1); }}
                className="w-full bg-slate-900 border border-border rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-accent-cyan cursor-pointer"
              >
                <option value="all">Todos os Operadores</option>
                {availableOperators.map(op => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
            </div>

            {/* Reset Button */}
            <div>
              <button
                onClick={resetFilters}
                disabled={activeFilterCount === 0}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-white/5 border border-border hover:bg-red-500/20 hover:border-red-500/50 hover:text-red-400 text-text-muted rounded-xl text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <X size={14} /> Limpar Filtros
              </button>
            </div>
          </Motion.div>
        )}
      </div>

      {/* Table Container */}
      <div className="glass rounded-2xl overflow-hidden border border-border/40 backdrop-blur-xl shadow-xl">
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-text-muted text-[9px] font-black uppercase tracking-wider border-b border-border">
                <th className="px-3 py-2.5">Arquivo</th>
                <th className="px-2 py-2.5 min-w-[130px]">Projeto</th>
                <th className="px-2 py-2.5">Router</th>
                <th className="px-2 py-2.5">Operador</th>
                <th className="px-1.5 py-2.5 text-center">Qtd</th>
                <th className="px-2 py-2.5">Cronograma</th>
                <th className="px-2 py-2.5 text-center">Duração</th>
                <th className="px-2 py-2.5 text-center">Insumo</th>
                <th className="px-2 py-2.5 text-center">m²</th>
                <th className="px-2 py-2.5 text-right">Custo Estimado</th>
                <th className="px-2 py-2.5 text-center">Data</th>
                <th className="px-2.5 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {paginatedJobs.map((job) => {
                const mat = materials.find(m => String(m.id) === String(job.material_id) || (job.material_name && m.name.toLowerCase() === job.material_name.toLowerCase()));
                let effectiveMaterialCost = job.material_price || 0;
                let effectiveAreaM2 = 0;

                if (mat) {
                  const ins = calculateInsumo({
                    durationMinutes: job.duration_minutes || 0,
                    pricePerM2: mat.price || 0,
                    maxXMm: job.max_x,
                    maxYMm: job.max_y,
                    boundingAreaM2: job.bounding_area_m2,
                    sheetWidthMm: mat.sheet_width_mm,
                    sheetHeightMm: mat.sheet_height_mm
                  });
                  const effQty = job.quantity ?? 0;
                  effectiveAreaM2 = ins.areaM2 * effQty;
                  effectiveMaterialCost = ins.totalCost * effQty;
                } else if (job.material_price && (job.quantity ?? 0) > 0) {
                  effectiveMaterialCost = job.material_price;
                } else if ((job.quantity ?? 0) === 0) {
                  effectiveMaterialCost = 0;
                }

                const isGroupExpanded = expandedGroupIds.has(job.groupKey || job.id);

                return (
                <React.Fragment key={job.groupKey || job.id}>
                <tr className="border-b border-border/30 hover:bg-white/5 transition-colors group">
                  <td className="px-3 py-2 min-w-[140px] max-w-[210px]">
                    <div className="flex flex-col">
                      <div className="flex items-start gap-1 justify-between">
                        <span className="font-bold text-white text-xs truncate block" title={job.file_name}>
                          {job.file_name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {job.count > 1 && (
                            <button
                              type="button"
                              onClick={() => toggleExpandGroup(job.groupKey || job.id)}
                              className="text-[8px] bg-accent-blue/20 hover:bg-accent-blue/30 text-accent-blue border border-accent-blue/30 px-1 py-0.2 rounded font-black tracking-tighter shrink-0 cursor-pointer flex items-center gap-0.5 transition-all"
                              title="Cortes concluídos dentro do tempo médio. Clique para ver cada início e término individual"
                            >
                              <span>{job.count}X</span>
                              <ChevronDown size={10} className={clsx("transition-transform", isGroupExpanded && "rotate-180")} />
                            </button>
                          )}
                          {(job.hasOpError || job.isOpError) && (
                            <button
                              type="button"
                              onClick={() => isConsolidated && job.allRuns?.length > 1 && toggleExpandGroup(job.groupKey || job.id)}
                              className="text-[8px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/40 px-1 py-0.2 rounded font-black tracking-tight shrink-0 cursor-pointer flex items-center gap-0.5 transition-all"
                              title={
                                job.errorCount > 0
                                  ? `⚠️ Erro: ${job.errorCount} corte(s) abaixo ou igual a 80% do tempo previsto (~${Math.round(job.expectedMinutes || job.estimated_minutes || job.avgValidMinutes || 0)} min) não contabilizado(s) como unidade. Clique para expandir.`
                                  : `⚠️ Erro: corte durou ${Math.round(job.duration_minutes || 0)} min (≤ 80% do previsto de ~${Math.round(job.expectedMinutes || job.avgValidMinutes || job.estimated_minutes || 0)} min) — 0 UN.`
                              }
                            >
                              <AlertTriangle size={9} className="text-amber-400 shrink-0" />
                              <span>{job.errorCount > 1 ? `${job.errorCount}x Erro` : 'Erro Op.'}</span>
                              {isConsolidated && job.allRuns?.length > 1 && job.count <= 1 && (
                                <ChevronDown size={9} className={clsx("transition-transform", isGroupExpanded && "rotate-180")} />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-[8px] text-text-muted opacity-40 font-mono tracking-wider">
                        ID: #{job.id}
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2 min-w-[130px] max-w-[220px]">
                    {(() => {
                      const projectName = extractProjectName(job.folder, 'Produção Geral', job.file_path);
                      
                      const isEditing = editingJobId === job.id;
                      
                      if (isEditing) {
                        return (
                          <div className="flex items-center gap-1 min-w-[140px]">
                            <input
                              type="text"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              className="bg-black/50 border border-orange-500/40 rounded-lg px-1.5 py-0.5 text-xs text-white focus:outline-none focus:border-orange-500 w-full"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleUpdateProjectName(job, editingValue);
                                } else if (e.key === 'Escape') {
                                  setEditingJobId(null);
                                }
                              }}
                            />
                            <button 
                              onClick={() => handleUpdateProjectName(job, editingValue)}
                              className="p-0.5 hover:bg-white/10 rounded text-accent-success transition-all cursor-pointer"
                              title="Salvar"
                            >
                              <Check size={12} />
                            </button>
                            <button 
                              onClick={() => setEditingJobId(null)}
                              className="p-0.5 hover:bg-white/10 rounded text-accent-danger transition-all cursor-pointer"
                              title="Cancelar"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="flex items-start gap-1 group/proj">
                          <span className="text-[9px] font-black uppercase tracking-wider text-accent-cyan bg-accent-cyan/10 px-2 py-1 rounded border border-accent-cyan/20 whitespace-normal break-words leading-snug inline-block" title={projectName}>
                            {projectName}
                          </span>
                          <button
                            onClick={() => {
                              setEditingJobId(job.id);
                              setEditingValue(projectName);
                            }}
                            className="p-0.5 text-[9px] text-text-muted hover:text-white hover:bg-white/5 rounded opacity-0 group-hover/proj:opacity-100 transition-all cursor-pointer shrink-0 mt-0.5"
                            title="Editar Projeto"
                          >
                            ✏️
                          </button>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${job.router_name?.includes('2') ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : 'bg-orange-500/10 text-orange-400 border-orange-500/20'}`}>
                      {job.router_name || 'Central'}
                    </span>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {canEditOperator && editingOperatorJobId === job.id ? (
                      <div className="flex items-center gap-1 min-w-[140px] relative z-20">
                        {!isCustomOperatorInput ? (
                          <select
                            value={job.operator_name || ''}
                            onChange={(e) => {
                              if (e.target.value === '__custom__') {
                                setIsCustomOperatorInput(true);
                                setCustomOperatorValue(job.operator_name || '');
                              } else {
                                handleUpdateOperatorName(job, e.target.value);
                              }
                            }}
                            className="bg-slate-900 border border-accent-cyan/60 rounded-lg px-1.5 py-0.5 text-xs text-white focus:outline-none focus:border-accent-cyan w-full cursor-pointer shadow-lg shadow-black/50"
                            autoFocus
                          >
                            <option value="" disabled>Operador...</option>
                            {operatorsList.map(op => (
                              <option key={op.id || op.name} value={op.name}>
                                {op.name} {op.shift ? `(${op.shift})` : ''}
                              </option>
                            ))}
                            {job.operator_name && !operatorsList.some(o => o.name === job.operator_name) && (
                              <option value={job.operator_name}>{job.operator_name}</option>
                            )}
                            <option value="__custom__">✏️ Outro...</option>
                          </select>
                        ) : (
                          <div className="flex items-center gap-1 w-full">
                            <input
                              type="text"
                              value={customOperatorValue}
                              onChange={(e) => setCustomOperatorValue(e.target.value)}
                              placeholder="Nome"
                              className="bg-black/70 border border-accent-cyan rounded-lg px-1.5 py-0.5 text-xs text-white focus:outline-none w-full"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleUpdateOperatorName(job, customOperatorValue);
                                } else if (e.key === 'Escape') {
                                  setEditingOperatorJobId(null);
                                  setIsCustomOperatorInput(false);
                                }
                              }}
                            />
                            <button
                              onClick={() => handleUpdateOperatorName(job, customOperatorValue)}
                              className="p-0.5 hover:bg-white/10 rounded text-accent-success transition-all cursor-pointer shrink-0"
                              title="Salvar"
                            >
                              <Check size={12} />
                            </button>
                          </div>
                        )}
                        <button
                          onClick={() => {
                            setEditingOperatorJobId(null);
                            setIsCustomOperatorInput(false);
                          }}
                          className="p-0.5 hover:bg-white/10 rounded text-text-muted hover:text-white transition-all cursor-pointer shrink-0"
                          title="Cancelar"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 group/op">
                        <span 
                          onClick={() => {
                            if (canEditOperator) {
                              setEditingOperatorJobId(job.id);
                              setIsCustomOperatorInput(false);
                            }
                          }}
                          className={clsx(
                            "text-[9px] font-bold text-accent-cyan bg-accent-cyan/10 px-2 py-0.5 rounded-full border border-accent-cyan/20 flex items-center gap-1 w-fit whitespace-nowrap transition-all",
                            canEditOperator && "cursor-pointer hover:bg-accent-cyan/20 hover:border-accent-cyan/40"
                          )}
                          title={canEditOperator ? "Clique para alterar o operador" : undefined}
                        >
                          👤 {job.operator_name || 'Desconhecido'}
                        </span>
                        {canEditOperator && (
                          <button
                            onClick={() => {
                              setEditingOperatorJobId(job.id);
                              setIsCustomOperatorInput(false);
                            }}
                            className="p-0.5 text-[9px] text-text-muted hover:text-white hover:bg-white/5 rounded opacity-0 group-hover/op:opacity-100 transition-all cursor-pointer"
                            title="Alterar Operador"
                          >
                            ✏️
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-1.5 py-2 text-center whitespace-nowrap">
                    {editingQtyJobId === job.id ? (
                      <div className="flex items-center justify-center gap-0.5 min-w-[75px]">
                        <input
                          type="number"
                          min="0"
                          value={editingQtyValue}
                          onChange={(e) => setEditingQtyValue(e.target.value)}
                          className="w-10 bg-slate-900 border border-orange-500 rounded px-1 py-0.5 text-[11px] font-bold text-white text-center outline-none"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleUpdateQuantity(job, editingQtyValue);
                            } else if (e.key === 'Escape') {
                              setEditingQtyJobId(null);
                            }
                          }}
                        />
                        <button
                          onClick={() => handleUpdateQuantity(job, editingQtyValue)}
                          className="p-0.5 hover:bg-white/10 rounded text-accent-success cursor-pointer"
                          title="Salvar"
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-0.5">
                        <span 
                          onClick={() => {
                            if (canEditOperator || job.router_name?.toLowerCase().includes('vacuo') || job.router_name?.toLowerCase().includes('vácuo')) {
                              setEditingQtyJobId(job.id);
                              setEditingQtyValue(String(job.quantity ?? 0));
                            }
                          }}
                          className={clsx(
                            "text-[9px] font-black px-1.5 py-0.5 rounded border transition-all flex items-center gap-0.5 cursor-pointer",
                            ((job.quantity ?? 0) === 0 && !job.isSomeActive && job.end_time)
                              ? "bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30"
                              : (job.router_name?.toLowerCase().includes('vacuo') || job.router_name?.toLowerCase().includes('vácuo'))
                                ? "bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30"
                                : "bg-white/5 text-white border-white/10 hover:border-white/20"
                          )}
                          title={((job.quantity ?? 0) === 0 && !job.isSomeActive && job.end_time)
                            ? "Erro: corte abaixo ou igual a 80% do tempo previsto (0 unidades contabilizadas)"
                            : "Clique para ajustar quantidade"}
                        >
                          {(job.router_name?.toLowerCase().includes('vacuo') || job.router_name?.toLowerCase().includes('vácuo')) && '📦 '}
                          {((job.quantity ?? 0) === 0 && !job.isSomeActive && job.end_time)
                            ? '0 UN · Erro'
                            : `${job.quantity ?? 0} UN`}
                        </span>
                        <button
                          onClick={() => {
                            setEditingQtyJobId(job.id);
                            setEditingQtyValue(String(job.quantity ?? 0));
                          }}
                          className="p-0.5 text-[8px] text-text-muted hover:text-white rounded hover:bg-white/5 cursor-pointer"
                          title="Ajustar Quantidade"
                        >
                          ✏️
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-semibold text-white/80">{formatTime(job.start_time)} {job.end_time && `→ ${formatTime(job.end_time)}`}</span>
                      {job.count > 1 && (
                        <span className="text-[8px] text-text-muted opacity-70">
                          1º corte: {formatTime(job.first_start_time)}
                        </span>
                      )}
                      {job.isSomeActive && <span className="text-[8px] text-accent-success font-black animate-pulse">EM ANDAMENTO</span>}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center whitespace-nowrap">
                    <div className="text-[9px] font-mono font-black text-white bg-white/5 py-0.5 px-1.5 rounded w-fit mx-auto border border-white/5 shadow-inner">
                      {Math.floor(job.duration_minutes)} MIN
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center relative overflow-visible whitespace-nowrap">
                    <div className="flex flex-col items-center gap-0.5">
                      <button 
                        onClick={() => setActiveDropdown(activeDropdown === job.id ? null : job.id)}
                        className="text-[9px] font-black uppercase tracking-wider py-0.5 px-1.5 rounded border border-border bg-white/5 hover:border-accent-cyan transition-all text-text-muted hover:text-white flex items-center gap-1 mx-auto shadow-sm whitespace-nowrap"
                      >
                        {job.material_name || 'Vincular'} <ChevronDown size={10} className={activeDropdown === job.id ? "rotate-180 transition-transform" : "transition-transform"} />
                      </button>
                      {job.material_name && (
                        <span className="text-[8px] font-mono text-accent-cyan/80 font-bold bg-accent-cyan/10 px-1 py-0.2 rounded">
                          {formatCurrency(effectiveMaterialCost)}
                        </span>
                      )}
                    </div>
                    
                    <AnimatePresence>
                      {activeDropdown === job.id && (
                        <Motion.div 
                          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                          className="absolute left-1/2 -translate-x-1/2 mt-2 w-52 glass border border-border rounded-2xl shadow-2xl z-[100] p-1.5"
                        >
                          <button 
                            onClick={() => handleUpdateMaterial(job, null)}
                            className="w-full text-left px-3 py-2 text-[10px] font-black uppercase tracking-widest text-text-muted hover:bg-white/5 hover:text-white rounded-lg transition-all"
                          >
                            × Sem Material
                          </button>
                          {materials.map(m => {
                            const ins = calculateInsumo({
                              durationMinutes: job.duration_minutes || 0,
                              pricePerM2: m.price || 0,
                              maxXMm: job.max_x,
                              maxYMm: job.max_y,
                              boundingAreaM2: job.bounding_area_m2,
                              sheetWidthMm: m.sheet_width_mm,
                              sheetHeightMm: m.sheet_height_mm
                            });
                            const qty = job.quantity || 1;
                            const totalAreaM2 = ins.areaM2 * qty;
                            const totalCost = ins.totalCost * qty;
                            return (
                              <button 
                                key={m.id}
                                onClick={() => handleUpdateMaterial(job, m)}
                                className="w-full text-left px-3 py-2 text-xs font-bold text-white hover:bg-accent-cyan hover:text-black rounded-lg transition-all flex justify-between items-center group"
                              >
                                <span>{m.name}</span>
                                <span className="text-[9px] font-mono text-accent-cyan group-hover:text-black font-black">
                                  {totalAreaM2.toFixed(4)}m² ({formatCurrency(totalCost)})
                                </span>
                              </button>
                            );
                          })}
                        </Motion.div>
                      )}
                    </AnimatePresence>
                  </td>
                  <td className="px-2 py-2 text-center whitespace-nowrap">
                    {effectiveAreaM2 > 0 ? (
                      <span className="text-[11px] font-bold text-accent-cyan">
                        {effectiveAreaM2.toFixed(3)} <span className="text-[9px] text-text-muted">m²</span>
                      </span>
                    ) : (
                      <span className="text-text-muted text-[10px]">-</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right font-black text-white text-[11px] tracking-tight whitespace-nowrap">
                    {formatCurrency(((job.duration_minutes || 0) / 60 * costPerHour) + effectiveMaterialCost)}
                  </td>
                  <td className="px-2 py-2 text-center whitespace-nowrap">
                    <div className="text-[9px] text-text-muted font-bold tracking-wider uppercase text-accent-cyan">
                       {formatDate(job.start_time)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                       {confirmDeleteId === job.id ? (
                        <div className="flex items-center gap-1 animate-in fade-in slide-in-from-right-2">
                          <button 
                            onClick={() => handleDelete(job)}
                            disabled={deletingId === job.id}
                            className="p-1 bg-accent-danger text-white rounded hover:bg-accent-danger/80 transition-all"
                            title="Confirmar exclusão (Todos repetidos)"
                          >
                            <Trash2 size={12} />
                          </button>
                          <button 
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1 py-0.5 bg-white/5 text-text-muted rounded hover:text-white transition-all underline text-[8px] font-bold"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleCreateKanbanFromJob(job)}
                            className="px-1.5 py-0.5 bg-accent-cyan/10 hover:bg-accent-cyan/20 border border-accent-cyan/30 text-accent-cyan rounded text-[9px] font-bold transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title="Adicionar este serviço do log como Ordem de Serviço no Kanban"
                          >
                            <PlusCircle size={10} />
                            <span>O.S.</span>
                          </button>
                          <button 
                            onClick={() => setConfirmDeleteId(job.id)}
                            className="p-1 bg-white/5 border border-border text-text-muted hover:text-white hover:bg-accent-danger/20 hover:border-accent-danger/40 transition-all rounded"
                            title="Excluir do histórico"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
                {isConsolidated && isGroupExpanded && job.allRuns?.length > 1 && (
                  <tr className="bg-slate-900/80 border-b border-border/30">
                    <td colSpan={10} className="p-3 pl-6">
                      <div className="bg-black/40 border border-white/10 rounded-xl p-3 space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-widest text-text-muted flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-accent-cyan font-bold">
                            <Layers size={12} /> Início e Término de Cada Corte ({job.allRuns.length} execuções registradas)
                          </span>
                          <span className="font-mono text-white/80 font-bold">Total: {Math.floor(job.duration_minutes)} MIN</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                          {job.allRuns.map((run, idx) => (
                            <div
                              key={run.id}
                              className={clsx(
                                "rounded-lg p-2.5 flex flex-col gap-1 transition-all border",
                                run.isOpError
                                  ? "bg-amber-500/10 border-amber-500/40 hover:border-amber-400"
                                  : "bg-white/5 border-white/10 hover:border-accent-cyan/30"
                              )}
                            >
                              <div className="flex items-center justify-between gap-1 flex-wrap">
                                <span className={clsx("text-[10px] font-bold flex items-center gap-1", run.isOpError ? "text-amber-400" : "text-accent-blue")}>
                                  {run.isOpError ? (
                                    <>
                                      <AlertTriangle size={11} className="text-amber-400 shrink-0" />
                                      <span>Stop / Erro Operação (ID: #{run.id})</span>
                                    </>
                                  ) : (
                                    <span>Corte #{run.validCutNumber || (job.allRuns.length - idx)} (ID: #{run.id})</span>
                                  )}
                                </span>
                                <div className="flex items-center gap-1">
                                  {run.isOpError ? (
                                    <span
                                      className="text-[8px] font-black text-amber-300 bg-amber-500/20 border border-amber-500/30 px-1.5 py-0.5 rounded"
                                      title={`Erro: durou ${Math.round(run._dur || 0)} min (${run.pctOfExpected ?? 0}% ≤ 80% do previsto de ~${Math.round(run.expectedMinutes || job.avgValidMinutes || 0)} min). Não conta unidade (0 UN).`}
                                    >
                                      0 UN · Erro ({run.pctOfExpected ?? 0}% / ~{Math.round(run.expectedMinutes || job.avgValidMinutes || 0)}m)
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-bold text-emerald-300 bg-emerald-500/20 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                                      +{run.effectiveQuantity || 1} UN
                                    </span>
                                  )}
                                  <span className={clsx("text-[9px] font-mono font-bold px-1.5 py-0.5 rounded", run.isOpError ? "text-amber-300 bg-amber-500/20" : "text-white bg-white/10")}>
                                    {Math.round(run.duration_minutes || (run.end_time ? (new Date(run.end_time) - new Date(run.start_time))/60000 : 0))} min
                                  </span>
                                </div>
                              </div>
                              <div className="text-[11px] font-mono text-white font-bold">
                                🕒 {formatTime(run.start_time)} → {run.end_time ? formatTime(run.end_time) : 'Ativo'}
                              </div>
                              <div className="text-[9px] text-text-muted flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                                <div className="flex items-center gap-1 min-w-0">
                                  <span>👤</span>
                                  <select
                                    value={run.operator_name || ''}
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        handleUpdateOperatorName({ id: run.id, ids: [run.id] }, e.target.value);
                                      }
                                    }}
                                    title="Alterar operador deste corte específico (sincroniza a Timeline)"
                                    className="bg-black/60 border border-white/10 hover:border-accent-cyan/40 rounded px-1.5 py-0.5 text-[9px] font-bold text-accent-cyan outline-none cursor-pointer max-w-[110px]"
                                  >
                                    {run.operator_name && !operatorsList.some(op => op.name.toLowerCase() === run.operator_name.toLowerCase()) && (
                                      <option value={run.operator_name}>{run.operator_name}</option>
                                    )}
                                    <option value="" disabled>Operador...</option>
                                    {operatorsList.map(op => (
                                      <option key={op.id} value={op.name}>{op.name}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span>📅 {formatDate(run.start_time)}</span>
                                  <button
                                    onClick={() => {
                                      if (window.confirm(`Excluir apenas o Corte #${job.allRuns.length - idx} (${formatTime(run.start_time)})?`)) {
                                        handleDelete({ id: run.id, ids: [run.id] });
                                      }
                                    }}
                                    title="Excluir apenas este corte"
                                    className="p-0.5 text-text-muted hover:text-accent-red transition-colors cursor-pointer"
                                  >
                                    <Trash2 size={10} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
            </tbody>
          </table>
          
          {filteredJobs.length === 0 && (
            <div className="py-24 text-center space-y-6">
              <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                <Layers size={40} className="text-text-muted opacity-20" />
              </div>
              <div className="text-text-muted font-bold text-lg">Nenhum registro encontrado</div>
            </div>
          )}

          {filteredJobs.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-border/40 bg-white/[0.02]">
              <div className="text-xs text-text-muted font-semibold">
                Exibindo <span className="text-white font-bold">{startIdx + 1}</span>–<span className="text-white font-bold">{Math.min(startIdx + ITEMS_PER_PAGE, filteredJobs.length)}</span> de <span className="text-accent-cyan font-bold">{filteredJobs.length}</span> trabalhos
                {totalPages > 1 && (
                  <span className="ml-2 text-text-muted/70">
                    (Página {safePage} de {totalPages})
                  </span>
                )}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                    disabled={safePage <= 1}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-border bg-white/5 text-text-muted hover:text-white hover:border-accent-cyan/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft size={14} />
                    <span>Anterior</span>
                  </button>

                  {getPageNumbers().map((pg, idx) =>
                    pg === '...' ? (
                      <span key={`ellipsis-${idx}`} className="px-2 py-1 text-xs text-text-muted font-bold select-none">
                        ...
                      </span>
                    ) : (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setCurrentPage(pg)}
                        className={clsx(
                          "min-w-[32px] h-8 px-2 rounded-lg text-xs font-black border transition-all cursor-pointer",
                          pg === safePage
                            ? "bg-accent-cyan text-black border-accent-cyan shadow-lg shadow-accent-cyan/20"
                            : "bg-white/5 text-text-muted border-border hover:text-white hover:border-accent-cyan/40"
                        )}
                      >
                        {pg}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
                    disabled={safePage >= totalPages}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-border bg-white/5 text-text-muted hover:text-white hover:border-accent-cyan/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <span>Próxima</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
