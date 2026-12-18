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
  routers/         Rotas por área (veja a tabela abaixo)
  recurrence.py    Geração das ocorrências de gastos e itens de agenda recorrentes
  secretbox.py     Criptografia (Fernet) dos segredos guardados no banco
  blobs.py         Armazenamento de arquivos (Supabase Storage, volume ou memória)
tests/             Testes com banco temporário
run.py             Servidor local com reload
Procfile           Comando de start (Railway/Heroku)
railway.json       Healthcheck no Railway
```

## Rotas por área

| Prefixo | Arquivo em `routers/` | O que faz |
| --- | --- | --- |
| `/auth` | `auth_routes.py`, `profile_routes.py` | Cadastro, login, sessão renovável, perfil financeiro e cartões (`/finance/cards`) |
| `/finance` | `finance_routes.py` | Categorias, lançamentos (com busca `q` e `account_id`), resumos, fluxo de caixa, widget, contas e patrimônio líquido |
| `/finance/transfers` | `transfers_routes.py` | Transferências entre contas |
| `/finance/planning` | `planning_routes.py` | Previsão, limites, faturas (inclui pagar fatura), assinaturas e metas |
| `/agenda` | `agenda_routes.py` | Compromissos, tarefas e rotinas |
| `/pluggy` | `pluggy_routes.py` | Bancos conectados (Open Finance) |
| `/updates` | `updates_routes.py` | Atualizações do desktop e do APK (só a última versão) |
| `/notes`, `/projects`, `/settings/github` | `notes_routes.py`, `projects_routes.py`, `github_routes.py` | Notas, projetos e GitHub (usados pelo desktop) |
| `/admin` | `admin_routes.py` | Convidados |
| (voz) | `voice_routes.py` | Lounge: chamadas de voz do desktop |

A documentação interativa fica em `/docs` quando o servidor está rodando.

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
| `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` | Credenciais da Pluggy (Open Finance). Só neste servidor: o app nunca as recebe. Sem elas, as rotas `/pluggy` respondem 503 ("Conexão bancária não configurada") |
| `PLUGGY_WEBHOOK_SECRET` | Segredo que vai no endereço do webhook (`/pluggy/webhook/{segredo}`); é a única autenticação dessa rota, porque quem chama é a Pluggy |
| `PLUGGY_API_URL` | Endereço da API da Pluggy (padrão `https://api.pluggy.ai`) |
| `SECRETS_KEY` | Chave Fernet dos segredos guardados no banco (token do GitHub). Defina em servidor hospedado |
| `DATABASE_FILE` | SQLite só para desenvolvimento, quando não há `DATABASE_URL` (padrão: pasta do app no usuário, nunca um HD) |
| `JWT_SECRET_FILE` | Arquivo onde o segredo gerado é guardado |

Nunca versione `.env`, segredos ou o arquivo `.db`.

## Testes

```bash
python -m pytest tests          # ou: python tests/test_mobile.py
```

Os testes usam apenas banco temporário. Cobrem contas, transferências, cartões e faturas, limites de valor, planejamento e gestão, sessões, armazenamento, erros, saúde e a Pluggy (com a API da Pluggy simulada: nada sai para a rede).

## Contas financeiras

Cada lançamento pertence a uma conta (`transactions.account_id`). Rotas: `GET/POST /finance/accounts`, `PUT/DELETE /finance/accounts/{id}`; `account_id` é opcional em `POST/PUT /finance/transactions` e nas parcelas (ausente = conta padrão, então apps antigos continuam funcionando) e filtra `GET /finance/transactions` e `GET /finance/summary`. O saldo geral é a soma dos saldos iniciais das contas mais os lançamentos realizados. A migração (`_migrate_accounts`) roda a cada inicialização, em SQLite e Postgres: acrescenta a coluna e cria a "Conta principal" (saldo inicial 0) de quem já tinha lançamentos, sem alterar nenhum saldo. Antes do primeiro deploy em produção, faça um backup do Postgres (o plano gratuito do Supabase não guarda backups restauráveis).

## Transferências entre contas

`/finance/transfers` (`GET` com `from`, `to`, `account_id`, `limit`; `POST`; `PUT/DELETE /{id}`) move dinheiro de uma conta sua para outra. Fica numa tabela própria (`finance_transfers`), então não entra em receitas, despesas, orçamentos, metas nem gráficos: o saldo de cada conta muda, o saldo geral não. Data futura fica `pending` e só conta quando vence. Contas com transferências não podem ser apagadas, só arquivadas.

## Bancos conectados (Pluggy / Open Finance)

