# Gestão Rede Externa — Guia Completo e Código de Conduta para IAs e Colaboradores

Este documento define as **regras obrigatórias**, a **arquitetura do projeto**, os **fluxos críticos de negócio** e o **checklist de revisão de bugs e deploy** para qualquer IA ou desenvolvedor que for alterar este repositório.

---

## 1. Visão Geral da Arquitetura

- **Backend:** `app.py` (Flask + PostgreSQL).
- **Frontend:** `frontend/` (React + TypeScript + Vite + Tailwind CSS).
  - Os arquivos estáticos compilados ficam em `frontend/dist/` e são servidos diretamente pelo Flask (`serve_react_app()` e `react_assets()` em `app.py`).
  - **Regra de ouro:** sempre que alterar qualquer arquivo em `frontend/src/`, é **obrigatório** rodar `npm run build` dentro de `frontend/` e commitar o `frontend/dist/` gerado junto com as alterações.
- **Deploy:** Push na branch `main` (`origin/main`) dispara o redeploy automático na ShardCloud.

---

## 2. Código de Conduta Obrigatório para IAs

1. **Nunca quebre o carregamento do portal (Tela Preta):**
   - `serve_react_app()` em `app.py` deve manter `Cache-Control: no-cache, no-store, must-revalidate`, `CDN-Cache-Control: no-store` e `Cloudflare-CDN-Cache-Control: no-store` para que o `index.html` nunca fique preso em cache com hashes antigos.
   - `react_assets()` em `app.py` possui fallback automático para hashes antigos de `.js`/`.css`. Nunca remova esse fallback.
2. **Validação obrigatória antes de todo commit:**
   - Backend: `python -m py_compile app.py` (deve sair com código `0`).
   - Frontend: `cd frontend && npm run build` (deve passar `tsc -b` e `vite build` sem erros).
3. **Commits e Push:**
   - Faça commits objetivos em inglês ou português claro, sempre incluindo `frontend/dist/` quando houver alteração no frontend.
   - Envie para `origin/main` e informe o hash do commit ao usuário.
4. **Preservação de regras de negócio:**
   - Nunca altere regras de classificação de CFs, caixas SGO, filtros ou permissões existentes sem solicitação explícita.
   - Ao corrigir um bug, verifique se a mesma lógica existe tanto no backend (`app.py`) quanto no frontend (`frontend/src/`).
5. **Comunicação com o usuário:**
   - Responda sempre em **Português**, de forma direta e objetiva, citando exatamente os arquivos e comportamentos alterados.

---

## 3. Regras Críticas por Módulo

### 3.1. Aba SGO (`frontend/src/pages/SgoPage.tsx` + `app.py`)
- **Posição no menu:** entre **Grafana** e **Favoritos** (`DashboardLayout.tsx`).
- **5 Caixas oficiais (manter visíveis mesmo zeradas):**
  - `FO` (`Cat. Prod. 2 = REDE OPTICA`, `Cat. Prod. 3 = NODE` ou `HFC`)
  - `FO MDU` (`Cat. Prod. 2 = REDE OPTICA`, `Cat. Prod. 3 = MDU`)
  - `FO GPON` (`Cat. Prod. 2 = REDE OPTICA`, `Cat. Prod. 3 = GPON`)
  - `HFC` (`Cat. Prod. 2 = REDE COAXIAL`, `Cat. Prod. 3 = NODE`)
  - `HFC MDU` (`Cat. Prod. 2 = REDE COAXIAL`, `Cat. Prod. 3 = MDU` — ou `Cat. Prod. 2 = MDU` com `Cat. Prod. 3 = HFC`)
- **Mapeamento de colunas (`_parse_sgo_row_stream` em `app.py`):**
  - Sempre mapear colunas pelo **nome do cabeçalho** (independentemente da quantidade de colunas).
  - Manter `idx_cat_prod_2` e `idx_cat_prod_3` separados de `idx_topo` (`Topologia`), pois `Topologia` é usada para exibir o **Node** no card.
  - Remover sufixos de ordenação do Web Scraper (`arrow_upward`, `arrow_downward`, `unfold_more`) dos cabeçalhos antes de comparar nomes.
- **Prioridade máxima da Carga Manual:**
  - `POST /api/sgo/manual-upload` usa `force_priority=True` para encerrar qualquer lock/atualização automática (`pg_advisory_lock(984513)`) e processar imediatamente.
  - No frontend, o upload manual cancela qualquer ciclo automático (`autCycleRunning`).
- **Carga Automática (AUT):**
  - Escopo em `https://outage.claro.com.br/inc/list`: seção **Abertos** até antes de **Minhas**.
  - Só executar se todas as linhas estiverem visíveis na tabela.
  - Repetição de 10 em 10 minutos, por 5 vezes; cancelar em caso de erro ou carga manual.
- **Endereços (`Subir Endereços`):**
  - `POST /api/sgo/upload-enderecos` atualiza `data/sgo_enderecos.json` para todas as 5 caixas.

### 3.2. Aba Rotas (`frontend/src/pages/RotasPage.tsx` + `app.py`)
- **Leitura de Curvas OTDR (`.pdf`) com botão Play (`▶`):**
  - Rota `POST /api/rotas/analyze-otdr` em `app.py` suporta PDFs do **VIAVI SmartOTDR** (incluindo células em linhas separadas).
  - Disponível tanto pelo seletor de `.pdf` no topo quanto pelo botão **Play** diretamente nos arquivos `.pdf` já anexados dentro de cada rota.
  - Retorna: resumo da curva, possíveis problemas de atenuação, pontos de troca de cabos e tabela com as medições do anexo.

### 3.3. Navegação e Tema (`DashboardLayout.tsx`, `ProfilePage.tsx`, `design-system.css`)
- **Menu Gestão:** menu expansível na barra lateral contendo `Pessoas`, `Veículos`, `Auditoria`, `Aceitação`, `Avaliação`, `Notificações` e `Gerenciamento`.
- **Temas disponíveis:** `Obsidian` (`dark`) e `Claro Branco` (`light`). O tema `Perfil Claro` foi removido.

---

## 4. Checklist de Revisão de Bugs (Antes de Finalizar Qualquer Tarefa)

- [ ] A alteração afeta tanto `app.py` quanto `frontend/src/`? Ambos foram atualizados?
- [ ] Novos campos adicionados em `SGO` (`hfc_mdu`, etc.) foram inicializados em `cf_stats`, `totals`, `new_feed` e no frontend?
- [ ] `python -m py_compile app.py` passou sem erros?
- [ ] `cd frontend && npm run build` (`tsc -b && vite build`) passou sem erros?
- [ ] `frontend/dist/` foi incluído no `git add`?
- [ ] `git push origin main` foi executado com sucesso?
