# Backend

API FastAPI com SQLite (local) ou Postgres (hospedado), usada pelo aplicativo mobile e pelo desktop.

```text
app/
  main.py          Criação do FastAPI, CORS, rota /health e registro dos routers
  config.py        Caminhos e variáveis de ambiente
  database.py      Conexão, migrações aditivas (SQLite e Postgres) e backup do SQLite
  accounts.py      Contas financeiras: conta padrão, escolha da conta, saldo inicial e movimento de transferências
  models.py        Tabelas
  schemas.py       Contratos de entrada e saída
  auth.py          JWT, hash de senha e sessões renováveis
  routers/         Rotas por área: finance, planning, agenda, notes, projects, auth, ...
tests/             Testes com banco temporário
run.py             Servidor local com reload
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
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Armazenamento em nuvem (Supabase Storage) das atualizações do app (só a última versão do instalador e do APK). A chave é a `service_role`: só no servidor, nunca no app. Sem nenhum armazenamento (nem Supabase nem volume) os arquivos ficam na memória e somem ao reiniciar (só para desenvolvimento) |
| `BLOB_DIR` | Pasta de um volume persistente para os arquivos (alternativa ao Supabase). No Railway não precisa definir: ao anexar um volume ao serviço, ele define `RAILWAY_VOLUME_MOUNT_PATH` e o backend usa a subpasta `blobs` dele. Com `SUPABASE_URL` definida, o Supabase tem prioridade |
| `STORAGE_BUCKET` | Nome do bucket privado (padrão `lokos-files`). Os arquivos ficam em `updates/` |
| `CORS_ORIGINS` | Origens extras permitidas no navegador, separadas por vírgula (ex.: `http://localhost:8081`, para testar a versão web do app do celular). Vazio por padrão; só aceita `http(s)://host[:porta]` |
| `SECRETS_KEY` | Chave Fernet dos segredos guardados no banco (token do GitHub). Defina em servidor hospedado |
| `DATABASE_FILE` | SQLite só para desenvolvimento, quando não há `DATABASE_URL` (padrão: pasta do app no usuário, nunca um HD) |
| `JWT_SECRET_FILE` | Arquivo onde o segredo gerado é guardado |

Nunca versione `.env`, segredos ou o arquivo `.db`.

## Testes

```bash
python -m pytest tests          # ou: python tests/test_mobile.py
```

Os testes usam apenas banco temporário.

## Contas financeiras

Cada lançamento pertence a uma conta (`transactions.account_id`). Rotas: `GET/POST /finance/accounts`, `PUT/DELETE /finance/accounts/{id}`; `account_id` é opcional em `POST/PUT /finance/transactions` e nas parcelas (ausente = conta padrão, então apps antigos continuam funcionando) e filtra `GET /finance/transactions` e `GET /finance/summary`. O saldo geral é a soma dos saldos iniciais das contas mais os lançamentos realizados. A migração (`_migrate_accounts`) roda a cada inicialização, em SQLite e Postgres: acrescenta a coluna e cria a "Conta principal" (saldo inicial 0) de quem já tinha lançamentos, sem alterar nenhum saldo. Antes do primeiro deploy em produção, faça um backup do Postgres (o plano gratuito do Supabase não guarda backups restauráveis).

## Transferências entre contas

`/finance/transfers` (`GET` com `from`, `to`, `account_id`, `limit`; `POST`; `PUT/DELETE /{id}`) move dinheiro de uma conta sua para outra. Fica numa tabela própria (`finance_transfers`), então não entra em receitas, despesas, orçamentos, metas nem gráficos: o saldo de cada conta muda, o saldo geral não. Data futura fica `pending` e só conta quando vence. Contas com transferências não podem ser apagadas, só arquivadas.

## Cartão, fatura e patrimônio líquido

- `PUT /finance/cards/{id}` com `{"account_id": ...}` liga o cartão à conta que paga a fatura (`null` desfaz). Compras e parcelas nesse cartão usam essa conta quando o app não manda `account_id` (se a conta foi arquivada, vale a padrão). A coluna `finance_cards.account_id` é criada por `_migrate_card_accounts`, aditiva e idempotente.
- `POST /finance/planning/cards/{id}/pay-invoice` com `{"month": "2026-12", "account_id"?, "date"?}` paga a fatura do mês de vencimento: baixa de uma vez as compras de crédito **pendentes** daquela fatura (as mesmas regras de fechamento e vencimento do Planejamento) e as move para a conta que pagou. Só mexe em lançamentos existentes; repetições futuras só projetadas ficam de fora. A data não pode ser futura. Para desfazer, volte cada lançamento para pendente no extrato.
- `GET /finance/net-worth`: saldo das contas (as do tipo `investment` à parte) menos as compras no crédito ainda pendentes, por cartão. Pagar a fatura não muda o patrimônio: troca dívida por saldo. A tabela antiga `investments` continua sem uso.

## Limites de valor

Os valores ficam em centavos num `INTEGER` de 32 bits, que no Postgres estoura acima de ~R$ 21,4 milhões. Por isso toda entrada em reais é limitada a `MAX_AMOUNT` (R$ 20.000.000, em `schemas.py`; o app espelha em `mobile/src/utils/limits.ts`).

## Tabelas sem uso

`attachments` e `project_images` (funções removidas) são apagadas na inicialização **somente se estiverem vazias**; com linhas, ficam no banco e o servidor avisa no log.

## Deploy

- **Render + Supabase (gratuito):** use o `render.yaml` da raiz (`rootDir: backend`) e defina `DATABASE_URL` com a connection string do Supabase (use o *Session pooler*). Os dados ficam no Postgres e as atualizações do app no Supabase Storage (bucket privado); nada depende do disco do host e tudo sobrevive a reinícios. Crie o bucket antes (Storage → New bucket → desmarque "Public").
- **Railway (tudo em um provedor):** `Procfile` e `railway.json` continuam válidos. No painel: (1) crie o serviço apontando para este repositório com a pasta raiz `backend`; (2) adicione o plugin **PostgreSQL** e copie a `DATABASE_URL` dele para as variáveis do serviço (ou use a referência `${{Postgres.DATABASE_URL}}`); (3) anexe um **Volume** ao serviço (qualquer ponto de montagem, ex.: `/data`): as atualizações do app ficam nele, sem precisar de Supabase; (4) defina `JWT_SECRET` e `SECRETS_KEY`. O volume pertence a uma única réplica: não escale o serviço para mais de uma instância, e faça backup do volume.
