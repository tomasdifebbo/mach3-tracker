import cv2
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import os
import shutil
import subprocess
import time

width, height = 1920, 1080
fps = 30
out_path = r"c:\DASHBOARD\Apresentacao_MACH3_Tracker.mp4"
public_path = r"c:\DASHBOARD\server\public\Apresentacao_MACH3_Tracker.mp4"
whatsapp_workspace_path = r"c:\DASHBOARD\Apresentacao_MACH3_Tracker_WhatsApp.mp4"
whatsapp_desktop_path = r"C:\Users\Atelier Arte\Desktop\Apresentacao_MACH3_Tracker_WhatsApp.mp4"

# Windows Fonts
font_badge = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 15)
font_title = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 26)
font_sub = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 18)
font_huge = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 48)
font_card_title = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)
font_card_sub = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 15)
font_mark = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)

# Load Mach3 Tracker logo
logo_path = r"c:\DASHBOARD\dashboard-v2\public\icon-512.png"
logo_img = None
if os.path.exists(logo_path):
    logo_img = Image.open(logo_path).convert("RGBA")

STEPS = [
    {
        "step": 1,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_dashboard.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_1.png",
        "badge": "ETAPA 01 DE 14 • TELEMETRIA AO VIVO",
        "title": "Status & Telemetria em Tempo Real (CNC, Laser & Vácuo)",
        "desc": "Acompanhamento simultâneo de Router Central, Router 2, Laser Ruida e Termoformadora com ETA e G-code."
    },
    {
        "step": 2,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_operador.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_2.png",
        "badge": "ETAPA 02 DE 14 • ALOCAÇÃO DA EQUIPE",
        "title": "Painel Equipe Hoje, Almoço & Limpeza do Setor",
        "desc": "Gestão visual de alocação de operadores: Na Fábrica, Almoço, Limpeza, Serviços Externos e Outros Setores."
    },
    {
        "step": 3,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_operador_timesheet.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_3.png",
        "badge": "ETAPA 03 DE 14 • RASTREAMENTO DIÁRIO",
        "title": "Linha do Tempo Diária (Cards Individuais por Trabalho)",
        "desc": "Rastreamento automático por período com cards individuais de início, término e duração exata de cada tarefa."
    },
    {
        "step": 4,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_encarregado_kanban.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_4.png",
        "badge": "ETAPA 04 DE 14 • GESTÃO DE PRODUÇÃO",
        "title": "Quadro Kanban de O.S. & Apontamentos Operacionais",
        "desc": "Painel Kanban interativo para gerenciar o fluxo da fábrica com direcionamento e avanço automático de corte."
    },
    {
        "step": 5,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_jobs.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_5.png",
        "badge": "ETAPA 05 DE 14 • RASTREABILIDADE & PDF",
        "title": "Histórico de Produção, Coluna Qtd & PDF Executivo",
        "desc": "Rastreio completo com m², custos em R$, coluna ajustável de quantidade e Relatório Executivo de 6 páginas."
    },
    {
        "step": 6,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_charts.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_6.png",
        "badge": "ETAPA 06 DE 14 • PRODUTIVIDADE & HISTÓRICO",
        "title": "Produtividade Semestral, Métricas OEE & Ranking",
        "desc": "Análise aprofundada dos últimos 6 meses com Disponibilidade, Desempenho, Qualidade e real vs. estimado."
    },
    {
        "step": 7,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_materials.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_7.png",
        "badge": "ETAPA 07 DE 14 • GESTÃO DE CUSTOS",
        "title": "Cadastro de Materiais & Calculadora de Insumos",
        "desc": "Precificação inteligente por m² de chapas (MDF, Acrílico, ACM, PVC) com cálculo automático de custo por lote."
    },
    {
        "step": 8,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_maintenance.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_8.png",
        "badge": "ETAPA 08 DE 14 • CONSERVAÇÃO & FALHAS",
        "title": "Manutenção Preventiva, Horímetro & Ocorrências",
        "desc": "Controle de horímetro acumulado, alertas de lubrificação, controle de chillers e reporte direto de falhas."
    },
    {
        "step": 9,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_settings_reports.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_9.png",
        "badge": "ETAPA 09 DE 14 • AUTOMAÇÃO & ALERTAS",
        "title": "Automação de Relatórios por E-mail & Alerta de Máquina Parada",
        "desc": "Disparo diário às 18:00 com fechamento por e-mail e alerta imediato caso alguma máquina fique inativa por >1h."
    },
    {
        "step": 10,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_settings.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_10.png",
        "badge": "ETAPA 10 DE 14 • FATURAMENTO & MARCA",
        "title": "Gestão de Assinatura, Recibos Oficiais & Marca da Empresa",
        "desc": "Recibos timbrados com CNPJ e autenticação digital, integração Mercado Pago, logo personalizada e temas."
    },
    {
        "step": 11,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_settings_pins.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_11.png",
        "badge": "ETAPA 11 DE 14 • CONTROLE DE ACESSO",
        "title": "Níveis de Acesso com Senha PIN (Gerente, Supervisor, Operador)",
        "desc": "Interface blindada para tablets no chão de fábrica com proteção por senha PIN para áreas sensíveis."
    },
    {
        "step": 12,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_pipeline_pastas.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_12.png",
        "badge": "ETAPA 12 DE 14 • PIPELINE & PASTAS",
        "title": "Pipeline de Arquivos CNC & Assistente Automático de Pastas",
        "desc": "Cópia automática da subpasta de produção (ex: 3 - OFICINA) com patch M101/M102 e ajuste de RPM do spindle."
    },
    {
        "step": 13,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_robo_mark_m102.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_13.png",
        "badge": "ETAPA 13 DE 14 • ROBÔ MARK & M102",
        "title": "Robô Mark & Validação Inteligente de Chapas (Macro M102)",
        "desc": "Avisos animados do Mark na oficina + validação automática no Histórico (só conta 2+ chapas com M102 ou tempo previsto)."
    },
    {
        "step": 14,
        "clean_img": r"C:\DASHBOARD\video_assets_demo\clean_app_windows_saas.png",
        "modal_img": r"C:\DASHBOARD\video_assets_demo\step_14.png",
        "badge": "ETAPA 14 DE 14 • APP WINDOWS SAAS",
        "title": "App Instalável Windows (.exe), Wizard 1º Acesso & Macros 1 Clique",
        "desc": "Instalador plug & play com Central de Automação Local, bandeja do Windows e instalação de macros M101/M102 em 1 clique."
    }
]


