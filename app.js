// Romance Gay+ — nova área de membros (frontend estático)
// Supabase JS v2 via CDN (UMD, carregado no index.html).
// PDF.js via CDN (versão fixada 4.10.38).
//
// Contrato com o backend (outro agente):
//   - Edge Functions: open-book (POST {slug} -> {url, title, author}),
//     open-audio (POST {slug, chapter} -> {url, title, author}), que
//     espelha o open-book para os áudios privados (bucket `audios` do
//     Supabase nos 5 primeiros livros; Backblaze B2 em Amor em Tempo
//     de Carnaval e Colecionador de Encontros — `bucket: "b2"` no
//     CATALOG): confere a
//     assinatura, valida slug+capítulo contra uma lista permitida no
//     servidor (o caminho do arquivo NUNCA vem do cliente) e devolve a
//     signed URL temporária daquele capítulo. Sem download no frontend.
//     sync-mercadopago (POST -> {total, authorized, removed, syncedAt});
//     admin-stats, admin-accounts e admin-subscribers são GET no backend
//     (ver README). admin-subscribers devolve {sync, subscribers} — é a
//     única via de leitura de subscribers/sync_state (sem policy de
//     leitura para o cliente).
//   - Tabela books: slug, title, author, tagline, synopsis, files_ready.
//   - A linha de profiles é criada pelo frontend logo após o cadastro
//     (ver loadProfile): sem ela, is_admin() é sempre false e o painel
//     admin nunca aparece.
//   - O bloqueio de e-mail não pago é feito pelo Auth Hook no servidor;
//     aqui só exibimos a mensagem de erro devolvida.

// PDF.js via CDN (versão fixada 4.10.38), com fallback para o unpkg:
// o jsDelivr devolveu 403 intermitente para estes arquivos durante a
// construção (provável rate-limit do IP desta VM), então o import tenta o
// jsDelivr primeiro e cai para o unpkg se falhar.
const PDFJS_CDNS = [
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38",
  "https://unpkg.com/pdfjs-dist@4.10.38",
];
let pdfjsLib = null;

async function loadPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  let lastErr = null;
  for (const base of PDFJS_CDNS) {
    try {
      const mod = await import(`${base}/build/pdf.min.mjs`);
      mod.GlobalWorkerOptions.workerSrc = `${base}/build/pdf.worker.min.mjs`;
      pdfjsLib = mod;
      return mod;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Não foi possível carregar o leitor de PDF.");
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
    document.head.appendChild(s);
  });
}

const MONTHLY_PRICE = 9.9;
const TZ = "America/Sao_Paulo";
const LAST_SYNC_KEY = "rgplus_last_sync";

// ---- Mensagens exatas do briefing ----
const MSG_UNPAID =
  "Este e-mail ainda não consta como assinante pago do clube. Para criar sua conta, primeiro assine o Romance Gay+ no Mercado Pago (R$ 9,90 por mês) usando este mesmo e-mail. Depois que o pagamento for confirmado, a liberação da conta é automática — a liberação do acesso leva de 15 a 20 minutos depois do pagamento, então, se você acabou de assinar, aguarde esse prazo e tente de novo.";
const MSG_ALREADY_REGISTERED =
  "Este e-mail já tem uma conta. Entre com sua senha ou use outro e-mail.";
const MSG_WRONG_LOGIN = "E-mail ou senha incorretos.";
const MSG_SESSION_EXPIRED = "Sessão expirada. Entre novamente.";
const MSG_NAME_MIN = "Digite seu nome (mínimo de 2 letras).";
const MSG_PASSWORD_MIN = "A senha precisa ter no mínimo 8 caracteres.";
const MSG_WRONG_CURRENT_PASSWORD = "A senha atual está incorreta.";
const MSG_BOOK_LOAD_FAIL =
  "Não foi possível carregar o livro. Verifique sua conexão e tente de novo.";
const MSG_PAGE_FAIL = "Não foi possível mostrar esta página.";
const MSG_AUDIO_FAIL =
  "Não foi possível carregar o áudio. Verifique sua conexão e tente de novo.";
const MSG_NO_READINGS =
  "Ainda não houve leituras. O romance mais lido aparece aqui assim que os membros começarem a ler os livros.";
const MSG_NO_LISTENINGS =
  "Ainda não houve escutas. O romance mais ouvido aparece aqui assim que os membros começarem a ouvir os áudios.";
const MSG_NO_PAID =
  "Nenhum assinante na lista ainda. Os e-mails pagos aparecem aqui depois da primeira sincronização com o Mercado Pago.";