- `POST /pluggy/connect-token` (com login): o servidor autentica na Pluggy com o Client ID e o Secret e devolve ao app só um token temporário para abrir o widget. Aceita um `item_id` opcional para reconectar um banco.
- `POST /pluggy/connections` registra a conexão feita no widget; `GET /pluggy/connections` lista os bancos e, lidas na hora da Pluggy (não ficam gravadas aqui), as contas de cada um com o saldo; `DELETE /pluggy/connections/{id}` desconecta (e pede à Pluggy para apagar o item).
- `POST /pluggy/webhook/{segredo}` recebe os avisos da Pluggy, atualiza o estado da conexão e a remove quando o banco apaga o item (`item/deleted`); no log fica só o tipo do evento e o item.
- Tabela `bank_connections`: guarda só o ID da conexão na Pluggy (`item_id`, único no mundo), o nome e o logotipo do banco, o estado (`UPDATED`, `UPDATING`, `LOGIN_ERROR`...) e a última atualização. **Nunca** senha, token ou dados bancários.
- Os saldos são só exibidos: as contas da Pluggy ainda não viram contas do app, e os lançamentos dos bancos ainda não são importados como transações.
- No painel da Pluggy, cadastre o webhook como `https://<seu-servidor>/pluggy/webhook/<PLUGGY_WEBHOOK_SECRET>` depois de publicar (acorde o servidor abrindo `/health`).

## Cartão, fatura e patrimônio líquido

- `PUT /finance/cards/{id}` com `{"account_id": ...}` liga o cartão à conta que paga a fatura (`null` desfaz). Compras e parcelas nesse cartão usam essa conta quando o app não manda `account_id` (se a conta foi arquivada, vale a padrão). A coluna `finance_cards.account_id` é criada por `_migrate_card_accounts`, aditiva e idempotente.
- `POST /finance/planning/cards/{id}/pay-invoice` com `{"month": "2026-12", "account_id"?, "date"?}` paga a fatura do mês de vencimento: baixa de uma vez as compras de crédito **pendentes** daquela fatura (as mesmas regras de fechamento e vencimento do Planejamento) e as move para a conta que pagou. Só mexe em lançamentos existentes; repetições futuras só projetadas ficam de fora. A data não pode ser futura. Para desfazer, volte cada lançamento para pendente no extrato.
- `GET /finance/net-worth`: saldo das contas (as do tipo `investment` à parte) menos as compras no crédito ainda pendentes, por cartão. Pagar a fatura não muda o patrimônio: troca dívida por saldo. A tabela antiga `investments` continua sem uso.

## Limites de valor

Os valores ficam em centavos num `INTEGER` de 32 bits, que no Postgres estoura acima de ~R$ 21,4 milhões. Por isso toda entrada em reais é limitada a `MAX_AMOUNT` (R$ 20.000.000, em `schemas.py`; o app espelha em `mobile/src/utils/limits.ts`).

## Tabelas sem uso

`attachments` e `project_images` (funções removidas) são apagadas na inicialização **somente se estiverem vazias**; com linhas, ficam no banco e o servidor avisa no log.

## Deploy

> **Plano gratuito:** o serviço do Render dorme após ~15 min sem chamadas e a primeira leva até ~50 s para acordar; o projeto do Supabase pausa após 7 dias sem uso. O workflow `.github/workflows/keepalive.yml` chama `/health/db` periodicamente (acorda o Render e faz uma consulta real no banco). O app mostra a última resposta guardada enquanto o servidor acorda.


- **Render + Supabase (gratuito):** use o `render.yaml` da raiz (`rootDir: backend`) e defina `DATABASE_URL` com a connection string do Supabase (use o *Session pooler*). Os dados ficam no Postgres e as atualizações do app no Supabase Storage (bucket privado); nada depende do disco do host e tudo sobrevive a reinícios. Crie o bucket antes (Storage → New bucket → desmarque "Public").
- **Railway (tudo em um provedor):** `Procfile` e `railway.json` continuam válidos. No painel: (1) crie o serviço apontando para este repositório com a pasta raiz `backend`; (2) adicione o plugin **PostgreSQL** e copie a `DATABASE_URL` dele para as variáveis do serviço (ou use a referência `${{Postgres.DATABASE_URL}}`); (3) anexe um **Volume** ao serviço (qualquer ponto de montagem, ex.: `/data`): as atualizações do app ficam nele, sem precisar de Supabase; (4) defina `JWT_SECRET` e `SECRETS_KEY`. O volume pertence a uma única réplica: não escale o serviço para mais de uma instância, e faça backup do volume.
