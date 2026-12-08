import os
import time
import json
import requests
import datetime
import sys
import math
import re
import threading
import socket
import struct
import unicodedata

# Configura stdout com line buffering para evitar prints travados em background
if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except Exception:
        pass

# ==========================================
# SINGLE INSTANCE LOCK (PORT 47999)
# ==========================================
_single_instance_socket = None
def ensure_single_instance(port=47999):
    global _single_instance_socket
    try:
        _single_instance_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        _single_instance_socket.bind(('127.0.0.1', port))
        _single_instance_socket.listen(1)
    except Exception:
        print(f"[!] Outra instancia do monitor.py ja esta em execucao (porta {port} ocupada). Encerrando para evitar duplicidade.")
        sys.exit(0)

ensure_single_instance()

# ==========================================
# CONFIGURAÇÕES SAAS (LOCAL/NUVEM)
# ==========================================
LOCAL_BASE_URL = "http://localhost:3000"
CLOUD_BASE_URL = "https://mach3tracker.up.railway.app"

def _detect_active_base_url():
    for candidate in (LOCAL_BASE_URL, CLOUD_BASE_URL):
        try:
            r = requests.get(f"{candidate}/health", timeout=2)
            if r.status_code == 200:
                return candidate
        except Exception:
            pass
    return LOCAL_BASE_URL

BASE_URL = _detect_active_base_url()
URL_JOBS = f"{BASE_URL}/api/jobs"
URL_HEALTH = f"{BASE_URL}/health"
URL_LOGIN = f"{BASE_URL}/api/auth/login"
_last_base_url_check = 0

def refresh_base_url():
    global BASE_URL, URL_JOBS, URL_HEALTH, URL_LOGIN, _last_base_url_check
    now = time.time()
    if (now - _last_base_url_check) < 30:
        return BASE_URL
    _last_base_url_check = now
    new_url = _detect_active_base_url()
    if new_url != BASE_URL:
        print(f"[*] Servidor ativo alternado: {BASE_URL} -> {new_url}")
        BASE_URL = new_url
        URL_JOBS = f"{BASE_URL}/api/jobs"
        URL_HEALTH = f"{BASE_URL}/health"
        URL_LOGIN = f"{BASE_URL}/api/auth/login"
    return BASE_URL

CONFIG_FILE = os.path.join(os.path.dirname(__file__), "config.json")
QUEUE_FILE = os.path.join(os.path.dirname(__file__), "fila_sincronizacao.json")
STATE_FILE = os.path.join(os.path.dirname(__file__), "monitor_state.json")

cached_materials = []

def update_materials():
    global cached_materials
    headers = get_headers()
    if not headers: return
    try:
        resp = requests.get(f"{BASE_URL}/api/materials", headers=headers, timeout=5)
        if resp.status_code == 200:
            cached_materials = resp.json()
            print(f"[*] {len(cached_materials)} materiais carregados para auto-seleção.")
    except Exception as e:
        print(f"[!] Erro ao carregar materiais: {e}")

TYPE_ALIASES = {
    'mdf': ['mdf'],
    'compensado': ['compensado', 'comp', 'compens', 'compensad'],
    'pvc': ['pvc'],
    'pvb': ['pvb'],
    'acm': ['acm', 'aluminio composto'],
    'acrilico': ['acrilico', 'acril'],
    'policarbonato': ['policarbonato', 'policarb'],
    'psai': ['psai'],
    'ps': ['ps'],
    'isopor': ['isopor', 'eps'],
    'inox': ['inox']
}

def strip_accents(s):
    if not s: return ''
    nfkd = unicodedata.normalize('NFKD', str(s))
    return ''.join([c for c in nfkd if not unicodedata.combining(c)])

def normalize_text(s):
    s = strip_accents(s).lower()
    s = re.sub(r'\.[a-z0-9]{2,5}$', '', s, flags=re.I)
    s = re.sub(r'[_\-+().,;]', ' ', s)
    s = re.sub(r'(\d),(\d)', r'\1.\2', s)
    s = re.sub(r'\s+', ' ', s)
    return s.strip()

def py_levenshtein(a, b):
    if a == b: return 0
    m, n = len(a), len(b)
    if not m: return n
    if not n: return m
    prev = list(range(n + 1))
    for i in range(1, m + 1):
        cur = [i] + [0] * n
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
        prev = cur
    return prev[n]

def split_tokens(text):
    norm = normalize_text(text)
    norm = re.sub(r'([a-z])(\d)', r'\1 \2', norm)
    norm = re.sub(r'(\d)([a-z])', r'\1 \2', norm)
    norm = re.sub(r'(\d)\s*mm\b', r'\1mm', norm)
    return [t for t in norm.split(' ') if t]

def match_type_word(word):
    if not word or re.match(r'^\d', word): return None
    for mtype, aliases in TYPE_ALIASES.items():
        for alias in aliases:
            if word == alias: return mtype
    if len(word) >= 5:
        for mtype, aliases in TYPE_ALIASES.items():
            for alias in aliases:
                if len(alias) < 5: continue
                max_dist = 2 if len(alias) >= 8 else 1
                if py_levenshtein(word, alias) <= max_dist: return mtype
                if word.startswith(alias) and len(alias) >= 6: return mtype
    return None

def parse_material_text(text):
    tokens = split_tokens(text)
    for i in range(len(tokens)):
        mtype = match_type_word(tokens[i])
        if not mtype: continue
        thickness = None
        for j in range(i + 1, min(len(tokens), i + 4)):
            t = tokens[j]
            m_num = re.match(r'^(\d+(?:\.\d+)?)(?:mm|m)?$', t)
            if m_num:
                thickness = float(m_num.group(1))
                break
            if re.match(r'^[eb]\d', t) or match_type_word(t):
                break
        naval = bool(re.search(r'\bnaval\b', normalize_text(text)))
        return {'type': mtype, 'thickness': thickness, 'naval': naval}
    return None

import unicodedata
import re

TYPE_ALIASES = {
    'mdf': ['mdf'],
    'compensado': ['compensado', 'comp', 'compens', 'compensad'],
    'pvc': ['pvc'],
    'pvb': ['pvb'],
    'acm': ['acm', 'aluminio composto'],
    'acrilico': ['acrilico', 'acril'],
    'policarbonato': ['policarbonato', 'policarb'],
    'psai': ['psai'],
    'ps': ['ps'],
    'isopor': ['isopor', 'eps'],
    'inox': ['inox']
}

def strip_accents(s):
    if not s: return ''
    nfkd = unicodedata.normalize('NFKD', str(s))
    return ''.join([c for c in nfkd if not unicodedata.combining(c)])

def normalize_text(s):
    s = strip_accents(s).lower()
    s = re.sub(r'\.[a-z0-9]{2,5}$', '', s, flags=re.I)
    s = re.sub(r'[_\-+().,;]', ' ', s)
    s = re.sub(r'(\d),(\d)', r'\1.\2', s)
    s = re.sub(r'\s+', ' ', s)
    return s.strip()

def py_levenshtein(a, b):
    if a == b: return 0
    m, n = len(a), len(b)
    if not m: return n
    if not n: return m
    prev = list(range(n + 1))
    for i in range(1, m + 1):
        cur = [i] + [0] * n
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
        prev = cur
    return prev[n]

def split_tokens(text):
    norm = normalize_text(text)
    norm = re.sub(r'([a-z])(\d)', r'\1 \2', norm)
    norm = re.sub(r'(\d)([a-z])', r'\1 \2', norm)
    norm = re.sub(r'(\d)\s*mm\b', r'\1mm', norm)
    return [t for t in norm.split(' ') if t]

def match_type_word(word):
    if not word or re.match(r'^\d', word): return None
    for mtype, aliases in TYPE_ALIASES.items():
        for alias in aliases:
            if word == alias: return mtype
    if len(word) >= 5:
        for mtype, aliases in TYPE_ALIASES.items():
            for alias in aliases:
                if len(alias) < 5: continue
                max_dist = 2 if len(alias) >= 8 else 1
                if py_levenshtein(word, alias) <= max_dist: return mtype
                if word.startswith(alias) and len(alias) >= 6: return mtype
    return None

def parse_material_text(text):
    tokens = split_tokens(text)
    for i in range(len(tokens)):
        mtype = match_type_word(tokens[i])
        if not mtype: continue
        thickness = None
        for j in range(i + 1, min(len(tokens), i + 4)):
            t = tokens[j]
            m_num = re.match(r'^(\d+(?:\.\d+)?)(?:mm|m)?$', t)
            if m_num:
                thickness = float(m_num.group(1))
                break
            if re.match(r'^[eb]\d', t) or match_type_word(t):
                break
        naval = bool(re.search(r'\bnaval\b', normalize_text(text)))
        return {'type': mtype, 'thickness': thickness, 'naval': naval}
    return None

