// functions/_shared/cors.ts
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
  });
}
function errorResponse(message, status = 400) {
  return jsonResponse({ ok: false, error: message }, status);
}
function handleOptions(req) {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  return null;
}

// functions/_shared/auth.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
function getSupabaseUrl() {
  const url = Deno.env.get("SUPABASE_URL");
  if (!url) throw new Error("SUPABASE_URL n\xE3o configurada no servidor.");
  return url;
}
function getServiceClient() {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY n\xE3o configurada no servidor.");
  }
  return createClient(getSupabaseUrl(), key, {
    auth: { persistSession: false }
  });
}
function getUserClient(authHeader) {
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY n\xE3o configurada no servidor.");
  return createClient(getSupabaseUrl(), anonKey, {
    global: {
      headers: authHeader ? { Authorization: authHeader } : {}
    },
    auth: { persistSession: false }
  });
}
async function getAuthedUser(req) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return null;
  const client = getUserClient(authHeader);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { user: { id: data.user.id, email: data.user.email }, client };
}
async function isAdmin(client) {
  const { data, error } = await client.rpc("is_admin");
  if (error) return false;
  return data === true;
}

// functions/admin-stats/index.ts
var SAO_PAULO_TZ = "America/Sao_Paulo";
var MONTHLY_PRICE = 9.9;
var CATALOG_SLUGS = [
  "a-melhor-idade-para-amar",
  "a-parte-de-mim-que-faltava",
  "a-sociedade-dos-desejos",
  "entre-quatro",
  "amor-em-tempo-de-carnaval",
  "o-ultimo-segredo-de-nos-dois",
  "colecionador-de-encontros",
  "desejo-proibido",
  "do-odio-ao-desejo",
  "entre-dois-espelhos",
  "entre-o-vento-e-o-mar",
  "mare-de-desejo",
  "naufragos-do-destino",
  "nosso-segredo",
  "o-amor-que-eu-escondia",
  "o-amor-que-nao-podemos-viver",
  "o-jogo-da-pegacao",
  "o-preco-da-lealdade",
  "o-reino-dos-tres-reis",
  "o-terceiro-de-nos-dois",
  "entre-tres-desejos",
  "o-verao-de-nos-tres",
  "onde-o-amor-cabe-em-tres",
  "pecado-e-redencao",
  "quando-nossos-corpos-mentem",
  "rivais-na-pista",
  "terra-a-vista",
  "tres-homens-e-uma-cama",
  "um-amor-de-peso"
];
function monthWindow(year, month) {
  const pad = (n) => String(n).padStart(2, "0");
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: `${year}-${pad(month)}-01T00:00:00-03:00`,
    end: `${nextYear}-${pad(nextMonth)}-01T00:00:00-03:00`
  };
}
function currentYearMonthSP(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TZ,
    year: "numeric",
    month: "numeric"
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return { year, month };
}
Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "GET") {
    return errorResponse("M\xE9todo n\xE3o permitido. Use GET.", 405);
  }
  const authed = await getAuthedUser(req);
  if (!authed) {
    return errorResponse("Sess\xE3o inv\xE1lida. Fa\xE7a login de novo.", 401);
  }
  if (!await isAdmin(authed.client)) {
    return errorResponse("Acesso restrito ao administrador.", 403);
  }
  const supabase = getServiceClient();
  const { data: adminRows, error: adminError } = await supabase.from("profiles").select("id").eq("is_admin", true);
  if (adminError) throw new Error(`Falha ao ler administradores: ${adminError.message}`);
  const adminIds = (adminRows ?? []).map((r) => r.id);
  const adminIdSet = new Set(adminIds);
  const now = /* @__PURE__ */ new Date();
  const { year, month } = currentYearMonthSP(now);
  const thisMonth = monthWindow(year, month);
  const lastMonth = month === 1 ? monthWindow(year - 1, 12) : monthWindow(year, month - 1);
  const countIn = async (table, start, end) => {
    let query = supabase.from(table).select("id", { count: "exact", head: true });
    if (table === "profiles") query = query.eq("is_admin", false);
    else if (adminIds.length > 0) {
      query = query.not("user_id", "in", `(${adminIds.join(",")})`);
    }
    if (start) query = query.gte("created_at", start);
    if (end) query = query.lt("created_at", end);
    const { count, error } = await query;
    if (error) throw new Error(`Falha ao contar ${table}: ${error.message}`);
    return count ?? 0;
  };
  const [
    totalMembers,
    membersThisMonth,
    membersLastMonth,
    totalReadings,
    readingsThisMonth,
    booksReady
  ] = await Promise.all([
    countIn("profiles"),
    countIn("profiles", thisMonth.start, thisMonth.end),
    countIn("profiles", lastMonth.start, lastMonth.end),
    countIn("reading_events"),
    countIn("reading_events", thisMonth.start, thisMonth.end),
    supabase.from("books").select("id", { count: "exact", head: true }).eq("files_ready", true).in("slug", CATALOG_SLUGS).then(({ count, error }) => {
      if (error) throw new Error(`Falha ao contar books: ${error.message}`);
      return count ?? 0;
    })
  ]);
  const growth = membersLastMonth === 0 ? membersThisMonth > 0 ? 100 : 0 : Math.round((membersThisMonth - membersLastMonth) / membersLastMonth * 1e3) / 10;
  const { data: books, error: booksError } = await supabase.from("books").select("slug, title, author").in("slug", CATALOG_SLUGS);
  if (booksError) throw new Error(`Falha ao ler books: ${booksError.message}`);
  const bookInfo = new Map(
    (books ?? []).map((b) => [
      b.slug,
      b
    ])
  );
  const aggregate = async (table) => {
    const counts = /* @__PURE__ */ new Map();
    const pageSize = 1e3;
    let from = 0;
    for (; ; ) {
      const { data, error } = await supabase.from(table).select("book_slug, user_id").range(from, from + pageSize - 1);
      if (error) throw new Error(`Falha ao ler ${table}: ${error.message}`);
      for (const row of data ?? []) {
        if (adminIdSet.has(row.user_id)) continue;
        const slug = row.book_slug;
        if (!CATALOG_SLUGS.includes(slug)) continue;
        counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
      if (!data || data.length < pageSize) break;
      from += pageSize;
    }
    return counts;
  };
  const ranking = [...(await aggregate("reading_events")).entries()].map(([slug, readings]) => ({
    slug,
    title: bookInfo.get(slug)?.title ?? slug,
    author: bookInfo.get(slug)?.author ?? "",
    readings
  })).sort(
    (a, b) => b.readings - a.readings || a.title.localeCompare(b.title, "pt-BR")
  ).slice(0, 20);
  const mostRead = ranking.length > 0 ? ranking[0] : null;
  let totalListenings = 0;
  let listeningsThisMonth = 0;
  let audioRanking = [];
  try {
    [totalListenings, listeningsThisMonth] = await Promise.all([
      countIn("listening_events"),
      countIn("listening_events", thisMonth.start, thisMonth.end)
    ]);
    audioRanking = [...(await aggregate("listening_events")).entries()].map(([slug, listenings]) => ({
      slug,
      title: bookInfo.get(slug)?.title ?? slug,
      author: bookInfo.get(slug)?.author ?? "",
      listenings
    })).sort(
      (a, b) => b.listenings - a.listenings || a.title.localeCompare(b.title, "pt-BR")
    ).slice(0, 20);
  } catch (err) {
    console.error("admin-stats: listening_events indispon\xEDvel:", err);
  }
  const mostListened = audioRanking.length > 0 ? audioRanking[0] : null;
  const dayKeySP = (d) => new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(d);
  const days = [];
  for (let i = 13; i >= 0; i--) days.push(dayKeySP(new Date(now.getTime() - i * 864e5)));
  const seriesMap = new Map(days.map((d) => [d, { date: d, readings: 0, listenings: 0 }]));
  const fillSeries = async (table, field) => {
    const since = new Date(now.getTime() - 14 * 864e5).toISOString();
    const { data, error } = await supabase.from(table).select("created_at, user_id").gte("created_at", since).limit(1e4);
    if (error) throw new Error(`Falha ao ler s\xE9rie de ${table}: ${error.message}`);
    for (const row of data ?? []) {
      if (adminIdSet.has(row.user_id)) continue;
      const key = dayKeySP(new Date(row.created_at));
      const bucket = seriesMap.get(key);
      if (bucket) bucket[field]++;
    }
  };
  await fillSeries("reading_events", "readings");
  try {
    await fillSeries("listening_events", "listenings");
  } catch (err) {
    console.error("admin-stats: s\xE9rie de \xE1udio indispon\xEDvel:", err);
  }
  const series = days.map((d) => seriesMap.get(d));
  return jsonResponse({
    ok: true,
    totalMembers,
    membersThisMonth,
    membersLastMonth,
    growth,
    totalReadings,
    readingsThisMonth,
    estimatedMonthlyRevenue: Math.round(totalMembers * MONTHLY_PRICE * 100) / 100,
    ranking,
    mostRead,
    totalListenings,
    listeningsThisMonth,
    audioRanking,
    mostListened,
    series,
    booksReady,
    booksTotal: CATALOG_SLUGS.length
  });
});