def draw_mark_robot(draw, cx, cy, scale=1.0, phase=0.0, blink=False):
    """Desenha o robô Mark animado (antena, visor ciano, núcleo âmbar e braço acenando)."""
    s = scale
    bob = math.sin(phase * 2.0) * 3.0 * s
    cy = cy + bob
    wave = math.sin(phase * 5.0) * 14.0 * s

    outline = (11, 15, 23, 255)
    silver = (203, 213, 225, 255)
    steel = (148, 163, 184, 255)
    torso_col = (71, 85, 105, 255)
    amber = (245, 158, 11, 255)
    cyan = (56, 232, 255, 255)
    ant_col = (239, 68, 68, 255) if int(phase * 2) % 2 == 0 else (255, 130, 130, 255)

    # Antena
    draw.line([(cx, cy - 82 * s), (cx, cy - 52 * s)], fill=steel, width=max(2, int(6 * s)))
    r_ant = 9 * s
    draw.ellipse([cx - r_ant, cy - 92 * s, cx + r_ant, cy - 92 * s + 2 * r_ant], fill=ant_col, outline=outline, width=max(1, int(2 * s)))

    # Cabeça
    draw.rounded_rectangle([cx - 38 * s, cy - 54 * s, cx + 38 * s, cy - 8 * s], radius=max(4, int(10 * s)), fill=silver, outline=outline, width=max(1, int(2 * s)))
    # Visor
    draw.rounded_rectangle([cx - 27 * s, cy - 42 * s, cx + 27 * s, cy - 22 * s], radius=max(2, int(5 * s)), fill=(15, 23, 42, 255))
    # Olhos ciano
    if not blink:
        draw.rectangle([cx - 19 * s, cy - 37 * s, cx - 5 * s, cy - 27 * s], fill=cyan)
        draw.rectangle([cx + 5 * s, cy - 37 * s, cx + 19 * s, cy - 27 * s], fill=cyan)
    else:
        draw.line([(cx - 19 * s, cy - 32 * s), (cx - 5 * s, cy - 32 * s)], fill=cyan, width=max(1, int(2 * s)))
        draw.line([(cx + 5 * s, cy - 32 * s), (cx + 19 * s, cy - 32 * s)], fill=cyan, width=max(1, int(2 * s)))

    # Ombros
    draw.rounded_rectangle([cx - 66 * s, cy - 4 * s, cx + 66 * s, cy + 16 * s], radius=max(3, int(6 * s)), fill=steel, outline=outline, width=max(1, int(2 * s)))

    # Braço esquerdo
    draw.line([(cx - 58 * s, cy + 10 * s), (cx - 72 * s, cy + 68 * s)], fill=silver, width=max(3, int(10 * s)))
    # Braço direito acenando!
    hx = cx + 96 * s + wave * 0.5
    hy = cy - 42 * s + wave
    draw.line([(cx + 58 * s, cy + 8 * s), (hx, hy)], fill=silver, width=max(3, int(10 * s)))
    draw.rounded_rectangle([hx - 12 * s, hy - 14 * s, hx + 12 * s, hy + 10 * s], radius=max(2, int(4 * s)), fill=amber, outline=outline, width=max(1, int(2 * s)))

    # Tronco
    draw.rounded_rectangle([cx - 40 * s, cy + 16 * s, cx + 40 * s, cy + 88 * s], radius=max(4, int(10 * s)), fill=torso_col, outline=outline, width=max(1, int(2 * s)))
    # Núcleo âmbar no peito
    draw.ellipse([cx - 15 * s, cy + 36 * s, cx + 15 * s, cy + 66 * s], fill=amber, outline=outline, width=max(1, int(2 * s)))

    # Pernas
    draw.rounded_rectangle([cx - 30 * s, cy + 88 * s, cx - 10 * s, cy + 124 * s], radius=max(2, int(4 * s)), fill=(100, 116, 139, 255), outline=outline, width=max(1, int(2 * s)))
    draw.rounded_rectangle([cx + 10 * s, cy + 88 * s, cx + 30 * s, cy + 124 * s], radius=max(2, int(4 * s)), fill=(100, 116, 139, 255), outline=outline, width=max(1, int(2 * s)))