def find_material_match(filename):
    if not cached_materials: return None
    parsed = parse_material_text(filename)
    if not parsed:
        clean_name = filename.lower().rsplit('.', 1)[0]
        words = [w.strip() for w in re.split(r'[ _\-]', clean_name) if w.strip()]
        if not words: return None
        for mat in sorted(cached_materials, key=lambda x: len(x.get('name', '')), reverse=True):
            mname = mat.get('name', '').lower()
            if words[0] in mname and (len(words) < 2 or words[1] in mname):
                return mat
        return None

    candidates = []
    for mat in cached_materials:
        p = parse_material_text(mat.get('name', ''))
        if p and p['type'] == parsed['type']:
            candidates.append((mat, p))

    if not candidates:
        return None

    best = None
    best_score = -1
    for mat, p in candidates:
        score = 0
        if parsed['thickness'] is not None and p['thickness'] is not None:
            if abs(parsed['thickness'] - p['thickness']) < 0.01:
                score += 100
            else:
                continue
        elif parsed['thickness'] is not None and p['thickness'] is None:
            score += 10
        elif parsed['thickness'] is None and p['thickness'] is None:
            score += 50
        else:
            score += 5
        if parsed['naval'] == p['naval']:
            score += 20
        if score > best_score:
            best_score = score
            best = mat

    return best if best_score > 0 else None
def load_state():
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r") as f:
                return json.load(f)
        except: pass
    return {}

def save_state(state):
    with open(STATE_FILE, "w") as f:
        json.dump(state, f, indent=4)

def load_config():
    if os.path.exists(CONFIG_FILE):
        with open(CONFIG_FILE, "r") as f:
            return json.load(f)
    return {"email": "", "password": "", "token": "", "routers": []}

def save_config(config):
    with open(CONFIG_FILE, "w") as f:
        json.dump(config, f, indent=4)

_cached_token = None
_last_token_check = 0
_next_queue_retry = 0

def get_token(force_refresh=False):
    global _cached_token, _last_token_check
    now = time.time()
    config = load_config()
    token = config.get("token")

    if token and not force_refresh:
        # If checked recently (within 30 min), use without network roundtrip
        if _cached_token == token and (now - _last_token_check) < 1800:
            return token
        try:
            resp = requests.get(f"{BASE_URL}/api/user/me",
                                headers={"Authorization": f"Bearer {token}",
                                         "Content-Type": "application/json",
                                         "User-Agent": "Mach3TrackerMonitor/2.0"},
                                timeout=3)
            if resp.status_code == 200:
                _cached_token = token
                _last_token_check = now
                return token
            elif resp.status_code in (401, 403):
                print("[!] Token expirado, renovando...")
                config["token"] = ""
                save_config(config)
            else:
                return token
        except Exception:
            return token

    print("[!] Autenticando com a nuvem...")
    email = config.get("email")
    password = config.get("password")
    
    if not email or not password:
        print("[X] Configure email/senha no config.json")
        return None
        
    try:
        resp = requests.post(URL_LOGIN, json={"email": email, "password": password}, headers={"User-Agent": "Mach3TrackerMonitor/2.0"}, timeout=5)
        if resp.status_code == 200:
            data = resp.json()
            config["token"] = data["token"]
            _cached_token = data["token"]
            _last_token_check = now
            save_config(config)
            print("[[v]] Autenticação realizada!")
            return data["token"]
        else:
            print(f"[X] Erro de login: {resp.status_code}")
    except Exception as e:
        print(f"[X] Servidor offline ou erro de conexão: {e}")
    return None

def get_headers():
    tk = get_token()
    if not tk: return None
    return {
        "Authorization": f"Bearer {tk}",
        "Content-Type": "application/json",
        "User-Agent": "Mach3TrackerMonitor/2.0"
    }