// ---- Catálogo (ordem alfabética; espelha catalogo-site.json + seed do banco) ----
// A capa de cada livro é assets/capa-<slug>.jpg. files_ready vem da tabela
// books; se o banco não responder, o catálogo local é usado com
// files_ready = false ("Livro em preparação").
// `exclusive: true` (decisão de Paulo em 14/12/2026: Pecado e Redenção e
// Entre Dois Espelhos; em 15/12/2026 entrou também O Amor que Não
// Podemos Viver) tira o livro da grade comum e o mostra na seção
// "Exclusivos para assinantes", com selo EXCLUSIVO e o mesmo botão
// Ler agora. O total do catálogo não muda: os exclusivos só mudam de seção.
const CATALOG = [
  {
    slug: "a-melhor-idade-para-amar", title: "A Melhor Idade para Amar", author: "Theo Lemos", tagline: "Eles passaram metade da vida procurando respostas. Agora, finalmente, encontraram motivos para amar.", synopsis: "Após 30 anos de casamento, Augusto se divorcia e viaja sozinho para São Miguel do Gostoso, onde conhece Marcelo na pousada — e descobre o amor quando menos esperava. Mas o retorno de Ricardo Teixeira, antigo amor de Marcelo, põe tudo em jogo.",
    // Áudio aprovado por Paulo em 13/12/2026 (voz romântica 1,
    // mesmo padrão de Maré de Desejo abaixo).
    audio: {
      bucket: "audios",
      chapters: [
        { id: "prologo", label: "Prólogo — Trinta anos", path: "a-melhor-idade-para-amar/prologo.mp3", duration: 615 },
        { id: "capitulo-01", label: "Capítulo 1 — A chegada", path: "a-melhor-idade-para-amar/capitulo-01.mp3", duration: 949 },
        { id: "capitulo-02", label: "Capítulo 2 — O funcionário da manutenção", path: "a-melhor-idade-para-amar/capitulo-02.mp3", duration: 964 },
        { id: "capitulo-03", label: "Capítulo 3 — Café da manhã", path: "a-melhor-idade-para-amar/capitulo-03.mp3", duration: 989 },
        { id: "capitulo-04", label: "Capítulo 4 — O mar de São Miguel", path: "a-melhor-idade-para-amar/capitulo-04.mp3", duration: 991 },
        { id: "capitulo-05", label: "Capítulo 5 — A primeira noite", path: "a-melhor-idade-para-amar/capitulo-05.mp3", duration: 1028 },
        { id: "capitulo-06", label: "Capítulo 6 — De mãos dadas", path: "a-melhor-idade-para-amar/capitulo-06.mp3", duration: 1049 },
        { id: "capitulo-07", label: "Capítulo 7 — A volta de Ricardo", path: "a-melhor-idade-para-amar/capitulo-07.mp3", duration: 976 },
        { id: "capitulo-08", label: "Capítulo 8 — Dois homens", path: "a-melhor-idade-para-amar/capitulo-08.mp3", duration: 994 },
        { id: "capitulo-09", label: "Capítulo 9 — O segredo", path: "a-melhor-idade-para-amar/capitulo-09.mp3", duration: 971 },
        { id: "capitulo-10", label: "Capítulo 10 — A escolha", path: "a-melhor-idade-para-amar/capitulo-10.mp3", duration: 997 },
        { id: "capitulo-11", label: "Capítulo 11 — Família escolhida", path: "a-melhor-idade-para-amar/capitulo-11.mp3", duration: 1170 },
        { id: "capitulo-12", label: "Capítulo 12 — A melhor idade", path: "a-melhor-idade-para-amar/capitulo-12.mp3", duration: 1079 },
      ],
    },
  },
  {
    slug: "a-parte-de-mim-que-faltava", title: "A Parte de Mim que Faltava", author: "Theo Lemos", tagline: "Às vezes, é preciso abandonar a vida que imaginamos para descobrir quem realmente somos.", synopsis: "Aos 38 anos, Henrique Vasconcelos acredita conhecer perfeitamente a si mesmo. Engenheiro bem-sucedido, casado há doze anos e admirado pelos amigos, construiu uma vida aparentemente perfeita — mas carrega um vazio que nunca conseguiu explicar. Tudo muda quando, durante uma separação temporária da esposa, ele começa a frequentar uma academia e conhece Nicolas, fotógrafo de 29 anos, espontâneo, provocador e assumidamente gay. Um convite para passar um fim de semana numa casa de praia transforma definitivamente a relação entre os dois. Dividido entre o casamento, as expectativas familiares e uma paixão inesperada, Henrique precisará descobrir se está apenas vivendo uma experiência ou finalmente reconhecendo uma parte de si mesmo. Nicolas, por sua vez, não aceita ser o segredo de ninguém.",
    // Áudio aprovado por Paulo em 13/12/2026 (voz romântica 1,
    // mesmo padrão de Maré de Desejo abaixo).
    audio: {
      bucket: "audios",
      chapters: [
        { id: "prologo", label: "Prólogo — A vida que imaginei", path: "a-parte-de-mim-que-faltava/prologo.mp3", duration: 637 },
        { id: "capitulo-01", label: "Capítulo 1 — O engenheiro", path: "a-parte-de-mim-que-faltava/capitulo-01.mp3", duration: 950 },
        { id: "capitulo-02", label: "Capítulo 2 — A academia", path: "a-parte-de-mim-que-faltava/capitulo-02.mp3", duration: 967 },
        { id: "capitulo-03", label: "Capítulo 3 — Amizade", path: "a-parte-de-mim-que-faltava/capitulo-03.mp3", duration: 996 },
        { id: "capitulo-04", label: "Capítulo 4 — O convite", path: "a-parte-de-mim-que-faltava/capitulo-04.mp3", duration: 987 },
        { id: "capitulo-05", label: "Capítulo 5 — O primeiro beijo", path: "a-parte-de-mim-que-faltava/capitulo-05.mp3", duration: 1213 },
        { id: "capitulo-06", label: "Capítulo 6 — O susto", path: "a-parte-de-mim-que-faltava/capitulo-06.mp3", duration: 942 },
        { id: "capitulo-07", label: "Capítulo 7 — A negação", path: "a-parte-de-mim-que-faltava/capitulo-07.mp3", duration: 1049 },
        { id: "capitulo-08", label: "Capítulo 8 — O reencontro", path: "a-parte-de-mim-que-faltava/capitulo-08.mp3", duration: 1279 },
        { id: "capitulo-09", label: "Capítulo 9 — A família", path: "a-parte-de-mim-que-faltava/capitulo-09.mp3", duration: 1125 },
        { id: "capitulo-10", label: "Capítulo 10 — A escolha", path: "a-parte-de-mim-que-faltava/capitulo-10.mp3", duration: 1255 },
        { id: "capitulo-11", label: "Capítulo 11 — A conversa", path: "a-parte-de-mim-que-faltava/capitulo-11.mp3", duration: 1023 },
        { id: "capitulo-12", label: "Capítulo 12 — A parte que faltava", path: "a-parte-de-mim-que-faltava/capitulo-12.mp3", duration: 1255 },
      ],
    },
  },
  {
    slug: "a-sociedade-dos-desejos", title: "A Sociedade dos Desejos", author: "Milo Andrade", tagline: "Muitas alianças. Poucas verdades.", synopsis: "Nos Jardins, em São Paulo, o clube O Círculo recebe apenas convidados: homens que trocam alianças, segredos e desejos longe dos olhares do mundo. É lá que Heitor, Artur, Fernando e Cláudio se cruzam entre festas, acordos e paixões proibidas — um jogo em que cada aliança tem um preço e poucas verdades sobrevivem à noite.",
    // Áudio aprovado por Paulo em 13/12/2026 (voz romântica 1,
    // mesmo padrão de Maré de Desejo abaixo).
    audio: {
      bucket: "audios",
      chapters: [
        { id: "prologo", label: "Prólogo — A porta sem placa", path: "a-sociedade-dos-desejos/prologo.mp3", duration: 280 },
        { id: "capitulo-01", label: "Capítulo 1 — O convite", path: "a-sociedade-dos-desejos/capitulo-01.mp3", duration: 1240 },
        { id: "capitulo-02", label: "Capítulo 2 — A primeira noite", path: "a-sociedade-dos-desejos/capitulo-02.mp3", duration: 1226 },
        { id: "capitulo-03", label: "Capítulo 3 — As máscaras", path: "a-sociedade-dos-desejos/capitulo-03.mp3", duration: 776 },
        { id: "capitulo-04", label: "Capítulo 4 — O sedutor", path: "a-sociedade-dos-desejos/capitulo-04.mp3", duration: 1287 },
        { id: "capitulo-05", label: "Capítulo 5 — O segredo de Cláudio", path: "a-sociedade-dos-desejos/capitulo-05.mp3", duration: 1114 },
        { id: "capitulo-06", label: "Capítulo 6 — A pergunta", path: "a-sociedade-dos-desejos/capitulo-06.mp3", duration: 704 },
        { id: "capitulo-07", label: "Capítulo 7 — O conflito", path: "a-sociedade-dos-desejos/capitulo-07.mp3", duration: 1163 },
        { id: "capitulo-08", label: "Capítulo 8 — A verdade", path: "a-sociedade-dos-desejos/capitulo-08.mp3", duration: 678 },
        { id: "capitulo-09", label: "Capítulo 9 — A escolha", path: "a-sociedade-dos-desejos/capitulo-09.mp3", duration: 1155 },
        { id: "capitulo-10", label: "Capítulo 10 — O círculo aberto", path: "a-sociedade-dos-desejos/capitulo-10.mp3", duration: 721 },
      ],
    },
  },
  {
    slug: "entre-quatro", title: "A Troca", author: "Milo Andrade", tagline: "Dois casamentos. Quatro homens. Uma troca de parceiros. Um segredo capaz de mudar tudo.", synopsis: "Após doze anos de casamento, Marcelo e Rafael percebem que a estabilidade já não basta para manter viva a paixão. Conhecem Henrique e Lucas, um casal aberto a novas experiências, e aceitam passar um fim de semana numa casa de campo em Bonito (PE), com um pacto de troca de parceiros e regras claras. Mas o coração desconhece as regras do desejo — e quando quatro homens se entregam a um fim de semana sem freios, quem garante que na segunda-feira cada um volta para a sua vida...?",
    // Áudio aprovado por Paulo em 13/12/2026 (voz romântica 1,
    // mesmo padrão de Maré de Desejo abaixo), no bucket `audios`
    // do Supabase. Amor em Tempo de Carnaval e Colecionador de
    // Encontros, que não cabiam no espaço gratuito do Supabase,
    // ganharam áudio via Backblaze B2 (preparado em 14/12/2026).
    audio: {
      bucket: "audios",
      chapters: [
        { id: "prologo", label: "Prólogo — Doze anos", path: "entre-quatro/prologo.mp3", duration: 355 },
        { id: "capitulo-01", label: "Capítulo 1 — A rotina", path: "entre-quatro/capitulo-01.mp3", duration: 1082 },
        { id: "capitulo-02", label: "Capítulo 2 — O encontro", path: "entre-quatro/capitulo-02.mp3", duration: 1201 },
        { id: "capitulo-03", label: "Capítulo 3 — A atração", path: "entre-quatro/capitulo-03.mp3", duration: 1429 },
        { id: "capitulo-04", label: "Capítulo 4 — O pacto", path: "entre-quatro/capitulo-04.mp3", duration: 1370 },
        { id: "capitulo-05", label: "Capítulo 5 — A chegada a Bonito", path: "entre-quatro/capitulo-05.mp3", duration: 1218 },
        { id: "capitulo-06", label: "Capítulo 6 — A primeira noite", path: "entre-quatro/capitulo-06.mp3", duration: 1126 },
        { id: "capitulo-07", label: "Capítulo 7 — Além do corpo", path: "entre-quatro/capitulo-07.mp3", duration: 1261 },
        { id: "capitulo-08", label: "Capítulo 8 — O segredo", path: "entre-quatro/capitulo-08.mp3", duration: 1234 },
        { id: "capitulo-09", label: "Capítulo 9 — O ciúme", path: "entre-quatro/capitulo-09.mp3", duration: 1106 },
        { id: "capitulo-10", label: "Capítulo 10 — Até onde ir", path: "entre-quatro/capitulo-10.mp3", duration: 1064 },
      ],
    },
  },
  {
    slug: "amor-em-tempo-de-carnaval", title: "Amor em Tempo de Carnaval", author: "Luca Vasconcelos", tagline: "No carnaval, tudo é permitido. Até se apaixonar.", synopsis: "Caio, jornalista paulistano, chega ao Rio para viver o Carnaval pela primeira vez — e Enzo, dançarino baiano, veio só para a festa. Eles se encontram no meio de um bloco, se perdem na multidão, mas o destino insiste em colocá-los no mesmo caminho: na praia, na Lapa e, por fim, no alto de um carro alegórico na Sapucaí. Entre beijos e uma madrugada que muda tudo, os dois precisam decidir se um amor nascido no Carnaval sobrevive à Quarta-feira de Cinzas.",
    // Áudio via Backblaze B2 (preparado em 14/12/2026; voz
    // romântica 1, 15 arquivos, total 3h37). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O Rio em fevereiro", path: "amor-em-tempo-de-carnaval/prologo.mp3", duration: 223 },
        { id: "capitulo-01", label: "Capítulo 1 — Chegada ao Rio", path: "amor-em-tempo-de-carnaval/capitulo-01.mp3", duration: 960 },
        { id: "capitulo-02", label: "Capítulo 2 — Ficadas", path: "amor-em-tempo-de-carnaval/capitulo-02.mp3", duration: 1060 },
        { id: "capitulo-03", label: "Capítulo 3 — O reencontro", path: "amor-em-tempo-de-carnaval/capitulo-03.mp3", duration: 973 },
        { id: "capitulo-04", label: "Capítulo 4 — O convite", path: "amor-em-tempo-de-carnaval/capitulo-04.mp3", duration: 923 },
        { id: "capitulo-05", label: "Capítulo 5 — Ensaio e ciúme", path: "amor-em-tempo-de-carnaval/capitulo-05.mp3", duration: 1006 },
        { id: "capitulo-06", label: "Capítulo 5A — Antes do desfile", path: "amor-em-tempo-de-carnaval/capitulo-06.mp3", duration: 716 },
        { id: "capitulo-07", label: "Capítulo 6 — A noite do desfile", path: "amor-em-tempo-de-carnaval/capitulo-07.mp3", duration: 962 },
        { id: "capitulo-08", label: "Capítulo 7 — O desencontro", path: "amor-em-tempo-de-carnaval/capitulo-08.mp3", duration: 1067 },
        { id: "capitulo-09", label: "Capítulo 8 — A madrugada", path: "amor-em-tempo-de-carnaval/capitulo-09.mp3", duration: 1105 },
        { id: "capitulo-10", label: "Capítulo 8A — A manhã depois", path: "amor-em-tempo-de-carnaval/capitulo-10.mp3", duration: 687 },
        { id: "capitulo-11", label: "Capítulo 9 — O último dia", path: "amor-em-tempo-de-carnaval/capitulo-11.mp3", duration: 562 },
        { id: "capitulo-12", label: "Capítulo 9A — A última noite", path: "amor-em-tempo-de-carnaval/capitulo-12.mp3", duration: 1039 },
        { id: "capitulo-13", label: "Capítulo 10 — Depois do carnaval", path: "amor-em-tempo-de-carnaval/capitulo-13.mp3", duration: 386 },
        { id: "capitulo-14", label: "Capítulo 10A — O terceiro dia", path: "amor-em-tempo-de-carnaval/capitulo-14.mp3", duration: 1338 },
      ],
    },
  },
  { slug: "o-ultimo-segredo-de-nos-dois", title: "Antes que o Passado Nos Alcance", author: "Dante Ribeiro", tagline: "Alguns amores sobrevivem ao tempo. Outros precisam sobreviver à verdade.", synopsis: "Aos 42 anos, Gabriel acreditava ter aprendido a viver sozinho — até conhecer Miguel, fotógrafo de 38 anos, em Pipa. A atração vira uma relação intensa, mas Miguel parece conhecer Gabriel bem demais para um desconhecido — e cada resposta dele abre uma pergunta nova. Entre o desejo e a desconfiança, Gabriel vai ter de descobrir quem é, de verdade, o homem ao seu lado… antes que o passado os alcance?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 10 arquivos, total 3h59). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "capitulo-01", label: "Capítulo 1 — O encontro que não deveria acontecer", path: "o-ultimo-segredo-de-nos-dois/capitulo-01.mp3", duration: 989 },
        { id: "capitulo-02", label: "Capítulo 2 — A intimidade dos desconhecidos", path: "o-ultimo-segredo-de-nos-dois/capitulo-02.mp3", duration: 1123 },
        { id: "capitulo-03", label: "Capítulo 3 — Uma noite sem promessas", path: "o-ultimo-segredo-de-nos-dois/capitulo-03.mp3", duration: 1260 },
        { id: "capitulo-04", label: "Capítulo 4 — O que os olhos não escondem", path: "o-ultimo-segredo-de-nos-dois/capitulo-04.mp3", duration: 1390 },
        { id: "capitulo-05", label: "Capítulo 5 — A fotografia esquecida", path: "o-ultimo-segredo-de-nos-dois/capitulo-05.mp3", duration: 1384 },
        { id: "capitulo-06", label: "Capítulo 6 — Entre o amor e a mentira", path: "o-ultimo-segredo-de-nos-dois/capitulo-06.mp3", duration: 1578 },
        { id: "capitulo-07", label: "Capítulo 7 — As cartas que nunca chegaram", path: "o-ultimo-segredo-de-nos-dois/capitulo-07.mp3", duration: 1646 },
        { id: "capitulo-08", label: "Capítulo 8 — O preço da verdade", path: "o-ultimo-segredo-de-nos-dois/capitulo-08.mp3", duration: 1601 },
        { id: "capitulo-09", label: "Capítulo 9 — O último segredo de nós dois", path: "o-ultimo-segredo-de-nos-dois/capitulo-09.mp3", duration: 1802 },
        { id: "capitulo-10", label: "Capítulo 10 — Depois de todas as verdades", path: "o-ultimo-segredo-de-nos-dois/capitulo-10.mp3", duration: 1604 },
      ],
    },
  },
  {
    slug: "colecionador-de-encontros", title: "Colecionador de Encontros", author: "Theo Lemos", tagline: "Ele colecionava encontros. Até aprender a ficar.", synopsis: "Eduardo, 49 anos, colecionava encontros — balada, sauna, festas, viagens — mas não sabia como construir uma história de amor. Durante um ano, ele escreve um diário sobre suas experiências afetivas e sexuais. Ao revisitar cada encontro, começa a compreender suas escolhas, seus desejos e sua dificuldade de criar vínculos. Uma narrativa confessional sobre liberdade sexual, envelhecimento, prazer e autoconhecimento — e sobre aprender, enfim, a ficar.",
    // Áudio via Backblaze B2 (preparado em 14/12/2026; voz
    // romântica 1, 13 arquivos, total 2h44). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — Por que escrevo", path: "colecionador-de-encontros/prologo.mp3", duration: 247 },
        { id: "capitulo-01", label: "Capítulo 1 — A balada", path: "colecionador-de-encontros/capitulo-01.mp3", duration: 855 },
        { id: "capitulo-02", label: "Capítulo 2 — A sauna", path: "colecionador-de-encontros/capitulo-02.mp3", duration: 821 },
        { id: "capitulo-03", label: "Capítulo 3 — A festa privada", path: "colecionador-de-encontros/capitulo-03.mp3", duration: 834 },
        { id: "capitulo-04", label: "Capítulo 4 — O encontro grupal", path: "colecionador-de-encontros/capitulo-04.mp3", duration: 784 },
        { id: "capitulo-05", label: "Capítulo 5 — A viagem", path: "colecionador-de-encontros/capitulo-05.mp3", duration: 748 },
        { id: "capitulo-06", label: "Capítulo 6 — O relacionamento aberto", path: "colecionador-de-encontros/capitulo-06.mp3", duration: 806 },
        { id: "capitulo-07", label: "Capítulo 7 — O aplicativo", path: "colecionador-de-encontros/capitulo-07.mp3", duration: 821 },
        { id: "capitulo-08", label: "Capítulo 8 — O ex", path: "colecionador-de-encontros/capitulo-08.mp3", duration: 796 },
        { id: "capitulo-09", label: "Capítulo 9 — O mais jovem", path: "colecionador-de-encontros/capitulo-09.mp3", duration: 761 },
        { id: "capitulo-10", label: "Capítulo 10 — A paixão inesperada", path: "colecionador-de-encontros/capitulo-10.mp3", duration: 769 },
        { id: "capitulo-11", label: "Capítulo 11 — O vínculo", path: "colecionador-de-encontros/capitulo-11.mp3", duration: 788 },
        { id: "capitulo-12", label: "Capítulo 12 — O que aprendi", path: "colecionador-de-encontros/capitulo-12.mp3", duration: 797 },
      ],
    },
  },
  { slug: "desejo-proibido", title: "Desejo Proibido", author: "Theo Lemos", tagline: "O desejo não escolhe hora, lugar — nem estado civil.", synopsis: "Rodrigo, 38 anos, engenheiro civil casado e pai de dois filhos, tinha a vida que todos invejavam — até o novo vizinho, Thiago, 36, personal trainer, se mudar para o apartamento ao lado, num condomínio em Barreirinhas, no Maranhão. Entre treinos na academia, olhares na piscina e noites roubadas, os dois descobrem um desejo que não pede permissão. Com brigas, traição e a dor dos filhos no caminho, eles precisam decidir: viver a mentira ou lutar pelo amor que os une.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h45). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O apartamento ao lado", path: "desejo-proibido/prologo.mp3", duration: 279 },
        { id: "capitulo-01", label: "Capítulo 1 — Vizinhos", path: "desejo-proibido/capitulo-01.mp3", duration: 1024 },
        { id: "capitulo-02", label: "Capítulo 2 — A atração", path: "desejo-proibido/capitulo-02.mp3", duration: 1047 },
        { id: "capitulo-03", label: "Capítulo 3 — O primeiro beijo", path: "desejo-proibido/capitulo-03.mp3", duration: 862 },
        { id: "capitulo-04", label: "Capítulo 4 — O segredo", path: "desejo-proibido/capitulo-04.mp3", duration: 916 },
        { id: "capitulo-05", label: "Capítulo 5 — Ciúme e briga", path: "desejo-proibido/capitulo-05.mp3", duration: 1048 },
        { id: "capitulo-06", label: "Capítulo 6 — A descoberta", path: "desejo-proibido/capitulo-06.mp3", duration: 1038 },
        { id: "capitulo-07", label: "Capítulo 7 — A escolha", path: "desejo-proibido/capitulo-07.mp3", duration: 896 },
        { id: "capitulo-08", label: "Capítulo 8 — A separação", path: "desejo-proibido/capitulo-08.mp3", duration: 929 },
        { id: "capitulo-09", label: "Capítulo 9 — O recomeço", path: "desejo-proibido/capitulo-09.mp3", duration: 839 },
        { id: "capitulo-10", label: "Capítulo 10 — O amor prevalece", path: "desejo-proibido/capitulo-10.mp3", duration: 1041 },
      ],
    },
  },
  { slug: "do-odio-ao-desejo", title: "Do Ódio ao Desejo", author: "Luca Vasconcelos", tagline: "Odiava ele de dia. Desejava ele de noite.", synopsis: "De dia, eles não se suportam: trocam farpas, disputam tudo e fazem questão de deixar claro o quanto se odeiam. Mas quando a noite cai, o ódio dá lugar a um desejo impossível de esconder — e cada encontro vira uma batalha entre o orgulho e a vontade de se entregar.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h51). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O rival", path: "do-odio-ao-desejo/prologo.mp3", duration: 267 },
        { id: "capitulo-01", label: "Capítulo 1 — Rivais no escritório", path: "do-odio-ao-desejo/capitulo-01.mp3", duration: 1154 },
        { id: "capitulo-02", label: "Capítulo 2 — O aplicativo", path: "do-odio-ao-desejo/capitulo-02.mp3", duration: 1028 },
        { id: "capitulo-03", label: "Capítulo 3 — A conversa", path: "do-odio-ao-desejo/capitulo-03.mp3", duration: 1238 },
        { id: "capitulo-04", label: "Capítulo 4 — O encontro", path: "do-odio-ao-desejo/capitulo-04.mp3", duration: 899 },
        { id: "capitulo-05", label: "Capítulo 5 — A revelação", path: "do-odio-ao-desejo/capitulo-05.mp3", duration: 861 },
        { id: "capitulo-06", label: "Capítulo 6 — A sauna", path: "do-odio-ao-desejo/capitulo-06.mp3", duration: 915 },
        { id: "capitulo-07", label: "Capítulo 7 — O segredo no escritório", path: "do-odio-ao-desejo/capitulo-07.mp3", duration: 1084 },
        { id: "capitulo-08", label: "Capítulo 8 — A briga", path: "do-odio-ao-desejo/capitulo-08.mp3", duration: 879 },
        { id: "capitulo-09", label: "Capítulo 9 — A confissão", path: "do-odio-ao-desejo/capitulo-09.mp3", duration: 1055 },
        { id: "capitulo-10", label: "Capítulo 10 — Namorados", path: "do-odio-ao-desejo/capitulo-10.mp3", duration: 907 },
      ],
    },
  },
  { slug: "entre-dois-espelhos", title: "Entre Dois Espelhos", author: "Hugo Barros", exclusive: true, tagline: "Um amor que desafia todas as convenções.", synopsis: "Lucas e Leonardo Montenegro, gêmeos idênticos de 23 anos, compartilham a paixão pelo vôlei de praia, mas têm personalidades opostas. A vida deles muda quando conhecem Rafael Azevedo, empresário de 30 anos, recém-chegado a Florianópolis. Incapaz de escolher entre os dois, Rafael propõe um relacionamento consensual com cada um deles, preservando o vínculo exclusivamente fraternal entre os gêmeos.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 3h32). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O mar de Florianópolis", path: "entre-dois-espelhos/prologo.mp3", duration: 307 },
        { id: "capitulo-01", label: "Capítulo 1 — Dois espelhos", path: "entre-dois-espelhos/capitulo-01.mp3", duration: 914 },
        { id: "capitulo-02", label: "Capítulo 2 — O primeiro jogo", path: "entre-dois-espelhos/capitulo-02.mp3", duration: 938 },
        { id: "capitulo-03", label: "Capítulo 3 — O outro gêmeo", path: "entre-dois-espelhos/capitulo-03.mp3", duration: 1071 },
        { id: "capitulo-04", label: "Capítulo 4 — Ciúme", path: "entre-dois-espelhos/capitulo-04.mp3", duration: 932 },
        { id: "capitulo-05", label: "Capítulo 5 — A proposta", path: "entre-dois-espelhos/capitulo-05.mp3", duration: 1338 },
        { id: "capitulo-06", label: "Capítulo 6 — A vida a três", path: "entre-dois-espelhos/capitulo-06.mp3", duration: 978 },
        { id: "capitulo-07", label: "Capítulo 7 — Família", path: "entre-dois-espelhos/capitulo-07.mp3", duration: 942 },
        { id: "capitulo-08", label: "Capítulo 8 — Segredos do passado", path: "entre-dois-espelhos/capitulo-08.mp3", duration: 920 },
        { id: "capitulo-09", label: "Capítulo 9 — O torneio", path: "entre-dois-espelhos/capitulo-09.mp3", duration: 1005 },
        { id: "capitulo-10", label: "Capítulo 10 — A crise", path: "entre-dois-espelhos/capitulo-10.mp3", duration: 1344 },
        { id: "capitulo-11", label: "Capítulo 11 — A escolha", path: "entre-dois-espelhos/capitulo-11.mp3", duration: 1205 },
        { id: "capitulo-12", label: "Capítulo 12 — Entre dois espelhos", path: "entre-dois-espelhos/capitulo-12.mp3", duration: 880 },
      ],
    },
  },
  { slug: "entre-o-vento-e-o-mar", title: "Entre o Vento e o Mar", author: "Dante Ribeiro", tagline: "O vento traz. O mar leva.", synopsis: "Ethan, engenheiro americano de 38 anos, chega a Touros para trabalhar no parque eólico — e conhece Davi, dono de um bar na praia. Entre o vento das turbinas e o mar, os dois vivem um amor intenso e carnal — mas o prazo acaba, Ethan tem que voltar para os Estados Unidos, e lá uma surpresa o espera.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h39). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O vento de Touros", path: "entre-o-vento-e-o-mar/prologo.mp3", duration: 419 },
        { id: "capitulo-01", label: "Capítulo 1 — A chegada", path: "entre-o-vento-e-o-mar/capitulo-01.mp3", duration: 1005 },
        { id: "capitulo-02", label: "Capítulo 2 — O engenheiro e o nativo", path: "entre-o-vento-e-o-mar/capitulo-02.mp3", duration: 987 },
        { id: "capitulo-03", label: "Capítulo 3 — O primeiro beijo", path: "entre-o-vento-e-o-mar/capitulo-03.mp3", duration: 991 },
        { id: "capitulo-04", label: "Capítulo 4 — A primeira noite", path: "entre-o-vento-e-o-mar/capitulo-04.mp3", duration: 1007 },
        { id: "capitulo-05", label: "Capítulo 5 — O desejo cresce", path: "entre-o-vento-e-o-mar/capitulo-05.mp3", duration: 970 },
        { id: "capitulo-06", label: "Capítulo 6 — A festa", path: "entre-o-vento-e-o-mar/capitulo-06.mp3", duration: 991 },
        { id: "capitulo-07", label: "Capítulo 7 — O amor", path: "entre-o-vento-e-o-mar/capitulo-07.mp3", duration: 967 },
        { id: "capitulo-08", label: "Capítulo 8 — A despedida", path: "entre-o-vento-e-o-mar/capitulo-08.mp3", duration: 906 },
        { id: "capitulo-09", label: "Capítulo 9 — A surpresa", path: "entre-o-vento-e-o-mar/capitulo-09.mp3", duration: 918 },
        { id: "epilogo", label: "Epílogo — O vento que ficou", path: "entre-o-vento-e-o-mar/epilogo.mp3", duration: 428 },
      ],
    },
  },
  {
    slug: "mare-de-desejo", title: "Maré de Desejo", author: "Luca Vasconcelos", tagline: "A maré trouxe o que faltava.", synopsis: "Depois de doze anos de casamento, Zech, de São Paulo, e Chalina chegam a São Miguel do Gostoso para umas férias que deveriam salvar a rotina — e Zech conhece Antônio, o Boto, pescador e instrutor de kitesurf. O que começa como uma aula de kitesurf vira um desejo que Zech passou a vida inteira sem admitir.",
    // Primeiro livro com áudio (aprovado por Paulo em 13/12/2026).
    // Para dar áudio a outro livro, basta acrescentar um objeto `audio`
    // igual a este na entrada dele do CATALOG (e subir os MP3s no
    // armazenamento privado — bucket `audios` do Supabase ou Backblaze
    // B2, indicado em `bucket` —, no caminho <slug>/<arquivo>.mp3,
    // liberando o slug+capítulos na Edge Function open-audio).
    // `duration` é em segundos, só para exibição antes de o áudio
    // carregar; `path` é o caminho dentro do armazenamento (referência
    // — quem monta a signed URL é o servidor, a partir de slug+chapter).
    audio: {
      bucket: "audios",
      chapters: [
        { id: "prologo", label: "Prólogo — A maré", path: "mare-de-desejo/prologo.mp3", duration: 399 },
        { id: "capitulo-01", label: "Capítulo 1 — A chegada", path: "mare-de-desejo/capitulo-01.mp3", duration: 993 },
        { id: "capitulo-02", label: "Capítulo 2 — O nativo", path: "mare-de-desejo/capitulo-02.mp3", duration: 1048 },
        { id: "capitulo-03", label: "Capítulo 3 — A maré sobe", path: "mare-de-desejo/capitulo-03.mp3", duration: 1027 },
        { id: "capitulo-04", label: "Capítulo 4 — O primeiro beijo", path: "mare-de-desejo/capitulo-04.mp3", duration: 1004 },
        { id: "capitulo-05", label: "Capítulo 5 — O caso secreto", path: "mare-de-desejo/capitulo-05.mp3", duration: 979 },
        { id: "capitulo-06", label: "Capítulo 6 — Ela percebe", path: "mare-de-desejo/capitulo-06.mp3", duration: 1009 },
        { id: "capitulo-07", label: "Capítulo 7 — O passado do Boto", path: "mare-de-desejo/capitulo-07.mp3", duration: 924 },
        { id: "capitulo-08", label: "Capítulo 8 — A confissão", path: "mare-de-desejo/capitulo-08.mp3", duration: 1007 },
        { id: "capitulo-09", label: "Capítulo 9 — A partida", path: "mare-de-desejo/capitulo-09.mp3", duration: 1050 },
        { id: "capitulo-10", label: "Capítulo 10 — Vida nova", path: "mare-de-desejo/capitulo-10.mp3", duration: 1026 },
      ],
    },
  },
  { slug: "naufragos-do-destino", title: "Náufragos do Destino", author: "Dante Ribeiro", tagline: "Quando o mundo desaparece, o amor se torna a única esperança.", synopsis: "O iate afunda no meio do oceano, e Gabriel e Rafael acordam sozinhos numa ilha deserta, sem sinal, sem resgate e sem ninguém além um do outro. Entre a luta para sobreviver e as noites sob as estrelas, o medo dá lugar a um desejo que nenhum dos dois consegue mais esconder — e a ilha vira o único mundo onde esse amor pode existir.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 2h56). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A viagem", path: "naufragos-do-destino/prologo.mp3", duration: 425 },
        { id: "capitulo-01", label: "Capítulo 1 — O iate", path: "naufragos-do-destino/capitulo-01.mp3", duration: 775 },
        { id: "capitulo-02", label: "Capítulo 2 — O encontro", path: "naufragos-do-destino/capitulo-02.mp3", duration: 1186 },
        { id: "capitulo-03", label: "Capítulo 3 — A tempestade", path: "naufragos-do-destino/capitulo-03.mp3", duration: 806 },
        { id: "capitulo-04", label: "Capítulo 4 — A ilha", path: "naufragos-do-destino/capitulo-04.mp3", duration: 802 },
        { id: "capitulo-05", label: "Capítulo 5 — Sobreviver", path: "naufragos-do-destino/capitulo-05.mp3", duration: 892 },
        { id: "capitulo-06", label: "Capítulo 6 — As noites", path: "naufragos-do-destino/capitulo-06.mp3", duration: 1059 },
        { id: "capitulo-07", label: "Capítulo 7 — A primeira noite", path: "naufragos-do-destino/capitulo-07.mp3", duration: 1040 },
        { id: "capitulo-08", label: "Capítulo 8 — Os segredos da ilha", path: "naufragos-do-destino/capitulo-08.mp3", duration: 1077 },
        { id: "capitulo-09", label: "Capítulo 9 — Não estamos sozinhos", path: "naufragos-do-destino/capitulo-09.mp3", duration: 1129 },
        { id: "capitulo-10", label: "Capítulo 10 — O resgate", path: "naufragos-do-destino/capitulo-10.mp3", duration: 836 },
        { id: "epilogo", label: "Epílogo — O retorno", path: "naufragos-do-destino/epilogo.mp3", duration: 581 },
      ],
    },
  },
  { slug: "nosso-segredo", title: "Nosso Segredo", author: "Milo Andrade", tagline: "Três homens. Um amor escondido. Uma verdade impossível de silenciar.", synopsis: "Victor, 38, empresário influente, e Daniel, 34, advogado bem-sucedido, estão juntos há quatro anos — até conhecerem Nicolas, 28, modelo fotográfico determinado a viver sem esconder os sentimentos, e a atração virar uma conexão intensa entre os três. Longe dos olhares da sociedade, constroem um universo particular onde podem amar livremente. Mas um amor vivido às escondidas pode continuar escondido para sempre…?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 2h27). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — Quatro anos", path: "nosso-segredo/prologo.mp3", duration: 504 },
        { id: "capitulo-01", label: "Capítulo 1 — O casal", path: "nosso-segredo/capitulo-01.mp3", duration: 916 },
        { id: "capitulo-02", label: "Capítulo 2 — O modelo", path: "nosso-segredo/capitulo-02.mp3", duration: 897 },
        { id: "capitulo-03", label: "Capítulo 3 — A atração", path: "nosso-segredo/capitulo-03.mp3", duration: 914 },
        { id: "capitulo-04", label: "Capítulo 4 — O primeiro encontro", path: "nosso-segredo/capitulo-04.mp3", duration: 800 },
        { id: "capitulo-05", label: "Capítulo 5 — A primeira noite a três", path: "nosso-segredo/capitulo-05.mp3", duration: 778 },
        { id: "capitulo-06", label: "Capítulo 6 — Viagens secretas", path: "nosso-segredo/capitulo-06.mp3", duration: 653 },
        { id: "capitulo-07", label: "Capítulo 7 — A vida dupla", path: "nosso-segredo/capitulo-07.mp3", duration: 687 },
        { id: "capitulo-08", label: "Capítulo 8 — A fotografia", path: "nosso-segredo/capitulo-08.mp3", duration: 785 },
        { id: "capitulo-09", label: "Capítulo 9 — A exposição", path: "nosso-segredo/capitulo-09.mp3", duration: 699 },
        { id: "capitulo-10", label: "Capítulo 10 — A decisão", path: "nosso-segredo/capitulo-10.mp3", duration: 703 },
        { id: "epilogo", label: "Epílogo — Nosso segredo", path: "nosso-segredo/epilogo.mp3", duration: 515 },
      ],
    },
  },
  { slug: "o-amor-que-eu-escondia", title: "O Amor que Eu Escondia", author: "Luca Vasconcelos", tagline: "O primeiro amor não se escolhe. Ele chega — e muda tudo.", synopsis: "Matheus, 19 anos, nunca namorou e nunca entendeu o que sentia — até perceber que o que sente pelo melhor amigo, Pedro, não é só amizade. Entre a descoberta da própria sexualidade, o medo da família evangélica e a primeira balada, os dois precisam decidir se o amor que escondiam pode, enfim, viver às claras.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 2h43). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O menino da janela", path: "o-amor-que-eu-escondia/prologo.mp3", duration: 274 },
        { id: "capitulo-01", label: "Capítulo 1 — Amigos desde sempre", path: "o-amor-que-eu-escondia/capitulo-01.mp3", duration: 867 },
        { id: "capitulo-02", label: "Capítulo 2 — O que eu sinto", path: "o-amor-que-eu-escondia/capitulo-02.mp3", duration: 875 },
        { id: "capitulo-03", label: "Capítulo 3 — Conflito em casa", path: "o-amor-que-eu-escondia/capitulo-03.mp3", duration: 811 },
        { id: "capitulo-04", label: "Capítulo 4 — A balada", path: "o-amor-que-eu-escondia/capitulo-04.mp3", duration: 1027 },
        { id: "capitulo-05", label: "Capítulo 5 — O primeiro beijo", path: "o-amor-que-eu-escondia/capitulo-05.mp3", duration: 936 },
        { id: "capitulo-06", label: "Capítulo 6 — O segredo", path: "o-amor-que-eu-escondia/capitulo-06.mp3", duration: 1001 },
        { id: "capitulo-07", label: "Capítulo 7 — A revelação", path: "o-amor-que-eu-escondia/capitulo-07.mp3", duration: 1008 },
        { id: "capitulo-08", label: "Capítulo 8 — Acolhimento", path: "o-amor-que-eu-escondia/capitulo-08.mp3", duration: 1069 },
        { id: "capitulo-09", label: "Capítulo 9 — A reconciliação", path: "o-amor-que-eu-escondia/capitulo-09.mp3", duration: 964 },
        { id: "capitulo-10", label: "Capítulo 10 — Namorados", path: "o-amor-que-eu-escondia/capitulo-10.mp3", duration: 439 },
        { id: "epilogo", label: "Epílogo — Um ano depois", path: "o-amor-que-eu-escondia/epilogo.mp3", duration: 539 },
      ],
    },
  },
  { slug: "o-amor-que-nao-podemos-viver", title: "O Amor que Não Podemos Viver", author: "Milo Andrade", exclusive: true, tagline: "O desejo não conhece fronteiras — nem as do sangue.", synopsis: "Gabriel e Rafael vivem uma ligação que nenhum dos dois consegue explicar — e da qual nenhum dos dois consegue fugir. Tentam seguir suas vidas, envolvem-se com outros homens, vivem novas paixões — mas o que sentem um pelo outro não desaparece, e cada tentativa de seguir em frente só aproxima o momento em que terão de encarar a verdade. Até onde um desejo pode ir quando não conhece fronteiras?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 2h33). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "capitulo-01", label: "Capítulo 1 — O que não se diz", path: "o-amor-que-nao-podemos-viver/capitulo-01.mp3", duration: 712 },
        { id: "capitulo-02", label: "Capítulo 2 — O retrato proibido", path: "o-amor-que-nao-podemos-viver/capitulo-02.mp3", duration: 724 },
        { id: "capitulo-03", label: "Capítulo 3 — Ciúme", path: "o-amor-que-nao-podemos-viver/capitulo-03.mp3", duration: 688 },
        { id: "capitulo-04", label: "Capítulo 4 — Um português em Brasília", path: "o-amor-que-nao-podemos-viver/capitulo-04.mp3", duration: 858 },
        { id: "capitulo-05", label: "Capítulo 5 — Dois mundos", path: "o-amor-que-nao-podemos-viver/capitulo-05.mp3", duration: 697 },
        { id: "capitulo-06", label: "Capítulo 6 — A noite do Thiago", path: "o-amor-que-nao-podemos-viver/capitulo-06.mp3", duration: 757 },
        { id: "capitulo-07", label: "Capítulo 7 — A confissão", path: "o-amor-que-nao-podemos-viver/capitulo-07.mp3", duration: 737 },
        { id: "capitulo-08", label: "Capítulo 8 — A casa dos pais", path: "o-amor-que-nao-podemos-viver/capitulo-08.mp3", duration: 686 },
        { id: "capitulo-09", label: "Capítulo 9 — O preço da verdade", path: "o-amor-que-nao-podemos-viver/capitulo-09.mp3", duration: 715 },
        { id: "capitulo-10", label: "Capítulo 10 — A decisão de partir", path: "o-amor-que-nao-podemos-viver/capitulo-10.mp3", duration: 700 },
        { id: "capitulo-11", label: "Capítulo 11 — Do outro lado do oceano", path: "o-amor-que-nao-podemos-viver/capitulo-11.mp3", duration: 702 },
        { id: "capitulo-12", label: "Capítulo 12 — Uma nova vida", path: "o-amor-que-nao-podemos-viver/capitulo-12.mp3", duration: 678 },
        { id: "epilogo", label: "Epílogo — Cinco anos depois", path: "o-amor-que-nao-podemos-viver/epilogo.mp3", duration: 583 },
      ],
    },
  },
  { slug: "o-jogo-da-pegacao", title: "O Jogo da Pegação", author: "Theo Lemos", tagline: "Quem pega por esporte, um dia é pego.", synopsis: "Diego, DJ e promotor de festas no Rio Vermelho, tem um jogo: pegar homens por esporte, marcar ponto num placar no bar do melhor amigo e nunca, nunca se apegar. Salvador é o tabuleiro dele — as boates, o dark room, a praia do Porto da Barra de madrugada. Mas aí aparece André, um arquiteto de São Paulo que não cai no jogo, e um rival disposto a tomar o trono dele. Entre uma suruba e uma aposta final, num jogo em que ninguém se apega, o que acontece quando alguém se recusa a ser só mais um ponto...?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 2h28). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O jogo", path: "o-jogo-da-pegacao/prologo.mp3", duration: 521 },
        { id: "capitulo-01", label: "Capítulo 1 — O DJ do Rio Vermelho", path: "o-jogo-da-pegacao/capitulo-01.mp3", duration: 732 },
        { id: "capitulo-02", label: "Capítulo 2 — O placar", path: "o-jogo-da-pegacao/capitulo-02.mp3", duration: 917 },
        { id: "capitulo-03", label: "Capítulo 3 — O paulista", path: "o-jogo-da-pegacao/capitulo-03.mp3", duration: 942 },
        { id: "capitulo-04", label: "Capítulo 4 — A primeira noite", path: "o-jogo-da-pegacao/capitulo-04.mp3", duration: 896 },
        { id: "capitulo-05", label: "Capítulo 5 — O rival", path: "o-jogo-da-pegacao/capitulo-05.mp3", duration: 836 },
        { id: "capitulo-06", label: "Capítulo 6 — A boate e o dark room", path: "o-jogo-da-pegacao/capitulo-06.mp3", duration: 824 },
        { id: "capitulo-07", label: "Capítulo 7 — A suruba", path: "o-jogo-da-pegacao/capitulo-07.mp3", duration: 746 },
        { id: "capitulo-08", label: "Capítulo 8 — O jogo vira", path: "o-jogo-da-pegacao/capitulo-08.mp3", duration: 866 },
        { id: "capitulo-09", label: "Capítulo 9 — A aposta final", path: "o-jogo-da-pegacao/capitulo-09.mp3", duration: 664 },
        { id: "capitulo-10", label: "Capítulo 10 — Quem pega por esporte, um dia é pego", path: "o-jogo-da-pegacao/capitulo-10.mp3", duration: 535 },
        { id: "epilogo", label: "Epílogo — Fora do jogo", path: "o-jogo-da-pegacao/epilogo.mp3", duration: 427 },
      ],
    },
  },
  { slug: "o-namorado-do-meu-irmao", title: "O Namorado do Meu Irmão", author: "Milo Andrade", tagline: "Ele voltou para o Natal. O passado já estava sentado à mesa.", synopsis: "Leonardo, 34 anos, arquiteto, volta de São Paulo para a casa dos pais, em Natal, para passar o Natal e o Ano-Novo com a família. Seu irmão mais novo, André, 30, publicitário, apresenta à família o namorado que escondeu por meses: Marcelo, 39, professor universitário, simpático, atraente e sedutor. Para surpresa de Leonardo, Marcelo é o homem com quem ele viveu uma intensa paixão seis anos antes — uma história de quatro meses que terminou com uma fuga, sem explicações, e que a família nunca soube que existiu. A convivência nas festas reacende antigas emoções, e André começa a perceber que existe algo entre o namorado e o irmão. Até a noite em que André, sem ser visto, descobre o que acontece entre os dois — e percebe que o que sente não é só raiva.",
    // Áudio via Backblaze B2 (versão corrigida 20/12/2026; voz
    // romântica 1, 13 arquivos, total 2h34). Mesmo contrato
    // open-audio (slug+chapter) dos demais.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A volta", path: "o-namorado-do-meu-irmao/prologo.mp3", duration: 262 },
        { id: "capitulo-01", label: "Capítulo 1 — A ceia", path: "o-namorado-do-meu-irmao/capitulo-01.mp3", duration: 920 },
        { id: "capitulo-02", label: "Capítulo 2 — O passado", path: "o-namorado-do-meu-irmao/capitulo-02.mp3", duration: 699 },
        { id: "capitulo-03", label: "Capítulo 3 — Olhares", path: "o-namorado-do-meu-irmao/capitulo-03.mp3", duration: 702 },
        { id: "capitulo-04", label: "Capítulo 4 — A conversa", path: "o-namorado-do-meu-irmao/capitulo-04.mp3", duration: 831 },
        { id: "capitulo-05", label: "Capítulo 5 — O segredo", path: "o-namorado-do-meu-irmao/capitulo-05.mp3", duration: 662 },
        { id: "capitulo-06", label: "Capítulo 6 — A descoberta", path: "o-namorado-do-meu-irmao/capitulo-06.mp3", duration: 785 },
        { id: "capitulo-07", label: "Capítulo 7 — A escolha de André", path: "o-namorado-do-meu-irmao/capitulo-07.mp3", duration: 723 },
        { id: "capitulo-08", label: "Capítulo 8 — Os irmãos", path: "o-namorado-do-meu-irmao/capitulo-08.mp3", duration: 750 },
        { id: "capitulo-09", label: "Capítulo 9 — Os três", path: "o-namorado-do-meu-irmao/capitulo-09.mp3", duration: 991 },
        { id: "capitulo-10", label: "Capítulo 10 — A família", path: "o-namorado-do-meu-irmao/capitulo-10.mp3", duration: 717 },
        { id: "capitulo-11", label: "Capítulo 11 — O ano novo", path: "o-namorado-do-meu-irmao/capitulo-11.mp3", duration: 718 },
        { id: "epilogo", label: "Epílogo — Um ano depois", path: "o-namorado-do-meu-irmao/epilogo.mp3", duration: 489 },
      ],
    },
  },
  { slug: "o-preco-da-lealdade", title: "O Preço da Lealdade", author: "Dante Ribeiro", tagline: "A lealdade tem um preço. O amor não tem.", synopsis: "Brasil, 1867, em plena Guerra do Paraguai. Leonardo Vasconcelos, 34 anos, capitão disciplinado e respeitado, recebe a missão de capturar Rafael, 26 anos, desertor acusado de traição. Durante uma travessia por território hostil, os dois ficam isolados de suas tropas e precisam cooperar para sobreviver. A hostilidade inicial transforma-se em cumplicidade, atração e paixão. Mas Rafael guarda um segredo que pode mudar tudo — e, ao descobri-lo, Leonardo percebe que o homem que deveria prender pode ser o único em quem realmente pode confiar.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 2h13). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O rio que separa", path: "o-preco-da-lealdade/prologo.mp3", duration: 160 },
        { id: "capitulo-01", label: "Capítulo 1 — A missão", path: "o-preco-da-lealdade/capitulo-01.mp3", duration: 781 },
        { id: "capitulo-02", label: "Capítulo 2 — O rastro", path: "o-preco-da-lealdade/capitulo-02.mp3", duration: 683 },
        { id: "capitulo-03", label: "Capítulo 3 — A emboscada", path: "o-preco-da-lealdade/capitulo-03.mp3", duration: 720 },
        { id: "capitulo-04", label: "Capítulo 4 — A travessia", path: "o-preco-da-lealdade/capitulo-04.mp3", duration: 628 },
        { id: "capitulo-05", label: "Capítulo 5 — O acampamento", path: "o-preco-da-lealdade/capitulo-05.mp3", duration: 634 },
        { id: "capitulo-06", label: "Capítulo 6 — O ferimento", path: "o-preco-da-lealdade/capitulo-06.mp3", duration: 772 },
        { id: "capitulo-07", label: "Capítulo 7 — Os documentos", path: "o-preco-da-lealdade/capitulo-07.mp3", duration: 659 },
        { id: "capitulo-08", label: "Capítulo 8 — A verdade", path: "o-preco-da-lealdade/capitulo-08.mp3", duration: 573 },
        { id: "capitulo-09", label: "Capítulo 9 — A decisão", path: "o-preco-da-lealdade/capitulo-09.mp3", duration: 661 },
        { id: "capitulo-10", label: "Capítulo 10 — A fuga", path: "o-preco-da-lealdade/capitulo-10.mp3", duration: 609 },
        { id: "capitulo-11", label: "Capítulo 11 — O confronto", path: "o-preco-da-lealdade/capitulo-11.mp3", duration: 568 },
        { id: "capitulo-12", label: "Capítulo 12 — O preço da lealdade", path: "o-preco-da-lealdade/capitulo-12.mp3", duration: 585 },
      ],
    },
  },
  { slug: "o-reino-dos-tres-reis", title: "O Reino dos Três Reis", author: "Hugo Barros", tagline: "Três coroas. Três corações. Um amor capaz de destruir ou salvar o mundo.", synopsis: "Durante séculos, o continente de Eldrath permaneceu dividido entre três reinos rivais, separados por guerras, rivalidades e traições antigas. Quando uma força ancestral desperta e uma profecia esquecida vem à tona, os três reis — Erik, Magnus e Lorian — são obrigados a viver sob o mesmo teto de uma fortaleza encantada. Entre ciúmes, disputas de poder e desejos que nenhum deles esperava, nasce entre os três um amor que nenhum acordo político poderia prever. Mas enquanto a paixão cresce, assassinatos misteriosos, criaturas sobrenaturais e conspirações ameaçam destruir a aliança — e o maior perigo pode estar entre eles.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 3h24). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A profecia", path: "o-reino-dos-tres-reis/prologo.mp3", duration: 748 },
        { id: "capitulo-01", label: "Capítulo 1 — Três coroas", path: "o-reino-dos-tres-reis/capitulo-01.mp3", duration: 1003 },
        { id: "capitulo-02", label: "Capítulo 2 — A fortaleza", path: "o-reino-dos-tres-reis/capitulo-02.mp3", duration: 1014 },
        { id: "capitulo-03", label: "Capítulo 3 — O primeiro beijo", path: "o-reino-dos-tres-reis/capitulo-03.mp3", duration: 1091 },
        { id: "capitulo-04", label: "Capítulo 4 — Ciúme e poder", path: "o-reino-dos-tres-reis/capitulo-04.mp3", duration: 958 },
        { id: "capitulo-05", label: "Capítulo 5 — A primeira noite", path: "o-reino-dos-tres-reis/capitulo-05.mp3", duration: 1027 },
        { id: "capitulo-06", label: "Capítulo 6 — O assassino", path: "o-reino-dos-tres-reis/capitulo-06.mp3", duration: 917 },
        { id: "capitulo-07", label: "Capítulo 7 — Sonhos e memórias", path: "o-reino-dos-tres-reis/capitulo-07.mp3", duration: 824 },
        { id: "capitulo-08", label: "Capítulo 8 — A traição", path: "o-reino-dos-tres-reis/capitulo-08.mp3", duration: 991 },
        { id: "capitulo-09", label: "Capítulo 9 — O sacrifício de Magnus", path: "o-reino-dos-tres-reis/capitulo-09.mp3", duration: 1035 },
        { id: "capitulo-10", label: "Capítulo 10 — A verdadeira profecia", path: "o-reino-dos-tres-reis/capitulo-10.mp3", duration: 919 },
        { id: "capitulo-11", label: "Capítulo 11 — A última batalha", path: "o-reino-dos-tres-reis/capitulo-11.mp3", duration: 886 },
        { id: "capitulo-12", label: "Capítulo 12 — Três reis, um coração", path: "o-reino-dos-tres-reis/capitulo-12.mp3", duration: 842 },
      ],
    },
  },
  { slug: "o-terceiro-de-nos-dois", title: "O Terceiro de Nós Dois", author: "Hugo Barros", tagline: "O amor não segue regras. Ele cria as próprias.", synopsis: "Maurício e Renato estão juntos há quinze anos e vivem um casamento aberto. Durante uma viagem ao Rio, conhecem Bruno, um arquiteto de 35 anos — e o que parecia uma experiência passageira vira a possibilidade de um relacionamento a três, enfrentando o julgamento familiar, os ciúmes e os desafios de construir uma relação fora dos padrões.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h36). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — Quinze anos", path: "o-terceiro-de-nos-dois/prologo.mp3", duration: 257 },
        { id: "capitulo-01", label: "Capítulo 1 — O casamento aberto", path: "o-terceiro-de-nos-dois/capitulo-01.mp3", duration: 882 },
        { id: "capitulo-02", label: "Capítulo 2 — A viagem", path: "o-terceiro-de-nos-dois/capitulo-02.mp3", duration: 842 },
        { id: "capitulo-03", label: "Capítulo 3 — O arquiteto", path: "o-terceiro-de-nos-dois/capitulo-03.mp3", duration: 919 },
        { id: "capitulo-04", label: "Capítulo 4 — A primeira noite a três", path: "o-terceiro-de-nos-dois/capitulo-04.mp3", duration: 920 },
        { id: "capitulo-05", label: "Capítulo 5 — A volta para casa", path: "o-terceiro-de-nos-dois/capitulo-05.mp3", duration: 989 },
        { id: "capitulo-06", label: "Capítulo 6 — O ciúme", path: "o-terceiro-de-nos-dois/capitulo-06.mp3", duration: 1079 },
        { id: "capitulo-07", label: "Capítulo 7 — A família", path: "o-terceiro-de-nos-dois/capitulo-07.mp3", duration: 982 },
        { id: "capitulo-08", label: "Capítulo 8 — A rotina a três", path: "o-terceiro-de-nos-dois/capitulo-08.mp3", duration: 835 },
        { id: "capitulo-09", label: "Capítulo 9 — A crise", path: "o-terceiro-de-nos-dois/capitulo-09.mp3", duration: 905 },
        { id: "capitulo-10", label: "Capítulo 10 — O nosso jeito de amar", path: "o-terceiro-de-nos-dois/capitulo-10.mp3", duration: 785 },
      ],
    },
  },
  { slug: "entre-tres-desejos", title: "O Triângulo", author: "Milo Andrade", tagline: "Quando amar dois homens deixa de ser uma escolha.", synopsis: "Lucas Montenegro, 23, estudante de Arquitetura, Gabriel Azevedo, 24, de Psicologia, e Rafael Vasconcelos, 25, de Direito, passam a dividir um apartamento perto do campus, em Porto Alegre. O que devia ser só convivência estudantil vira uma relação intensa de atração, intimidade e paixão: Lucas deseja Gabriel, Gabriel se sente atraído por Rafael, e Rafael quer os dois. Entre festas universitárias, encontros secretos, noites de intimidade e crises de ciúmes, os três estabelecem uma relação que desafia as convenções — e descobrem que compartilhar o desejo pode ser muito mais do que prazer.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 14 arquivos, total 2h21). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O apartamento", path: "entre-tres-desejos/prologo.mp3", duration: 259 },
        { id: "capitulo-01", label: "Capítulo 1 — A mudança", path: "entre-tres-desejos/capitulo-01.mp3", duration: 740 },
        { id: "capitulo-02", label: "Capítulo 2 — Olhares na cozinha", path: "entre-tres-desejos/capitulo-02.mp3", duration: 688 },
        { id: "capitulo-03", label: "Capítulo 3 — A festa na Cidade Baixa", path: "entre-tres-desejos/capitulo-03.mp3", duration: 796 },
        { id: "capitulo-04", label: "Capítulo 4 — A primeira noite", path: "entre-tres-desejos/capitulo-04.mp3", duration: 649 },
        { id: "capitulo-05", label: "Capítulo 5 — O jogo de Rafael", path: "entre-tres-desejos/capitulo-05.mp3", duration: 583 },
        { id: "capitulo-06", label: "Capítulo 6 — A primeira vez a três", path: "entre-tres-desejos/capitulo-06.mp3", duration: 667 },
        { id: "capitulo-07", label: "Capítulo 7 — Ciúmes", path: "entre-tres-desejos/capitulo-07.mp3", duration: 641 },
        { id: "capitulo-08", label: "Capítulo 8 — Noites de outros", path: "entre-tres-desejos/capitulo-08.mp3", duration: 599 },
        { id: "capitulo-09", label: "Capítulo 9 — A confissão", path: "entre-tres-desejos/capitulo-09.mp3", duration: 572 },
        { id: "capitulo-10", label: "Capítulo 10 — A decisão", path: "entre-tres-desejos/capitulo-10.mp3", duration: 746 },
        { id: "capitulo-11", label: "Capítulo 11 — A vida de três", path: "entre-tres-desejos/capitulo-11.mp3", duration: 534 },
        { id: "capitulo-12", label: "Capítulo 12 — O futuro", path: "entre-tres-desejos/capitulo-12.mp3", duration: 772 },
        { id: "epilogo", label: "Epílogo — O pôr do sol", path: "entre-tres-desejos/epilogo.mp3", duration: 258 },
      ],
    },
  },
  { slug: "o-verao-de-nos-tres", title: "O Verão que Nos Uniu", author: "Hugo Barros", tagline: "Alguns amores duram um verão — e ficam para sempre.", synopsis: "Bruno, 30 anos, chegou a Pipa para esquecer um término — e encontrou Gustavo, dono de uma pousada, e Felipe, instrutor de surfe. Entre festas, beijos ardentes e noites de verão, os três vivem um trisal intenso — mas as férias têm prazo, o ciúme chega, e o que parecia só verão começa a pedir mais do que três corações sabem dar… Será que um amor nascido numa estação sobrevive quando ela acaba?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h32). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — Pipa em janeiro", path: "o-verao-de-nos-tres/prologo.mp3", duration: 237 },
        { id: "capitulo-01", label: "Capítulo 1 — Chegada a Pipa", path: "o-verao-de-nos-tres/capitulo-01.mp3", duration: 891 },
        { id: "capitulo-02", label: "Capítulo 2 — A festa", path: "o-verao-de-nos-tres/capitulo-02.mp3", duration: 877 },
        { id: "capitulo-03", label: "Capítulo 3 — O beijo ardente", path: "o-verao-de-nos-tres/capitulo-03.mp3", duration: 964 },
        { id: "capitulo-04", label: "Capítulo 4 — O trisal", path: "o-verao-de-nos-tres/capitulo-04.mp3", duration: 870 },
        { id: "capitulo-05", label: "Capítulo 5 — A vida a três", path: "o-verao-de-nos-tres/capitulo-05.mp3", duration: 901 },
        { id: "capitulo-06", label: "Capítulo 6 — A festa maior", path: "o-verao-de-nos-tres/capitulo-06.mp3", duration: 834 },
        { id: "capitulo-07", label: "Capítulo 7 — A rachadura", path: "o-verao-de-nos-tres/capitulo-07.mp3", duration: 871 },
        { id: "capitulo-08", label: "Capítulo 8 — A briga", path: "o-verao-de-nos-tres/capitulo-08.mp3", duration: 941 },
        { id: "capitulo-09", label: "Capítulo 9 — A despedida", path: "o-verao-de-nos-tres/capitulo-09.mp3", duration: 921 },
        { id: "capitulo-10", label: "Capítulo 10 — O casal que ficou", path: "o-verao-de-nos-tres/capitulo-10.mp3", duration: 869 },
      ],
    },
  },
  { slug: "onde-o-amor-cabe-em-tres", title: "Onde o Amor Cabe em Três", author: "Hugo Barros", tagline: "O amor não se divide. Ele se multiplica.", synopsis: "Davi e Luan vivem um amor de cinco anos em Boa Viagem, no Recife — até Théo voltar à cidade e entrar na vida dos dois. Entre beijos, noites a três e verdades difíceis, o que parecia um amor de dois começa a não caber mais em dois corações… e nenhum dos três sabe até onde isso pode chegar.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 2h36). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O mar de Boa Viagem", path: "onde-o-amor-cabe-em-tres/prologo.mp3", duration: 436 },
        { id: "capitulo-01", label: "Capítulo 1 — A rotina de dois", path: "onde-o-amor-cabe-em-tres/capitulo-01.mp3", duration: 895 },
        { id: "capitulo-02", label: "Capítulo 2 — O médico da emergência", path: "onde-o-amor-cabe-em-tres/capitulo-02.mp3", duration: 915 },
        { id: "capitulo-03", label: "Capítulo 3 — A conversa que ninguém queria ter", path: "onde-o-amor-cabe-em-tres/capitulo-03.mp3", duration: 881 },
        { id: "capitulo-04", label: "Capítulo 4 — A vida a três", path: "onde-o-amor-cabe-em-tres/capitulo-04.mp3", duration: 894 },
        { id: "capitulo-05", label: "Capítulo 5 — A verdade do Théo", path: "onde-o-amor-cabe-em-tres/capitulo-05.mp3", duration: 887 },
        { id: "capitulo-06", label: "Capítulo 6 — O silêncio do Luan", path: "onde-o-amor-cabe-em-tres/capitulo-06.mp3", duration: 893 },
        { id: "capitulo-07", label: "Capítulo 7 — A noite do hospital", path: "onde-o-amor-cabe-em-tres/capitulo-07.mp3", duration: 885 },
        { id: "capitulo-08", label: "Capítulo 8 — O pedido", path: "onde-o-amor-cabe-em-tres/capitulo-08.mp3", duration: 933 },
        { id: "capitulo-09", label: "Capítulo 9 — As famílias", path: "onde-o-amor-cabe-em-tres/capitulo-09.mp3", duration: 895 },
        { id: "capitulo-10", label: "Capítulo 10 — Onde o amor cabe em três", path: "onde-o-amor-cabe-em-tres/capitulo-10.mp3", duration: 887 },
      ],
    },
  },
  { slug: "pecado-e-redencao", title: "Pecado e Redenção", author: "Luca Vasconcelos", exclusive: true, tagline: "Entre a fé que os ensinou a renunciar e o amor que os ensinou a viver.", synopsis: "Gabriel Montenegro, 32 anos, é padre numa pequena cidade histórica de Minas Gerais. Rafael Vasconcelos, 35, arquiteto contratado para restaurar a igreja matriz, é assumidamente gay e perdeu a fé. Entre a restauração, conversas na madrugada e encontros que ninguém pode ver, a atração entre os dois cresce — e Gabriel começa a se perguntar se a vocação que sempre o guiou foi mesmo uma escolha… ou um esconderijo. Até onde a fé aguenta quando o desejo bate à porta da igreja?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 3h26). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A cidade das igrejas", path: "pecado-e-redencao/prologo.mp3", duration: 617 },
        { id: "capitulo-01", label: "Capítulo 1 — O padre da matriz", path: "pecado-e-redencao/capitulo-01.mp3", duration: 1110 },
        { id: "capitulo-02", label: "Capítulo 2 — O arquiteto", path: "pecado-e-redencao/capitulo-02.mp3", duration: 1019 },
        { id: "capitulo-03", label: "Capítulo 3 — Pedra sobre pedra", path: "pecado-e-redencao/capitulo-03.mp3", duration: 989 },
        { id: "capitulo-04", label: "Capítulo 4 — Conversas na madrugada", path: "pecado-e-redencao/capitulo-04.mp3", duration: 976 },
        { id: "capitulo-05", label: "Capítulo 5 — O primeiro beijo", path: "pecado-e-redencao/capitulo-05.mp3", duration: 1165 },
        { id: "capitulo-06", label: "Capítulo 6 — A fotografia", path: "pecado-e-redencao/capitulo-06.mp3", duration: 886 },
        { id: "capitulo-07", label: "Capítulo 7 — Chantagem", path: "pecado-e-redencao/capitulo-07.mp3", duration: 961 },
        { id: "capitulo-08", label: "Capítulo 8 — Os arquivos da paróquia", path: "pecado-e-redencao/capitulo-08.mp3", duration: 1067 },
        { id: "capitulo-09", label: "Capítulo 9 — Cartas de quarenta anos", path: "pecado-e-redencao/capitulo-09.mp3", duration: 925 },
        { id: "capitulo-10", label: "Capítulo 10 — O escândalo", path: "pecado-e-redencao/capitulo-10.mp3", duration: 843 },
        { id: "capitulo-11", label: "Capítulo 11 — A decisão", path: "pecado-e-redencao/capitulo-11.mp3", duration: 956 },
        { id: "capitulo-12", label: "Capítulo 12 — Restauração", path: "pecado-e-redencao/capitulo-12.mp3", duration: 897 },
      ],
    },
  },
  { slug: "quando-nossos-corpos-mentem", title: "Quando Nossos Corpos Mentem", author: "Dante Ribeiro", tagline: "Há desejos que a boca nega, mas o corpo insiste em revelar.", synopsis: "Henrique Valença sempre acreditou que o desejo poderia ser controlado. Até conhecer Gabriel Montenegro durante uma exposição fotográfica no Recife. Entre encontros secretos, noites de sedução e confissões incompletas, os dois mergulham numa relação na qual a atração é tão intensa quanto a desconfiança — e Gabriel esconde algo que não consegue contar. O que será que ele guarda há tanto tempo… e o que acontece quando a verdade finalmente vem à tona?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 11 arquivos, total 3h51). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "capitulo-01", label: "Capítulo 1 — O Olhar que Despiu o Silêncio", path: "quando-nossos-corpos-mentem/capitulo-01.mp3", duration: 1016 },
        { id: "capitulo-02", label: "Capítulo 2 — O Perigo de Estar Perto", path: "quando-nossos-corpos-mentem/capitulo-02.mp3", duration: 1117 },
        { id: "capitulo-03", label: "Capítulo 3 — O Beijo que Não Deveria Acontecer", path: "quando-nossos-corpos-mentem/capitulo-03.mp3", duration: 1144 },
        { id: "capitulo-04", label: "Capítulo 4 — A Geografia do Desejo", path: "quando-nossos-corpos-mentem/capitulo-04.mp3", duration: 1514 },
        { id: "capitulo-05", label: "Capítulo 5 — Aquilo que Gabriel Esconde", path: "quando-nossos-corpos-mentem/capitulo-05.mp3", duration: 1407 },
        { id: "capitulo-06", label: "Capítulo 6 — Quando Nossos Corpos Mentem", path: "quando-nossos-corpos-mentem/capitulo-06.mp3", duration: 1379 },
        { id: "capitulo-07", label: "Capítulo 7 — Uma Noite Longe do Mundo", path: "quando-nossos-corpos-mentem/capitulo-07.mp3", duration: 1557 },
        { id: "capitulo-08", label: "Capítulo 8 — A Verdade Debaixo da Pele", path: "quando-nossos-corpos-mentem/capitulo-08.mp3", duration: 1519 },
        { id: "capitulo-09", label: "Capítulo 9 — O Desejo Também Dói", path: "quando-nossos-corpos-mentem/capitulo-09.mp3", duration: 1698 },
        { id: "capitulo-10", label: "Capítulo 10 — Finalmente, Sem Mentiras", path: "quando-nossos-corpos-mentem/capitulo-10.mp3", duration: 1244 },
        { id: "epilogo", label: "Epílogo — A janela permanece aberta", path: "quando-nossos-corpos-mentem/epilogo.mp3", duration: 305 },
      ],
    },
  },
  { slug: "rivais-na-pista", title: "Rivais na Pista", author: "Theo Lemos", tagline: "A velocidade era sua paixão. O amor, seu maior risco.", synopsis: "Arthur, piloto brasileiro de 29 anos, e Matteo, piloto italiano de 31, são rivais nas pistas e amantes em segredo. Entre Mônaco, Dubai e São Paulo, vivem corridas, festas luxuosas e noites que ninguém pode saber — até que, no meio da temporada, um susto na pista muda tudo. Entre a velocidade e o amor, os dois terão de descobrir em quem confiar… antes que o próximo risco seja o último?",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 3h07). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "capitulo-01", label: "Capítulo 1 — A largada", path: "rivais-na-pista/capitulo-01.mp3", duration: 933 },
        { id: "capitulo-02", label: "Capítulo 2 — O iate", path: "rivais-na-pista/capitulo-02.mp3", duration: 1017 },
        { id: "capitulo-03", label: "Capítulo 3 — Dubai", path: "rivais-na-pista/capitulo-03.mp3", duration: 962 },
        { id: "capitulo-04", label: "Capítulo 4 — O acidente", path: "rivais-na-pista/capitulo-04.mp3", duration: 955 },
        { id: "capitulo-05", label: "Capítulo 5 — São Paulo", path: "rivais-na-pista/capitulo-05.mp3", duration: 983 },
        { id: "capitulo-06", label: "Capítulo 6 — Festas e fachadas", path: "rivais-na-pista/capitulo-06.mp3", duration: 913 },
        { id: "capitulo-07", label: "Capítulo 7 — A jornalista", path: "rivais-na-pista/capitulo-07.mp3", duration: 895 },
        { id: "capitulo-08", label: "Capítulo 8 — O sabotador", path: "rivais-na-pista/capitulo-08.mp3", duration: 895 },
        { id: "capitulo-09", label: "Capítulo 9 — A confissão", path: "rivais-na-pista/capitulo-09.mp3", duration: 1031 },
        { id: "capitulo-10", label: "Capítulo 10 — A volta", path: "rivais-na-pista/capitulo-10.mp3", duration: 879 },
        { id: "capitulo-11", label: "Capítulo 11 — A decisão", path: "rivais-na-pista/capitulo-11.mp3", duration: 895 },
        { id: "capitulo-12", label: "Capítulo 12 — Na contramão", path: "rivais-na-pista/capitulo-12.mp3", duration: 905 },
      ],
    },
  },
  { slug: "terra-a-vista", title: "Terra à Vista", author: "Milo Andrade", tagline: "Eles vieram de mundos diferentes. Encontraram um no outro uma razão para desafiar o próprio destino.", synopsis: "Março de 1500. A esquadra de Pedro Álvares Cabral avista uma terra que nenhum mapa conhece. Entre os homens que descem à praia está Duarte de Albuquerque, 27 anos, jovem português de família nobre que atravessou o mar carregando um segredo que jamais ousou revelar. Na mata, longe dos outros portugueses, ele se perde — e é encontrado por Arani, 25 anos, indígena corajoso, independente e profundamente ligado ao seu povo. Apesar das diferenças e da barreira do idioma, os dois se reconhecem: a curiosidade vira amizade, a amizade vira desejo e o desejo vira uma paixão que nenhum dos dois consegue ignorar. Enquanto Duarte descobre uma liberdade que jamais experimentou em Portugal, Arani começa a enxergar o que os estrangeiros realmente vieram buscar. E, entre dois mundos que se olham pela primeira vez, Duarte vai precisar decidir o que vale mais: tudo o que deixou para trás — ou o homem que encontrou naquela terra.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 14 arquivos, total 2h47). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A terra que o mar escondia", path: "terra-a-vista/prologo.mp3", duration: 133 },
        { id: "capitulo-01", label: "Capítulo 1 — A ordem do pai", path: "terra-a-vista/capitulo-01.mp3", duration: 855 },
        { id: "capitulo-02", label: "Capítulo 2 — Terra à vista", path: "terra-a-vista/capitulo-02.mp3", duration: 806 },
        { id: "capitulo-03", label: "Capítulo 3 — A mata", path: "terra-a-vista/capitulo-03.mp3", duration: 845 },
        { id: "capitulo-04", label: "Capítulo 4 — O cuidado", path: "terra-a-vista/capitulo-04.mp3", duration: 697 },
        { id: "capitulo-05", label: "Capítulo 5 — A aldeia", path: "terra-a-vista/capitulo-05.mp3", duration: 975 },
        { id: "capitulo-06", label: "Capítulo 6 — A língua do coração", path: "terra-a-vista/capitulo-06.mp3", duration: 789 },
        { id: "capitulo-07", label: "Capítulo 7 — O sacerdote", path: "terra-a-vista/capitulo-07.mp3", duration: 794 },
        { id: "capitulo-08", label: "Capítulo 8 — O rio", path: "terra-a-vista/capitulo-08.mp3", duration: 906 },
        { id: "capitulo-09", label: "Capítulo 9 — A ameaça", path: "terra-a-vista/capitulo-09.mp3", duration: 740 },
        { id: "capitulo-10", label: "Capítulo 10 — A escolha de Arani", path: "terra-a-vista/capitulo-10.mp3", duration: 889 },
        { id: "capitulo-11", label: "Capítulo 11 — O confronto", path: "terra-a-vista/capitulo-11.mp3", duration: 933 },
        { id: "capitulo-12", label: "Capítulo 12 — Ficar ou partir", path: "terra-a-vista/capitulo-12.mp3", duration: 505 },
        { id: "epilogo", label: "Epílogo — Um ano depois", path: "terra-a-vista/epilogo.mp3", duration: 208 },
      ],
    },
  },
  { slug: "tres-homens-e-uma-cama", title: "Uma Cama para Três", author: "Hugo Barros", tagline: "O desejo os aproximou. O amor os manteve juntos.", synopsis: "Eduardo e Rafael são um casal há cinco anos, mas a rotina esfriou o desejo. De férias numa casa de praia, conhecem Matheus, personal trainer de 28 anos — e a química entre os três é imediata. O que começa como uma experiência sem promessas vira uma paixão compartilhada, e os três precisam descobrir se um amor a três cabe na vida de todos.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 12 arquivos, total 2h45). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — A rotina", path: "tres-homens-e-uma-cama/prologo.mp3", duration: 593 },
        { id: "capitulo-01", label: "Capítulo 1 — Cinco anos", path: "tres-homens-e-uma-cama/capitulo-01.mp3", duration: 710 },
        { id: "capitulo-02", label: "Capítulo 2 — A casa de praia", path: "tres-homens-e-uma-cama/capitulo-02.mp3", duration: 784 },
        { id: "capitulo-03", label: "Capítulo 3 — O personal trainer", path: "tres-homens-e-uma-cama/capitulo-03.mp3", duration: 850 },
        { id: "capitulo-04", label: "Capítulo 4 — A química", path: "tres-homens-e-uma-cama/capitulo-04.mp3", duration: 906 },
        { id: "capitulo-05", label: "Capítulo 5 — A primeira noite a três", path: "tres-homens-e-uma-cama/capitulo-05.mp3", duration: 1091 },
        { id: "capitulo-06", label: "Capítulo 6 — As férias", path: "tres-homens-e-uma-cama/capitulo-06.mp3", duration: 901 },
        { id: "capitulo-07", label: "Capítulo 7 — O retorno", path: "tres-homens-e-uma-cama/capitulo-07.mp3", duration: 861 },
        { id: "capitulo-08", label: "Capítulo 8 — A distância", path: "tres-homens-e-uma-cama/capitulo-08.mp3", duration: 950 },
        { id: "capitulo-09", label: "Capítulo 9 — O ciúme", path: "tres-homens-e-uma-cama/capitulo-09.mp3", duration: 880 },
        { id: "capitulo-10", label: "Capítulo 10 — A família", path: "tres-homens-e-uma-cama/capitulo-10.mp3", duration: 858 },
        { id: "epilogo", label: "Epílogo — Três", path: "tres-homens-e-uma-cama/epilogo.mp3", duration: 564 },
      ],
    },
  },
  { slug: "um-amor-de-peso", title: "Um Amor de Peso", author: "Theo Lemos", tagline: "Eles tinham beleza, músculos e confiança. Ele tinha o coração que os dois queriam conquistar.", synopsis: "Felipe Albuquerque, confeiteiro, levava uma vida tranquila até que Leonardo e Rafael — dois homens lindos e antigos rivais de faculdade — entram em sua vida ao mesmo tempo e se apaixonam por ele. Felipe impõe uma regra: quem quiser seu coração terá de mostrar muito mais do que beleza.",
    // Áudio via Backblaze B2 (preparado em 15/12/2026; voz
    // romântica 1, 13 arquivos, total 3h36). Mesmo contrato
    // open-audio (slug+chapter) dos demais: quem assina a URL é
    // o servidor; `bucket: "b2"` é só referência da origem.
    audio: {
      bucket: "b2",
      chapters: [
        { id: "prologo", label: "Prólogo — O cheiro de chocolate", path: "um-amor-de-peso/prologo.mp3", duration: 269 },
        { id: "capitulo-01", label: "Capítulo 1 — Dois homens, um engano", path: "um-amor-de-peso/capitulo-01.mp3", duration: 1031 },
        { id: "capitulo-02", label: "Capítulo 2 — A reforma", path: "um-amor-de-peso/capitulo-02.mp3", duration: 1146 },
        { id: "capitulo-03", label: "Capítulo 3 — O bolo que pegou fogo", path: "um-amor-de-peso/capitulo-03.mp3", duration: 940 },
        { id: "capitulo-04", label: "Capítulo 4 — A serenata errada", path: "um-amor-de-peso/capitulo-04.mp3", duration: 1311 },
        { id: "capitulo-05", label: "Capítulo 5 — A planilha", path: "um-amor-de-peso/capitulo-05.mp3", duration: 1008 },
        { id: "capitulo-06", label: "Capítulo 6 — O mesmo restaurante", path: "um-amor-de-peso/capitulo-06.mp3", duration: 979 },
        { id: "capitulo-07", label: "Capítulo 7 — Almoço de família", path: "um-amor-de-peso/capitulo-07.mp3", duration: 1005 },
        { id: "capitulo-08", label: "Capítulo 8 — A viagem", path: "um-amor-de-peso/capitulo-08.mp3", duration: 1379 },
        { id: "capitulo-09", label: "Capítulo 9 — Depois da viagem", path: "um-amor-de-peso/capitulo-09.mp3", duration: 1108 },
        { id: "capitulo-10", label: "Capítulo 10 — A disputa continua", path: "um-amor-de-peso/capitulo-10.mp3", duration: 961 },
        { id: "capitulo-11", label: "Capítulo 11 — A regra", path: "um-amor-de-peso/capitulo-11.mp3", duration: 944 },
        { id: "capitulo-12", label: "Capítulo 12 — Um amor de peso", path: "um-amor-de-peso/capitulo-12.mp3", duration: 920 },
      ],
    },
  },
];

