# Romance Gay+ — nova área de membros (frontend)

Frontend estático da nova área de membros do clube Romance Gay+ (assinatura de
romances gays, R$ 9,90/mês). Single-page app em `index.html` + `app.js` +
`styles.css`, com `config.js` para as credenciais públicas do Supabase.

Não toca na área de membros atual nem no site público.

## Arquivos

| Arquivo | O quê |
|---|---|
| `index.html` | Estrutura das 5 telas: Acesso, Biblioteca, Leitor, Perfil, Administração |
| `app.js` | Toda a lógica (auth, biblioteca, leitor PDF.js, perfil, admin) |
| `styles.css` | Visual roxo escuro `#150826` + magenta `#E0218A`, mobile-first |
| `config.js` | `SUPABASE_URL` e `SUPABASE_ANON_KEY` — **preencher no deploy** |
| `assets/capa-*.jpg` | As 20 capas dos livros (cópias de `romance-gay-plus-deploy/assets/`) |

## Dependências de CDN (versões fixadas)

| Biblioteca | URL | Verificado |
|---|---|---|
| Supabase JS v2 | `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.43.4/dist/umd/supabase.js` | HTTP 200 |
| PDF.js | `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs` | HTTP 200 |
| PDF.js worker | `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs` | HTTP 200 |

Atenção: o pacote `@supabase/supabase-js` **não publica** `dist/umd/supabase.min.js`
— só `supabase.js` (confirmado no índice do unpkg). O `.min.js` nessa URL é
uma versão gerada pelo jsDelivr, e durante a construção ela devolveu **403**
de forma intermitente (o alias `@2` também deu 403). Por isso o frontend usa
o arquivo real `supabase.js` da versão fixada **2.43.4**. Não trocar para
`.min.js` nem para o alias `@2` sem testar de novo com `curl`.

**Fallback:** durante a construção, o jsDelivr devolveu **403 intermitente**
para os três arquivos acima (inclusive para arquivos que tinham respondido
200 minutos antes — provável rate-limit do IP desta VM; outro pacote qualquer
respondia 200 no mesmo instante). Por isso o `app.js` tem fallback para o
unpkg, com as mesmas versões fixadas: se o jsDelivr falhar, o Supabase é
carregado de `https://unpkg.com/@supabase/supabase-js@2.43.4/dist/umd/supabase.js`
e o PDF.js de `https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.min.mjs` (+
`pdf.worker.min.mjs`). Os três URLs do unpkg foram verificados com HTTP 200.

## Telas

1. **Acesso** — colagem das 20 capas, selo 18+, "Como funciona" em 3 passos,
   link de assinatura do Mercado Pago no meio da frase, abas Entrar / Criar
   conta. Mensagens de erro exatas do briefing (e-mail não pago, e-mail já
   cadastrado, login errado, sessão expirada). Sem recuperação de senha por
   e-mail.
2. **Biblioteca** — 20 cards em ordem alfabética (capa, autor, lema, sinopse),
   botão "Ler agora" só quando `books.files_ready` é verdadeiro; senão
   "Livro em preparação — volte em alguns minutos." Os dados vêm da tabela
   `books`; se o banco não responder, usa o catálogo embutido em `app.js`
   (com `files_ready = false`).
3. **Leitor** — abre o PDF pela signed URL da Edge Function `open-book`
   (1h), renderiza página por página com PDF.js. Sem botão de download e sem
   link direto ao arquivo; o menu de contexto do canvas está bloqueado.
4. **Perfil** — editar nome, trocar senha (confere a senha atual entrando de
   novo com ela), seção "Assinatura" (Mercado Pago, R$ 9,90/mês, cancelamento
   por lá) e logout.