def load_queue():
    if not os.path.exists(QUEUE_FILE):
        return []
    try:
        with open(QUEUE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []

def save_queue(queue):
    with open(QUEUE_FILE, "w", encoding="utf-8") as f:
        json.dump(queue, f, indent=4)

def enqueue_request(method, url, payload):
    queue = load_queue()
    queue.append({
        "timestamp": time.time(),
        "method": method,
        "url": url,
        "payload": payload
    })
    save_queue(queue)
    print(f"[!] Armazenado em fila offline.")

def process_queue():
    global _next_queue_retry
    now = time.time()
    if now < _next_queue_retry:
        return

    queue = load_queue()
    if not queue: return

    headers = get_headers()
    if not headers:
        _next_queue_retry = now + 15
        return

    refresh_base_url()
    sucessos = 0
    for req in queue:
        try:
            target_url = req["url"]
            for prefix in (CLOUD_BASE_URL, LOCAL_BASE_URL):
                if target_url.startswith(prefix):
                    target_url = BASE_URL + target_url[len(prefix):]
                    break
            if req["method"] == "POST":
                resp = requests.post(target_url, json=req["payload"], headers=headers, timeout=5)
            elif req["method"] == "PATCH":
                resp = requests.patch(target_url, json=req["payload"], headers=headers, timeout=5)
            
            if resp.status_code in (200, 201, 204) or (req["method"] == "PATCH" and resp.status_code == 404):
                sucessos += 1
            elif resp.status_code == 429:
                print("[!] Rate limit (429) do Render/Cloudflare. Pausando sincronização por 60s...")
                _next_queue_retry = now + 60
                break
            elif resp.status_code in (401, 403):
                get_token(force_refresh=True)
                _next_queue_retry = now + 10
                break
            else:
                _next_queue_retry = now + 30
                break 
        except Exception:
            _next_queue_retry = now + 30
            break

    if sucessos > 0:
        fila_restante = queue[sucessos:]
        save_queue(fila_restante)
        print(f"[v] {sucessos} eventos sincronizados com a nuvem!")

def simulate_gcode_time(filepath):
    """Estimate machining time from a G-code file (in minutes) and extract X/Y bounding box dimensions.
    Incorporates actual Mach3 CNC motor tuning limits (e.g. Z axis max velocity 5500 mm/min, XY 21000 mm/min).
    """
    if filepath.lower().endswith(('.cdr', '.pw5', '.ud5', '.ai', '.pdf')):
        return None, None, None, None
    try:
        feed_rate = 1000.0
        rapid_rate = 15000.0
        xy_max_vel = 21000.0  # Motor tuning X/Y max speed (~350 mm/s)
        z_max_vel = 5500.0    # Motor tuning Z max speed (~90 mm/s)
        total_time = 0.0
        lx, ly, lz = 0.0, 0.0, 0.0
        min_x, max_x = float('inf'), float('-inf')
        min_y, max_y = float('inf'), float('-inf')
        
        with open(filepath, 'r', encoding='cp1252', errors='ignore') as f:
            for line in f:
                line = line.strip().upper()
                if not line or line.startswith('('): continue
                
                fm = re.search(r'F([\d.]+)', line)
                if fm: feed_rate = float(fm.group(1))
                
                xm = re.search(r'X(-?[\d.]+)', line)
                ym = re.search(r'Y(-?[\d.]+)', line)
                zm = re.search(r'Z(-?[\d.]+)', line)
                
                nx = float(xm.group(1)) if xm else lx
                ny = float(ym.group(1)) if ym else ly
                nz = float(zm.group(1)) if zm else lz
                
                if xm:
                    min_x = min(min_x, nx)
                    max_x = max(max_x, nx)
                if ym:
                    min_y = min(min_y, ny)
                    max_y = max(max_y, ny)

                dx = nx - lx
                dy = ny - ly
                dz = nz - lz
                dist = math.sqrt(dx*dx + dy*dy + dz*dz)
                if dist > 0:
                    is_g0 = ('G00' in line or ('G0 ' in line and 'G01' not in line))
                    v_limit = rapid_rate if is_g0 else feed_rate
                    # Vector interpolation axis constraints (Mach3 kinematics)
                    if abs(dx) > 0.0001:
                        v_limit = min(v_limit, xy_max_vel * (dist / abs(dx)))
                    if abs(dy) > 0.0001:
                        v_limit = min(v_limit, xy_max_vel * (dist / abs(dy)))
                    if abs(dz) > 0.0001:
                        v_limit = min(v_limit, z_max_vel * (dist / abs(dz)))
                    
                    if v_limit > 0:
                        total_time += dist / v_limit
                
                lx, ly, lz = nx, ny, nz
        
        # 1.05 factor for corner acceleration/deceleration transitions
        est_min = round(total_time * 1.05, 2)
        bound_x = round(abs(max_x - min_x), 2) if (max_x > float('-inf') and min_x < float('inf')) else None
        bound_y = round(abs(max_y - min_y), 2) if (max_y > float('-inf') and min_y < float('inf')) else None
        
        area_m2 = None
        if bound_x and bound_y:
            area_m2 = round((bound_x / 1000.0) * (bound_y / 1000.0), 3)

        return est_min, bound_x, bound_y, area_m2
    except Exception as e:
        print(f"[!] Erro ao simular tempo e dimensoes: {e}")
        return None, None, None, None

_last_started_jobs = {}  # {origem: (nome_arquivo, timestamp_monotonic)}

def processa_inicio(caminho, nome_arquivo, iso_time, origem, estimated_minutes=None, max_x=None, max_y=None, area_m2=None):
    # Se o caminho for um arquivo real, use o nome original (com extensão) ao invés do nome truncado
    if "\\" in caminho or "/" in caminho:
        real_name = caminho.split("\\")[-1].split("/")[-1]
        if "." in real_name and len(real_name) > len(nome_arquivo):
            nome_arquivo = real_name

    # Debounce de 2 segundos para a mesma maquina e arquivo (evita disparos duplos acidentais)
    now_mono = time.monotonic()
    last_event = _last_started_jobs.get(origem)
    if last_event:
        last_file, last_time = last_event
        if last_file and last_file.lower().strip() == nome_arquivo.lower().strip() and (now_mono - last_time) < 2.0:
            print(f"[!] Debounce ativo: ignorando inicio duplicado em {origem} para '{nome_arquivo}'")
            return
    _last_started_jobs[origem] = (nome_arquivo, now_mono)

    # Extract actual folder from full file path
    project_name = "LaserCAD"
    parts = caminho.split("\\")
    if len(parts) > 2:
        full_parts = [p for p in caminho.split("\\") if p]
        folder_parts = full_parts[:-1] if len(full_parts) > 1 else full_parts
        def is_generic_folder(folder_name):
            f_upper = folder_name.upper().strip()
            if f_upper in ("ROUTER", "ISOPOR", "COD", "GCODE", "G-CODE", "CORTES", "ARQUIVO", "ARQUIVOS", "CNC", "TOMAS", "MACH3", "2024", "2025", "2026", "2027"):
                return True
            if re.match(r'^(ARQUIVOS?|ROUTER|CNC|ISOPOR|COD|GCODE|CORTES|MACH3|TOMAS)\s*\d{0,4}$', f_upper):
                return True
            if re.match(r'^[A-Z]:$', f_upper):
                return True
            return False

        valid_folders = []
        for p in reversed(folder_parts):
            if p and not is_generic_folder(p) and not p.startswith("{"):
                valid_folders.append(p)
                if len(valid_folders) == 2:
                    break
                    
        if valid_folders:
            valid_folders.reverse() # Coloca na ordem original (ex: Projeto -> Subpasta)
            project_name = " | ".join(valid_folders)

    # Simulate machining time and bounding box dimensions for progress bar & m²
    estimated, max_x_val, max_y_val, area_m2_val = estimated_minutes, max_x, max_y, area_m2
    local_path = caminho
    unc_mappings = {
        r"\\TOMAS\arquivos 2024": r"E:\arquivos 2024",
        r"\\DESKTOP-1CSKMNT\Mach3": r"C:\mach3",
    }
    for unc_prefix, local_prefix in unc_mappings.items():
        if local_path.upper().startswith(unc_prefix.upper()):
            local_path = local_prefix + local_path[len(unc_prefix):]
            break
    
    if os.path.exists(local_path):
        g_est, g_max_x, g_max_y, g_area = simulate_gcode_time(local_path)
        if g_est and not estimated:
            estimated = g_est
        if g_max_x and not max_x_val:
            max_x_val = g_max_x
        if g_max_y and not max_y_val:
            max_y_val = g_max_y
        if g_area and not area_m2_val:
            area_m2_val = g_area
        if estimated:
            print(f"[~] Tempo estimado: {estimated:.1f} min | X={max_x_val}mm Y={max_y_val}mm Area={area_m2_val}m2")
    
    # Auto-detect material from filename
    mat = find_material_match(nome_arquivo)
    mat_id = mat['id'] if mat else None
    mat_name = mat['name'] if mat else None
    mat_price = mat['price'] if mat else None
    
    if mat:
        print(f"[+] Material detectado: {mat_name}")

    payload = {
        "file_name": nome_arquivo,
        "folder": f"{origem} | {project_name}" if project_name and project_name not in ("LaserCAD", "Desconhecido", "Geral") else "LaserCAD",
        "file_path": caminho,
        "start_time": iso_time,
        "router_name": origem,
        "estimated_minutes": estimated,
        "material_id": mat_id,
        "material_name": mat_name,
        "material_price": mat_price,
        "max_x": max_x_val,
        "max_y": max_y_val,
        "bounding_area_m2": area_m2_val
    }
    
    refresh_base_url()
    headers = get_headers()
    if "Laser" in origem:
        try:
            log_msg = f"[{iso_time}] {origem} | INICIO | {nome_arquivo}"
            with open(os.path.join(os.path.dirname(__file__), "monitor.log"), "a", encoding="utf-8") as lf:
                lf.write(log_msg + "\n")
        except Exception:
            pass

    if headers and len(load_queue()) == 0:
        try:
            resp = requests.post(URL_JOBS, json=payload, headers=headers, timeout=5)
            if resp.status_code in (200, 201, 204):
                data = resp.json()
                job_id = data.get("id")
                print(f"[+] {origem} -> INICIOU: {nome_arquivo} (ID: {job_id})")
                return
            else:
                print(f"[!] Erro ao iniciar {origem}: {resp.status_code} - {resp.text}")
        except Exception:
            pass
    
    enqueue_request("POST", URL_JOBS, payload)

def processa_fim(iso_time, origem):
    # Libera imediatamente o debounce para que um novo corte iniciado logo em seguida seja aceito
    _last_started_jobs[origem] = None

    if "Laser" in origem:
        try:
            log_msg = f"[{iso_time}] {origem} | FIM"
            with open(os.path.join(os.path.dirname(__file__), "monitor.log"), "a", encoding="utf-8") as lf:
                lf.write(log_msg + "\n")
        except Exception:
            pass

    refresh_base_url()
    payload = { "end_time": iso_time, "router_name": origem }
    PATCH_URL = f"{BASE_URL}/api/jobs/latest"
    
    headers = get_headers()
    if headers and len(load_queue()) == 0:
        try:
            resp = requests.patch(PATCH_URL, json=payload, headers=headers, timeout=5)
            if resp.status_code in (200, 204, 404):
                print(f"[OK] {origem} -> FINALIZOU.")
                return
            else:
                print(f"[!] Erro ao finalizar {origem}: {resp.status_code} - {resp.text}")
        except Exception:
            pass
        
    enqueue_request("PATCH", PATCH_URL, payload)

def parse_mach3_time(data_str, hora_str, live_event=False):
    now = datetime.datetime.now().astimezone()
    try:
        dt = datetime.datetime.strptime(f"{data_str.strip()} {hora_str.strip()}", "%d/%m/%Y %H:%M:%S").astimezone()
        diff_sec = (dt - now).total_seconds()
        
        # Se o relogio da maquina CNC estiver adiantado no futuro:
        if diff_sec > 30:
            # Caso classico de Horario de Verao indevido do Windows no Brasil (~3600 segundos adiantado)
            if 2700 <= diff_sec <= 4500:
                print(f"[!] CNC com Horario de Verao indevido (+1h detectado). Corrigindo timestamp (-1h).")
                dt = dt - datetime.timedelta(hours=1)
            else:
                print(f"[!] Timestamp da CNC no futuro ({diff_sec:.0f}s a frente). Ajustando para hora atual.")
                dt = now
        elif dt.year < 2024 or (now - dt).total_seconds() > 7 * 86400:
            # Relogio da CNC resetado no passado (ex: bateria CMOS fraca / ano 2002)
            print(f"[!] Timestamp da CNC desatualizado no passado ({dt.strftime('%Y-%m-%d %H:%M:%S')}). Usando hora atual.")
            dt = now
        elif live_event and (now - dt).total_seconds() > 3600:
            # Evento gravado em tempo real no log, mas o relogio local da CNC esta atrasado (>1h)
            print(f"[!] Relogio da CNC atrasado em evento ao vivo ({dt.strftime('%Y-%m-%d %H:%M:%S')}). Usando hora atual.")
            dt = now
                
        return dt.isoformat()
    except Exception:
        return now.isoformat()

def main():
    print("==================================================")
    print("   MACH3 TRACKER - MONITOR MULTI-ROUTER V2.0")
    print("==================================================")
    
    # Forçar login no inicio para teste
    get_token()
    
    config = load_config()
    routers = config.get("routers", [])
    
    if not routers:
        print("[X] Nenhuma router configurada.")
        return

    print("[*] Monitor Ativo e Aguardando Cortes...")

    router_states = {}
    states = load_state()
    for r in routers:
        name = r["name"]
        path = r["log_file"]
        # Se no tem estado salvo, comea do fim para evitar duplicidade histrica antiga,
        # MAS se o arquivo existir, podemos tentar ler os últimos 7 dias.
        # Por padrão, vamos salvar a posição para que amanhã ele saiba onde parou.
        last_pos = states.get(name, {}).get("last_pos")
        
        if last_pos is None:
            if os.path.exists(path):
                # Se for novo, vamos ler os últimos 5000 bytes para pegar o que está rodando agora
                file_size = os.path.getsize(path)
                last_pos = max(0, file_size - 5000) 
            else:
                last_pos = 0
                
        router_states[name] = {"path": path, "last_pos": last_pos}
        print(f"[*] Monitorando {name} (Início em: {last_pos} bytes)")

    # Carregar materiais para auto-seleção
    update_materials()

    last_heartbeat = 0
    HEARTBEAT_INTERVAL = 300  # 5 minutos
    synced_routers = set()

    while True:
        try:
            # Heartbeat - log a cada 5 minutos para saber que o monitor está vivo
            now = time.time()
            if now - last_heartbeat > HEARTBEAT_INTERVAL:
                hb_msg = f"[HEARTBEAT] {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')} - Monitor ativo"
                print(hb_msg)
                with open(os.path.join(os.path.dirname(__file__), "monitor.log"), "a", encoding="utf-8") as lf:
                    lf.write(hb_msg + "\n")
                last_heartbeat = now

            try:
                process_queue()
            except Exception as e:
                print(f"[!] Erro ao processar fila: {e}")
            
            changed = False
            for name, state in router_states.items():
                path = state["path"]
                
                try:
                    # Timeout protection para UNC paths que podem travar
                    path_exists = False
                    current_size = 0
                    
                    def check_path():
                        nonlocal path_exists, current_size
                        try:
                            if os.path.exists(path):
                                path_exists = True
                                current_size = os.path.getsize(path)
                        except Exception:
                            path_exists = False
                    
                    t = threading.Thread(target=check_path)
                    t.start()
                    t.join(timeout=5)  # Max 5 segundos para checar UNC path
                    
                    if t.is_alive():
                        print(f"[!] Timeout ao acessar {name} ({path}) - rede lenta?")
                        continue
                    
                    if not path_exists:
                        continue
                except Exception as e:
                    print(f"[!] Erro ao verificar {name}: {e}")
                    continue
                    
                if current_size > 0 and current_size < state["last_pos"]: # Arquivo foi resetado ou truncado
                    state["last_pos"] = max(0, current_size - 10000)
                    save_state({n: {"last_pos": s["last_pos"]} for n, s in router_states.items()})
                
                if current_size > state["last_pos"]:
                    try:
                        with open(path, 'r', encoding='cp1252', errors='replace') as f:
                            f.seek(state["last_pos"])
                            lines = f.readlines()
                            state["last_pos"] = f.tell()
                            save_state({n: {"last_pos": s["last_pos"]} for n, s in router_states.items()})
                    except Exception as e:
                        print(f"[!] Erro ao ler log de {name}: {e}")
                        continue
                    
                    live_batch = (name in synced_routers) and (len(lines) <= 5)
                    for line in lines:
                        if not line.strip(): continue
                        parts = line.strip().split(',')
                        if len(parts) >= 4:
                            data_str, hora_str = parts[0], parts[1]
                            
                            # Detect tipo (last field is always INICIO/FIM)
                            tipo = parts[-1].strip().upper()
                            
                            # Detect router identity from penultimate field if present
                            identidade_router = name
                            if len(parts) >= 5:
                                candidate_router = parts[-2].strip().upper()
                                # Check if the penultimate field is a known machine identifier
                                if candidate_router in ("ACT10", "ROUTER 2", "ROUTER2"):
                                    identidade_router = "Router 2"
                                    # Path = join everything between time and machine identifier
                                    caminho_completo = ",".join(parts[2:-2])
                                elif "ROUTER CENTRAL" in candidate_router or "ROUTER 1" in candidate_router or "ROUTER1" in candidate_router:
                                    identidade_router = "Router Central"
                                    caminho_completo = ",".join(parts[2:-2])
                                elif "LASER" in candidate_router or "RUIDA" in candidate_router:
                                    identidade_router = "Laser Ruida"
                                    caminho_completo = ",".join(parts[2:-2])
                                elif "\\" not in candidate_router and "/" not in candidate_router and ".TXT" not in candidate_router and ".TAP" not in candidate_router and len(candidate_router) <= 20:
                                    # Looks like a real machine name (short, no path chars)
                                    identidade_router = candidate_router or name
                                    caminho_completo = ",".join(parts[2:-2])
                                else:
                                    # Penultimate field looks like a path fragment, not a machine name
                                    # Path = join everything between time and tipo
                                    caminho_completo = ",".join(parts[2:-1])
                            else:
                                # Exactly 4 fields: date, time, path, tipo
                                caminho_completo = parts[2]
                            
                            nome_arquivo = caminho_completo.split("\\")[-1] if "\\" in caminho_completo else caminho_completo
                            # Clean trailing whitespace/tabs from file name
                            nome_arquivo = nome_arquivo.strip()
                            iso_time = parse_mach3_time(data_str, hora_str, live_event=live_batch)
                            
                            log_msg = f"[{iso_time}] {identidade_router} | {tipo} | {nome_arquivo}"
                            with open(os.path.join(os.path.dirname(__file__), "monitor.log"), "a", encoding="utf-8") as lf:
                                lf.write(log_msg + "\n")
                            print(log_msg)
                            
                            try:
                                if "INICIO" in tipo:
                                    processa_inicio(caminho_completo, nome_arquivo, iso_time, identidade_router)
                                elif "FIM" in tipo:
                                    processa_fim(iso_time, identidade_router)
                            except Exception as e:
                                print(f"[!] Erro ao processar evento {tipo} de {name}: {e}")
                synced_routers.add(name)
            
            if changed:
                save_state({n: {"last_pos": s["last_pos"]} for n, s in router_states.items()})
        except Exception as e:
            print(f"[!] Erro no loop: {e}")
            traceback.print_exc()
        
        time.sleep(1)

# ==========================================
# MONITOR LASERCAD & RUIDA LASER (UDP 5005 / PORTA 50200)
# ==========================================
import socket
import struct
import ctypes
import ctypes.wintypes

try:
    user32 = ctypes.windll.user32
    WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.wintypes.BOOL, ctypes.wintypes.HWND, ctypes.wintypes.LPARAM)
    WM_GETTEXT = 0x000D
    WM_GETTEXTLENGTH = 0x000E

    class RECT(ctypes.Structure):
        _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long),
                    ("right", ctypes.c_long), ("bottom", ctypes.c_long)]

    def get_wrect(hwnd):
        try:
            rect = RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            return rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top
        except Exception:
            return 0, 0, 0, 0

    def get_wtitle(hwnd):
        try:
            length = user32.GetWindowTextLengthW(hwnd)
            if length > 0:
                buff = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buff, length + 1)
                return buff.value
        except Exception:
            pass
        return ""

    def get_wtxt(hwnd):
        try:
            length = user32.SendMessageW(hwnd, WM_GETTEXTLENGTH, 0, 0)
            if length > 0:
                buff = ctypes.create_unicode_buffer(length + 1)
                user32.SendMessageW(hwnd, WM_GETTEXT, length + 1, ctypes.byref(buff))
                return buff.value
        except Exception:
            pass
        return ""

    def get_cls(hwnd):
        try:
            cbuff = ctypes.create_unicode_buffer(256)
            user32.GetClassNameW(hwnd, cbuff, 256)
            return cbuff.value
        except Exception:
            pass
        return ""

    def enum_desktop_windows(callback):
        try:
            hdesk = user32.OpenDesktopW("Default", 0, False, 0x0100)
            if hdesk:
                user32.EnumDesktopWindows(hdesk, WNDENUMPROC(callback), 0)
                user32.CloseDesktop(hdesk)
                return True
        except Exception:
            pass
        try:
            user32.EnumWindows(WNDENUMPROC(callback), 0)
            return True
        except Exception:
            pass
        return False