// ---- Estado ----
const cfg = window.RGPLUS_CONFIG || {};
const CONFIGURED =
  cfg.SUPABASE_URL &&
  cfg.SUPABASE_ANON_KEY &&
  !String(cfg.SUPABASE_URL).includes("SEU-PROJETO") &&
  !String(cfg.SUPABASE_ANON_KEY).includes("SUA-ANON-KEY");

let supabase = null; // criado no init(), após garantir que a lib carregou

let currentUser = null;
let currentProfile = null;
// Recuperação de senha: o link do e-mail volta para esta página com
// #access_token=...&type=recovery (ou #error=... se expirou). Captura
// agora, porque o supabase-js consome e limpa o hash ao iniciar.
const initialHash = new URLSearchParams(
  window.location.hash.replace(/^#/, ""),
);
let recoveryMode = initialHash.get("type") === "recovery";
let books = [];
let readerDoc = null;
let readerPage = 1;
let readerNumPages = 0;
let readerLoading = false;
let readerBookSlug = null;
let readerZoom = Math.min(3, Math.max(0.75, Number(localStorage.getItem('rg-clima-letra')) || 1));

// ---- Estado do player de áudio ----
let audioBook = null; // livro aberto no player (entrada de `books`)
let audioChapterIndex = 0;
let audioLoadedChapterId = null; // capítulo cuja signed URL está no <audio>
let audioPendingStart = 0; // segundo para retomar quando o capítulo carregar
let audioLoading = false;
let audioSeeking = false; // usuário arrastando a barra de progresso
let audioLastRenewAt = 0; // trava contra loop de renovação de URL expirada
let audioFinished = false; // terminou o livro: não regravar o progresso limpo
let audioWantPlay = false; // intenção de tocar (para retomar após renovar a URL)

// ---- Atalhos de DOM ----
const $ = (id) => document.getElementById(id);
const views = ["auth", "library", "reader", "audio", "profile", "admin"];

function showView(name) {
  for (const v of views) $("view-" + v).hidden = v !== name;
  document.querySelectorAll(".nav-btn[data-nav]").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.nav === name);
  });
  window.scrollTo({ top: 0 });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function fmtBRL(value) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---- Erros de auth ----