5. **Administração** (só `profiles.is_admin`; não-admin vê "Área restrita ao
   administrador.") — estatísticas, automação do cadastro, "Como confirmar
   quem pagou", "Assinantes pagos" e "Contas criadas". A lista de e-mails
   pagos **só** aparece dentro da área de admin.

## Contrato com o backend (Supabase)

- Auth: `signInWithPassword` / `signUp` (nome e `accepted_18plus_at` vão em
  `user_metadata`). O bloqueio de e-mail não pago é do Auth Hook no servidor;
  o frontend só exibe a mensagem devolvida.
- Edge Functions (JWT do usuário no header `Authorization`):
  - `open-book` — **POST** `{slug}` → `{url, title, author}`.
  - `sync-mercadopago` — **POST** `{}` → `{total, authorized, removed, syncedAt}`.
  - `admin-stats` — **GET** → `{totalMembers, membersThisMonth, membersLastMonth, growth, totalReadings, readingsThisMonth, estimatedMonthlyRevenue, ranking, mostRead, booksReady}`.
  - `admin-accounts` — **GET** → `{accounts: [{id, name, email, is_admin, created_at}]}`.
  - `admin-subscribers` — **GET** → `{sync: {token_configured, last_attempt_at, last_success_at, last_error, subscriber_count}, subscribers: [{email, status, mp_preapproval_id, last_synced_at}]}` (assinantes por e-mail).
- Tabelas lidas pelo cliente: `profiles` (próprio perfil — criado pelo
  frontend logo após o cadastro, ver `loadProfile` em `app.js`) e `books`
  (biblioteca, via RLS para assinantes/admin). `subscribers` e
  `sync_state` **não** têm policy de leitura: a única via é a
  `admin-subscribers` (GET, só admin).

### Divergência do briefing (confirmada no código do backend)

O briefing dizia que as Edge Functions seriam POST, mas no backend entregue
`admin-stats` e `admin-accounts` são **GET** (retornam 405 para POST). O
frontend chama essas duas com GET, e `open-book` / `sync-mercadopago` com
POST, conforme o código real das funções.

### Lista de pagos e status da automação — RESOLVIDO (07/12/2026)

As tabelas `subscribers` e `sync_state` **não têm nenhuma policy de
leitura** no `02_rls.sql` do backend — de propósito ("NENHUMA policy").
Na verificação integrada de 07/12/2026 o backend ganhou a Edge Function
`admin-subscribers` (GET, só admin), que devolve `{sync, subscribers}` e
é a única via de leitura dessas tabelas. O frontend (`loadAutomationAndPaid`
em `app.js`) busca tudo nela e **não faz mais nenhuma leitura direta** de
`subscribers`/`sync_state`.

O painel mostra o status real da automação (ligada / token configurado
sem sucesso / desligada), a "Última sincronização" do `sync_state`, o
último erro de sync (quando há) e a lista "Assinantes pagos (N)" com selo
e "Sincronizado em DD/MM/AAAA HH:MM" (+ o id da assinatura no Mercado
Pago, quando houver). Depois de um "Sincronizar agora" bem-sucedido, a
lista e o status são recarregados da função. Se a função falhar, o painel
mostra o erro e a última hora de sync conhecida neste navegador
(`localStorage`, chave `rgplus_last_sync`). Nenhum e-mail pago é exibido
fora da área de admin em nenhum cenário.

## O que falta (deploy)

1. Preencher `config.js` com a URL e a anon key do projeto Supabase real
   (só a anon key — pública por desenho; **nunca** a `service_role` nem o
   token do Mercado Pago).
2. Publicar os arquivos estáticos (qualquer hospedagem estática serve;
   as capas ficam em `assets/`).
3. Conferir, com o projeto real: cadastro bloqueado para e-mail não pago,
   login, "Ler agora" abrindo o PDF, admin (estatísticas, contas, sync,
   lista de pagos via `admin-subscribers`). Sem projeto real, o frontend
   só foi verificado localmente (ver abaixo).
4. ~~Resolver a limitação da lista de pagos / status da automação~~ —
   resolvido em 07/12/2026 com a Edge Function `admin-subscribers`
   (ver seção acima).

## Verificação feita (sem projeto Supabase real)

- `node --check` em `config.js` e em `app.js`: OK.
- Servido com `python3 -m http.server`: `index.html`, `styles.css`,
  `app.js`, `config.js` e as capas respondem HTTP 200.
- CDNs: Supabase 2.43.4, PDF.js 4.10.38 (mjs + worker) respondem HTTP 200.
- 20 capas em `assets/`, uma por livro do catálogo, com o slug igual ao do
  banco (`capa-<slug>.jpg`).
- Nenhum token, credencial ou chave real no código (só os placeholders de
  `config.js`); o nome real do dono não aparece em lugar nenhum.
- Verificação integrada (07/12/2026): o frontend passou a buscar a lista
  de pagos e o status da automação na Edge Function `admin-subscribers`
  (GET) — nenhuma leitura direta de `subscribers`/`sync_state` restante
  no código; e o `loadProfile` passou a criar a linha de `profiles` após
  o cadastro (sem ela, `is_admin()` seria sempre false e o painel admin
  nunca apareceria).
