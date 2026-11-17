<h1 align="center">💸 Lokos de S.I</h1>

<p align="center"><em>Finanças e agenda pessoais: app Android com API própria. Veja o vídeo de demonstração no repositório.</em></p>

<p align="center">

  <a href="#-sobre">Sobre</a> · <a href="#-funcionalidades">Funcionalidades</a> · <a href="#-tecnologias">Tecnologias</a> · <a href="#-como-rodar">Como rodar</a> · <a href="#-contato">Contato</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-app%20Android-7c3aed?style=flat-square" alt="Status: app Android" />
  <img src="https://img.shields.io/badge/tipo-projeto%20pessoal-0ea5e9?style=flat-square" alt="Tipo: projeto pessoal" />
  <img src="https://img.shields.io/badge/ano-2026-64748b?style=flat-square" alt="Ano: 2026" />
  <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-16a34a?style=flat-square" alt="Licença MIT" />
</p>

---

## 💻 Sobre

Aplicativo Android de finanças e agenda pessoais. Ele usa a mesma conta e o mesmo servidor do app desktop, então o que eu lanço no celular aparece nos dois.

> **Tipo:** projeto pessoal · **Ano:** 2026

## ✨ Funcionalidades

- Lançamentos financeiros e agenda no celular, sincronizados com o desktop.
- Importação de extratos OFX e CSV, com prévia e aviso de possíveis duplicados.
- Widgets de saldo e despesas na tela inicial do Android.
- Gastos fixos gerados automaticamente pelo servidor.
- Tema claro e escuro.

## 🎯 Dores que resolve

- Controlar gastos e compromissos em lugares separados.
- Digitar à mão cada lançamento do extrato do banco.
- Ter de entrar de novo toda vez que o app fecha.

## 💼 Tecnologias

<img src="https://img.shields.io/badge/React%20Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React Native" />
<img src="https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo" />
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
<img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
<img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
<img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />

| Tecnologia | Para que usei |
| --- | --- |
| **React Native** | Aplicativo Android. |
| **Expo** | Ferramentas, build e atualizações do app. |
| **TypeScript** | Tipagem do app e do contrato com a API. |
| **FastAPI (Python)** | API que atende o celular e o desktop. |
| **SQLite e PostgreSQL** | Banco de dados da API. |
| **JWT** | Login com sessão renovável. |

<sub>O banco de dados é SQLite por padrão e PostgreSQL (Supabase) quando a variável `DATABASE_URL` está definida.</sub>

## 🚀 Como rodar

**Aplicativo (Expo / React Native):**

```bash
cd mobile
npm ci
npm start
```

**API (FastAPI):**

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python run.py                 # http://127.0.0.1:8000 (rota de saúde em /health)
```

A API está publicada no Render (`render.yaml`), com banco no Supabase. Detalhes de conexão, deploy e organização do código estão na [documentação técnica](#-documentação-técnica), mais abaixo.

## 🗂 Estrutura do projeto

```text
backend/        API FastAPI (Python) + SQLite
mobile/         aplicativo Expo / React Native em TypeScript
docs/           documentação e diagramas (fluxograma.html)
render.yaml     deploy do backend no Render
```

## 🧭 Próximos passos

- [ ] Vídeo de demonstração e capturas de tela do aplicativo neste README

## 📖 Documentação técnica

<details>
<summary>Abrir a documentação técnica (conteúdo do README anterior, com os títulos um nível abaixo)</summary>

## Lokos de S.I

Finanças e agenda pessoais: aplicativo Android (Expo / React Native) e a API FastAPI que o atende.

```text
backend/                     API FastAPI (Python) + SQLite
mobile/                      Aplicativo Expo / React Native em TypeScript
docs/                        Documentação e diagramas (fluxograma.html)
.agents/skills/              Convenções para trabalhar com IA
render.yaml                  Deploy do backend no Render
AGENTS.md                    Instruções de entrada para agentes
```

O aplicativo mobile usa a mesma conta e o mesmo servidor do app desktop.

### Desenvolvimento mobile

```bash
cd mobile
npm ci
npm start
```

Outros comandos, executados em `mobile/`:

```bash
npm run android
npm run web
npm test
npx tsc --noEmit
npx eas-cli build --profile preview --platform android
```

Veja funcionalidades, conexão ao servidor e detalhes de build no [README do mobile](mobile/README.md).

### Desenvolvimento do backend

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python run.py                 # http://127.0.0.1:8000, rota de saúde em /health
```

Detalhes e variáveis de ambiente no [README do backend](backend/README.md).

### Deploy gratuito (Render + Supabase)

O `render.yaml` define um serviço web Python com `rootDir: backend`; os dados ficam num Postgres gratuito do Supabase.

1. No Supabase, crie um projeto e copie a **Session pooler connection string** (Connect → Session pooler).
2. No Render, crie um **Blueprint** apontando para este repositório e cole a string em `DATABASE_URL` quando pedir.
3. O app aponta para `https://mobile-lokosdesi-backend.onrender.com` (`DEFAULT_SERVER_URL` em `mobile/src/config/server.ts`). Ao trocar de host, altere essa constante e gere um novo build.

Limites do plano gratuito: o serviço do Render dorme após inatividade (a primeira chamada leva cerca de 50 s) e o projeto do Supabase é pausado após 7 dias sem uso (dá para reativar no painel, sem perder dados). Anexos de notas e imagens de projetos ficam em disco temporário e somem a cada reinício.

### Organização

O mobile separa tipos, assets, componentes, configurações, hooks, navegação, telas, serviços e utilitários em `mobile/src/`. `App.tsx` mantém os providers; `src/routes/AppRoutes.tsx` controla a navegação existente. A [skill de arquitetura](.agents/skills/project-architecture/SKILL.md) descreve onde colocar código novo. Leia também [AGENTS.md](AGENTS.md).

</details>

## 📬 Contato

Disponível para freelas e novas oportunidades, **#OpenToWork** 🚀  
📧 [murilorochadelima.10@gmail.com](mailto:murilorochadelima.10@gmail.com) · 💼 [LinkedIn](https://www.linkedin.com/in/murilo-rocha-6706a41aa/) · 🐙 [GitHub](https://github.com/MuriloRocha-01) · 🌐 [Portfólio](https://oficial-portifolio-six.vercel.app)

## 🏆 Licença

Distribuído sob a [licença MIT](./LICENSE).

---

<p align="center">Feito com 💙 por <a href="https://github.com/MuriloRocha-01">Murilo Rocha</a></p>