function showAuthError(message, showMpButton) {
  const box = $("auth-error");
  box.classList.remove("is-ok");
  box.textContent = message;
  box.hidden = false;
  $("auth-error-action").hidden = !showMpButton;
}
function showAuthOk(message) {
  const box = $("auth-error");
  box.classList.add("is-ok");
  box.textContent = message;
  box.hidden = false;
  $("auth-error-action").hidden = true;
}
function hideAuthError() {
  $("auth-error").hidden = true;
  $("auth-error-action").hidden = true;
}

function classifySignupError(message) {
  const m = String(message || "").toLowerCase();
  if (
    m.includes("already registered") ||
    m.includes("already exists") ||
    m.includes("user already")
  ) {
    return { text: MSG_ALREADY_REGISTERED, mp: false };
  }
  if (
    m.includes("assinante") ||
    m.includes("pagamento") ||
    m.includes("mercado pago") ||
    m.includes("subscriber") ||
    m.includes("payment")
  ) {
    return { text: MSG_UNPAID, mp: true };
  }
  return { text: message || "Não foi possível criar a conta. Tente de novo.", mp: false };
}

// ---- Chamadas às Edge Functions (com JWT do usuário) ----
async function callFunction(name, { method = "GET", body = null } = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error(MSG_SESSION_EXPIRED);
  const res = await fetch(`${cfg.SUPABASE_URL}/functions/v1/${name}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: cfg.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error(MSG_SESSION_EXPIRED);
  if (!res.ok) throw new Error(json.message || json.error || `Erro ${res.status}.`);
  return json;
}

// ---- Sessão / perfil ----
async function loadProfile() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, email, is_admin")
    .eq("id", currentUser.id)
    .single();
  if (!error && data) {
    currentProfile = data;
    return;
  }
  // Linha de perfil ainda não existe (o cadastro não a criou): cria agora
  // com os dados do Auth. A policy profiles_insert_own permite inserir a
  // própria linha (id = auth.uid()). Sem essa linha, is_admin() é sempre
  // false e o painel admin nunca aparece — e o passo 9 do DEPLOY.md
  // (update ... set is_admin = true) não afetaria nenhuma linha.
  const name = currentUser.user_metadata?.name || "";
  const { data: inserted, error: insertError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: currentUser.id,
        email: currentUser.email,
        name,
        accepted_18plus_at:
          currentUser.user_metadata?.accepted_18plus_at || null,
      },
      { onConflict: "id" },
    )
    .select("id, name, email, is_admin")
    .single();
  if (!insertError && inserted) {
    currentProfile = inserted;
    return;
  }
  // Sem linha de perfil (ou RLS): segue com os dados do Auth.
  currentProfile = {
    id: currentUser.id,
    name,
    email: currentUser.email,
    is_admin: false,
  };
}

async function enterApp() {
  if (recoveryMode) {
    // Chegou pelo link "esqueci a senha": a sessão de recuperação não
    // abre a biblioteca; primeiro a pessoa cria a senha nova.
    currentUser = null;
    currentProfile = null;
    $("topbar").hidden = true;
    showView("auth");
    showResetForm();
    return;
  }
  const { data } = await supabase.auth.getSession();
  currentUser = data.session?.user || null;
  if (!currentUser) {
    currentProfile = null;
    $("topbar").hidden = true;
    showView("auth");
    return;
  }
  await loadProfile();
  $("topbar").hidden = false;
  $("nav-admin").hidden = !currentProfile?.is_admin;
  showView("library");
  loadBooks();
}

async function handleSessionExpired() {
  pauseAudio();
  await supabase.auth.signOut().catch(() => {});
  currentUser = null;
  currentProfile = null;
  $("topbar").hidden = true;
  showView("auth");
  showAuthError(MSG_SESSION_EXPIRED, false);
}

// ---- Abas Entrar / Criar conta ----
function setTab(mode) {
  const login = mode === "login";
  $("tab-login").classList.toggle("is-active", login);
  $("tab-signup").classList.toggle("is-active", !login);
  $("tab-login").setAttribute("aria-selected", String(login));
  $("tab-signup").setAttribute("aria-selected", String(!login));
  $("form-login").hidden = !login;
  $("form-signup").hidden = login;
  $("form-recover").hidden = true;
  $("form-reset").hidden = true;
  hideAuthError();
}
$("tab-login").addEventListener("click", () => setTab("login"));
$("tab-signup").addEventListener("click", () => setTab("signup"));

// ---- Colagem de capas (tela de acesso) ----
(function buildCollage() {
  const wrap = $("collage");
  // Exclusivos fora da colagem: mistério para o público (decisão de Paulo
  // em 16/12/2026 — só assina para ver quais são).
  for (const b of CATALOG.filter((b) => !b.exclusive)) {
    const img = document.createElement("img");
    img.src = `assets/capa-${b.slug}.jpg`;
    img.alt = `Capa do romance ${b.title}`;
    img.loading = "lazy";
    wrap.appendChild(img);
  }
})();

// ---- Cadastro ----
$("form-signup").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthError();
  const name = $("signup-name").value.trim();
  const email = $("signup-email").value.trim().toLowerCase();
  const password = $("signup-password").value;
  if (name.length < 2) return showAuthError(MSG_NAME_MIN, false);
  if (password.length < 8) return showAuthError(MSG_PASSWORD_MIN, false);
  const btn = $("btn-signup");
  btn.disabled = true;
  btn.textContent = "Aguarde…";
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          accepted_18plus_at: new Date().toISOString(),
        },
      },
    });
    if (error) {
      const mapped = classifySignupError(error.message);
      return showAuthError(mapped.text, mapped.mp);
    }
    if (data.session?.user) {
      await enterApp();
      return;
    }
    // Conta criada, mas sem sessão imediata (ex.: confirmação por e-mail
    // ativa no projeto): orienta a entrar com a senha criada.
    showAuthError(
      "Conta criada. Enviamos um e-mail de confirmação para você — abra o e-mail, confirme a conta (se não achar, olhe no spam) e depois entre aqui com seu e-mail e a senha que você acabou de criar.",
      false,
    );
    setTab("login");
    $("login-email").value = email;
  } catch (err) {
    showAuthError(err.message || "Não foi possível criar a conta. Tente de novo.", false);
  } finally {
    btn.disabled = false;
    btn.textContent = "Criar minha conta";
  }
});

// ---- Login ----
$("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthError();
  const email = $("login-email").value.trim().toLowerCase();
  const password = $("login-password").value;
  const btn = $("btn-login");
  btn.disabled = true;
  btn.textContent = "Aguarde…";
  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return showAuthError(MSG_WRONG_LOGIN, false);
    await enterApp();
  } catch (err) {
    showAuthError(err.message || MSG_WRONG_LOGIN, false);
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar na área de membros";
  }
});

// ---- Recuperação de senha (automática, por e-mail) ----
function showRecoverForm() {
  $("form-login").hidden = true;
  $("form-signup").hidden = true;
  $("form-reset").hidden = true;
  $("form-recover").hidden = false;
  hideAuthError();
  const typed = $("login-email").value.trim();
  if (typed) $("recover-email").value = typed;
  $("recover-email").focus();
}
function showResetForm() {
  $("form-login").hidden = true;
  $("form-signup").hidden = true;
  $("form-recover").hidden = true;
  $("form-reset").hidden = false;
  hideAuthError();
  $("reset-password").focus();
}
$("btn-forgot").addEventListener("click", showRecoverForm);
$("btn-recover-back").addEventListener("click", () => setTab("login"));

$("form-recover").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthError();
  const email = $("recover-email").value.trim().toLowerCase();
  if (!email.includes("@")) {
    return showAuthError("Digite o e-mail da sua conta.", false);
  }
  const btn = $("btn-recover");
  btn.disabled = true;
  btn.textContent = "Aguarde…";
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      // Volta para esta mesma página; precisa estar na lista de
      // Redirect URLs do Supabase (Authentication > URL Configuration).
      redirectTo: window.location.origin + window.location.pathname,
    });
    if (error) {
      const m = String(error.message || "").toLowerCase();
      if (m.includes("rate") || m.includes("too many") || error.status === 429) {
        return showAuthError(
          "Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.",
          false,
        );
      }
      return showAuthError(
        "Não foi possível enviar o e-mail agora. Tente de novo em instantes ou fale conosco em romancegayplus@gmail.com.",
        false,
      );
    }
    // Mensagem genérica de propósito: não revela se o e-mail tem conta.
    setTab("login");
    $("login-email").value = email;
    showAuthOk(
      "Se este e-mail tiver uma conta no clube, enviamos um link para criar uma senha nova. Abra o e-mail e toque no link — se não achar, olhe no spam. O link vale por pouco tempo; se expirar, peça outro aqui.",
    );
  } catch {
    showAuthError(
      "Não foi possível enviar o e-mail agora. Tente de novo em instantes.",
      false,
    );
  } finally {
    btn.disabled = false;
    btn.textContent = "Enviar link para trocar a senha";
  }
});

$("form-reset").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthError();
  const next = $("reset-password").value;
  const again = $("reset-password2").value;
  if (next.length < 8) return showAuthError(MSG_PASSWORD_MIN, false);
  if (next !== again) {
    return showAuthError("As duas senhas não são iguais. Digite de novo.", false);
  }
  const btn = $("btn-reset");
  btn.disabled = true;
  btn.textContent = "Aguarde…";
  try {
    const { error } = await supabase.auth.updateUser({ password: next });
    if (error) {
      const m = String(error.message || "").toLowerCase();
      if (m.includes("different from the old")) {
        return showAuthError(
          "A senha nova precisa ser diferente da antiga.",
          false,
        );
      }
      if (m.includes("session") || m.includes("expired") || m.includes("jwt")) {
        recoveryMode = false;
        setTab("login");
        return showAuthError(
          "Este link expirou. Toque em \u201cEsqueceu a senha?\u201d e peça um link novo.",
          false,
        );
      }
      return showAuthError(
        "Não foi possível salvar a senha nova. Tente de novo.",
        false,
      );
    }
    recoveryMode = false;
    $("reset-password").value = "";
    $("reset-password2").value = "";
    // Encerra a sessão de recuperação e pede login com a senha nova:
    // confirma na hora que a senha nova funciona.
    await supabase.auth.signOut().catch(() => {});
    currentUser = null;
    currentProfile = null;
    window.history.replaceState(null, "", window.location.pathname);
    setTab("login");
    showAuthOk("Senha trocada. Agora entre com o seu e-mail e a senha nova.");
  } catch {
    showAuthError("Não foi possível salvar a senha nova. Tente de novo.", false);
  } finally {
    btn.disabled = false;
    btn.textContent = "Salvar senha nova";
  }
});

// ---- Logout / navegação ----
$("btn-logout").addEventListener("click", async () => {
  pauseAudio();
  await supabase.auth.signOut();
  currentUser = null;
  currentProfile = null;
  $("topbar").hidden = true;
  setTab("login");
  showView("auth");
});
$("brand-home").addEventListener("click", (e) => {
  e.preventDefault();
  if (currentUser) {
    pauseAudio();
    showView("library");
  }
});
document.querySelectorAll(".nav-btn[data-nav]").forEach((b) => {
  b.addEventListener("click", () => {
    const target = b.dataset.nav;
    pauseAudio();
    if (target === "profile") loadProfileView();
    if (target === "admin") loadAdmin();
    showView(target);
  });
});


// ---- Continuar de onde parou (qualquer aparelho) ----
// Progresso de leitura (página) e de áudio (capítulo + segundo) salvo na
// conta, tabela user_progress (RLS: cada um só vê o seu), com cópia
// local neste aparelho como reserva se a rede falhar ou a tabela ainda
// não existir. Vale o registro mais recente entre conta e aparelho.
const progressByKey = new Map(); // "reading:slug" | "audio:slug" -> linha
let progressLoadedFor = null;
const progressRemoteAt = new Map();

function progressKey(kind, slug) { return `${kind}:${slug}`; }
function readingProgressKey(slug) {
  return `rgplus_reading_progress:${currentUser?.id || "anon"}:${slug}`;
}
function localProgress(kind, slug) {
  try {
    const raw = localStorage.getItem(
      kind === "reading" ? readingProgressKey(slug) : audioProgressKey(slug));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function newerProgress(a, b) {
  if (!a) return b; if (!b) return a;
  return new Date(b.updatedAt || b.updated_at || 0) > new Date(a.updatedAt || a.updated_at || 0) ? b : a;
}
async function loadUserProgress() {
  if (!currentUser || progressLoadedFor === currentUser.id) return;
  progressLoadedFor = currentUser.id;
  try {
    const { data, error } = await supabase.from("user_progress")
      .select("book_slug, kind, page, num_pages, chapter_id, chapter_index, time_seconds, speed, updated_at")
      .eq("user_id", currentUser.id);
    if (!error && data) {
      for (const row of data) progressByKey.set(progressKey(row.kind, row.book_slug), row);
    }
  } catch { /* sem tabela/rede: fica a cópia local */ }
  // Migra o que já estava salvo neste aparelho (áudio de antes, leitura
  // offline) para a conta, se for mais recente que o da conta.
  for (const b of books.length ? books : CATALOG) {
    for (const kind of ["reading", "audio"]) {
      const local = localProgress(kind, b.slug);
      if (!local) continue;
      const remote = progressByKey.get(progressKey(kind, b.slug));
      if (newerProgress(remote, local) === local) {
        progressByKey.set(progressKey(kind, b.slug), { ...local, kind, book_slug: b.slug, updated_at: local.updatedAt });
        pushProgressRemote(kind, b.slug, local, true);
      }
    }
  }
}
function pushProgressRemote(kind, slug, payload, force = false) {
  if (!currentUser || !supabase) return;
  const key = progressKey(kind, slug);
  const now = Date.now();
  if (!force && now - (progressRemoteAt.get(key) || 0) < 8000) return;
  progressRemoteAt.set(key, now);
  const row = {
    user_id: currentUser.id, book_slug: slug, kind,
    page: payload.page ?? null, num_pages: payload.numPages ?? payload.num_pages ?? null,
    chapter_id: payload.chapterId ?? payload.chapter_id ?? null,
    chapter_index: payload.chapterIndex ?? payload.chapter_index ?? null,
    time_seconds: payload.time != null ? Math.floor(payload.time) : (payload.time_seconds ?? null),
    speed: payload.speed ?? null,
    updated_at: payload.updatedAt || new Date().toISOString(),
  };
  progressByKey.set(key, row);
  supabase.from("user_progress").upsert(row, { onConflict: "user_id,book_slug,kind" })
    .then(({ error }) => { if (error) progressRemoteAt.delete(key); })
    .catch(() => progressRemoteAt.delete(key));
}
function deleteProgressRemote(kind, slug) {
  progressByKey.delete(progressKey(kind, slug));
  if (!currentUser || !supabase) return;
  supabase.from("user_progress").delete()
    .eq("user_id", currentUser.id).eq("book_slug", slug).eq("kind", kind)
    .then(() => {}).catch(() => {});
}
function savedReadingPage(slug, numPages) {
  const saved = newerProgress(progressByKey.get(progressKey("reading", slug)), localProgress("reading", slug));
  const page = Math.floor(Number(saved?.page) || 1);
  return Math.min(Math.max(page, 1), Math.max(numPages || 1, 1));
}
function saveReadingProgress(force = true) {
  if (!readerBookSlug || !readerNumPages) return;
  const payload = { page: readerPage, numPages: readerNumPages, updatedAt: new Date().toISOString() };
  try { localStorage.setItem(readingProgressKey(readerBookSlug), JSON.stringify(payload)); } catch {}
  pushProgressRemote("reading", readerBookSlug, payload, force);
}
function renderContinue() {
  const block = $("continue-block"), grid = $("continue-grid");
  if (!block || !grid) return;
  const items = [];
  for (const b of books) {
    const r = newerProgress(progressByKey.get(progressKey("reading", b.slug)), localProgress("reading", b.slug));
    if (r && Number(r.page) > 1) items.push({ book: b, kind: "reading", at: r.updatedAt || r.updated_at,
      detail: `Página ${r.page}${r.num_pages || r.numPages ? ` de ${r.num_pages || r.numPages}` : ""}` });
    const a = newerProgress(progressByKey.get(progressKey("audio", b.slug)), localProgress("audio", b.slug));
    const idx = Number(a?.chapter_index ?? a?.chapterIndex) || 0;
    const time = Number(a?.time_seconds ?? a?.time) || 0;
    if (a && hasAudio(b) && (idx > 0 || time > 5)) items.push({ book: b, kind: "audio", at: a.updatedAt || a.updated_at,
      detail: `${b.audio.chapters[Math.min(idx, b.audio.chapters.length - 1)].label}, aos ${fmtDuration(time)}` });
  }
  items.sort((x, y) => new Date(y.at || 0) - new Date(x.at || 0));
  const top = items.slice(0, 3);
  block.hidden = !top.length;
  grid.innerHTML = "";
  for (const it of top) {
    const card = document.createElement("article");
    card.className = "continue-card";
    card.innerHTML = `<img src="assets/capa-${escapeHtml(it.book.slug)}.jpg" alt="Capa do romance ${escapeHtml(it.book.title)}" loading="lazy">
      <div class="continue-body"><h3>${escapeHtml(it.book.title)}</h3>
      <p>${it.kind === "reading" ? "📖 Lendo" : "🎧 Ouvindo"} — ${escapeHtml(it.detail)}</p>
      <button type="button" class="btn btn--primary" data-continue="${it.kind}:${escapeHtml(it.book.slug)}">${it.kind === "reading" ? "Continuar lendo" : "Continuar ouvindo"}</button></div>`;
    grid.appendChild(card);
  }
  grid.querySelectorAll("[data-continue]").forEach((btn) => btn.addEventListener("click", () => {
    const [kind, slug] = btn.dataset.continue.split(/:(.+)/).filter(Boolean);
    if (kind === "reading") openBook(slug); else openAudio(slug);
  }));
}

// ---- Biblioteca ----
async function loadBooks() {
  const grid = $("books-grid");
  grid.innerHTML = "<p>Carregando os livros…</p>";
  $("exclusive-grid").innerHTML = "<p>Carregando os livros…</p>";
  let rows = null;
  try {
    const { data, error } = await supabase
      .from("books")
      .select("slug, title, author, tagline, synopsis, files_ready")
      .order("title", { ascending: true });
    if (!error && data) rows = data;
  } catch {
    rows = null;
  }
  if (!rows) {
    // Sem acesso à tabela (ex.: config incompleta): catálogo local.
    rows = CATALOG.map((b) => ({ ...b, files_ready: false }));
  }
  // Garante a ordem alfabética e completa com o catálogo local se o banco
  // devolver menos livros que o catálogo.
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  books = CATALOG.map((b) => {
    const row = bySlug.get(b.slug);
    return row ? { ...b, ...row } : { ...b, files_ready: false };
  });
  const exclusiveCount = books.filter((b) => b.exclusive).length;
  // Contagem real (20/12/2026): 30 = 3 exclusivos + 27 demais romances.
  // O Reino dos Três Reis (livro 1 da trilogia) já está dentro dos 27 —
  // a seção Trilogias é só vitrine dele + livros 2 e 3 "em breve", que
  // não entram na conta. Não somar a trilogia de novo.
  $("library-count").textContent =
    `${books.length} romances inclusos na sua assinatura — ` +
    `${exclusiveCount} exclusivos para assinantes e ` +
    `${books.length - exclusiveCount} demais romances ` +
    `(incluindo O Reino dos Três Reis, livro 1 da trilogia) — leitura online` +
    (books.some((b) => hasAudio(b)) ? " e áudio nos livros marcados" : "");
  await loadUserProgress();
  renderBooks();
}

function bookCard(b) {
  const card = document.createElement("article");
  card.className = "book-card";
  const audio = hasAudio(b);
  card.innerHTML = `
      <img src="assets/capa-${escapeHtml(b.slug)}.jpg" alt="Capa do romance ${escapeHtml(b.title)}" loading="lazy">
      <div class="book-body">
        <h3>${escapeHtml(b.title)}</h3>
        <p class="book-author">${escapeHtml(b.author)}</p>
        ${b.exclusive ? `<p class="book-exclusive-badge">EXCLUSIVO</p>` : ""}
        ${audio ? `<p class="book-audio-badge">🎧 Com áudio — ${b.audio.chapters.length} capítulos</p>` : ""}
        <p class="book-tagline">${escapeHtml(b.tagline || "")}</p>
        <p class="book-synopsis">${escapeHtml(b.synopsis || "")}</p>
        ${b.files_ready || audio
          ? `<div class="book-actions">
               ${b.files_ready ? `<button type="button" class="btn btn--primary" data-read="${escapeHtml(b.slug)}">Ler agora</button>` : ""}
               ${audio ? `<button type="button" class="btn btn--listen" data-listen="${escapeHtml(b.slug)}">▶ Ouvir</button>` : ""}
             </div>`
          : `<p class="book-not-ready">Livro em preparação — volte em alguns minutos.</p>`}
      </div>`;
  return card;
}

function renderBookGrid(grid, list) {
  grid.innerHTML = "";
  for (const b of list) grid.appendChild(bookCard(b));
  grid.querySelectorAll("[data-read]").forEach((btn) => {
    btn.addEventListener("click", () => openBook(btn.dataset.read));
  });
  grid.querySelectorAll("[data-listen]").forEach((btn) => {
    btn.addEventListener("click", () => openAudio(btn.dataset.listen));
  });
}



// ---- Contagem regressiva do próximo lançamento (item 5, 17/12/2026) ----
// Só aparece depois da primeira assinatura (a função next-launch só
// revela título/data quando a contagem começou; lançamento = +7 dias).
let countdownTimer = null;
async function loadCountdown() {
  const block = $("countdown-block"); if (!block) return;
  try {
    const r = await callFunction("next-launch", { method: "GET" });
    if (!r.started || !r.launchAt) { block.hidden = true; return; }
    const target = new Date(r.launchAt).getTime();
    $("countdown-title").textContent = r.title || "";
    $("countdown-author").textContent = r.author ? `de ${r.author}` : "";
    $("countdown-date").textContent = "Lançamento em " +
      new Date(target).toLocaleDateString("pt-BR", { day: "numeric", month: "long" }) + ".";
    block.hidden = false;
    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0) { $("countdown-clock").textContent = "É hoje! 🎉"; clearInterval(countdownTimer); return; }
      const d = Math.floor(diff / 864e5), h = Math.floor(diff / 36e5) % 24,
            m = Math.floor(diff / 6e4) % 60, sec = Math.floor(diff / 1e3) % 60;
      $("countdown-clock").textContent =
        `${d} ${d === 1 ? "dia" : "dias"} · ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    };
    tick(); clearInterval(countdownTimer); countdownTimer = setInterval(tick, 1000);
  } catch { block.hidden = true; }
}


