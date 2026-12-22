#!/usr/bin/env python3
"""
Robô Autônomo Coletor SIR — Gestão Rede Externa
Funciona independente do navegador e da máquina, com descoberta automática
entre REDE 1, REDE 2 e Reserva, login automático, renovação de sessão e
envio contínuo por CF para o portal Gestão Rede Externa.
"""

import base64
import getpass
import hashlib
import http.cookiejar
import json
import os
import re
import signal
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser

SIR_NETWORKS = [
    {"id": "rede1", "label": "REDE 1", "base": "http://10.13.54.150:20020", "entry": "/index.cfm?nofoc=yes"},
    {"id": "rede2", "label": "REDE 2", "base": "http://10.53.224.155", "entry": "/index.cfm?finalizada=sim"},
    {"id": "rede2_nofoc", "label": "REDE 2 (nofoc)", "base": "http://10.53.224.155", "entry": "/index.cfm?nofoc=yes"},
    {"id": "reserva", "label": "Reserva", "base": "http://172.30.130.133", "entry": "/index.cfm?nofoc=yes"},
]

REC_PATH = "/generico/NOVAlistaDeTarefasItensRecebidos.cfm"
RAL_PATH = "/navegacao/NOVAframesetNivel2ListaDeTarefas.cfm"
F_FILTRO = "frameFiltro"
F_LISTA = ("framesetNivel2ListaDeTarefas", "frameNivel3ItensRecebidos", "frameNivel2ItensRecebidosPrincipal")

DEFAULT_PORTAL_URL = "https://gestaoredeexterna.com.br"
DEFAULT_SYNC_TOKEN = "sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609"
DEFAULT_INTERVAL_SEC = 60

RUNNING = True


def _handle_sig(_sig, _frame):
    global RUNNING
    RUNNING = False
    print("\n[ROBÔ SIR] Encerrando com segurança...")


signal.signal(signal.SIGINT, _handle_sig)
if hasattr(signal, "SIGTERM"):
    signal.signal(signal.SIGTERM, _handle_sig)


