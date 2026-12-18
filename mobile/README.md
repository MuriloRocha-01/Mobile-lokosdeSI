# Lokos de S.I — app de celular (Expo / React Native)

Companion Android do **Lokos de S.I**. Usa a **mesma conta e o mesmo servidor** do app desktop: tudo o que você lança no
celular aparece no PC e vice-versa (nada fica só no aparelho). O servidor é a API FastAPI da pasta `backend/`, hospedada no
Render (banco Postgres no Supabase).

- Expo SDK 57 · React Native 0.86 · TypeScript
- Versão atual: **1.6.0** (`versionCode` 9)
- O calendário é feito em JS puro (sem biblioteca nativa de datas), para não depender de módulos nativos.
- Animações com a API `Animated` do React Native (sem Reanimated) e `react-native-svg`; Lottie só onde há arquivo gratuito.

O app tem 4 abas: **Finanças · Extrato · Agenda · Conta**.

## Funcionalidades

### Design e animações
- Temas claro e escuro: escolha em **Conta → Aparência**. A troca é imediata e a preferência fica salva neste aparelho, inclusive após sair da conta. O claro é o padrão.
- Paletas e estilos compartilhados ficam em `src/config/theme.ts`; `src/hooks/useTheme.tsx` fornece cores reativas e persistência da preferência. A chave `accent` do tema colore o fundo animado do login.
- **Login:** fundo animado (manchas de cor, três camadas de ondas e partículas, no estilo do "header" do Finisher) e um carrossel de destaques (estilo Swiper) em `src/components/AuroraHeader.tsx` e `Carousel.tsx`. O título fica fixo, sem animação de letras.
- **Números animados:** saldo, receitas e despesas "contam" até o valor novo (`AnimatedNumber`). A saudação do início usa o efeito de letras (`AnimatedLetters`, inspirado no Moving Letters 6).
- **Lottie** (gratuito, licença Lottie Simple): check animado ao salvar um lançamento e ilustração da lista vazia. Os arquivos ficam em `src/assets/lottie/`.
- **Transições** de entrada entre abas e telas (`ScreenTransition`).
- Tudo que é decorativo respeita **"reduzir movimento"** do sistema (`src/hooks/useReducedMotion.ts`).
- Ícone do aplicativo e favicon web usam as imagens fornecidas em `favicon.zip` na raiz.
- Alterações no ícone e na configuração nativa exigem gerar e instalar um novo build para aparecer no celular.

### Login e conta
- Pede apenas **e-mail** e **senha**. O servidor é fixo: `https://mobile-lokosdesi-backend.onrender.com` (`DEFAULT_SERVER_URL` em `src/config/server.ts`). Ao trocar de servidor, altere essa constante e gere um novo build.
- Sessões guardadas com outro servidor não são restauradas; nesse caso é necessário entrar novamente.
- A sessão fica no cofre do sistema (`expo-secure-store`); nas próximas vezes entra sozinho (veja "Sessão persistente no celular", mais abaixo).
- Aba **Conta**: dados do usuário, **Minhas contas**, **Bancos conectados**, importação/automação bancária, lembretes, widgets, aparência e sair.
- **Servidor dormindo:** o plano gratuito do Render dorme após ~15 min sem uso e a primeira chamada leva até ~50 s. O app chama `/health` ao abrir (`warmUp`) e guarda a última resposta de cada tela no aparelho (`src/services/cache.ts`): ele abre mostrando o que já sabia e atualiza por trás. O cache é do usuário logado e é apagado ao sair.

### Importação de extratos e notificações bancárias