// ---- Quiz "Qual romance combina com você?" (17/12/2026) ----
// 5 perguntas, indica 3 romances. Na área de membros inclui os
// exclusivos (assinante já vê todos); nada sai do aparelho.
const QUIZ_TAGS = {"a-melhor-idade-para-amar": ["praia", "recomeco", "fofo", "viagem", "emocionante"], "a-parte-de-mim-que-faltava": ["praia", "proibido", "drama", "casa", "emocionante"], "a-sociedade-dos-desejos": ["cidade", "tres", "quente", "festa", "ousado"], "entre-quatro": ["natureza", "tres", "quente", "viagem", "ousado"], "amor-em-tempo-de-carnaval": ["cidade", "dois", "quente", "festa", "leve"], "o-ultimo-segredo-de-nos-dois": ["praia", "proibido", "misterio", "viagem", "emocionante"], "colecionador-de-encontros": ["cidade", "recomeco", "drama", "festa", "emocionante"], "desejo-proibido": ["cidade", "proibido", "quente", "casa", "drama"], "do-odio-ao-desejo": ["cidade", "dois", "quente", "trabalho", "leve"], "entre-dois-espelhos": ["praia", "tres", "quente", "festa", "ousado"], "entre-o-vento-e-o-mar": ["praia", "dois", "drama", "trabalho", "emocionante"], "mare-de-desejo": ["praia", "proibido", "quente", "viagem", "emocionante"], "naufragos-do-destino": ["natureza", "dois", "drama", "viagem", "emocionante"], "nosso-segredo": ["cidade", "tres", "drama", "casa", "emocionante"], "o-amor-que-eu-escondia": ["cidade", "dois", "fofo", "casa", "emocionante"], "o-amor-que-nao-podemos-viver": ["cidade", "proibido", "drama", "casa", "emocionante"], "o-jogo-da-pegacao": ["praia", "dois", "quente", "festa", "leve"], "o-preco-da-lealdade": ["outro", "dois", "drama", "viagem", "epico"], "o-reino-dos-tres-reis": ["outro", "tres", "misterio", "casa", "epico"], "o-terceiro-de-nos-dois": ["praia", "tres", "drama", "viagem", "emocionante"], "entre-tres-desejos": ["cidade", "tres", "quente", "casa", "ousado"], "o-verao-de-nos-tres": ["praia", "tres", "quente", "viagem", "leve"], "onde-o-amor-cabe-em-tres": ["praia", "tres", "fofo", "casa", "emocionante"], "pecado-e-redencao": ["cidade", "proibido", "drama", "trabalho", "emocionante"], "quando-nossos-corpos-mentem": ["praia", "proibido", "misterio", "trabalho", "ousado"], "rivais-na-pista": ["cidade", "proibido", "quente", "trabalho", "ousado"], "terra-a-vista": ["outro", "dois", "drama", "viagem", "epico"], "tres-homens-e-uma-cama": ["praia", "tres", "quente", "viagem", "leve"], "um-amor-de-peso": ["cidade", "tres", "fofo", "trabalho", "leve"]};
const QUIZ_QUESTIONS = [["Que clima você quer agora?", [["praia", "🏖️ Praia e verão"], ["cidade", "🌃 Cidade e noite"], ["natureza", "🌿 Natureza e aventura"], ["outro", "👑 Outro tempo, outro mundo"]]], ["Que tipo de relação te prende?", [["dois", "💘 Dois homens, um amor"], ["tres", "🔥 Três (ou mais) corações"], ["proibido", "🤫 Proibido e cheio de segredo"], ["recomeco", "🌅 Recomeço e maturidade"]]], ["Qual o tom ideal?", [["fofo", "🥰 Fofo e romântico"], ["quente", "🌶️ Quente, sem freio"], ["drama", "💔 Drama que aperta o peito"], ["misterio", "🕵️ Mistério e reviravolta"]]], ["Onde a história acontece?", [["festa", "🎉 Festa e balada"], ["trabalho", "💼 Trabalho e rivalidade"], ["viagem", "✈️ Viagem e lugar novo"], ["casa", "🏠 Casa, família e rotina"]]], ["Como você quer sair da leitura?", [["leve", "😄 Leve e sorrindo"], ["emocionante", "🥹 Emocionado"], ["ousado", "😈 Provocado e ousado"], ["epico", "⚔️ Como quem viveu uma saga"]]]];
let quizStep = 0; const quizAnswers = [];
function quizScore(book) {
  const tags = QUIZ_TAGS[book.slug] || [];
  return quizAnswers.reduce((n, a) => n + (tags.includes(a) ? 1 : 0), 0);
}
function renderQuiz() {
  const body = $("quiz-body"); if (!body) return;
  if (quizStep < QUIZ_QUESTIONS.length) {
    const [q, opts] = QUIZ_QUESTIONS[quizStep];
    body.innerHTML = `<p class="quiz-progress">Pergunta ${quizStep + 1} de ${QUIZ_QUESTIONS.length}</p>
      <p class="quiz-question">${escapeHtml(q)}</p>
      <div class="quiz-options">${opts.map(([v, label]) =>
        `<button type="button" class="btn btn--ghost quiz-option" data-quiz="${escapeHtml(v)}">${escapeHtml(label)}</button>`).join("")}</div>
      ${quizStep ? `<button type="button" class="link-btn" id="quiz-back">← Voltar</button>` : ""}`;
    body.querySelectorAll("[data-quiz]").forEach((b) => b.addEventListener("click", () => {
      quizAnswers[quizStep] = b.dataset.quiz; quizStep++; renderQuiz();
    }));
    $("quiz-back")?.addEventListener("click", () => { quizStep--; renderQuiz(); });
    return;
  }
  const pool = books.length ? books : CATALOG;
  const top = [...pool].map((b) => ({ b, s: quizScore(b) }))
    .sort((x, y) => y.s - x.s || x.b.title.localeCompare(y.b.title)).slice(0, 3);
  body.innerHTML = `<p class="quiz-question">✨ Estes combinam com você:</p>
    <div class="quiz-results">${top.map(({ b, s }, i) => `
      <article class="quiz-card">
        <img src="assets/capa-${escapeHtml(b.slug)}.jpg" alt="Capa do romance ${escapeHtml(b.title)}" loading="lazy">
        <div class="quiz-card-body">
          <p class="quiz-rank">${i + 1}ª indicação · ${s} de ${QUIZ_QUESTIONS.length} combinações</p>
          <h3>${escapeHtml(b.title)}</h3>
          <p class="book-author">${escapeHtml(b.author)}${b.exclusive ? " · EXCLUSIVO" : ""}</p>
          <p class="book-tagline">${escapeHtml(b.tagline || "")}</p>
          <div class="book-actions">
            <button type="button" class="btn btn--primary" data-quiz-read="${escapeHtml(b.slug)}">Ler agora</button>
            ${hasAudio(b) ? `<button type="button" class="btn btn--listen" data-quiz-listen="${escapeHtml(b.slug)}">▶ Ouvir</button>` : ""}
          </div>
        </div>
      </article>`).join("")}</div>
    <button type="button" class="btn btn--ghost" id="quiz-again">↻ Refazer o quiz</button>`;
  body.querySelectorAll("[data-quiz-read]").forEach((b) => b.addEventListener("click", () => openBook(b.dataset.quizRead)));
  body.querySelectorAll("[data-quiz-listen]").forEach((b) => b.addEventListener("click", () => openAudio(b.dataset.quizListen)));
  $("quiz-again").addEventListener("click", () => { quizStep = 0; quizAnswers.length = 0; renderQuiz(); });
}