def apply_ken_burns(img, scale):
    if scale <= 1.0001:
        return img
    h, w = img.shape[:2]
    new_w = int(w * scale)
    new_h = int(h * scale)
    resized = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
    dw = new_w - w
    dh = new_h - h
    x0 = dw // 2
    y0 = dh // 2
    cropped = resized[y0:y0 + h, x0:x0 + w]
    if cropped.shape[0] != h or cropped.shape[1] != w:
        cropped = cv2.resize(cropped, (w, h))
    return cropped


def draw_lower_third(frame_bgr, badge_text, title_text, desc_text, step_num, total_steps=14, frame_idx=0):
    img_pil = Image.fromarray(cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB))
    W, H = img_pil.size
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    bx0, by0, bx1, by1 = 50, H - 152, W - 210, H - 24

    # Glass background
    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=16, fill=(8, 14, 28, 242), outline=(6, 182, 212, 200), width=2)
    draw.line([(bx0 + 20, by0), (bx1 - 20, by0)], fill=(6, 182, 212, 255), width=2)

    # Badge pill
    badge_w = int(draw.textlength(badge_text, font=font_badge)) + 34
    draw.rounded_rectangle([bx0 + 25, by0 + 15, bx0 + 25 + badge_w, by0 + 43], radius=8, fill=(6, 182, 212, 45), outline=(6, 182, 212, 220), width=1)
    draw.text((bx0 + 42, by0 + 20), badge_text, font=font_badge, fill=(6, 182, 212, 255))

    draw.text((bx1 - 255, by0 + 20), "MARK • APRESENTADOR CNC", font=font_badge, fill=(16, 185, 129, 255))
    draw.text((bx0 + 25, by0 + 52), title_text, font=font_title, fill=(255, 255, 255, 255))
    draw.text((bx0 + 25, by0 + 90), desc_text, font=font_sub, fill=(203, 213, 225, 255))

    # Progress bar
    pb_y = by1 - 5
    draw.line([(bx0 + 16, pb_y), (bx1 - 16, pb_y)], fill=(255, 255, 255, 30), width=3)
    progress_w = int((bx1 - bx0 - 32) * (step_num / total_steps))
    draw.line([(bx0 + 16, pb_y), (bx0 + 16 + progress_w, pb_y)], fill=(6, 182, 212, 255), width=3)

    # Rabicho do balão apontando para o Mark no canto direito
    draw.polygon([(bx1, by0 + 58), (bx1 + 26, by0 + 72), (bx1, by0 + 88)], fill=(8, 14, 28, 242), outline=(6, 182, 212, 200))

    # Desenha o Robô Mark animado apresentando no canto inferior direito
    phase = frame_idx / float(fps)
    blink = (frame_idx % 95) in (0, 1, 2)
    draw_mark_robot(draw, W - 112, H - 102, scale=0.68, phase=phase, blink=blink)

    comp = Image.alpha_composite(img_pil.convert("RGBA"), overlay).convert("RGB")
    return cv2.cvtColor(np.array(comp), cv2.COLOR_RGB2BGR)