except Exception:
    user32 = None
    WNDENUMPROC = None
    def get_wtitle(hwnd): return ""
    def get_wtxt(hwnd): return ""
    def get_cls(hwnd): return ""
    def get_wrect(hwnd): return 0, 0, 0, 0
    def enum_desktop_windows(callback): return False

def get_historical_estimated_minutes(filename):
    if not filename:
        return None
    try:
        headers = get_headers()
        if not headers:
            return None
        resp = requests.get(f"{BASE_URL}/api/jobs", headers=headers, timeout=4)
        if resp.status_code == 200:
            clean_f = filename.lower().strip()
            for j in resp.json():
                if (j.get('file_name') or '').lower().strip() == clean_f:
                    est = j.get('estimated_minutes')
                    if est and float(est) > 0:
                        return float(est)
    except Exception:
        pass
    return None

class LaserMonitorThread(threading.Thread):
    # Tempo (em segundos) de segurança para considerar um corte esquecido em aberto (4 horas)
    IDLE_TIMEOUT = 14400
    # Protocolo nativo Trocen AWC (LaserCAD): porta UDP 2027, XOR 0x7D, registrador 0x0200 bit 0
    TROCEN_UDP_PORT = 2027
    TROCEN_XOR_KEY = 0x7D
    REG_WORK_STATUS = 0x0200
    REG_WORK_STATUS_EX = 0x0201
    WORKING_CONFIRM_POLLS = 3  # ~3s de WORKING contínuo (filtra o pulso de 1s do 1º bipe no envio do arquivo)
    IDLE_CONFIRM_POLLS = 3     # ~3s de IDLE contínuo após o 2º bipe para confirmar o fim real do corte

    def __init__(self, laser_ip="192.168.0.2", port=2027):
        super().__init__(daemon=True)
        self.laser_ip = laser_ip
        self.port = port
        self.status = "offline"  # offline, idle, working
        self.last_filename = None
        self.last_cfg_mtime = 0
        self.download_dialog_open = False
        self.running = True
        self.last_estimated_minutes = None
        self.last_bbox = (None, None, None)
        self.job_start_time = 0
        self.current_estimated_sec = None
        self.pending_filename = None  # Nome capturado DO DIÁLOGO enquanto a janela de Download estava aberta
        self.pending_filepath = None  # Caminho completo do projeto capturado (CorelDRAW / LaserCAD)
        # Controle exato do fluxo de 2 bipes da controladora Trocen AWC:
        # 1º bipe = arquivo recebido na memória (Download concluído, máquina ainda IDLE)
        # Início real = registrador 0x0200 bit 0 -> 1 (Working / Pausing)
        # 2º bipe = fim físico do corte -> registrador 0x0200 bit 0 -> 0 (Idle)
        self.pending_job = None       # dict com metadados do último arquivo enviado pelo LaserCAD
        self.download_done_time = 0
        self._udp_seq = 1
        self.awc_online = False
        self.awc_fail_streak = 0
        self.working_confirm_count = 0
        self.first_working_iso = None
        self.first_working_ts = 0
        self.idle_confirm_count = 0
        self.first_idle_iso = None
        self.started_by_awc = False

    def read_laser_ip_from_cfg(self, cfg_path):
        """Lê o IP configurado no LaserCAD (SoftCfg.ini -> Net0=-1062731774 => 192.168.0.2)."""
        try:
            if os.path.exists(cfg_path):
                with open(cfg_path, 'r', encoding='utf-8', errors='ignore') as f:
                    for line in f:
                        s = line.strip()
                        if s.startswith('Net0='):
                            raw_val = int(s.split('=', 1)[1].strip())
                            ip_str = socket.inet_ntoa(struct.pack('>I', raw_val & 0xFFFFFFFF))
                            if ip_str and ip_str != '0.0.0.0':
                                return ip_str
        except Exception:
            pass
        return self.laser_ip

    def query_trocen_status(self, timeout=0.9):
        """
        Consulta read-only à controladora Trocen AWC via UDP porta 2027.
        Lê registradores 0x0200 e 0x0201 (mesmo comando read-only usado pelo LaserCAD).
        Retorna dict {'online': True, 'working': bool, 'reg_200': int, 'reg_201': int} ou None se offline.
        """
        # A controladora Trocen AWC reinicia a contagem de sequência a cada transação standalone em seq=1
        # (idêntico a func_504f20 do LaserCAD.exe: xor edi, edi; inc edi => seq=1 -> resp_seq=2)
        seq = 1

        payload = bytes([
            0xD7, 0x00, (self.REG_WORK_STATUS >> 7) & 0x7F, self.REG_WORK_STATUS & 0x7F,
            0xD7, 0x00, (self.REG_WORK_STATUS_EX >> 7) & 0x7F, self.REG_WORK_STATUS_EX & 0x7F,
        ])
        frame = struct.pack('>I', seq) + payload
        encoded = bytes(b ^ self.TROCEN_XOR_KEY for b in frame)

        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(timeout)
        try:
            sock.sendto(encoded, (self.laser_ip, self.port))
            resp, _ = sock.recvfrom(1024)
            if len(resp) < 4:
                return None
            decoded = bytes(b ^ self.TROCEN_XOR_KEY for b in resp)
            resp_seq = struct.unpack('>I', decoded[:4])[0]
            if resp_seq != ((seq + 1) & 0xFFFFFFFF):
                return None

            # Parser de registros 9 bytes: [0xD7, 0x01, r_hi, r_lo, v0, v1, v2, v3, v4]
            regs = {}
            body = decoded[4:]
            i = 0
            n = len(body)
            while i < n:
                if body[i] == 0xD7 and (i + 1) < n and body[i + 1] == 0x01 and (i + 9) <= n:
                    r_hi, r_lo = body[i + 2], body[i + 3]
                    v_bytes = body[i + 4:i + 9]
                    if not (r_hi & 0x80) and not (r_lo & 0x80) and not any(vb & 0x80 for vb in v_bytes):
                        reg_id = ((r_hi & 0x7F) << 7) | (r_lo & 0x7F)
                        val = 0
                        for vb in v_bytes:
                            val = ((val << 7) | (vb & 0x7F)) & 0xFFFFFFFF
                        regs[reg_id] = val
                        i += 9
                        continue
                i += 1

            if self.REG_WORK_STATUS in regs:
                reg_200 = regs[self.REG_WORK_STATUS]
                reg_201 = regs.get(self.REG_WORK_STATUS_EX, 0)
                return {
                    'online': True,
                    'working': bool(reg_200 & 1),  # bit 0 == 1 => Working ou Pausing
                    'reg_200': reg_200,
                    'reg_201': reg_201,
                }
            return None
        except Exception:
            return None
        finally:
            try:
                sock.close()
            except Exception:
                pass

    def get_lasercad_estimated_minutes(self):
        """Captura o tempo estimado de corte do LaserCAD (botão/janela Estimate Work Time) via Win32 API."""
        try:
            import re
            found_times = []

            def enum_windows_cb(hwnd, lparam):
                if user32.IsWindowVisible(hwnd):
                    title = get_wtitle(hwnd)
                    t_low = title.lower()
                    if "lasercad" in t_low or "laser" in t_low or "work time" in t_low or "estimate" in t_low:
                        def enum_child_cb(chwnd, lparam):
                            txt = get_wtxt(chwnd)
                            if txt:
                                m1 = re.search(r'(?:worked\s*times?|work\s*time|estimate\s*time)[:\s]+(\d{1,2}):(\d{2}):(\d{2})', txt, re.IGNORECASE)
                                if m1:
                                    h, m, s = map(int, m1.groups())
                                    tot = h * 60 + m + s / 60.0
                                    if tot > 0: found_times.append(tot)
                                elif "work time" in t_low or "estimate" in t_low or "calculat" in t_low:
                                    m2 = re.search(r'\b(\d{1,2}):(\d{2}):(\d{2})\b', txt)
                                    if m2:
                                        h, m, s = map(int, m2.groups())
                                        tot = h * 60 + m + s / 60.0
                                        if tot > 0: found_times.append(tot)
                            return True
                        user32.EnumChildWindows(hwnd, WNDENUMPROC(enum_child_cb), 0)
                return True

            enum_desktop_windows(enum_windows_cb)
            if found_times:
                return round(max(found_times), 2)
        except Exception:
            pass
        return None

    def get_lasercad_bounding_box(self):
        """Captura as dimensões exatas de largura (X) e altura (Y) do vetor/desenho no LaserCAD via Win32 API."""
        try:
            found_boxes = []

            def enum_win_cb(hwnd, lparam):
                if user32.IsWindowVisible(hwnd):
                    title = get_wtitle(hwnd)
                    if "lasercad" in title.lower() or "laser" in title.lower():
                        wx, wy, ww, wh = get_wrect(hwnd)
                        object_bar_edits = []

                        def enum_child_cb(chwnd, lparam):
                            ccls = get_cls(chwnd)
                            if ccls == "Edit":
                                cx, cy, cw, ch = get_wrect(chwnd)
                                rel_x = cx - wx
                                rel_y = cy - wy
                                txt = get_wtxt(chwnd)
                                if txt:
                                    clean = txt.replace('mm', '').strip()
                                    if ',' in clean and '.' in clean:
                                        if clean.rfind(',') > clean.rfind('.'):
                                            clean = clean.replace('.', '').replace(',', '.')
                                        else:
                                            clean = clean.replace(',', '')
                                    elif ',' in clean:
                                        clean = clean.replace(',', '.')
                                    try:
                                        val = float(clean)
                                        # Object Bar edit controls are in top-left toolbar area (rel_x < 400, rel_y < 160)
                                        if rel_x < 400 and rel_y < 160 and val > 0:
                                            object_bar_edits.append({
                                                'rel_x': rel_x,
                                                'rel_y': rel_y,
                                                'val': val
                                            })
                                    except ValueError:
                                        pass
                            return True

                        user32.EnumChildWindows(hwnd, WNDENUMPROC(enum_child_cb), 0)

                        # Column 2 (x ~ 140-230): Width (top Edit), Height (bottom Edit)
                        col2 = [e for e in object_bar_edits if 140 <= e['rel_x'] <= 230]
                        col2.sort(key=lambda e: e['rel_y'])

                        width_val = None
                        height_val = None

                        if len(col2) >= 2:
                            width_val = col2[0]['val']
                            height_val = col2[1]['val']
                        elif len(object_bar_edits) >= 4:
                            object_bar_edits.sort(key=lambda e: (e['rel_x'], e['rel_y']))
                            width_val = object_bar_edits[2]['val']
                            height_val = object_bar_edits[3]['val']

                        if width_val and height_val:
                            area_m2 = round((width_val / 1000.0) * (height_val / 1000.0), 4)
                            found_boxes.append((round(width_val, 2), round(height_val, 2), area_m2))
                return True

            enum_desktop_windows(enum_win_cb)

            if found_boxes:
                # Prefer non-full-bed boxes if available
                non_bed_boxes = [b for b in found_boxes if not (abs(b[0] - 1400.0) < 5 and abs(b[1] - 1010.0) < 5)]
                if non_bed_boxes:
                    return non_bed_boxes[0]
                return found_boxes[0]
        except Exception:
            pass
        return None, None, None

    def _build_job_metadata(self, soft_cfg_path, prefer_pending=True):
        """Monta metadados do arquivo (nome, caminho, tempo estimado, m²) para abrir o job."""
        now_ts = time.time()
        if prefer_pending and self.pending_job and (now_ts - self.pending_job.get('captured_at', 0)) < 7200:
            meta = dict(self.pending_job)
            if not meta.get('estimated_minutes'):
                meta['estimated_minutes'] = (
                    self.last_estimated_minutes
                    or self.get_lasercad_estimated_minutes()
                    or get_historical_estimated_minutes(meta['file_name'])
                )
            if not meta.get('max_x'):
                bx, by, barea = self.last_bbox if self.last_bbox[0] else self.get_lasercad_bounding_box()
                meta['max_x'], meta['max_y'], meta['area_m2'] = bx, by, barea
            return meta

        doc, fpath = self.read_doc_info(soft_cfg_path)
        file_to_report = (
            self.pending_filename
            or doc
            or self.last_filename
            or f"Corte Laser {datetime.datetime.now().strftime('%H:%M')}"
        )
        path_to_report = self.pending_filepath or fpath or f"LaserCAD\\{file_to_report}"
        est_to_report = self.last_estimated_minutes or self.get_lasercad_estimated_minutes()
        if not est_to_report:
            est_to_report = get_historical_estimated_minutes(file_to_report)
        res_x, res_y, res_area = self.last_bbox if self.last_bbox[0] else self.get_lasercad_bounding_box()
        return {
            'file_name': file_to_report,
            'file_path': path_to_report,
            'estimated_minutes': est_to_report,
            'max_x': res_x,
            'max_y': res_y,
            'area_m2': res_area,
            'captured_at': now_ts,
        }

    def _open_laser_job(self, meta, started_by_awc=True, start_iso=None, start_ts=None):
        now_ts = start_ts or time.time()
        iso_to_use = start_iso or datetime.datetime.now().astimezone().isoformat()
        file_to_report = meta['file_name']
        path_to_report = meta['file_path']
        est_to_report = meta.get('estimated_minutes')
        res_x = meta.get('max_x')
        res_y = meta.get('max_y')
        res_area = meta.get('area_m2')

        origem_tag = "CONTROLADORA AWC (INÍCIO REAL DO CORTE)" if started_by_awc else "FALLBACK LASERCAD (OFFLINE)"
        print(f"[+] LASER {origem_tag} — ABRINDO JOB: {file_to_report} (Caminho: {path_to_report})")

        processa_inicio(
            caminho=path_to_report,
            nome_arquivo=file_to_report,
            iso_time=iso_to_use,
            origem="Laser Ruida",
            estimated_minutes=est_to_report,
            max_x=res_x,
            max_y=res_y,
            area_m2=res_area
        )
        self.status = "working"
        self.job_start_time = now_ts
        self.current_estimated_sec = (est_to_report * 60.0) if est_to_report else None
        self.started_by_awc = started_by_awc
        self.working_confirm_count = 0
        self.first_working_iso = None
        self.first_working_ts = 0
        self.idle_confirm_count = 0
        self.first_idle_iso = None
        self.last_filename = file_to_report
        self.pending_job = None
        self.pending_filename = None
        self.pending_filepath = None
        self.last_estimated_minutes = None
        self.last_bbox = (None, None, None)

    def _close_laser_job(self, reason, finish_iso=None):
        dur_sec = (time.time() - self.job_start_time) if self.job_start_time > 0 else 0
        print(f"[+] LASER CORTE FINALIZADO ({dur_sec:.1f}s / {dur_sec/60.0:.2f} min): {reason}")
        processa_fim(finish_iso or datetime.datetime.now().astimezone().isoformat(), "Laser Ruida")
        self.status = "idle"
        self.job_start_time = 0
        self.current_estimated_sec = None
        self.idle_confirm_count = 0
        self.first_idle_iso = None
        self.started_by_awc = False

    def run(self):
        soft_cfg_path = r"C:\LaserCAD\AWCCfg\SoftCfg.ini"
        self.laser_ip = self.read_laser_ip_from_cfg(soft_cfg_path)
        print(f"[*] Monitor de Laser Trocen AWC iniciado em {self.laser_ip}:{self.port} (UDP nativo + LaserCAD)...")

        # Inicializar DocName
        if os.path.exists(soft_cfg_path):
            self.last_cfg_mtime = os.path.getmtime(soft_cfg_path)
            doc = self.read_doc_name(soft_cfg_path)
            if doc:
                self.last_filename = doc
                print(f"[*] Projeto atual no LaserCAD: {doc}")

        while self.running:
            try:
                # 0. Capturar tempo estimado e dimensões m² se visíveis no LaserCAD
                captured_est = self.get_lasercad_estimated_minutes()
                if captured_est:
                    self.last_estimated_minutes = captured_est

                bx, by, barea = self.get_lasercad_bounding_box()
                if bx and by:
                    self.last_bbox = (bx, by, barea)

                now_ts = time.time()

                # 1. Capturar envio de arquivo no LaserCAD (1º BIPE = arquivo na memória da Laser)
                download_visible = self.is_download_dialog_open()
                download_just_finished = False

                if download_visible:
                    if not self.download_dialog_open:
                        self.download_dialog_open = True
                        doc, fpath = self.read_doc_info(soft_cfg_path)
                        if doc:
                            self.pending_filename = doc
                            self.last_filename = doc
                        if fpath:
                            self.pending_filepath = fpath

                elif not download_visible and self.download_dialog_open:
                    self.download_dialog_open = False
                    download_just_finished = True
                    self.download_done_time = now_ts
                    self.pending_job = self._build_job_metadata(soft_cfg_path, prefer_pending=False)
                    self.last_filename = self.pending_job['file_name']
                    print(
                        f"[*] LASER 1º BIPE (arquivo enviado para memória): "
                        f"{self.pending_job['file_name']} — aguardando início físico do corte na controladora..."
                    )

                # 1.5. Atualização de SoftCfg.ini (usuário abrindo/editando arquivo no LaserCAD)
                # NUNCA encerra um corte em andamento! Apenas prepara metadados do próximo arquivo.
                if os.path.exists(soft_cfg_path):
                    cur_mtime = os.path.getmtime(soft_cfg_path)
                    if cur_mtime > self.last_cfg_mtime:
                        self.last_cfg_mtime = cur_mtime
                        new_ip = self.read_laser_ip_from_cfg(soft_cfg_path)
                        if new_ip != self.laser_ip:
                            print(f"[*] IP da Laser atualizado via SoftCfg.ini: {self.laser_ip} -> {new_ip}")
                            self.laser_ip = new_ip
                        doc, fpath = self.read_doc_info(soft_cfg_path)
                        if doc:
                            self.last_filename = doc
                            if self.status != "working":
                                self.pending_job = {
                                    'file_name': doc,
                                    'file_path': fpath or f"LaserCAD\\{doc}",
                                    'estimated_minutes': self.last_estimated_minutes or self.get_lasercad_estimated_minutes(),
                                    'max_x': self.last_bbox[0],
                                    'max_y': self.last_bbox[1],
                                    'area_m2': self.last_bbox[2],
                                    'captured_at': now_ts,
                                }

                # 2. TELEMETRIA REAL DA CONTROLADORA TROCEN AWC (UDP 2027, registrador 0x0200 bit 0)
                # Não envia pacotes UDP enquanto o diálogo de Download do LaserCAD está transferindo arquivo
                if self.download_dialog_open or (now_ts - self.download_done_time) < 1.5:
                    time.sleep(1)
                    continue

                awc = self.query_trocen_status(timeout=0.9)

                if awc is not None:
                    was_offline = not self.awc_online
                    self.awc_online = True
                    self.awc_fail_streak = 0
                    if was_offline:
                        print(f"[+] Laser Trocen AWC ({self.laser_ip}:{self.port}) ONLINE! (reg 0x0200={awc['reg_200']:#x})")
                        if self.status == "offline":
                            self.status = "idle"

                    if awc['working']:
                        # Controladora sinalizou bit 0 == 1 (Working/Pausing ou pulso curto de 1s do 1º bipe)
                        self.idle_confirm_count = 0
                        self.first_idle_iso = None
                        if self.status != "working":
                            self.working_confirm_count += 1
                            if self.working_confirm_count == 1:
                                self.first_working_iso = datetime.datetime.now().astimezone().isoformat()
                                self.first_working_ts = now_ts
                            if self.working_confirm_count >= self.WORKING_CONFIRM_POLLS:
                                meta = self._build_job_metadata(soft_cfg_path, prefer_pending=True)
                                self._open_laser_job(
                                    meta,
                                    started_by_awc=True,
                                    start_iso=self.first_working_iso,
                                    start_ts=self.first_working_ts,
                                )
                        else:
                            # Se estava em fallback e agora a controladora respondeu working, assume controle real
                            self.started_by_awc = True
                    else:
                        # Controladora confirmou: MÁQUINA PARADA / IDLE (antes do Start ou após o 2º BIPE)
                        if self.working_confirm_count > 0 and self.status != "working":
                            print(
                                f"[*] Pulso curto de {self.working_confirm_count}s na Laser ignorado "
                                f"(1º bipe / recebimento de arquivo ou enquadramento)."
                            )
                        self.working_confirm_count = 0
                        self.first_working_iso = None
                        self.first_working_ts = 0

                        if self.status == "working":
                            self.idle_confirm_count += 1
                            if self.idle_confirm_count == 1:
                                self.first_idle_iso = datetime.datetime.now().astimezone().isoformat()
                                print(
                                    f"[*] Laser sinalizou IDLE (2º bipe detectado). "
                                    f"Confirmando {self.IDLE_CONFIRM_POLLS} leituras consecutivas..."
                                )
                            if self.idle_confirm_count >= self.IDLE_CONFIRM_POLLS:
                                self._close_laser_job(
                                    reason="2º bipe / fim físico confirmado pela controladora Trocen AWC (0x0200=IDLE)",
                                    finish_iso=self.first_idle_iso
                                )
                        elif self.status == "offline":
                            self.status = "idle"

                else:
                    # Sem resposta UDP nesta leitura
                    self.awc_fail_streak += 1
                    if self.awc_fail_streak == 15:
                        self.awc_online = False
                        if self.status != "working" and self.status != "offline":
                            print(f"[!] Laser Trocen AWC ({self.laser_ip}:{self.port}) offline / sem resposta UDP.")
                            self.status = "offline"

                    # Se estava cortando sob telemetria real e a máquina desligou/perdeu rede por > 30s
                    if self.status == "working" and self.started_by_awc and self.awc_fail_streak >= 30:
                        self._close_laser_job(reason="controladora ficou offline/desligada por mais de 30s durante o corte")
                        self.status = "offline"

                    # Fallback SOMENTE quando a controladora NÃO está acessível via UDP (ex: cabo USB ou rede isolada)
                    if not self.awc_online and download_just_finished and self.pending_job:
                        if self.status == "working":
                            self._close_laser_job(reason="novo download iniciado no LaserCAD (modo fallback offline)")
                        self._open_laser_job(self.pending_job, started_by_awc=False)

                    # Encerramento de segurança SOMENTE no modo fallback offline (NUNCA quando AWC está online!)
                    if self.status == "working" and not self.started_by_awc:
                        job_dur = (now_ts - self.job_start_time) if self.job_start_time > 0 else 0
                        if self.current_estimated_sec and self.current_estimated_sec > 0:
                            target_sec = max(self.current_estimated_sec * 1.25, self.current_estimated_sec + 60)
                            if job_dur >= target_sec:
                                self._close_laser_job(
                                    reason=f"fallback offline: tempo estimado + margem concluído ({job_dur:.0f}s / {self.current_estimated_sec:.0f}s)"
                                )
                        elif job_dur >= 1800:
                            self._close_laser_job(reason=f"fallback offline: timeout de segurança ({int(job_dur)}s)")

                # 3. Proteção absoluta contra job esquecido aberto > 4 horas (ex: pausa infinita)
                if self.status == "working" and self.job_start_time > 0 and (now_ts - self.job_start_time) >= self.IDLE_TIMEOUT:
                    self._close_laser_job(reason=f"limite máximo de segurança atingido ({self.IDLE_TIMEOUT}s)")

            except Exception:
                pass

            time.sleep(1)

    def is_download_dialog_open(self):
        """Detectar se a janela de Download / Transmissão do LaserCAD está aberta via Win32 API"""
        found = False
        target_titles = ["download document", "download", "baixar", "enviar", "transfer", "download file"]
        try:
            def enum_cb(hwnd, lparam):
                nonlocal found
                if user32.IsWindowVisible(hwnd):
                    title = get_wtitle(hwnd).strip().lower()
                    cls = get_cls(hwnd)
                    for t in target_titles:
                        if t == title or (cls == "#32770" and t in title):
                            found = True
                            return False
                return True
            enum_desktop_windows(enum_cb)
        except Exception:
            pass
        return found

    def extract_path_from_window_title(self, title):
        if not title:
            return None
        try:
            clean_title = title
            # Strip known app prefixes
            for prefix in ["CorelDRAW - ", "LaserCAD - ", "LaserCut - "]:
                if clean_title.lower().startswith(prefix.lower()):
                    clean_title = clean_title[len(prefix):].strip()
                    break

            # 1. Match full Windows path e.g. C:\Folder\file.cdr
            win_path_match = re.search(r'([a-zA-Z]:\\[^\*\>\<\?\"]+)', clean_title)
            if win_path_match:
                p = win_path_match.group(1).strip()
                for suffix in [" - CorelDRAW", " - LaserCAD", " - LaserCut"]:
                    if p.lower().endswith(suffix.lower()):
                        p = p[:-len(suffix)].strip()
                if ']' in p:
                    p = p.split(']')[0].strip()
                return p.rstrip('*]').strip()

            # 2. Match UNC path e.g. \\Server\Folder\file.cdr
            unc_path_match = re.search(r'(\\\\[^\*\>\<\?\"]+)', clean_title)
            if unc_path_match:
                p = unc_path_match.group(1).strip()
                for suffix in [" - CorelDRAW", " - LaserCAD", " - LaserCut"]:
                    if p.lower().endswith(suffix.lower()):
                        p = p[:-len(suffix)].strip()
                if ']' in p:
                    p = p.split(']')[0].strip()
                return p.rstrip('*]').strip()

            # 3. Match filename ending in .cdr, .pw5, .dxf, .ai
            cdr_match = re.search(r'([^\s\\/\[\]]+\.(?:cdr|pw5|dxf|ai))', title, re.IGNORECASE)
            if cdr_match:
                return cdr_match.group(1)

            # 4. Match CorelDRAW bracket format e.g. [Document Name]
            bracket_match = re.search(r'\[([^\]]+)\]', title)
            if bracket_match:
                return bracket_match.group(1).rstrip('*').strip()
        except Exception:
            pass
        return None

    def find_file_on_disk_by_name(self, target_name):
        if not target_name or target_name.lower().startswith('doc') or target_name.lower() == 'untitled':
            return None
        clean_target = target_name.lower().replace('.cdr','').replace('.pw5','').replace('.dxf','').replace('.txt','').replace('.tap','').strip()
        if len(clean_target) < 3:
            return None

        now_ts = time.time()
        if not hasattr(self, '_disk_search_cache'):
            self._disk_search_cache = {}
        cached = self._disk_search_cache.get(clean_target)
        if cached and (now_ts - cached[1]) < 300:
            return cached[0]

        home = os.path.expanduser("~")
        search_dirs = [
            r"E:\arquivos 2024\ARQUIVOS 2026",
            r"E:\arquivos 2026",
            r"D:\arquivos 2026",
            r"C:\Projetos",
            r"C:\Clientes",
            os.path.join(home, "Desktop"),
            os.path.join(home, "Downloads"),
            os.path.join(home, "Documents"),
            r"E:\arquivos 2024",
        ]

        matches = []
        for d in search_dirs:
            if os.path.exists(d):
                try:
                    for root, _, files in os.walk(d):
                        for f in files:
                            if clean_target in f.lower() and f.lower().endswith(('.cdr', '.pw5', '.dxf', '.ai', '.txt', '.tap', '.nc', '.cnc', '.gcode')):
                                fp = os.path.join(root, f)
                                try:
                                    matches.append((fp, os.path.getmtime(fp)))
                                except Exception:
                                    pass
                    if matches:
                        break
                except Exception:
                    pass

        res = None
        if matches:
            matches.sort(key=lambda x: x[1], reverse=True)
            res = matches[0][0]
        self._disk_search_cache[clean_target] = (res, now_ts)
        return res

    def find_most_recent_cdr_file(self, max_age_seconds=14400):
        home = os.path.expanduser("~")
        search_dirs = [
            r"E:\arquivos 2024\ARQUIVOS 2026\router\2652c - parede A",
            r"E:\arquivos 2024\ARQUIVOS 2026\router",
            r"E:\arquivos 2024\ARQUIVOS 2026",
            r"E:\arquivos 2024",
            r"E:\arquivos 2026",
            r"D:\arquivos 2026",
            r"C:\Projetos",
            r"C:\Clientes",
            os.path.join(home, "Desktop"),
            os.path.join(home, "Downloads"),
            os.path.join(home, "Documents")
        ]
        
        now = time.time()
        newest_file = None
        newest_mtime = 0
        
        for d in search_dirs:
            if os.path.exists(d):
                try:
                    for root, _, files in os.walk(d):
                        for f in files:
                            if f.lower().endswith(('.cdr', '.pw5', '.dxf', '.ai', '.txt', '.tap', '.nc', '.cnc', '.gcode')):
                                fp = os.path.join(root, f)
                                try:
                                    mtime = os.path.getmtime(fp)
                                    if (now - mtime) < max_age_seconds and mtime > newest_mtime:
                                        newest_mtime = mtime
                                        newest_file = fp
                                except Exception:
                                    pass
                except Exception:
                    pass
                    
        return newest_file

    def read_doc_info(self, cfg_path):
        """
        Lê as informações ativas (Nome do Documento e Caminho Completo do Arquivo/Projeto)
        procurando no CorelDRAW, no LaserCAD, em Arquivos Recentes e no SoftCfg.ini.
        Retorna uma tupla: (doc_name, full_file_path)
        """
        doc_from_dialog = None
        doc_from_title = None
        path_from_title = None
        corel_doc_name = None
        corel_file_path = None

        # 1. Checar Janela Ativa do CorelDRAW (onde o operador desenvolve os projetos do LaserCAD)
        try:
            def enum_corel_cb(hwnd, lparam):
                nonlocal corel_doc_name, corel_file_path
                title = get_wtitle(hwnd)
                if title and "corel" in title.lower():
                    # Ignorar janelas de sistema/utilitários que contêm "corel" no caminho
                    title_lower = title.lower()
                    if "gdi+" in title_lower or "interprocesscontroller" in title_lower:
                        return True
                    # Só aceitar janelas que parecem ser a janela principal do CorelDRAW
                    if not title_lower.startswith("coreldraw"):
                        return True
                    extracted = self.extract_path_from_window_title(title)
                    if extracted:
                        # Ignorar caminhos de executáveis
                        if extracted.lower().endswith(".exe"):
                            return True
                        if "\\" in extracted or "/" in extracted:
                            corel_file_path = extracted
                            corel_doc_name = extracted.split("\\")[-1].split("/")[-1]
                        elif not corel_doc_name:
                            corel_doc_name = extracted
                return True

            enum_desktop_windows(enum_corel_cb)
        except Exception:
            pass

        # 2. Tentar ler do campo 'Name:' do diálogo Download Document ou Título do LaserCAD
        try:
            def enum_win_cb(hwnd, lparam):
                nonlocal doc_from_dialog, doc_from_title, path_from_title
                title = get_wtitle(hwnd)
                if title:
                    if "download" in title.lower():
                        def enum_child(chwnd, lparam):
                            nonlocal doc_from_dialog
                            if get_cls(chwnd) == "Edit":
                                txt = get_wtxt(chwnd)
                                if txt and len(txt) >= 1 and not txt.replace('.','').replace(',','').isdigit() and 'mm' not in txt.lower() and '%' not in txt:
                                    if doc_from_dialog is None:
                                        doc_from_dialog = txt
                            return True
                        user32.EnumChildWindows(hwnd, WNDENUMPROC(enum_child), 0)
                    elif ("lasercad" in title.lower() or "lasercut" in title.lower()) and "-" in title:
                        extracted = self.extract_path_from_window_title(title)
                        if extracted:
                            if "\\" in extracted or "/" in extracted:
                                path_from_title = extracted
                                doc_from_title = extracted.split("\\")[-1].split("/")[-1]
                            elif not doc_from_title:
                                doc_from_title = extracted
                return True

            enum_desktop_windows(enum_win_cb)
        except Exception:
            pass

        # A) Se encontrou caminho completo válido no CorelDRAW:
        if corel_file_path and corel_doc_name and not corel_doc_name.lower().startswith('doc'):
            return corel_doc_name, corel_file_path

        # B) Se temos o nome (ex: PRATELEIR), busca o caminho correspondente no disco:
        target_name = corel_doc_name or doc_from_dialog or doc_from_title
        if target_name and not target_name.lower().startswith('doc') and target_name.lower() != 'untitled':
            disk_path = self.find_file_on_disk_by_name(target_name)
            if disk_path:
                return target_name, disk_path
            
            # Mesmo não achando o arquivo salvo no disco, se pegamos um nome real do Corel, usamos ele
            if corel_doc_name:
                return corel_doc_name, f"CorelDRAW\\{corel_doc_name}"

        # D) Se encontrou no diálogo de Download do LaserCAD
        if doc_from_dialog:
            return doc_from_dialog, path_from_title or f"LaserCAD\\{doc_from_dialog}"

        # E) Se encontrou no título da janela do LaserCAD
        if doc_from_title:
            return doc_from_title, path_from_title or f"LaserCAD\\{doc_from_title}"

        # F) Fallback para o SoftCfg.ini
        try:
            if os.path.exists(cfg_path):
                with open(cfg_path, 'r', encoding='utf-8', errors='ignore') as f:
                    for line in f:
                        if line.strip().startswith('DocName='):
                            val = line.strip().split('=', 1)[1].strip()
                            if val and len(val) >= 1 and val.lower() != 'untitled':
                                disk_path = self.find_file_on_disk_by_name(val)
                                return val, disk_path or f"LaserCAD\\{val}"
        except Exception:
            pass

        # C) FALLBACK PARA ARQUIVO RECENTE NO DISCO (.cdr / .pw5 editado nas últimas 4h):
        recent_cdr = self.find_most_recent_cdr_file(max_age_seconds=14400)
        if recent_cdr:
            clean_name = recent_cdr.split("\\")[-1].split("/")[-1]
            return clean_name, recent_cdr

        return None, None

    def read_doc_name(self, cfg_path):
        doc, _ = self.read_doc_info(cfg_path)
        return doc

    def find_recent_lasercad_file(self, search_dirs):
        now = time.time()
        for d in search_dirs:
            if os.path.exists(d):
                try:
                    for root, _, files in os.walk(d):
                        for f in files:
                            if f.lower().endswith(('.pw5', '.ud5', '.pw', '.dxf', '.plt', '.nc')):
                                fpath = os.path.join(root, f)
                                mtime = os.path.getmtime(fpath)
                                # Se modificado nos últimos 60 segundos
                                if now - mtime < 60:
                                    return f
                except Exception:
                    pass
        return None

def start_laser_monitor():
    t = LaserMonitorThread(laser_ip="192.168.0.2", port=2027)
    t.start()

if __name__ == "__main__":
    start_laser_monitor()
    main()