function renderBooks() {
  renderQuiz();
  renderContinue();

const VOTE_OPTIONS=[
 {slug:"o-reality-do-desejo",title:"O Reality do Desejo",author:"Hugo Barros",desc:"Dez homens, uma ilha e um coração em jogo."},
 {slug:"deixei-tudo-por-voces",title:"Deixei Tudo por Vocês",author:"Milo Andrade",desc:"Um amor a três que muda tudo."},
 {slug:"clube-dos-desejos",title:"Clube dos Desejos",author:"Milo Andrade",desc:"Noite, desejo e escolhas sem volta."}];
let myVote=null, voteCounts={};
async function loadVotes(){
 const grid=$("vote-grid"); if(!grid) return;
 try{
  const {data:mine}=await supabase.from("launch_votes").select("choice").maybeSingle();
  myVote=mine?.choice||null;
  const {data:counts}=await supabase.rpc("launch_vote_counts");
  voteCounts={}; (counts||[]).forEach(r=>voteCounts[r.choice]=Number(r.votes));
 }catch(e){}
 renderVotes();
}
function renderVotes(){
 const grid=$("vote-grid"); if(!grid) return;
 const total=Object.values(voteCounts).reduce((s,n)=>s+n,0);
 grid.innerHTML=VOTE_OPTIONS.map(o=>{
  const n=voteCounts[o.slug]||0, pct=total?Math.round(n/total*100):0;
  return `<article class="vote-card${myVote===o.slug?" voted":""}"><button type="button" class="vote-cover" data-vote="${o.slug}" aria-label="Votar em ${o.title}"><img src="assets/capa-${o.slug}.jpg" alt="Capa do romance ${o.title}" loading="lazy"></button><h3>${o.title}</h3><p class="vote-author">${o.author}</p><p>${o.desc}</p><div class="vote-bar"><span style="width:${pct}%"></span></div><p class="vote-count">${n} voto${n===1?"":"s"} · ${pct}%</p><button class="btn ${myVote===o.slug?"btn-ghost":"btn-primary"}" data-vote="${o.slug}">${myVote===o.slug?"✓ Seu voto":"Votar neste"}</button></article>`;
 }).join("");
 grid.querySelectorAll("[data-vote]").forEach(b=>b.addEventListener("click",async()=>{
  if(!currentUser) return;
  grid.querySelectorAll("[data-vote]").forEach(x=>x.disabled=true);
  const {error}=await supabase.from("launch_votes").upsert({user_id:currentUser.id,choice:b.dataset.vote,updated_at:new Date().toISOString()});
  $("vote-status").textContent=error?"Não foi possível votar agora. Tente de novo.":"Voto registrado. Obrigado!";
  await loadVotes();
 }));
}
  loadVotes();
  loadCountdown();
  // Exclusivos saem da grade comum (sem duplicar) e vão para a seção
  // própria; o leitor e o player são os mesmos dos demais livros.
  renderBookGrid($("exclusive-grid"), books.filter((b) => b.exclusive));
  renderBookGrid($("books-grid"), books.filter((b) => !b.exclusive));
}