def create_intro_frame(f, total_frames):
    img = Image.new("RGBA", (width, height), (7, 11, 22, 255))
    draw = ImageDraw.Draw(img)

    for r in range(420, 60, -60):
        draw.ellipse([(width // 2 - r, height // 2 - 120 - r), (width // 2 + r, height // 2 - 120 + r)], outline=(6, 182, 212, 70))

    # Logo central superior
    card_w, card_h = 110, 110
    cx, cy = width // 2, 165
    draw.rounded_rectangle([cx - card_w // 2, cy - card_h // 2, cx + card_w // 2, cy + card_h // 2], radius=24, fill=(15, 23, 42, 255), outline=(6, 182, 212, 255), width=2)
    if logo_img:
        logo_resized = logo_img.resize((78, 78), Image.Resampling.LANCZOS)
        img.paste(logo_resized, (cx - 39, cy - 39), logo_resized)

    title1 = "MACH3 TRACKER INDUSTRIAL V2.0"
    w1 = draw.textlength(title1, font=font_huge)
    draw.text((width // 2 - w1 // 2, 250), title1, font=font_huge, fill=(6, 182, 212, 255))

    title2 = "APRESENTAÇÃO OFICIAL — COM AS NOVAS FUNÇÕES SAAS"
    w2 = draw.textlength(title2, font=font_title)
    draw.text((width // 2 - w2 // 2, 324), title2, font=font_title, fill=(255, 255, 255, 255))

    sub = "Telemetria CNC • Pipeline & Pastas • Validação M102 • App Instalável Windows (.exe) • Robô Mark"
    wsub = draw.textlength(sub, font=font_sub)
    draw.text((width // 2 - wsub // 2, 372), sub, font=font_sub, fill=(148, 163, 184, 255))

    # Balão do Mark + Robô Mark acenando no centro!
    bx0, by0, bx1, by1 = 420, 470, 1280, 685
    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=26, fill=(15, 26, 46, 250), outline=(16, 185, 129, 255), width=3)
    draw.polygon([(bx1, 560), (bx1 + 42, 585), (bx1, 610)], fill=(15, 26, 46, 250), outline=(16, 185, 129, 255))
    draw.text((bx0 + 36, by0 + 28), "MARK • ASSISTENTE INTELIGENTE DA OFICINA", font=font_badge, fill=(16, 185, 129, 255))
    draw.text((bx0 + 36, by0 + 62), "Olá, eu sou o Mark!", font=font_huge, fill=(255, 255, 255, 255))
    draw.text((bx0 + 36, by0 + 132), "Vou te mostrar como o MACH3 Tracker automatiza suas routers,", font=font_mark, fill=(203, 213, 225, 255))
    draw.text((bx0 + 36, by0 + 164), "pastas da oficina, validação M102 e app Windows em 1 clique!", font=font_mark, fill=(56, 232, 255, 255))

    phase = f / float(fps)
    blink = (f % 70) in (0, 1, 2)
    draw_mark_robot(draw, 1445, 620, scale=1.35, phase=phase, blink=blink)

    badge = "SISTEMA SAAS COMPLETO  •  INSTALADOR WINDOWS (.EXE)  •  14 MÓDULOS INTEGRADOS"
    wbadge = draw.textlength(badge, font=font_badge)
    bpx = width // 2 - int(wbadge) // 2
    bpy = height - 110
    draw.rounded_rectangle([bpx - 22, bpy - 8, bpx + int(wbadge) + 22, bpy + 28], radius=10, fill=(12, 34, 52, 240), outline=(6, 182, 212, 255), width=1)
    draw.text((bpx, bpy), badge, font=font_badge, fill=(6, 182, 212, 255))

    frame_bgr = cv2.cvtColor(np.array(img.convert("RGB")), cv2.COLOR_RGB2BGR)
    if f < 15:
        alpha = f / 15.0
        frame_bgr = (frame_bgr * alpha).astype(np.uint8)
    elif f > total_frames - 10:
        alpha = (total_frames - f) / 10.0
        frame_bgr = (frame_bgr * alpha).astype(np.uint8)
    return frame_bgr


def create_outro_frame(f, total_frames):
    img = Image.new("RGBA", (width, height), (7, 11, 22, 255))
    draw = ImageDraw.Draw(img)

    for r in range(420, 60, -60):
        draw.ellipse([(width // 2 - r, height // 2 - 140 - r), (width // 2 + r, height // 2 - 140 + r)], outline=(6, 182, 212, 60))

    t1 = "MACH3 TRACKER SAAS • PRONTO PARA SUA FÁBRICA"
    w1 = draw.textlength(t1, font=font_huge)
    draw.text((width // 2 - w1 // 2, 95), t1, font=font_huge, fill=(255, 255, 255, 255))

    t2 = "14 módulos integrados: Telemetria, Pipeline CNC, Robô Mark, Validação M102 e App Windows (.exe)"
    w2 = draw.textlength(t2, font=font_title)
    draw.text((width // 2 - w2 // 2, 168), t2, font=font_title, fill=(6, 182, 212, 255))

    cards = [
        ("1. Telemetria & Equipe ao Vivo", "Routers CNC, Laser Ruida, Termoformadora e Linha do Tempo da equipe."),
        ("2. Pipeline, Pastas & Patch M101/M102", "Cópia automática da subpasta de produção com ajuste de spindle S18000."),
        ("3. Robô Mark & Validação de Chapas", "Avisos animados no desktop e contagem real de chapas via macro M102."),
        ("4. App Windows (.exe) Plug & Play", "Wizard de 1º acesso, Central Local e instalação de macros em 1 clique.")
    ]

    card_coords = [
        (140, 265),
        (730, 265),
        (140, 405),
        (730, 405),
    ]
    for (c_title, c_sub), (x, y) in zip(cards, card_coords):
        draw.rounded_rectangle([x, y, x + 560, y + 115], radius=16, fill=(15, 23, 42, 250), outline=(55, 75, 110, 255), width=2)
        draw.text((x + 22, y + 20), c_title, font=font_card_title, fill=(6, 182, 212, 255))
        draw.text((x + 22, y + 56), c_sub, font=font_card_sub, fill=(203, 213, 225, 255))

    # Robô Mark se despedindo à direita!
    draw.rounded_rectangle([1360, 265, 1820, 415], radius=22, fill=(15, 26, 46, 250), outline=(16, 185, 129, 255), width=2)
    draw.text((1390, 290), "Mark se despede!", font=font_card_title, fill=(16, 185, 129, 255))
    draw.text((1390, 326), "Instale o App Windows e", font=font_sub, fill=(248, 250, 252, 255))
    draw.text((1390, 356), "automatize sua oficina hoje!", font=font_sub, fill=(56, 232, 255, 255))

    phase = f / float(fps)
    draw_mark_robot(draw, 1590, 610, scale=1.35, phase=phase, blink=False)

    footer = "MACH3 Tracker SaaS V2.0  •  https://mach3tracker.up.railway.app  •  App Windows (.exe) Incluso"
    wf = draw.textlength(footer, font=font_sub)
    draw.text((width // 2 - wf // 2, height - 70), footer, font=font_sub, fill=(148, 163, 184, 255))

    frame_bgr = cv2.cvtColor(np.array(img.convert("RGB")), cv2.COLOR_RGB2BGR)
    if f < 15:
        alpha = f / 15.0
        frame_bgr = (frame_bgr * alpha).astype(np.uint8)
    elif f > total_frames - 15:
        alpha = (total_frames - f) / 15.0
        frame_bgr = (frame_bgr * alpha).astype(np.uint8)
    return frame_bgr


def transcode_for_whatsapp(src_mp4, dst_mp4):
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        print("AVISO: ffmpeg não encontrado; copiando MP4 direto.")
        shutil.copyfile(src_mp4, dst_mp4)
        return
    cmd = [
        ffmpeg_bin, "-y",
        "-i", src_mp4,
        "-vf", "scale=1280:720:flags=lanczos",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "24",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-an",
        dst_mp4,
    ]
    print("Convertendo versão WhatsApp (H.264 720p)...")
    subprocess.run(cmd, check=True)


def main():
    print("Iniciando renderização oficial do vídeo com o ROBÔ MARK + novas funções SaaS...")
    t0 = time.time()

    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(out_path, fourcc, fps, (width, height))
    if not out.isOpened():
        raise RuntimeError("Não foi possível abrir o VideoWriter do OpenCV!")

    # 1. INTRO (3.5s = 105 frames com o Mark se apresentando)
    print("Renderizando Intro com o Robô Mark...")
    intro_frames = 105
    for f in range(intro_frames):
        out.write(create_intro_frame(f, intro_frames))

    total_steps = len(STEPS)
    loaded_steps = []
    for s in STEPS:
        clean = cv2.imread(s["clean_img"])
        modal = cv2.imread(s["modal_img"])
        if clean is None:
            raise FileNotFoundError(f"Imagem limpa não encontrada: {s['clean_img']}")
        if modal is None:
            raise FileNotFoundError(f"Imagem modal não encontrada: {s['modal_img']}")
        clean = cv2.resize(clean, (width, height), interpolation=cv2.INTER_LANCZOS4)
        modal = cv2.resize(modal, (width, height), interpolation=cv2.INTER_LANCZOS4)
        loaded_steps.append({**s, "clean": clean, "modal": modal})

    clean_duration = 60
    modal_duration = 90
    fade_frames = 6

    for s in loaded_steps:
        print(f"Renderizando Etapa {s['step']} de {total_steps}: {s['title']}...")
        clean_img = s["clean"]
        modal_img = s["modal"]

        for f in range(clean_duration):
            scale = 1.0 + 0.02 * (f / float(clean_duration))
            zoomed_clean = apply_ken_burns(clean_img, scale)
            clean_with_banner = draw_lower_third(
                zoomed_clean, s["badge"], s["title"], s["desc"], s["step"], total_steps, frame_idx=f
            )
            if f < 6:
                clean_with_banner = (clean_with_banner * (f / 6.0)).astype(np.uint8)
            if f < clean_duration - fade_frames:
                out.write(clean_with_banner)
            else:
                alpha = (f - (clean_duration - fade_frames)) / float(fade_frames)
                out.write(cv2.addWeighted(clean_with_banner, 1.0 - alpha, modal_img, alpha, 0))

        for f in range(modal_duration):
            scale = 1.0 + 0.015 * (f / float(modal_duration))
            zoomed_modal = apply_ken_burns(modal_img, scale)
            if f >= modal_duration - fade_frames:
                alpha = (modal_duration - 1 - f) / float(fade_frames)
                zoomed_modal = (zoomed_modal * alpha).astype(np.uint8)
            out.write(zoomed_modal)

    # 3. OUTRO (3.5s = 105 frames com o Mark se despedindo)
    print("Renderizando Encerramento com o Robô Mark...")
    outro_frames = 105
    for f in range(outro_frames):
        out.write(create_outro_frame(f, outro_frames))

    out.release()
    print(f"Full HD gravado em {out_path} ({time.time() - t0:.1f}s)")

    shutil.copyfile(out_path, public_path)
    transcode_for_whatsapp(out_path, whatsapp_workspace_path)
    shutil.copyfile(whatsapp_workspace_path, whatsapp_desktop_path)

    size_mb = os.path.getsize(whatsapp_desktop_path) / (1024 * 1024)
    print(f"CONCLUÍDO! Versão WhatsApp atualizada na Área de Trabalho: {whatsapp_desktop_path} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
