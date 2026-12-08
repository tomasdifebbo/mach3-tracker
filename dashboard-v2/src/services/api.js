// API Base Configuration
// In Electron Desktop mode, always point to the configured SaaS cloud server URL.
// In web production, frontend is served by the same Express server (same-origin).
export const API_URL = (typeof window !== 'undefined' && window.mach3Desktop?.isDesktop)
  ? (window.mach3Desktop.apiBaseUrl || 'https://mach3tracker.up.railway.app').replace(/\/$/, '')
  : (window.location.origin.includes('localhost') ? 'http://localhost:3000' : '');

export const getAuthHeaders = () => {
  const token = localStorage.getItem('mach3_token');
  return {
    'Content-Type': 'application/json',
    'Authorization': token ? `Bearer ${token}` : '',
    'Pragma': 'no-cache',
    'Cache-Control': 'no-cache'
  };
};

// Safe JSON parser: handles non-JSON responses (e.g., HTML error pages from proxy)
async function safeJson(resp) {
  const text = await resp.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Resposta inválida do servidor (${resp.status})` };
  }
}

export const api = {
  // Auth
  login: async (email, password) => {
    const resp = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await safeJson(resp);
    if (!resp.ok) throw new Error(data.error || `Erro ${resp.status}`);
    return data;
  },

  recoverPassword: async (email) => {
    const resp = await fetch(`${API_URL}/api/auth/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    return safeJson(resp);
  },

  resetPassword: async (token, newPassword) => {
    const resp = await fetch(`${API_URL}/api/auth/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword })
    });
    return safeJson(resp);
  },
  
  register: async (email, password) => {
    const resp = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await safeJson(resp);
    if (!resp.ok) throw new Error(data.error || `Erro ${resp.status}`);
    return data;
  },

  // User
  getMe: async () => {
    const resp = await fetch(`${API_URL}/api/user/me`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) throw new Error('Unauthorized');
    return resp.json();
  },

  // Jobs
  getJobs: async () => {
    const resp = await fetch(`${API_URL}/api/jobs`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) throw new Error(`Erro ao buscar jobs (${resp.status})`);
    return resp.json();
  },

  deleteJob: async (id) => {
    const resp = await fetch(`${API_URL}/api/jobs/${id}`, { 
      method: 'DELETE', 
      headers: getAuthHeaders() 
    });
    return safeJson(resp);
  },

  updateJobMaterial: async (jobId, payload) => {
    const resp = await fetch(`${API_URL}/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  // Materials
  getMaterials: async () => {
    const resp = await fetch(`${API_URL}/api/materials`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) throw new Error(`Erro ao buscar materiais (${resp.status})`);
    return resp.json();
  },

  addMaterial: async (name, price, feedRate = 3000, passWidth = 100, sheetWidth = 2750, sheetHeight = 1850) => {
    const resp = await fetch(`${API_URL}/api/materials`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name, price, feed_rate: feedRate, pass_width: passWidth, sheet_width_mm: sheetWidth, sheet_height_mm: sheetHeight })
    });
    return safeJson(resp);
  },

  updateMaterial: async (id, payload) => {
    const resp = await fetch(`${API_URL}/api/materials/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  deleteMaterial: async (id) => {
    const resp = await fetch(`${API_URL}/api/materials/${id}`, { 
      method: 'DELETE', 
      headers: getAuthHeaders() 
    });
    return safeJson(resp);
  },

  // User Settings
  updateUserSettings: async (settings) => {
    const resp = await fetch(`${API_URL}/api/user/settings`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(settings)
    });
    return safeJson(resp);
  },

  verifyPin: async (role, pin) => {
    const resp = await fetch(`${API_URL}/api/user/verify-pin`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ role, pin })
    });
    return safeJson(resp);
  },

  // Stats
  getStats: async () => {
    const resp = await fetch(`${API_URL}/api/stats`, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    if (!resp.ok) throw new Error(`Erro ao buscar estatísticas (${resp.status})`);
    return resp.json();
  },

  rescheduleKanban: async (id, new_date, reason) => {
    const resp = await fetch(`${API_URL}/api/kanban/${id}/reschedule`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ new_date, reason })
    });
    const data = await safeJson(resp);
    if (!resp.ok) throw new Error(data.error || `Erro ${resp.status}`);
    return data;
  },

  // Payments
  createPreference: async (planType) => {
    const resp = await fetch(`${API_URL}/api/payments/create-preference`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ planType })
    });
    const data = await safeJson(resp);
    if (!resp.ok) throw new Error(data.error || `Erro ${resp.status}`);
    return data;
  },

  createPaymentPreference: async (planType) => {
    const resp = await fetch(`${API_URL}/api/payments/create-preference`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ planType })
    });
    const data = await safeJson(resp);
    if (!resp.ok) throw new Error(data.error || `Erro ${resp.status}`);
    return data;
  },

  getPaymentStatus: async () => {
    const resp = await fetch(`${API_URL}/api/payments/status`, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    return safeJson(resp);
  },

  getPaymentHistory: async () => {
    const resp = await fetch(`${API_URL}/api/payments/history`, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    return safeJson(resp);
  },

  saveBillingInfo: async (payload) => {
    const resp = await fetch(`${API_URL}/api/payments/billing-info`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  cancelAutoRenew: async () => {
    const resp = await fetch(`${API_URL}/api/payments/cancel-auto-renew`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    return safeJson(resp);
  },

  // Routers
  getRouters: async () => {
    const resp = await fetch(`${API_URL}/api/routers`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  updateRouterStatus: async (id, status, status_note) => {
    const resp = await fetch(`${API_URL}/api/routers/${id}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status, status_note })
    });
    return safeJson(resp);
  },

  updateRouterOperator: async (id, operator_name) => {
    const resp = await fetch(`${API_URL}/api/routers/${id}/operator`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ operator_name })
    });
    return safeJson(resp);
  },

  getOperators: async () => {
    const resp = await fetch(`${API_URL}/api/operators`, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  addOperator: async (name, shift = 'Geral') => {
    const resp = await fetch(`${API_URL}/api/operators`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name, shift })
    });
    return safeJson(resp);
  },

  deleteOperator: async (id) => {
    const resp = await fetch(`${API_URL}/api/operators/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    return safeJson(resp);
  },

  updateOperatorStatus: async (id, status, location, kanban_task_id = null, kanban_title = null, notes = null) => {
    const resp = await fetch(`${API_URL}/api/operators/${id}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status, location, kanban_task_id, kanban_title, notes })
    });
    return safeJson(resp);
  },

  getOperatorTimeLogs: async (date = null) => {
    const url = date ? `${API_URL}/api/operators/time-logs?date=${date}` : `${API_URL}/api/operators/time-logs`;
    const resp = await fetch(url, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  getOperatorTimeLogsRange: async (dateFrom, dateTo) => {
    let url = `${API_URL}/api/operators/time-logs`;
    if (dateFrom && dateTo) {
      url += `?date_from=${dateFrom}&date_to=${dateTo}`;
    } else if (dateFrom) {
      url += `?date_from=${dateFrom}`;
    }
    const resp = await fetch(url, {
      headers: getAuthHeaders(),
      cache: 'no-store'
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  updateOperatorTimeLog: async (logId, payload) => {
    const resp = await fetch(`${API_URL}/api/operators/time-logs/${logId}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  getRouterStatusLog: async () => {
    const resp = await fetch(`${API_URL}/api/routers/status-log`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  // Maintenance Schedule
  getMaintenance: async () => {
    const resp = await fetch(`${API_URL}/api/maintenance`, { 
      headers: getAuthHeaders(),
      cache: 'no-store' 
    });
    if (!resp.ok) return [];
    return resp.json();
  },

  createMaintenance: async (payload) => {
    const resp = await fetch(`${API_URL}/api/maintenance`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  updateMaintenance: async (id, payload) => {
    const resp = await fetch(`${API_URL}/api/maintenance/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });
    return safeJson(resp);
  },

  deleteMaintenance: async (id) => {
    const resp = await fetch(`${API_URL}/api/maintenance/${id}`, { 
      method: 'DELETE', 
      headers: getAuthHeaders() 
    });
    return safeJson(resp);
  },

  // Generic REST methods
  get: async (url) => {
    const resp = await fetch(`${API_URL}/api${url}`, { headers: getAuthHeaders() });
    return safeJson(resp);
  },
  post: async (url, body) => {
    const resp = await fetch(`${API_URL}/api${url}`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    return safeJson(resp);
  },
  patch: async (url, body) => {
    const resp = await fetch(`${API_URL}/api${url}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    return safeJson(resp);
  },
  // Automation & Report Cycle
  saveReportSettings: async (payload) => {
    return api.post('/user/report-settings', payload);
  },
  triggerReportCycle: async (options = {}) => {
    return api.post('/user/trigger-report-cycle', options);
  },
  getReportHistory: async () => {
    return api.get('/user/report-history');
  },

  // Oficina / OneDrive Folder Control & G-code Patching
  getOficinaSync: async () => {
    return api.get('/oficina-sync');
  },
  saveOficinaSync: async (payload) => {
    return api.post('/oficina-sync', payload);
  },
  patchGcode: async (content, targetSpeed = '18000') => {
    return api.post('/oficina-sync/patch-gcode', { content, targetSpeed });
  },
  getArquivosProducao: async (forceRefresh = false) => {
    const t = Date.now();
    return api.get(`/arquivos-producao?_t=${t}${forceRefresh ? '&refresh=true' : ''}`);
  },

  // Persistência Definitiva de Arquivos Concluídos no PostgreSQL
  getPipelineCompletedFiles: async () => {
    return api.get('/pipeline/completed-files');
  },
  togglePipelineCompleted: async (payload) => {
    return api.post('/pipeline/toggle-completed', payload);
  },
  bulkSyncPipelineCompleted: async (items) => {
    return api.post('/pipeline/bulk-completed', { items });
  },
  savePipelineBatchQuantity: async (payload) => {
    return api.post('/pipeline/batch-quantity', payload);
  },
  saveWorkshopConfig: async (payload) => {
    return api.patch('/user/workshop-config', payload);
  },

  // Anexos (Fotos/PDFs) e Preview Vetorial G-Code da Ficha Técnica
  getPipelineAttachments: async () => {
    return api.get('/pipeline/attachments');
  },
  savePipelineAttachment: async (payload) => {
    return api.post('/pipeline/attachments', payload);
  },
  deletePipelineAttachment: async (id) => {
    return api.deleteCustom(`/pipeline/attachments/${encodeURIComponent(id)}`);
  },
  getGcodePreview: async ({ path = '', name = '', subfolder = '' } = {}) => {
    const qs = new URLSearchParams();
    if (path) qs.set('path', path);
    if (name) qs.set('name', name);
    if (subfolder) qs.set('subfolder', subfolder);
    return api.get(`/pipeline/gcode-preview?${qs.toString()}`);
  },
  fetchLocalDocBlob: async (filePath, page = null) => {
    const token = localStorage.getItem('mach3_token');
    const pageParam = page && Number(page) > 0 ? `&page=${encodeURIComponent(page)}` : '';
    const resp = await fetch(`${API_URL}/api/pipeline/local-doc?path=${encodeURIComponent(filePath)}${pageParam}`, {
      headers: { Authorization: token ? `Bearer ${token}` : '' }
    });
    if (!resp.ok) throw new Error(`Documento indisponível (${resp.status})`);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const totalPages = parseInt(resp.headers.get('X-PDF-Total-Pages') || '0', 10) || 0;
    const servedPage = parseInt(resp.headers.get('X-PDF-Page') || '0', 10) || 0;
    return {
      blob,
      blobUrl,
      mimeType: blob.type || 'application/pdf',
      page: servedPage,
      totalPages
    };
  },

  getPipelineGroupOrder: async () => {
    return api.get('/pipeline/group-order');
  },
  savePipelineGroupOrder: async (order) => {
    const resp = await fetch(`${API_URL}/api/pipeline/group-order`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ order })
    });
    return safeJson(resp);
  },

  deleteCustom: async (url) => {
    const resp = await fetch(`${API_URL}/api${url}`, { method: 'DELETE', headers: getAuthHeaders() });
    return safeJson(resp);
  }
};