// ---- Leitor (PDF.js, sem download, sem link direto ao arquivo) ----
$("btn-back-library").addEventListener("click", () => {
  closeReader();
  renderContinue();
  showView("library");
});
$("reader-canvas").addEventListener("contextmenu", (e) => e.preventDefault());

function closeReader() {
  saveReadingProgress();
  if (readerDoc) {
    readerDoc.destroy().catch(() => {});
    readerDoc = null;
  }
  readerLoading = false;
}

async function openBook(slug) {
  const book = books.find((b) => b.slug === slug);
  if (!book) return;
  pauseAudio();
  closeReader();
  readerBookSlug = slug;
  $("reader-resume").hidden = true;
  $("reader-title").textContent = book.title;
  $("reader-author").textContent = book.author;
  $("reader-status").textContent = "Carregando o livro…";
  $("reader-status").hidden = false;
  $("reader-page").textContent = "Página — de —";
  $("btn-first-page").disabled = true;
  $("btn-prev-page").disabled = true;
  $("btn-next-page").disabled = true;
  showView("reader");
  readerLoading = true;
  try {
    const res = await callFunction("open-book", {
      method: "POST",
      body: { slug },
    });
    if (!res.url) throw new Error(MSG_BOOK_LOAD_FAIL);
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ url: res.url });
    readerDoc = await task.promise;
    readerNumPages = readerDoc.numPages;
    await loadUserProgress();
    readerPage = savedReadingPage(slug, readerNumPages);
    if (readerPage > 1) {
      const resume = $("reader-resume");
      resume.textContent = `Você parou na página ${readerPage} de ${readerNumPages} — continuando daí. A página fica salva na sua conta, em qualquer aparelho.`;
      resume.hidden = false;
    }
    readerZoom = Math.min(3, Math.max(0.75, Number(localStorage.getItem('rg-clima-letra')) || 1));
    updateZoomLabel();
    $("reader-status").hidden = true;
    await renderReaderPage();
  } catch (err) {
    readerLoading = false;
    $("reader-status").hidden = false;
    // Preserva as mensagens específicas do backend (409 livro em
    // preparação, 403 assinatura inativa); o resto cai na mensagem
    // genérica de falha de carregamento.
    const msg = err.message || "";
    if (msg === MSG_SESSION_EXPIRED) {
      $("reader-status").textContent = MSG_SESSION_EXPIRED;
      handleSessionExpired();
    } else if (
      msg.startsWith("Este livro ainda está sendo preparado") ||
      msg.startsWith("Sua assinatura não está ativa")
    ) {
      $("reader-status").textContent = msg;
    } else {
      $("reader-status").textContent = MSG_BOOK_LOAD_FAIL;
    }
  }
}

async function renderReaderPage({ save = false } = {}) {
  if (!readerDoc) return;
  readerPage = Math.min(Math.max(readerPage, 1), readerNumPages);
  $("reader-page").textContent = `Página ${readerPage} de ${readerNumPages}`;
  $("btn-first-page").disabled = readerPage <= 1;
  $("btn-prev-page").disabled = readerPage <= 1;
  $("btn-next-page").disabled = readerPage >= readerNumPages;
  if (save) saveReadingProgress();
  try {
    const page = await readerDoc.getPage(readerPage);
    const wrap = document.querySelector(".reader-canvas-wrap");
    const maxWidth = Math.min(wrap.clientWidth || 800, 900);
    const base = page.getViewport({ scale: 1 });
    const baseScale = Math.min(maxWidth / base.width, 2);
    const scale = baseScale * readerZoom;
    const viewport = page.getViewport({ scale });
    const canvas = $("reader-canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    // Com zoom, a página fica mais larga que a tela: mostra no tamanho
    // real e deixa rolar para os lados; sem zoom, volta a caber na tela.
    if (readerZoom > 1) {
      canvas.style.width = Math.floor(viewport.width) + "px";
      canvas.style.maxWidth = "none";
    } else {
      canvas.style.width = "";
      canvas.style.maxWidth = "";
    }
    updateZoomLabel();
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
    readerLoading = false;
  } catch {
    readerLoading = false;
    $("reader-status").hidden = false;
    $("reader-status").textContent = MSG_PAGE_FAIL;
  }
}

function updateZoomLabel() {
  const label = $("reader-zoom-label");
  if (label) label.textContent = Math.round(readerZoom * 100) + "%";
}

$("btn-zoom-in").addEventListener("click", () => {
  if (!readerDoc) return;
  readerZoom = Math.min(readerZoom + 0.25, 3);
  localStorage.setItem('rg-clima-letra', String(readerZoom));
  renderReaderPage();
});
$("btn-zoom-out").addEventListener("click", () => {
  if (!readerDoc) return;
  readerZoom = Math.max(readerZoom - 0.25, 0.75);
  localStorage.setItem('rg-clima-letra', String(readerZoom));
  renderReaderPage();
});


/* ---------- Clima de leitura: modo, trilha suave (WebAudio) ---------- */
(function initClima(){
  const view=$("view-reader"); if(!view) return;
  const modoSalvo=localStorage.getItem("rg-clima-modo")||"claro";
  function aplicarModo(m){
    view.dataset.clima=m; localStorage.setItem("rg-clima-modo",m);
    document.querySelectorAll("[data-clima-modo]").forEach(b=>b.classList.toggle("is-active",b.dataset.climaModo===m));
  }
  aplicarModo(["claro","sepia","noturno"].includes(modoSalvo)?modoSalvo:"claro");
  document.querySelectorAll("[data-clima-modo]").forEach(b=>b.addEventListener("click",()=>aplicarModo(b.dataset.climaModo)));
  // Trilha: acordes suaves gerados no aparelho (sem arquivo, sem download)
  let ctx=null,gain=null,timer=null,tocando=false,passo=0;
  const btn=$("btn-clima-trilha"), vol=$("clima-volume");
  if(vol) vol.value=localStorage.getItem("rg-clima-volume")||"35";
  const acordes=[[261.63,329.63,392],[220,261.63,329.63],[174.61,220,261.63],[196,246.94,293.66]];
  function nota(freq,quando,dur){
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type="sine"; o.frequency.value=freq;
    g.gain.setValueAtTime(0,quando);
    g.gain.linearRampToValueAtTime(0.16,quando+1.2);
    g.gain.linearRampToValueAtTime(0,quando+dur);
    o.connect(g).connect(gain); o.start(quando); o.stop(quando+dur+0.1);
  }
  function tocarAcorde(){
    if(!tocando||!ctx) return;
    const t=ctx.currentTime+0.05, ac=acordes[passo%4]; passo++;
    ac.forEach(f=>nota(f,t,7)); nota(ac[0]/2,t,7);
    timer=setTimeout(tocarAcorde,5600);
  }
  function parar(){ tocando=false; clearTimeout(timer); if(ctx) ctx.suspend(); if(btn){btn.textContent="Trilha suave: desligada";btn.setAttribute("aria-pressed","false");btn.classList.remove("is-active");} }
  async function alternar(){
    if(tocando){ parar(); return; }
    try{
      if(!ctx){ ctx=new (window.AudioContext||window.webkitAudioContext)(); gain=ctx.createGain(); gain.connect(ctx.destination); }
      gain.gain.value=(Number(vol?.value||35)/100)*0.35;
      await ctx.resume(); tocando=true;
      if(btn){btn.textContent="Trilha suave: ligada";btn.setAttribute("aria-pressed","true");btn.classList.add("is-active");}
      tocarAcorde();
    }catch{ if(btn) btn.textContent="Trilha suave: indisponível neste aparelho"; }
  }
  btn?.addEventListener("click",alternar);
  vol?.addEventListener("input",()=>{ localStorage.setItem("rg-clima-volume",vol.value); if(gain) gain.gain.value=(Number(vol.value)/100)*0.35; });
  $("btn-back-library")?.addEventListener("click",parar);
  document.addEventListener("visibilitychange",()=>{ if(document.hidden&&tocando) parar(); });
})();

$("btn-first-page").addEventListener("click", () => {
  if (readerDoc && readerPage > 1) {
    readerPage = 1;
    $("reader-resume").hidden = true;
    // save: true grava a página 1 na conta (user_progress) e neste
    // aparelho, então o livro não reabre onde estava antes.
    renderReaderPage({ save: true });
  }
});
$("btn-prev-page").addEventListener("click", () => {
  if (readerDoc && readerPage > 1) {
    readerPage -= 1;
    renderReaderPage({ save: true });
  }
});
$("btn-next-page").addEventListener("click", () => {
  if (readerDoc && readerPage < readerNumPages) {
    readerPage += 1;
    renderReaderPage({ save: true });
  }
});
let resizeTimer = null;
window.addEventListener("resize", () => {
  if (!$("view-reader").hidden && readerDoc && !readerLoading) {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderReaderPage, 200);
  }
});

// ---- Player de áudio ("Ouvir", capítulo a capítulo, sem download) ----
//
// Mesmo mecanismo dos livros: a signed URL temporária de cada capítulo
// vem da Edge Function open-audio (POST {slug, chapter} -> {url}), que
// confere a assinatura no servidor antes de assinar o objeto do
// armazenamento privado (bucket `audios` do Supabase ou Backblaze B2,
// conforme o `bucket` do livro no CATALOG). O frontend nunca monta
// caminho de arquivo nem oferece download: só toca a URL recebida no <audio> com controles
// próprios. A URL é pedida sob demanda (ao dar play / trocar de
// capítulo) e renovada uma vez se expirar no meio da escuta.

function hasAudio(book) {
  return Boolean(book?.audio?.chapters?.length);
}

function fmtDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function audioEl() {
  return $("audio-element");
}

function audioChapters() {
  return audioBook?.audio?.chapters || [];
}

function currentChapter() {
  return audioChapters()[audioChapterIndex] || null;
}

// Onde parou: conta (user_progress) + cópia local neste aparelho.
function audioProgressKey(slug) {
  return `rgplus_audio_progress:${currentUser?.id || "anon"}:${slug}`;
}

function loadAudioProgress(book) {
  const fallback = { chapterIndex: 0, time: 0, speed: 1 };
  try {
    const saved = newerProgress(
      progressByKey.get(progressKey("audio", book.slug)), localProgress("audio", book.slug));
    if (!saved) return fallback;
    const chapters = book.audio.chapters;
    let idx = chapters.findIndex((c) => c.id === (saved.chapterId || saved.chapter_id));
    if (idx < 0) idx = Math.min(Math.max(Number(saved.chapterIndex ?? saved.chapter_index) || 0, 0), chapters.length - 1);
    const duration = chapters[idx].duration || 0;
    const time = Math.min(Math.max(Number(saved.time ?? saved.time_seconds) || 0, 0), duration);
    const speed = [1, 1.25, 1.5].includes(Number(saved.speed)) ? Number(saved.speed) : 1;
    // Parou colado no fim do capítulo: recomeça o capítulo do início
    // (o avanço automático já cuidou de quem ouviu até o fim).
    return { chapterIndex: idx, time: duration && time > duration - 3 ? 0 : time, speed };
  } catch {
    return fallback;
  }
}

