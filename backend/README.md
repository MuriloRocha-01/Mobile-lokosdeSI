# Backend

API FastAPI com SQLite (local) ou Postgres (hospedado), usada pelo aplicativo mobile e pelo desktop.

```text
app/
  main.py          Criação do FastAPI, CORS, rota /health e registro dos routers
  config.py        Caminhos e variáveis de ambiente
  database.py      Conexão, migrações aditivas e backup do SQLite
  models.py        Tabelas
  schemas.py       Contratos de entrada e saída
  auth.py          JWT, hash de senha e sessões renováveis
  routers/         Rotas por área: finance, planning, agenda, notes, projects, auth, ...
scripts/           Utilitários (ex.: migrate_to_server.py)
tests/             Testes com banco temporário
run.py             Servidor local com reload
server.py          Servidor empacotado para o desktop
Procfile           Comando de start (Railway/Heroku)
railway.json       Healthcheck no Railway
```

## Rodar localmente

```bash
python -m venv .venv
.venv/Scripts/activate        # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

## Variáveis de ambiente

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | Postgres (ex.: Supabase). Se definida, substitui o SQLite. Aceita `postgres://`, `postgresql://` ou `postgresql+psycopg://` |
| `JWT_SECRET` | Segredo dos tokens (mínimo 32 caracteres). Sem ela, é gerado e salvo em arquivo local |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Armazenamento em nuvem (Supabase Storage) dos anexos de notas, imagens de projetos e atualizações do app. A chave é a `service_role`: só no servidor, nunca no app. Sem nenhum armazenamento (nem Supabase nem volume) os arquivos ficam na memória e somem ao reiniciar (só para desenvolvimento) |
| `BLOB_DIR` | Pasta de um volume persistente para os arquivos (alternativa ao Supabase). No Railway não precisa definir: ao anexar um volume ao serviço, ele define `RAILWAY_VOLUME_MOUNT_PATH` e o backend usa a subpasta `blobs` dele. Com `SUPABASE_URL` definida, o Supabase tem prioridade |
| `STORAGE_BUCKET` | Nome do bucket privado (padrão `lokos-files`). Chaves: `notes/<nota>/`, `projects/<projeto>/`, `updates/` |
| `SECRETS_KEY` | Chave Fernet dos segredos guardados no banco (token do GitHub). Defina em servidor hospedado |
| `DATABASE_FILE` | SQLite só para desenvolvimento, quando não há `DATABASE_URL` (padrão: pasta do app no usuário, nunca um HD) |
| `JWT_SECRET_FILE` | Arquivo onde o segredo gerado é guardado |

Nunca versione `.env`, segredos ou o arquivo `.db`.

## Testes

```bash
python -m pytest tests          # ou: python tests/test_mobile.py
```

Os testes usam apenas banco temporário.

## Deploy

- **Render + Supabase (gratuito):** use o `render.yaml` da raiz (`rootDir: backend`) e defina `DATABASE_URL` com a connection string do Supabase (use o *Session pooler*). Os dados ficam no Postgres e os arquivos no Supabase Storage (bucket privado); nada depende do disco do host e tudo sobrevive a reinícios. Crie o bucket antes (Storage → New bucket → desmarque "Public").
- **Railway (tudo em um provedor):** `Procfile` e `railway.json` continuam válidos. No painel: (1) crie o serviço apontando para este repositório com a pasta raiz `backend`; (2) adicione o plugin **PostgreSQL** e copie a `DATABASE_URL` dele para as variáveis do serviço (ou use a referência `${{Postgres.DATABASE_URL}}`); (3) anexe um **Volume** ao serviço (qualquer ponto de montagem, ex.: `/data`): os arquivos (anexos, imagens, atualizações) ficam nele, sem precisar de Supabase; (4) defina `JWT_SECRET` e `SECRETS_KEY`. O volume pertence a uma única réplica: não escale o serviço para mais de uma instância, e faça backup do volume.