- **Conta → Seus bancos → Importar extrato OFX/CSV**: arquivo local de até 2 MB e 1.000 registros. O arquivo fica no celular; apenas os lançamentos selecionados são enviados pela rota existente `POST /finance/transactions`.
- OFX XML/SGML em BRL: lê data, valor com sinal, descrição e FITID; recusa datas/valores inválidos, identificadores repetidos, correções e moeda estrangeira. Sem saldo de abertura importado como receita. UTF-8; converta arquivos antigos com codificação incompatível antes de selecionar.
- CSV com cabeçalho e separador vírgula, ponto e vírgula ou tabulação: escolha colunas de data/descrição/valor ou débito/crédito separados, separador decimal e convenção de sinal. Para faturas, positivo pode representar despesa; para conta, negativo representa despesa. Não presume um layout fixo de CAIXA/Nubank.
- Prévia com seleção individual, totais em centavos, categorias por tipo e por registro. Possíveis duplicados (data/tipo/valor/descrição) ficam desmarcados. Dois pagamentos legítimos podem ter os mesmos dados: revise antes de marcar.
- Envio sequencial, sem rollback: sucessos são preservados na tela. Em falha ou timeout, interrompe e exige nova consulta ao servidor antes de continuar. O backend atual não oferece chave de idempotência/FITID persistido, portanto a verificação é aproximada, sem garantia contra concorrência ou sobreposição de notificações/extratos.
- **Conta → Seus bancos → Notificações bancárias / Tasker**: teste do texto sem salvar, IDs de categorias, script e instruções de HTTP/autenticação. Script independente: `automation/tasker-notifications.js`. Configure o Tasker no Android, selecionando apenas o app oficial do banco (ou SMS de remetente verificado). O mobile não solicita acesso às notificações de outros apps.
- Regras conservadoras para compra aprovada/realizada e Pix recebido/enviado com um único valor em reais. Mensagens reais podem exigir ajuste: ainda não foram fornecidas amostras dos bancos. Data ausente usa o dia da captura; não reprocesse notificações antigas sem corrigir a data.
- Tasker: teste com `%mode=preview`; envio com `%mode=send`; confirmação com `%mode=confirm`. HTTP POST com Bearer obtido no login, sem credenciais embutidas. Configure colisão `Abort New Task`; a reserva local bloqueia repetição da mensagem e retry incerto. Não há garantia de entrega offline: mensagens ignoradas, falhas ou eventos bloqueados precisam de revisão manual/importação do extrato. Histórico limita-se a 500 registros e deve ser arquivado/revisado antes de limpar.
- iOS: use OFX/CSV; este fluxo Tasker é Android. Notificações bancárias e seleção nativa de documentos ainda precisam de validação em aparelho real. Novas dependências nativas exigem gerar um novo APK.
- Verificação sem rede: `npm run check:import`. Depois de alterar o parser de notificações, regenere o script com `node scripts/check-import.cjs --write-tasker` e rode a verificação novamente.