function saveAudioProgress(force = false) {
  if (!audioBook || !currentChapter() || audioFinished) return;
  const el = audioEl();
  const loaded = audioLoadedChapterId === currentChapter().id;
  const time = loaded && Number.isFinite(el.currentTime) ? el.currentTime : audioPendingStart;
  try {
    const payload = {
      chapterId: currentChapter().id,
      chapterIndex: audioChapterIndex,
      time: Math.floor(time || 0),
      speed: el.playbackRate || 1,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(audioProgressKey(audioBook.slug), JSON.stringify(payload));
    pushProgressRemote("audio", audioBook.slug, payload, force);
  } catch {
    // localStorage cheio/indisponível: a escuta segue, só não lembra.
  }
}

function clearAudioProgress(book) {
  try {
    localStorage.removeItem(audioProgressKey(book.slug));
  } catch {
    // idem acima
  }
  deleteProgressRemote("audio", book.slug);
}

function setAudioStatus(message) {
  const box = $("audio-status");
  box.textContent = message || "";
  box.hidden = !message;
}

function updatePlayButton() {
  const el = audioEl();
  const playing = el && !el.paused && !el.ended;
  const btn = $("btn-audio-play");
  btn.textContent = audioLoading ? "Carregando…" : playing ? "❚❚ Pausar" : "▶ Ouvir";
  btn.setAttribute("aria-label", playing ? "Pausar" : "Ouvir");
  btn.disabled = audioLoading;
}

function updateSpeedButtons() {
  const rate = audioEl().playbackRate || 1;
  document.querySelectorAll(".audio-speed-btn").forEach((b) => {
    b.classList.toggle("is-active", Number(b.dataset.speed) === rate);
  });
}

function chapterDuration(chapter) {
  const el = audioEl();
  if (
    chapter &&
    audioLoadedChapterId === chapter.id &&
    Number.isFinite(el.duration) &&
    el.duration > 0
  ) {
    return el.duration;
  }
  return chapter?.duration || 0;
}

function updateProgressUI() {
  const chapter = currentChapter();
  if (!chapter) return;
  const el = audioEl();
  const loaded = audioLoadedChapterId === chapter.id;
  const duration = chapterDuration(chapter);
  const current = loaded && Number.isFinite(el.currentTime) ? el.currentTime : audioPendingStart;
  $("audio-time-current").textContent = fmtDuration(current);
  $("audio-time-duration").textContent = fmtDuration(duration);
  if (!audioSeeking) {
    $("audio-seek").value = duration > 0 ? String(Math.round((current / duration) * 1000)) : "0";
  }
  $("audio-chapter-now").textContent = chapter.label;
}

function renderChapterList() {
  const list = $("audio-chapters");
  list.innerHTML = "";
  const el = audioEl();
  const playing = el && !el.paused && !el.ended;
  audioChapters().forEach((chapter, i) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "audio-chapter" + (i === audioChapterIndex ? " is-active" : "");
    btn.innerHTML =
      `<span class="audio-chapter-label">${i === audioChapterIndex ? (playing ? "❚❚ " : "▶ ") : ""}${escapeHtml(chapter.label)}</span>` +
      `<span class="audio-chapter-duration">${fmtDuration(chapter.duration)}</span>`;
    btn.addEventListener("click", () => {
      if (i === audioChapterIndex && audioLoadedChapterId === chapter.id) {
        toggleAudio(); // mesmo capítulo: pausa/continua de onde está
      } else if (i === audioChapterIndex) {
        playAudio(); // capítulo retomado, ainda sem URL: continua de onde parou
      } else {
        selectChapter(i, { startAt: 0, autoplay: true });
      }
    });
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function updateMediaSession() {
  try {
    if (!("mediaSession" in navigator) || !audioBook || !currentChapter()) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${currentChapter().label} — ${audioBook.title}`,
      artist: audioBook.author,
      album: "Romance Gay+",
      artwork: [{ src: `assets/capa-${audioBook.slug}.jpg`, type: "image/jpeg" }],
    });
    navigator.mediaSession.setActionHandler("play", () => playAudio());
    navigator.mediaSession.setActionHandler("pause", () => pauseAudio());
    navigator.mediaSession.setActionHandler("seekbackward", () => skipAudio(-15));
    navigator.mediaSession.setActionHandler("seekforward", () => skipAudio(15));
  } catch {
    // Media Session é enfeite (tela bloqueada); sem ela, o player segue.
  }
}

async function fetchChapterUrl(chapter) {
  const res = await callFunction("open-audio", {
    method: "POST",
    body: { slug: audioBook.slug, chapter: chapter.id },
  });
  if (!res.url) throw new Error(MSG_AUDIO_FAIL);
  return res.url;
}

// Pede a signed URL do capítulo atual se ainda não estiver carregada.
async function ensureChapterLoaded() {
  const chapter = currentChapter();
  if (!chapter) throw new Error(MSG_AUDIO_FAIL);
  if (audioLoadedChapterId === chapter.id && audioEl().src) return;
  const url = await fetchChapterUrl(chapter);
  const el = audioEl();
  const rate = el.playbackRate || 1;
  el.src = url;
  el.playbackRate = rate;
  audioLoadedChapterId = chapter.id;
  // audioPendingStart é aplicado no evento loadedmetadata.
}

function audioErrorMessage(err) {
  const msg = err?.message || "";
  if (
    msg.startsWith("Este livro ainda está sendo preparado") ||
    msg.startsWith("Sua assinatura não está ativa") ||
    msg.startsWith("Este áudio ainda está sendo preparado")
  ) {
    return msg;
  }
  return MSG_AUDIO_FAIL;
}

async function playAudio() {
  if (!audioBook || audioLoading) return;
  audioFinished = false;
  audioWantPlay = true;
  setAudioStatus(null);
  audioLoading = true;
  updatePlayButton();
  try {
    await ensureChapterLoaded();
    await audioEl().play();
  } catch (err) {
    if (err?.message === MSG_SESSION_EXPIRED) {
      setAudioStatus(MSG_SESSION_EXPIRED);
      handleSessionExpired();
    } else if (err?.name !== "AbortError") {
      // AbortError = play interrompido por pausa/troca de capítulo: normal.
      setAudioStatus(audioErrorMessage(err));
    }
  } finally {
    audioLoading = false;
    updatePlayButton();
    renderChapterList();
  }
}

function pauseAudio() {
  audioWantPlay = false;
  const el = audioEl();
  if (el && !el.paused) el.pause();
  saveAudioProgress();
  if (audioBook) {
    updatePlayButton();
    renderChapterList();
  }
}

function toggleAudio() {
  const el = audioEl();
  if (el && !el.paused && !el.ended) pauseAudio();
  else playAudio();
}

function skipAudio(deltaSeconds) {
  const chapter = currentChapter();
  if (!chapter) return;
  const el = audioEl();
  const duration = chapterDuration(chapter);
  if (audioLoadedChapterId === chapter.id && Number.isFinite(el.currentTime)) {
    el.currentTime = Math.min(Math.max(el.currentTime + deltaSeconds, 0), duration || el.currentTime + deltaSeconds);
  } else {
    audioPendingStart = Math.min(Math.max(audioPendingStart + deltaSeconds, 0), duration || audioPendingStart);
  }
  updateProgressUI();
  saveAudioProgress();
}

async function selectChapter(index, { startAt = 0, autoplay = false } = {}) {
  const chapters = audioChapters();
  if (!chapters.length) return;
  audioFinished = false;
  audioChapterIndex = Math.min(Math.max(index, 0), chapters.length - 1);
  audioPendingStart = Math.max(0, startAt || 0);
  if (audioLoadedChapterId !== currentChapter().id) {
    // Outro capítulo: solta a URL anterior (pode até já ter expirado);
    // a nova só é pedida no play, sob demanda.
    const el = audioEl();
    const rate = el.playbackRate || 1;
    el.pause();
    el.removeAttribute("src");
    el.load();
    el.playbackRate = rate; // trocar o src zera a velocidade em alguns navegadores
    audioLoadedChapterId = null;
  }
  setAudioStatus(null);
  updateProgressUI();
  updatePlayButton();
  renderChapterList();
  updateMediaSession();
  saveAudioProgress();
  if (autoplay) await playAudio();
}

function openAudio(slug) {
  const book = books.find((b) => b.slug === slug);
  if (!book || !hasAudio(book)) return;
  closeReader();
  const sameBook = audioBook?.slug === slug;
  audioBook = book;
  $("audio-cover").src = `assets/capa-${book.slug}.jpg`;
  $("audio-cover").alt = `Capa do romance ${book.title}`;
  $("audio-title").textContent = book.title;
  $("audio-author").textContent = book.author;
  showView("audio");

  if (sameBook && audioLoadedChapterId) {
    // Já estava neste livro: mantém capítulo/posição atuais.
    $("audio-resume").hidden = true;
    updateProgressUI();
    updatePlayButton();
    renderChapterList();
    return;
  }

  const saved = loadAudioProgress(book);
  audioEl().playbackRate = saved.speed;
  updateSpeedButtons();
  const resume = $("audio-resume");
  if (saved.chapterIndex > 0 || saved.time > 5) {
    resume.textContent =
      `Você parou em ${book.audio.chapters[saved.chapterIndex].label}, ` +
      `aos ${fmtDuration(saved.time)}. Toque em Ouvir para continuar de onde parou.`;
    resume.hidden = false;
  } else {
    resume.hidden = true;
  }
  selectChapter(saved.chapterIndex, { startAt: saved.time, autoplay: false });
}

// URL assinada expirada no meio da escuta: pede outra e volta ao mesmo
// ponto. Trava de 15 s entre renovações para não entrar em loop se o
// problema for outro (sem internet, arquivo ausente etc.).
async function renewExpiredUrl() {
  const chapter = currentChapter();
  if (!audioBook || !chapter || !audioLoadedChapterId) return;
  const now = Date.now();
  if (now - audioLastRenewAt < 15000) {
    setAudioStatus(MSG_AUDIO_FAIL);
    return;
  }
  audioLastRenewAt = now;
  const el = audioEl();
  const position = Number.isFinite(el.currentTime) && el.currentTime > 0
    ? el.currentTime
    : audioPendingStart;
  audioLoadedChapterId = null;
  audioPendingStart = position;
  setAudioStatus("Reconectando o áudio…");
  try {
    await ensureChapterLoaded();
    setAudioStatus(null);
    if (audioWantPlay) await el.play();
  } catch (err) {
    if (err?.message === MSG_SESSION_EXPIRED) {
      setAudioStatus(MSG_SESSION_EXPIRED);
      handleSessionExpired();
    } else {
      setAudioStatus(audioErrorMessage(err));
    }
  } finally {
    updatePlayButton();
    renderChapterList();
  }
}

$("btn-back-library-audio").addEventListener("click", () => {
  pauseAudio();
  saveAudioProgress(true);
  renderContinue();
  showView("library");
});
$("btn-audio-play").addEventListener("click", toggleAudio);
$("btn-audio-back15").addEventListener("click", () => skipAudio(-15));
$("btn-audio-fwd15").addEventListener("click", () => skipAudio(15));
document.querySelectorAll(".audio-speed-btn").forEach((b) => {
  b.addEventListener("click", () => {
    audioEl().playbackRate = Number(b.dataset.speed) || 1;
    updateSpeedButtons();
    saveAudioProgress();
  });
});
$("audio-element").addEventListener("contextmenu", (e) => e.preventDefault());

let audioLastSaveAt = 0;
audioEl().addEventListener("timeupdate", () => {
  updateProgressUI();
  const now = Date.now();
  if (now - audioLastSaveAt > 5000) {
    audioLastSaveAt = now;
    saveAudioProgress();
  }
});
audioEl().addEventListener("loadedmetadata", () => {
  const el = audioEl();
  if (audioPendingStart > 0 && Number.isFinite(el.duration)) {
    el.currentTime = Math.min(audioPendingStart, Math.max(el.duration - 1, 0));
  }
  audioPendingStart = 0;
  updateProgressUI();
});
audioEl().addEventListener("play", () => {
  $("audio-resume").hidden = true;
  updatePlayButton();
  renderChapterList();
});
audioEl().addEventListener("pause", () => {
  saveAudioProgress(true);
  updatePlayButton();
  renderChapterList();
});
audioEl().addEventListener("ended", () => {
  audioWantPlay = false;
  const chapters = audioChapters();
  if (audioChapterIndex < chapters.length - 1) {
    selectChapter(audioChapterIndex + 1, { startAt: 0, autoplay: true });
  } else {
    // Terminou o livro: limpa a memória para a próxima escuta começar
    // do Prólogo.
    audioFinished = true;
    if (audioBook) clearAudioProgress(audioBook);
    audioPendingStart = 0;
    setAudioStatus("Você terminou este romance em áudio. 💗");
    updateProgressUI();
    updatePlayButton();
    renderChapterList();
  }
});
audioEl().addEventListener("error", () => {
  if (audioLoadedChapterId) renewExpiredUrl();
});

// Barra de progresso: arrastar mostra o tempo; soltar pula para lá.
$("audio-seek").addEventListener("input", (e) => {
  audioSeeking = true;
  const chapter = currentChapter();
  const duration = chapterDuration(chapter);
  $("audio-time-current").textContent = fmtDuration((Number(e.target.value) / 1000) * duration);
});
$("audio-seek").addEventListener("change", (e) => {
  audioSeeking = false;
  const chapter = currentChapter();
  if (!chapter) return;
  const duration = chapterDuration(chapter);
  const target = (Number(e.target.value) / 1000) * duration;
  const el = audioEl();
  if (audioLoadedChapterId === chapter.id) {
    el.currentTime = target;
  } else {
    audioPendingStart = target;
  }
  updateProgressUI();
  saveAudioProgress();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) { saveAudioProgress(true); saveReadingProgress(); }
});
window.addEventListener("beforeunload", () => { saveAudioProgress(true); saveReadingProgress(); });

// ---- Perfil ----
function loadProfileView() {
  hideProfileMessages();
  $("profile-email").textContent = currentProfile?.email || currentUser?.email || "";
  $("profile-name").value = currentProfile?.name || "";
  $("password-current").value = "";
  $("password-new").value = "";
}
function hideProfileMessages() {
  $("profile-error").hidden = true;
  $("profile-ok").hidden = true;
}
function showProfileError(msg) {
  $("profile-error").textContent = msg;
  $("profile-error").hidden = false;
  $("profile-ok").hidden = true;
}
function showProfileOk(msg) {
  $("profile-ok").textContent = msg;
  $("profile-ok").hidden = false;
  $("profile-error").hidden = true;
}

$("form-name").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideProfileMessages();
  const name = $("profile-name").value.trim();
  if (name.length < 2) return showProfileError(MSG_NAME_MIN);
  try {
    const { error } = await supabase
      .from("profiles")
      .update({ name })
      .eq("id", currentUser.id);
    if (error) throw new Error(error.message);
    await supabase.auth.updateUser({ data: { name } }).catch(() => {});
    currentProfile.name = name;
    showProfileOk("Nome atualizado.");
  } catch (err) {
    if (String(err.message).includes("JWT") || String(err.message).includes("expired")) {
      handleSessionExpired();
    } else {
      showProfileError(err.message || "Não foi possível salvar o nome. Tente de novo.");
    }
  }
});

$("form-password").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideProfileMessages();
  const current = $("password-current").value;
  const next = $("password-new").value;
  if (next.length < 8) return showProfileError(MSG_PASSWORD_MIN);
  try {
    // Confere a senha atual entrando de novo com ela.
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: currentUser.email,
      password: current,
    });
    if (signInError) return showProfileError(MSG_WRONG_CURRENT_PASSWORD);
    const { error } = await supabase.auth.updateUser({ password: next });
    if (error) throw new Error(error.message);
    $("password-current").value = "";
    $("password-new").value = "";
    showProfileOk("Senha trocada.");
  } catch (err) {
    if (String(err.message).includes("JWT") || String(err.message).includes("expired")) {
      handleSessionExpired();
    } else {
      showProfileError(err.message || "Não foi possível trocar a senha. Tente de novo.");
    }
  }
});

// ---- Administração ----
const STATUS_LABELS = {
  authorized: { text: "Ativa", cls: "seal--ok" },
  paused: { text: "Pausada", cls: "seal--warn" },
  cancelled: { text: "Cancelada", cls: "seal--off" },
  pending: { text: "Pendente", cls: "seal--warn" },
};

async function loadAdmin() {
  if (!currentProfile?.is_admin) {
    $("admin-restricted").hidden = false;
    $("admin-panels").hidden = true;
    return;
  }
  $("admin-restricted").hidden = true;
  $("admin-panels").hidden = false;
  $("admin-error").hidden = true;
  await Promise.all([
    loadAdminStats(),
    loadAdminAccounts(),
    loadAutomationAndPaid(),
  ]);
}


// Gráficos do admin (barras em CSS, sem biblioteca externa).
function renderBarChart(el, rows, emptyMsg) {
  // rows: [{label, value, cls}] já ordenadas
  el.innerHTML = "";
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (max === 0) {
    el.innerHTML = `<p class="fineprint">${emptyMsg}</p>`;
    return;
  }
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "chart-row";
    const pct = Math.max(2, Math.round((r.value / max) * 100));
    row.innerHTML =
      `<span class="chart-label">${escapeHtml(r.label)}</span>` +
      `<span class="chart-track"><span class="chart-bar ${r.cls || ""}" style="width:${pct}%"></span></span>` +
      `<span class="chart-value">${r.value}</span>`;
    el.appendChild(row);
  }
}

function renderSeriesChart(el, series) {
  el.innerHTML = "";
  const rows = Array.isArray(series) ? series : [];
  const max = Math.max(0, ...rows.flatMap((d) => [d.readings || 0, d.listenings || 0]));
  if (max === 0) {
    el.innerHTML = `<p class="fineprint">Sem leituras nem escutas nos últimos 14 dias. O gráfico aparece assim que os membros começarem.</p>`;
    return;
  }
  const wrap = document.createElement("div");
  wrap.className = "chart-cols";
  for (const d of rows) {
    const col = document.createElement("div");
    col.className = "chart-col";
    const rh = Math.round(((d.readings || 0) / max) * 100);
    const lh = Math.round(((d.listenings || 0) / max) * 100);
    const day = String(d.date || "").slice(8, 10);
    col.innerHTML =
      `<span class="chart-col-bars">` +
      `<span class="chart-col-bar chart-bar--read" style="height:${rh}%" title="${d.readings || 0} leituras"></span>` +
      `<span class="chart-col-bar chart-bar--listen" style="height:${lh}%" title="${d.listenings || 0} escutas"></span>` +
      `</span><span class="chart-col-day">${escapeHtml(day)}</span>`;
    wrap.appendChild(col);
  }
  el.appendChild(wrap);
}

async function loadAdminStats() {
  try {
    const s = await callFunction("admin-stats", { method: "GET" });
    $("stat-total-members").textContent = s.totalMembers ?? 0;
    $("stat-members-month").textContent = s.membersThisMonth ?? 0;
    const growth = s.growth;
    $("stat-growth").textContent =
      typeof growth === "number"
        ? `${growth > 0 ? "+" : ""}${growth.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
        : "—";
    $("stat-total-readings").textContent = s.totalReadings ?? 0;
    $("stat-readings-month").textContent = s.readingsThisMonth ?? 0;
    $("stat-revenue").textContent = fmtBRL(
      s.estimatedMonthlyRevenue ?? (s.totalMembers ?? 0) * MONTHLY_PRICE,
    );
    $("stat-most-read").textContent = s.mostRead
      ? `${s.mostRead.title} — ${s.mostRead.author} (${s.mostRead.readings} leitura${s.mostRead.readings === 1 ? "" : "s"})`
      : MSG_NO_READINGS;
    const ranking = $("stat-ranking");
    ranking.innerHTML = "";
    const items = Array.isArray(s.ranking) ? s.ranking : [];
    if (items.length === 0) {
      ranking.innerHTML = `<li>${MSG_NO_READINGS}</li>`;
    } else {
      for (const item of items) {
        const li = document.createElement("li");
        li.innerHTML = `${escapeHtml(item.title)} — ${escapeHtml(item.author)} <span class="rank-count">(${item.readings} leitura${item.readings === 1 ? "" : "s"})</span>`;
        ranking.appendChild(li);
      }
    }
    $("stat-total-listenings").textContent = s.totalListenings ?? 0;
    $("stat-listenings-month").textContent = s.listeningsThisMonth ?? 0;
    $("stat-most-listened").textContent = s.mostListened
      ? `${s.mostListened.title} — ${s.mostListened.author} (${s.mostListened.listenings} capítulo${s.mostListened.listenings === 1 ? "" : "s"} ouvido${s.mostListened.listenings === 1 ? "" : "s"})`
      : MSG_NO_LISTENINGS;
    const audioRanking = $("stat-audio-ranking");
    audioRanking.innerHTML = "";
    const audioItems = Array.isArray(s.audioRanking) ? s.audioRanking : [];
    if (audioItems.length === 0) {
      audioRanking.innerHTML = `<li>${MSG_NO_LISTENINGS}</li>`;
    } else {
      for (const item of audioItems) {
        const li = document.createElement("li");
        li.innerHTML = `${escapeHtml(item.title)} — ${escapeHtml(item.author)} <span class="rank-count">(${item.listenings} capítulo${item.listenings === 1 ? "" : "s"} ouvido${item.listenings === 1 ? "" : "s"})</span>`;
        audioRanking.appendChild(li);
      }
    }
    renderSeriesChart($("chart-series"), s.series);
    renderBarChart($("chart-reading"),
      items.slice(0, 10).map((i) => ({ label: i.title, value: i.readings, cls: "chart-bar--read" })),
      MSG_NO_READINGS);
    renderBarChart($("chart-audio"),
      audioItems.slice(0, 10).map((i) => ({ label: i.title, value: i.listenings, cls: "chart-bar--listen" })),
      MSG_NO_LISTENINGS);
    // Contador da biblioteca: conta só os livros do CATALOG (30). A tabela
    // books pode ter linhas fora do catálogo (ex.: Amor por Hora, guardado
    // de propósito) com files_ready = true — elas não entram na conta,
    // senão o painel mostra "31 de 30".
    const totalBooks = books.length || CATALOG.length;
    const readyBooks = books.length
      ? books.filter((b) => b.files_ready).length
      : Math.min(s.booksReady ?? 0, totalBooks);
    $("stat-books-ready").textContent =
      `Livros da biblioteca prontos para ler online: ${readyBooks} de ${totalBooks} livros`;
  } catch (err) {
    if (err.message === MSG_SESSION_EXPIRED) return handleSessionExpired();
    $("admin-error").textContent =
      err.message || "Não foi possível carregar as estatísticas.";
    $("admin-error").hidden = false;
  }
}

async function loadAdminAccounts() {
  try {
    const res = await callFunction("admin-accounts", { method: "GET" });
    const list = $("accounts-list");
    list.innerHTML = "";
    const accounts = Array.isArray(res.accounts) ? res.accounts : [];
    $("accounts-empty").hidden = accounts.length > 0;
    for (const a of accounts) {
      const li = document.createElement("li");
      li.innerHTML = `
        <span class="account-email">${escapeHtml(a.email)}</span>
        ${a.is_admin ? `<span class="seal seal--admin">Administrador</span>` : ""}
        <span class="account-name">${escapeHtml(a.name || "")}</span>
        <span class="account-meta">Criada em ${escapeHtml(fmtDateTime(a.created_at))}</span>`;
      list.appendChild(li);
    }
  } catch (err) {
    if (err.message === MSG_SESSION_EXPIRED) return handleSessionExpired();
    $("admin-error").textContent =
      err.message || "Não foi possível carregar as contas criadas.";
    $("admin-error").hidden = false;
  }
}

// Assinantes pagos + status da automação.
//
// As tabelas subscribers e sync_state NÃO têm policy de leitura para o
// cliente (ver README): a única via é a Edge Function admin-subscribers
// (GET, só admin), que devolve {sync, subscribers}. Nenhuma leitura
// direta dessas tabelas pelo navegador.
async function loadAutomationAndPaid() {
  let payload = null;
  try {
    payload = await callFunction("admin-subscribers", { method: "GET" });
  } catch (err) {
    if (err.message === MSG_SESSION_EXPIRED) return handleSessionExpired();
    $("admin-error").textContent =
      err.message || "Não foi possível carregar os assinantes pagos.";
    $("admin-error").hidden = false;
  }

  const syncRow = payload?.sync || null;
  if (syncRow) {
    if (syncRow.token_configured && syncRow.last_success_at) {
      $("sync-status").textContent = "Automação ligada.";
    } else if (syncRow.token_configured) {
      $("sync-status").textContent =
        "Token configurado, mas ainda sem nenhuma sincronização bem-sucedida.";
    } else {
      $("sync-status").textContent = "Automação desligada.";
    }
    $("sync-last").textContent =
      `Última sincronização: ${fmtDateTime(syncRow.last_success_at || syncRow.last_attempt_at)}.`;
    if (syncRow.last_error) {
      $("sync-note").textContent = `Último erro da sincronização: ${syncRow.last_error}`;
      $("sync-note").hidden = false;
    } else {
      $("sync-note").hidden = true;
    }
  } else {
    $("sync-status").textContent =
      "Não foi possível verificar o status da automação por aqui.";
    const saved = localStorage.getItem(LAST_SYNC_KEY);
    $("sync-last").textContent = saved
      ? `Última sincronização: ${fmtDateTime(saved)}.`
      : "Última sincronização: —";
    $("sync-note").hidden = true;
  }

  renderPaidList(payload ? payload.subscribers : null);
}

function renderPaidList(rows) {
  const list = $("paid-list");
  list.innerHTML = "";
  const items = Array.isArray(rows) ? rows : [];
  $("paid-title").textContent = `Assinantes pagos (${items.length})`;
  $("paid-empty").hidden = items.length > 0;
  if (items.length === 0) {
    $("paid-empty").textContent = MSG_NO_PAID;
    return;
  }
  for (const s of items) {
    const label = STATUS_LABELS[s.status] || { text: s.status, cls: "seal--off" };
    const li = document.createElement("li");
    li.innerHTML = `
      <span class="account-email">${escapeHtml(s.email)}</span>
      <span class="seal ${label.cls}">${escapeHtml(label.text)}</span>
      <span class="account-meta">Sincronizado em ${escapeHtml(fmtDateTime(s.last_synced_at))}</span>
      ${s.mp_preapproval_id ? `<span class="account-meta">Assinatura MP: ${escapeHtml(s.mp_preapproval_id)}</span>` : ""}`;
    list.appendChild(li);
  }
}

$("btn-sync").addEventListener("click", async () => {
  const btn = $("btn-sync");
  const result = $("sync-result");
  result.hidden = true;
  btn.disabled = true;
  btn.textContent = "Sincronizando…";
  try {
    const res = await callFunction("sync-mercadopago", { method: "POST", body: {} });
    const syncedAt = res.syncedAt || new Date().toISOString();
    localStorage.setItem(LAST_SYNC_KEY, syncedAt);
    result.textContent =
      `Sincronização concluída: ${res.total ?? 0} assinante(s) na lista de pagos.`;
    result.hidden = false;
    await Promise.all([loadAdminStats(), loadAutomationAndPaid()]);
  } catch (err) {
    if (err.message === MSG_SESSION_EXPIRED) return handleSessionExpired();
    result.textContent = err.message || "A sincronização falhou. Tente de novo.";
    result.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Sincronizar agora";
  }
});

// ---- Inicialização ----
(async function init() {
  if (!CONFIGURED) {
    showAuthError(
      "Área de membros em configuração. Volte em instantes.",
      false,
    );
    return;
  }
  if (!window.supabase) {
    // Fallback: o jsDelivr devolveu 403 intermitente durante a construção;
    // tenta o mesmo arquivo no unpkg antes de desistir.
    try {
      await loadScript(
        "https://unpkg.com/@supabase/supabase-js@2.43.4/dist/umd/supabase.js",
      );
    } catch {
      // segue para o erro abaixo
    }
  }
  if (!window.supabase) {
    showAuthError(
      "Não foi possível carregar a área de membros. Verifique sua conexão e recarregue a página.",
      false,
    );
    return;
  }
  supabase = window.supabase.createClient(
    cfg.SUPABASE_URL,
    cfg.SUPABASE_ANON_KEY,
  );
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      recoveryMode = true;
      currentUser = null;
      $("topbar").hidden = true;
      showView("auth");
      showResetForm();
      return;
    }
    if (!session && currentUser && !recoveryMode) handleSessionExpired();
  });
  await enterApp();
  if (!recoveryMode && initialHash.get("error")) {
    // Link de e-mail expirado ou já usado (confirmação ou recuperação).
    window.history.replaceState(null, "", window.location.pathname);
    setTab("login");
    showAuthError(
      "Este link do e-mail expirou ou já foi usado. Se era para trocar a senha, toque em \u201cEsqueceu a senha?\u201d e peça um link novo.",
      false,
    );
  }
})();