def load_env_file(env_path):
    if not os.path.isfile(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


def ensure_interactive_env(env_path):
    load_env_file(env_path)
    sir_user = os.environ.get("SIR_USER", "").strip()
    sir_pass = os.environ.get("SIR_PASS", "").strip()
    if sir_user and sir_pass:
        return

    print("============================================================")
    print("  ROBÔ COLETOR SIR — CONFIGURAÇÃO INICIAL")
    print("  As credenciais ficam salvas apenas localmente no .env")
    print("============================================================")
    if not sys.stdin or not sys.stdin.isatty():
        raise RuntimeError("Defina SIR_USER e SIR_PASS no arquivo .env ou variáveis de ambiente.")

    sir_user = input("Usuário do SIR (matrícula/login): ").strip()
    sir_pass = getpass.getpass("Senha do SIR (oculta): ").strip()
    collector_name = input("Apelido / Regional deste robô (ex.: RJO-NO3, opcional): ").strip()

    if not sir_user or not sir_pass:
        raise RuntimeError("Usuário e senha do SIR são obrigatórios.")

    lines = [
        f"SIR_USER={sir_user}",
        f"SIR_PASS={sir_pass}",
        f"COLLECTOR_NAME={collector_name}",
        f"PORTAL_URL={os.environ.get('PORTAL_URL', DEFAULT_PORTAL_URL)}",
        f"SYNC_TOKEN={os.environ.get('SYNC_TOKEN', DEFAULT_SYNC_TOKEN)}",
        f"SYNC_INTERVAL_SEC={os.environ.get('SYNC_INTERVAL_SEC', str(DEFAULT_INTERVAL_SEC))}",
    ]
    with open(env_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    load_env_file(env_path)
    print(f"[ROBÔ SIR] Configuração salva em {env_path}\n")


def decode_sir_bytes(raw_bytes):
    try:
        txt = raw_bytes.decode("utf-8")
        if "\ufffd" not in txt:
            return txt
    except UnicodeDecodeError:
        pass
    return raw_bytes.decode("iso-8859-1", errors="replace")


def is_login_page(html):
    low = (html or "").lower()
    return (
        "loginexecutar.cfm" in low
        or 'name="senha"' in low
        or "name='senha'" in low
        or 'name="usuario"' in low
        or "name='usuario'" in low
        or ('type="password"' in low and "login" in low)
    )


def has_sir_task_table(html):
    if not html or not re.search(r"<table\b", html, re.I):
        return False
    return bool(
        re.search(r"num\.?\s*recup", html, re.I)
        or re.search(r"itens recebidos pelo centro funcional", html, re.I)
        or re.search(r"\b(?:RAL|REC)-\d{4,10}/\d{4}\b", html, re.I)
    )


def extract_frames(html):
    frames = []
    for m in re.finditer(r"<(?:i?frame)\b([^>]*)>", html or "", re.I):
        attrs = m.group(1)
        src_m = re.search(r'\bsrc\s*=\s*["\']([^"\']+)["\']', attrs, re.I)
        if not src_m:
            continue
        name_m = re.search(r'\b(?:name|id)\s*=\s*["\']([^"\']+)["\']', attrs, re.I)
        frames.append({"name": name_m.group(1).strip() if name_m else "", "src": src_m.group(1).strip()})
    return frames


def extract_forms(html):
    forms = []
    for fm in re.finditer(r"<form\b([^>]*)>([\s\S]*?)</form>", html or "", re.I):
        attrs, body = fm.group(1), fm.group(2)
        act_m = re.search(r'\baction\s*=\s*["\']([^"\']*)["\']', attrs, re.I)
        met_m = re.search(r'\bmethod\s*=\s*["\']([^"\']*)["\']', attrs, re.I)
        fields = {}
        buttons = {}
        selects = {}

        for im in re.finditer(r"<input\b([^>]*)>", body, re.I):
            ia = im.group(1)
            nm_m = re.search(r'\bname\s*=\s*["\']([^"\']+)["\']', ia, re.I)
            if not nm_m:
                continue
            name = nm_m.group(1)
            tp_m = re.search(r'\btype\s*=\s*["\']([^"\']+)["\']', ia, re.I)
            tp = (tp_m.group(1) if tp_m else "text").lower()
            vl_m = re.search(r'\bvalue\s*=\s*["\']([^"\']*)["\']', ia, re.I)
            val = vl_m.group(1) if vl_m else ""
            if tp in ("submit", "image"):
                buttons[name] = val or "Exibir"
            elif tp in ("checkbox", "radio"):
                if re.search(r"\bchecked\b", ia, re.I):
                    fields[name] = val or "on"
            elif tp not in ("reset", "button"):
                fields[name] = val

        for sm in re.finditer(r"<select\b([^>]*)>([\s\S]*?)</select>", body, re.I):
            sa, sb = sm.group(1), sm.group(2)
            nm_m = re.search(r'\bname\s*=\s*["\']([^"\']+)["\']', sa, re.I)
            if not nm_m:
                continue
            name = nm_m.group(1)
            opts = []
            sel_val = ""
            for om in re.finditer(r"<option\b([^>]*)>([\s\S]*?)</option>", sb, re.I):
                oa = om.group(1)
                ov_m = re.search(r'\bvalue\s*=\s*["\']([^"\']*)["\']', oa, re.I)
                ov = ov_m.group(1) if ov_m else re.sub(r"<[^>]+>", "", om.group(2)).strip()
                opts.append(ov)
                if re.search(r"\bselected\b", oa, re.I):
                    sel_val = ov
            selects[name] = opts
            fields[name] = sel_val

        forms.append({
            "action": act_m.group(1) if act_m else "",
            "method": (met_m.group(1) if met_m else "POST").upper(),
            "fields": fields,
            "buttons": buttons,
            "selects": selects,
        })
    return forms


def clean_filter_fields(form, tipo_target):
    fields = {}
    for k, v in form["fields"].items():
        low = k.lower()
        if any(x in low for x in ("cf", "centro", "regional", "area", "cliente", "login", "segmento", "abertura", "data")) or low.startswith("dt"):
            fields[k] = ""
        elif "receb" in low:
            fields[k] = v or "on"
        elif any(x in low for x in ("ocult", "meus", "enviad")):
            continue
        else:
            fields[k] = v

    for sel_name, opts in form["selects"].items():
        if sel_name == "indic_tipo_recup" or "tipo" in sel_name.lower() or any(re.match(r"^(RAL|REC)$", o, re.I) for o in opts):
            match = next((o for o in opts if o.upper() == tipo_target), tipo_target)
            fields[sel_name] = match
        elif "cf" in sel_name.lower() or "centro" in sel_name.lower():
            fields[sel_name] = ""

    if "confirma" in form["buttons"]:
        fields["confirma"] = form["buttons"]["confirma"]
    elif form["buttons"]:
        bk, bv = next(iter(form["buttons"].items()))
        fields[bk] = bv
    return fields


class SirClient:
    def __init__(self, sir_user, sir_pass):
        self.sir_user = sir_user
        self.sir_pass = sir_pass
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.active_net = None

    def fetch(self, url, method="GET", fields=None, referer=None, timeout=30):
        data = None
        final_url = url
        headers = {"User-Agent": "GestaoRedeExterna-Robot/3.0"}
        if referer:
            headers["Referer"] = referer
        if fields:
            enc = urllib.parse.urlencode(fields).encode("utf-8")
            if method.upper() == "GET":
                sep = "&" if "?" in url else "?"
                final_url = f"{url}{sep}{enc.decode('utf-8')}"
            else:
                data = enc
                headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        req = urllib.request.Request(final_url, data=data, headers=headers, method=method.upper())
        with self.opener.open(req, timeout=timeout) as resp:
            raw = resp.read()
            html = decode_sir_bytes(raw)
            return {"html": html, "url": resp.geturl(), "status": resp.status}

    def resolve_network(self):
        for net in SIR_NETWORKS:
            try:
                res = self.fetch(net["base"] + net["entry"], timeout=8)
                self.active_net = net
                return net, res
            except Exception:
                continue
        raise RuntimeError("Nenhuma rede SIR (REDE 1 / REDE 2 / Reserva) respondeu. Verifique rede/VPN Claro.")

    def find_login_form(self, url, html, depth=0):
        for f in extract_forms(html):
            keys = list(f["fields"].keys())
            if any(re.match(r"^(usuario|login|user)", k, re.I) for k in keys) and any(re.match(r"^(senha|pass)", k, re.I) for k in keys):
                return f, url
        if depth < 3:
            for fr in extract_frames(html):
                try:
                    nxt = urllib.parse.urljoin(url, fr["src"])
                    sub = self.fetch(nxt, referer=url, timeout=15)
                    found = self.find_login_form(sub["url"], sub["html"], depth + 1)
                    if found:
                        return found
                except Exception:
                    pass
        return None

    def login(self):
        net, entry_res = self.resolve_network()
        base = net["base"]
        found = self.find_login_form(entry_res["url"], entry_res["html"])
        if not found:
            root_res = self.fetch(base + "/", timeout=12)
            found = self.find_login_form(root_res["url"], root_res["html"])
        if not found:
            raise RuntimeError("Formulário de login do SIR não encontrado.")

        form, form_url = found
        fields = dict(form["fields"])
        u_key = next(k for k in fields if re.match(r"^(usuario|login|user)", k, re.I))
        p_key = next(k for k in fields if re.match(r"^(senha|pass)", k, re.I))
        fields[u_key] = self.sir_user
        fields[p_key] = self.sir_pass
        if form["buttons"]:
            bk, bv = next(iter(form["buttons"].items()))
            fields[bk] = bv

        act = urllib.parse.urljoin(form_url, form["action"]) if form["action"] else f"{base}/generico/loginExecutar.cfm"
        self.fetch(act, method=form["method"], fields=fields, referer=form_url)
        chk = self.fetch(base + REC_PATH)
        if is_login_page(chk["html"]):
            raise RuntimeError("Usuário ou senha do SIR inválidos ou bloqueados.")
        return net

    def find_ral_list(self, html, url, depth=0):
        if has_sir_task_table(html):
            return html
        if depth >= 4:
            return None
        frames = extract_frames(html)
        ordered = [fr for fr in frames if fr["name"] in F_LISTA] + [fr for fr in frames if fr["name"] not in F_LISTA and fr["name"] != F_FILTRO]
        for fr in ordered:
            nxt = urllib.parse.urljoin(url, fr["src"])
            sub = self.fetch(nxt, referer=url)
            if is_login_page(sub["html"]):
                raise PermissionError("sessao")
            found = self.find_ral_list(sub["html"], sub["url"], depth + 1)
            if found:
                return found
        return None

    def collect_html(self):
        if not self.active_net:
            self.login()
        base = self.active_net["base"]
        parts = []

        # 1) REC
        rec_res = self.fetch(base + REC_PATH)
        if is_login_page(rec_res["html"]):
            raise PermissionError("sessao")
        if has_sir_task_table(rec_res["html"]):
            parts.append(rec_res["html"])

        # 2) RAL + QUALIDADE
        ral_html = None
        ral_fs = self.fetch(base + RAL_PATH)
        if is_login_page(ral_fs["html"]):
            raise PermissionError("sessao")
        f_frame = next((fr for fr in extract_frames(ral_fs["html"]) if fr["name"] == F_FILTRO or "filtro" in fr["src"].lower()), None)
        if f_frame:
            f_url = urllib.parse.urljoin(ral_fs["url"], f_frame["src"])
            f_page = self.fetch(f_url, referer=ral_fs["url"])
            forms = extract_forms(f_page["html"])
            tipo_form = next((f for f in forms if "indic_tipo_recup" in f["selects"]), forms[0] if forms else None)
            if tipo_form:
                fields = clean_filter_fields(tipo_form, "RAL")
                act = urllib.parse.urljoin(f_page["url"], tipo_form["action"]) if tipo_form["action"] else (base + RAL_PATH)
                post_res = self.fetch(act, method=tipo_form["method"], fields=fields, referer=f_page["url"])
                if is_login_page(post_res["html"]):
                    raise PermissionError("sessao")
                ral_html = self.find_ral_list(post_res["html"], post_res["url"])
                if not ral_html:
                    retry = self.fetch(base + RAL_PATH)
                    ral_html = self.find_ral_list(retry["html"], retry["url"])

        if ral_html:
            parts.append(ral_html)

        return "\n".join(parts)


def encode_tables_b64(raw_html):
    tables = re.findall(r"<table[\s\S]*?</table>", raw_html or "", re.I)
    clean = "\n".join(tables) if tables else (raw_html or "")
    clean = re.sub(r"<script[\s\S]*?</script>", "", clean, flags=re.I)
    clean = re.sub(r"<style[\s\S]*?</style>", "", clean, flags=re.I)
    return base64.b64encode(clean.encode("utf-8", errors="replace")).decode("ascii")


def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    env_path = os.path.join(base_dir, ".env")
    ensure_interactive_env(env_path)

    sir_user = os.environ["SIR_USER"].strip()
    sir_pass = os.environ["SIR_PASS"].strip()
    collector_name = os.environ.get("COLLECTOR_NAME", "").strip() or sir_user
    portal_url = os.environ.get("PORTAL_URL", DEFAULT_PORTAL_URL).rstrip("/")
    sync_token = os.environ.get("SYNC_TOKEN", DEFAULT_SYNC_TOKEN).strip()
    interval = max(30, int(os.environ.get("SYNC_INTERVAL_SEC", str(DEFAULT_INTERVAL_SEC))))

    host = socket.gethostname()
    collector_id = f"robot_{host}_{hashlib.sha1(f'{host}:{sir_user}'.encode()).hexdigest()[:8]}"

    print(f"[ROBÔ SIR] Iniciado em {host} | Coletor: {collector_id} ({collector_name})")
    print(f"[ROBÔ SIR] Portal destino: {portal_url} | Intervalo: {interval}s")

    client = SirClient(sir_user, sir_pass)
    backoff = interval

    while RUNNING:
        ts_str = time.strftime("%d/%m %H:%M:%S")
        try:
            try:
                html = client.collect_html()
            except PermissionError:
                print(f"[{ts_str}] Sessão SIR expirada; reconectando...")
                client.login()
                html = client.collect_html()

            if not has_sir_task_table(html):
                print(f"[{ts_str}] AVISO: Nenhuma tabela de tarefas encontrada nesta tentativa.")
            else:
                payload = json.dumps({
                    "collector_id": collector_id,
                    "collector_name": f"Robô {collector_name}",
                    "collector_kind": "robot",
                    "sir_network": client.active_net["label"] if client.active_net else "SIR",
                    "html_b64": encode_tables_b64(html),
                    "manual": False,
                }).encode("utf-8")

                req = urllib.request.Request(
                    f"{portal_url}/api/grafana/sir-ingest",
                    data=payload,
                    headers={
                        "Content-Type": "application/json",
                        "X-SIR-Sync-Token": sync_token,
                        "User-Agent": "GestaoRedeExterna-Robot/3.0",
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=30) as resp:
                    res = json.loads(resp.read().decode("utf-8"))
                cnt = res.get("counts") or {}
                cfs = ",".join(res.get("cfs_collected") or [])
                print(
                    f"[{ts_str}] OK ({client.active_net['label']}) -> "
                    f"RAL:{cnt.get('ral', 0)} REC:{cnt.get('rec', 0)} QUAL:{cnt.get('qual', 0)} | "
                    f"CFs:[{cfs}] | Ativos:{res.get('active_collectors', 1)}"
                )
            backoff = interval
        except Exception as e:
            print(f"[{ts_str}] ERRO: {e}")
            client.active_net = None
            backoff = min(300, max(interval, backoff))

        for _ in range(backoff):
            if not RUNNING:
                break
            time.sleep(1)


if __name__ == "__main__":
    main()