Referências: [Expo DocumentPicker](https://docs.expo.dev/versions/v57.0.0/sdk/document-picker/), [Expo FileSystem](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/), [Tasker HTTP Request](https://tasker.joaoapps.com/userguide/en/help/ah_http_request.html), [Tasker JavaScript](https://tasker.joaoapps.com/userguide/en/javascript.html).

### Finanças
- Três cartões **clicáveis** num carrossel: **Saldo atual**, **Receitas** e **Despesas** do mês.
  - **Saldo atual** abre a tela de detalhes: resumo do mês, comparação com o mês anterior (variação %),
    "sobrou/faltou no mês", % guardado, nº de transações e despesas por categoria com barra. Tem seletor ‹ › de mês.
  - **Receitas** / **Despesas** abrem o **Extrato** já filtrado pelo tipo, no mês atual.
- **Patrimônio líquido** (`NetWorthCard`): saldo das contas menos as compras no crédito ainda pendentes.
- **Últimas transações** com link **Ver tudo** para o Extrato.
  - Toque na linha abre os detalhes. **Deslizar para a direita** marca como paga/recebida (ou volta para pendente); **para a esquerda** apaga, com confirmação. As ações também existem como ações de acessibilidade.
  - Transações de gasto fixo mostram um ícone de "repetir".
- Botão **+** (FAB) para lançar uma nova transação.

### Extrato (transações por período)
- Filtro por tipo: **Tudo / Receitas / Despesas** e por situação (pendentes ou pagas).
- Períodos prontos: **Este mês · Mês passado · 30 dias · Este ano**, ou **Escolher período** com calendário
  (intervalo de até **366 dias**).
- **Busca por texto** (descrição e categoria, sem diferenciar acento ou maiúscula): ao buscar, o app carrega as demais páginas do período.
- Cartão de totais do período (receitas, despesas e saldo) e contagem de transações, com números animados.
- Lista agrupada por dia e paginada (50 por vez), puxar para atualizar. Mostra também as **transferências** entre contas, sem contá-las como receita ou despesa (toque edita; segurar desfaz). Deslizar a linha das transações tem as mesmas ações do início.
- O filtro escolhido é mantido enquanto você edita uma transação e volta.

### Lançar / editar transação
- **Despesa** ou **Receita**.
- **Lançamento rápido por texto ou ditado:** escreva "almoço 32 pix ontem" e o app preenche valor, tipo, motivo, forma de pagamento e dia (`src/utils/quickEntry.ts`, função pura testada). O que não for entendido fica para você completar.
- **Valor** num **teclado numérico próprio** (`AmountKeypad`): o teclado do sistema não abre para o valor. Aceita `12,50` e mostra a prévia em reais embaixo.
- **Motivo** (categoria) em chips com emoji, com a fileira **Recentes** (as últimas 5 usadas por tipo, guardadas no aparelho). Chip **＋ Nova** cria uma categoria; **segurar** uma categoria sua abre editar/apagar. Categorias padrão do sistema não podem ser apagadas.
  - Categoria nova: nome, emoji (36 sugestões ou qualquer emoji do teclado) e uma de 8 cores, com prévia.
- **Conta:** o seletor aparece quando há mais de uma conta ativa; sem escolha, vale a conta padrão.
- **Data**: Hoje / Ontem / calendário. **Descrição** opcional.
- **Gasto fixo — repetir**: **Todo mês** ou **Todo ano**, **sem fim** ou **até uma data** (calendário).
  - O servidor cria as ocorrências vencidas automaticamente quando você abre Finanças/Extrato.
  - A transação **original** pode ter a repetição editada; as **ocorrências geradas** são transações comuns
    (editar valor/descrição/data é livre, mas não dá para mudar a repetição delas).
  - Apagar a original **mantém** as ocorrências já geradas.
- Ao salvar, um check animado confirma e a tela volta sozinha.

### Contas, transferências e cartões
- **Conta → Minhas contas:** várias contas (corrente, poupança, dinheiro, carteira, investimento), com saldo inicial, conta padrão e arquivamento. O saldo geral é a soma dos saldos iniciais com os lançamentos realizados.
- **Transferência** entre contas (`TransferFormModal`): muda o saldo de cada conta, mas não o saldo geral nem as receitas/despesas.
- **Cartões** podem ser ligados à conta que paga a fatura; **Pagar fatura** (`InvoicePayModal`) baixa de uma vez as compras pendentes daquela fatura.
- Valores têm um teto de **R$ 20.000.000** (`src/utils/limits.ts`, espelho do servidor).

### Bancos conectados (Open Finance via Pluggy)
- **Conta → Bancos conectados** abre o widget Pluggy Connect (`react-native-webview`). A senha do banco nunca passa pelo app nem pelo servidor: quem autentica é o próprio banco, dentro do widget. O app recebe do servidor só um token temporário.
- O servidor guarda apenas o ID da conexão e o estado dela (`/pluggy/...`, veja o README do backend). A tela lista cada banco com as contas e os saldos, lidos da Pluggy na hora.
- Em `src/config/pluggy.ts`, `PLUGGY_INCLUDE_SANDBOX = true` liga os bancos de teste da Pluggy; troque para `false` quando houver banco real liberado.
- Exige o servidor com `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_WEBHOOK_SECRET`, e um APK novo (módulo nativo).
- Por enquanto os saldos são só exibidos: as contas dos bancos ainda não viram contas do app e os lançamentos não são importados.

### Planejamento
- **Previsão** de seis meses, limites por categoria, faturas de crédito, contas, assinaturas e metas (veja "Planejamento financeiro", mais abaixo).
- **"E se eu gastasse diferente?"**: um controle de −50% a +50% nas saídas refaz o saldo projetado. É só simulação e não grava nada (`src/utils/whatIf.ts`).

### Agenda
- **Calendário do mês** com os **feriados do Brasil** (nacionais, facultativos e comemorativos), calculados no aparelho, sem internet e para qualquer ano; não inclui feriados estaduais nem municipais. Dá para ocultar os feriados. Os dias com itens ficam marcados e tocar num dia abre a lista dele.
- Compromissos, tarefas e **rotinas** (todo dia, dias úteis, dias da semana escolhidos, todo mês).
- **Adicionar** abre uma tela com linhas e caixas de escolha para dia, hora, repetição e aviso; o círculo marca como feito (numa rotina, só aquele dia).
- **Lembretes** são notificações agendadas no próprio celular (`expo-notifications`): chegam mesmo com o PC desligado.
  O app agenda os próximos avisos (até 200 no Android, 60 no iOS) ao abrir, ao voltar para a tela e após qualquer mudança.
  - Mudanças feitas no desktop só chegam ao celular quando o app for aberto de novo.
  - Em **Conta → Lembretes da agenda** dá para ligar/desligar, sincronizar na hora e enviar um aviso de teste.
  - Android 13+ pede permissão de notificações na primeira vez.
- **Avisos de vencimento:** o app avisa na véspera (9h, "vence amanhã") e no dia (8h, "vence hoje") das contas a pagar: despesas pendentes, gastos fixos mensais/anuais e faturas de cartão, numa janela de 45 dias (`src/services/reminders/bills.ts`). Entram no mesmo interruptor dos lembretes.
- **Limites atuais:** no celular ainda não dá para editar/apagar itens da agenda nem definir data final de rotina.

### Atalhos e widgets (Android)
- Segurar o ícone do app mostra **+ Despesa** e **+ Receita** (`expo-quick-actions`); eles abrem o cadastro direto.
- Os widgets (veja "Widgets Android", mais abaixo) mostram também **Próximas contas**, com o tempo que falta ("em 6 dias", "amanhã").

## API usada

O app só fala com o servidor FastAPI (autenticação por Bearer token). Contratos em `src/services/api.ts`.

| Área | Rotas |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Categorias | `GET/POST /finance/categories`, `PUT/DELETE /finance/categories/{id}` |
| Transações | `GET /finance/transactions?from&to&type&q&account_id&limit&offset`, `POST /finance/transactions`, `PUT/DELETE /finance/transactions/{id}` |
| Contas | `GET/POST /finance/accounts`, `PUT/DELETE /finance/accounts/{id}`, `GET /finance/net-worth` |
| Transferências | `GET/POST /finance/transfers`, `PUT/DELETE /finance/transfers/{id}` |
| Cartões | `GET/POST /finance/cards`, `PUT /finance/cards/{id}`, `PUT /finance/planning/cards/{id}`, `POST /finance/planning/cards/{id}/pay-invoice` |
| Resumos | `GET /finance/summary?month=AAAA-MM`, `GET /finance/cashflow?start&end` (máx. 366 dias), `GET /finance/widget` |
| Planejamento | `/finance/planning/...` (previsão, limites, faturas, assinaturas, metas) |
| Agenda | `GET/POST /agenda`, `GET /agenda/overdue`, rotas de conclusão de item e ocorrência |
| Bancos | `POST /pluggy/connect-token`, `GET/POST /pluggy/connections`, `DELETE /pluggy/connections/{id}` |
| Atualizações | `GET /updates/mobile/manifest` |

## Rodar em desenvolvimento

Execute os comandos desta seção dentro de `mobile/` (a partir da raiz: `cd mobile`).

```bash
npm ci
npm start          # abre o Expo; leia o QR code com o Expo Go (ou use um dev build)
```

- `npm run android` — emulador/celular Android conectado.
- `npm run web` — prévia no navegador (só para ver layout; notificações, widgets, atalhos e Lottie nativo não existem na web, e `Alert` não funciona
  na web — por isso existe `src/utils/confirm.ts`, que usa `window.confirm` como alternativa). Para a prévia web chamar o servidor de produção, ele precisa ter a origem em `CORS_ORIGINS` (ex.: `http://localhost:8081`).
- `npx tsc --noEmit` — conferir tipos.
- `npm test` — testes de lógica pura em Node (`tests/*.cjs`: finance, planning, session, widgets, confirmation, quickEntry, search, whatif, bills, agendaCalendar, agendaForm, holidays, bankConnections, statementTransfers).
- `npm run test:screens` — testes de tela com Jest (`tests/screens/`: contas, agenda, formulário Adicionar, transferência, pagamento de fatura).
- `npm run check:import` — verificação sem rede do importador e do script do Tasker.
- `npx expo export --platform web` — conferir que imports e assets compilam.

## Gerar o APK

Build na nuvem com EAS (perfil `preview` = APK de distribuição interna):

```bash
npx eas-cli login
npx eas-cli build --profile preview --platform android
```

- Sem git disponível: `EAS_NO_VCS=1 npx eas-cli build --profile preview --platform android`.
- **Atualizar o app:** instale o APK novo por cima do antigo. Antes, aumente `expo.version` e `android.versionCode`
  no `app.json` (o `eas.json` usa a versão local).
- **Precisam de APK novo** (módulos nativos): Lottie (`lottie-react-native`), atalhos do ícone (`expo-quick-actions`), Pluggy Connect (`react-native-webview`), widgets e notificações.
- O `package-lock.json` precisa estar gerado com npm 10, por causa do `npm ci` do EAS Build.
- Os APKs gerados **não** vão para o repositório (estão no `.gitignore`).

## Estrutura

```
App.tsx                          componente raiz e providers
src/routes/AppRoutes.tsx         abas, overlays, transições, atalhos e botão voltar
src/services/api.ts              cliente da API
src/services/cache.ts            cache local da última resposta de cada tela
src/services/reminders/          lembretes da agenda e avisos de vencimento (expo-notifications)
src/services/widgets/            widgets Android
src/hooks/useAuth.tsx            sessão: servidor + token
src/hooks/useTheme.tsx           tema claro/escuro
src/hooks/useReducedMotion.ts    respeita "reduzir movimento"
src/@types/api.ts                tipos da API
src/config/                      server.ts (endereço), theme.ts, pluggy.ts
src/utils/                       format, calendarUtils, holidays, agendaCalendar, quickEntry, searchTransactions, whatIf,
                                 accounts, limits, installments, transactionActions, confirm, ...
src/screens/                     Finance, Extrato, Agenda, Account, Accounts, BankConnections, Planning, NewTransaction, ...
src/components/                  AuroraHeader, Carousel, AmountKeypad, SwipeableRow, AnimatedNumber, LottieAnimation,
                                 CalendarPicker, MonthCalendar, TransferFormModal, PluggyConnectModal, ...
src/assets/lottie/               animações Lottie gratuitas
tests/                           testes Node (*.cjs) e de tela (screens/)
```

## Decisões de projeto

- **Calendário em JS puro:** evita incompatibilidade de biblioteca nativa com Expo 57 / RN 0.86.
- **Sem `KeyboardAvoidingView`** no formulário de lançamento: tela rolável com o botão Salvar no fim, funciona com ou sem edge-to-edge.
- **Gasto fixo = transações reais** geradas pelo servidor (não uma regra virtual), então aparecem em todos os relatórios.
- **Filtro do Extrato no `Main` em `src/routes/AppRoutes.tsx`:** as telas de edição desmontam as abas, então o estado fica acima delas.
- **Lógica em funções puras** (`quickEntry`, `whatIf`, `bills`, `holidays`, `searchTransactions`) testadas em Node, sem React Native.
- **Animação com `Animated` + SVG**, sem Reanimated, para rodar igual no app e na web.

## Ainda não verificado em aparelho real

Testado em tipos, lógica pura, testes de tela e prévia web, mas conferir no celular: botão Salvar visível com o teclado aberto,
emoji sem corte nos chips, botão voltar do Android fechando o calendário, alertas de confirmação de exclusão, gesto de deslizar nas linhas,
atalhos do ícone, avisos de vencimento, widget "Próximas contas", Lottie e o Pluggy Connect.

## Ideias pausadas

- **Fechar o mês:** fechar o período e calcular o resultado do dia em que começou a anotar até o fechamento.
- **Investimentos:** registrar quanto está guardado (ex.: CDI, bolsa) e acompanhar o % de rendimento.
- Editar/apagar itens da agenda e data final de rotina no celular.
- Importar lançamentos dos bancos conectados (Pluggy) e transformar as contas deles em contas do app.

---

# Histórico de funcionalidades e operação

## Perfil, cartões e ciclos

O cadastro abre um questionário com nome, foto opcional, dias de recebimento/contas/ciclo e cartão opcional. O perfil e os cartões ficam no backend. O início de ciclo muda apenas o período dos relatórios: não apaga dívidas, transações ou saldo acumulado. Os dias 29–31 usam o último dia em meses menores.

Receitas somam e despesas subtraem do cartão informado. Dinheiro não tem cartão; Pix pode ter. Crédito, débito e vale-alimentação exigem cartão. Trata-se do saldo dos registros, sem conexão bancária ou pagamento real de faturas. Lançamentos antigos continuam sem método/cartão até serem editados.

## Ativação no servidor e atualizações Android

Backend alterado: pasta `backend/` deste repositório. Instale requirements.txt no ambiente do servidor e reinicie o backend para carregar as rotas e a migração aditiva. Faça o backup habitual do banco antes de atualizar o servidor. O aplicativo precisa desse backend atualizado para concluir o perfil.

Esta versão requer um novo APK (novos módulos nativos). Instale primeiro o build 3, versão 1.2.0, com a mesma assinatura dos APKs anteriores. Builds antigos sem o verificador precisam dessa primeira instalação manual.

Para lançamentos seguintes, aumente version/versionCode no app.json, gere o APK com o mesmo perfil e assinatura e publique no armazenamento em nuvem do servidor (bucket `lokos-files`, pasta `updates/`): envie o `.apk` e um `mobile.json` com `version`, `build_number`, `min_build_number`, `android_apk` (nome do arquivo), `md5` (do APK) e `notes`.

Guarde só a última versão: ao publicar um APK novo, apague do bucket `lokos-files/updates/` o `.apk` da versão anterior e sobrescreva o `mobile.json`. O plano gratuito do Supabase aceita arquivos de até 50 MB.

Por padrão MinimumBuild é o build publicado: versões anteriores ficam bloqueadas ao consultar /updates/mobile/manifest. O app baixa automaticamente via HTTPS, verifica MD5 contra corrupção e pede a confirmação de instalação do Android. O sistema pode exigir autorização para instalar apps desta origem. Nunca desinstale o aplicativo para atualizar. O APK deve manter a assinatura e o identificador originais.

Uma exigência já recebida fica guardada e continua bloqueando offline. Sem conexão, não é possível descobrir uma exigência ainda não recebida. A verificação está desativada no Expo Go/desenvolvimento e web; o fluxo APK é exclusivo de Android. Para distribuição pela Play Store, substituir esse instalador pelo fluxo da loja.

Correções JS/assets compatíveis usam EAS Update (canal preview ou production do build). Publique com npx eas-cli update --channel preview --message "Descrição da correção"; o Expo consulta e aplica atualizações compatíveis ao iniciar. Mudanças nativas exigem novo APK. Nenhuma atualização foi publicada automaticamente por estas alterações.

Lembretes são locais, agendados para os próximos 45 dias e renovados ao abrir o app. Sem abrir por mais tempo, novos avisos precisam de sincronização. Ao sair da conta, os avisos agendados são removidos. A entrega depende da permissão e das restrições de bateria do sistema.

Validação: node tests/finance.cjs; npx tsc --noEmit; no backend (pasta `backend/`), python tests/test_mobile.py usa somente banco temporário.


### Widgets Android

Em Conta, use Adicionar resumo financeiro ou Adicionar agenda do mês. Também é possível adicionar pelo menu Widgets do launcher. O resumo mostra o saldo acumulado até hoje e as cinco últimas despesas do mês; a agenda mostra receitas e despesas por dia (dias futuros são previstos). Os atalhos abrem o cadastro e os dias abrem o extrato filtrado. O horário dos lançamentos é opcional; registros antigos não recebem horário inventado.

Os widgets consultam `/finance/widget?today=YYYY-MM-DD` com a sessão guardada no SecureStore. Atualizam ao abrir o app, alterar lançamentos, tocar em Atualizar e pelo agendamento Android de 30 minutos (sujeito à bateria). Falhas exibem uma mensagem sem manter valores antigos; sair da conta limpa os widgets. Exigem novo APK com o módulo nativo, não funcionam no Expo Go ou na web.

Verificações: `npx tsc --noEmit`, `node tests/finance.cjs`, `node tests/widgets.cjs`, `npx expo prebuild --platform android --no-install`. O teste de widgets usa os componentes e o renderizador reais da biblioteca; tamanho, fonte, cliques e atualização em segundo plano ainda precisam ser conferidos no aparelho.


### Validação da interface no MSI (17/10/2026)

Interface clara com perfil, categorias, gráfico mensal/seis meses/período, extrato e últimas transações agrupados por dia. Gráfico usa react-native-svg na versão compatível com SDK 57. Nenhuma build EAS foi gerada nesta etapa.

Testado no MSI App Player via Expo Go 57.0.9 com Metro local: login, painel, filtros de 11 a 13/10, calendário de lançamento, data preservada ao mudar para receita e gráfico com total igual ao extrato. Testado também com densidade temporária de 400 dpi (largura de 360 dp), depois restaurada para os 240 dpi originais. Não foram salvos ou excluídos lançamentos durante a conferência. Corrigidos no teste: carregamento de notificações incompatíveis com Expo Go, espaço vazio no calendário, primeiro toque com campo focado e alinhamento do gráfico.

Para repetir: ativar ADB no MSI, executar `npx expo start --go --lan --port 8081`, usar o HD-Adb do MSI para `reverse tcp:8081 tcp:8081` e abrir `exp://127.0.0.1:8081` no Expo Go. O endereço localhost do Metro pode escutar só em IPv6 no Windows; o modo LAN aceita o encaminhamento IPv4 do ADB. Notificações e widgets nativos ficam fora dessa verificação no Expo Go e exigem APK próprio. Não publicar nem gerar nova build sem solicitação do usuário.

## Planejamento financeiro

No painel, **Planejamento** abre previsão de seis meses, limites mensais por categoria e faturas de crédito. Limites são salvos por conta no backend e se repetem mensalmente. Faturas usam fechamento/vencimento configuráveis; compras no dia do fechamento entram na fatura que fecha naquele dia. Débito, Pix e dinheiro não entram nas faturas.

A previsão é uma estimativa dos registros e recorrências, não uma confirmação bancária de pagamento. O primeiro mês considera movimentos após hoje; o saldo projetado acumula os meses anteriores. Repetições futuras são calculadas em memória. Cartões sem ciclo configurado usam a data do lançamento. Configurar/alterar um ciclo recalcula as estimativas.

Em **Nova transação → Despesa → Compra parcelada**, informe o preço à vista, quantidade e data da primeira parcela. Opcionalmente informe o valor real cobrado por parcela, já com juros; o app mostra total e acréscimo (não infere taxa de juros). Sem juros, o resto da divisão em centavos vai nas primeiras parcelas. Todas são gravadas em uma única transação de banco. No crédito, a primeira data precisa coincidir com o vencimento configurado. Editar ou excluir uma parcela afeta somente ela.

**Detalhes → Excluir despesa/receita** pede confirmação. Excluir a origem de uma repetição encerra as próximas repetições, preservando as ocorrências existentes. Ocorrências recorrentes excluídas não são recriadas.

Validação local: `npx tsc --noEmit`, `node tests/planning.cjs`, `node tests/finance.cjs`, `node tests/widgets.cjs`; backend: `.test-venv/Scripts/python.exe tests/test_planning.py` (banco temporário). A conferência visual no MSI desta alteração aguarda o usuário liberar o emulador. Exportação JavaScript local não gera APK e não envia build ao EAS.


### Contas, assinaturas e metas

Planejamento agora inclui **Contas**, **Assinaturas** e **Metas**. O extrato filtra pendentes ou pagas/recebidas; detalhes permitem confirmar a baixa hoje ou voltar para pendente. O formulário permite escolher a situação. Saldo, gráficos e cartões contam somente baixas confirmadas, pela data da baixa. No filtro de pagas/recebidas, o extrato também usa essa data; nas demais situações usa a data prevista/do lançamento. Alterar a data prevista de um registro já pago preserva a data da baixa.

Novas parcelas e ocorrências recorrentes ficam pendentes. Vencidas continuam na previsão do mês atual até a confirmação. Assinaturas mostram equivalentes mensais/anuais (não são cobrança adicional); encerrar a repetição preserva registros existentes e não cancela o contrato no fornecedor.

Metas guardam nome, alvo e total reservado. Reservar ou liberar não cria transações; o painel separa saldo realizado, reservado e livre. A reserva nova é limitada ao saldo livre com verificação serializada no SQLite. Se despesas posteriores reduzirem o saldo abaixo das reservas, o app mostra o saldo livre negativo e permite reduzir a reserva. Excluir uma meta libera sua reserva.

A migração faz backup do SQLite antes de adicionar status/data de baixa; registros antigos até o dia da migração são preservados como realizados e os futuros ficam pendentes. Novas baixas usam o dia local de São Paulo. Testes adicionais: `tests/test_management.py` no backend (baixa/reversão, adiantamento, isolamento, reservas concorrentes, recorrências concorrentes e migração).


### Sessão persistente no celular

O app renova o acesso de 24 horas usando uma credencial de sessão guardada no SecureStore. O backend guarda somente o SHA-256 dessa credencial, vinculado à conta e ao hash da senha. A validade da sessão é de 180 dias desde a última renovação. Logout revoga a renovação no servidor quando há conexão e remove os dados locais mesmo offline; o token de acesso já emitido continua sujeito à validade original. Troca de senha invalida a renovação.

Requisições simultâneas compartilham uma renovação; só uma resposta 401 permite repetir a solicitação, uma vez. Falhas de rede/servidor preservam a sessão. Uma renovação atrasada não restaura um login encerrado. Tokens antigos ainda válidos são migrados ao abrir o novo app; tokens antigos já expirados exigem um último login. Não se armazena a senha.

Validação: `node tests/session.cjs`, `npx tsc --noEmit`, exportação Android local; backend `tests/test_sessions.py` em banco temporário.
