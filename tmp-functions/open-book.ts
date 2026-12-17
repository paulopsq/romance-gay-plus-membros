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
async function isSubscriber(client) {
  const { data, error } = await client.rpc("is_subscriber");
  if (error) return false;
  return data === true;
}

// functions/open-book/index.ts
var SIGNED_URL_SECONDS = 3600;
function storageKey(pdfPath, slug) {
  if (pdfPath) return pdfPath.replace(/^livros\//, "");
  return `${slug}.pdf`;
}
Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST") {
    return errorResponse("M\xE9todo n\xE3o permitido. Use POST.", 405);
  }
  const authed = await getAuthedUser(req);
  if (!authed) {
    return errorResponse("Sess\xE3o inv\xE1lida. Fa\xE7a login de novo.", 401);
  }
  if (!await isSubscriber(authed.client)) {
    return errorResponse(
      "Sua assinatura n\xE3o est\xE1 ativa. Confira o pagamento no Mercado Pago.",
      403
    );
  }
  let slug = "";
  try {
    const body = await req.json();
    slug = typeof body.slug === "string" ? body.slug.trim() : "";
  } catch {
    slug = "";
  }
  if (!slug) {
    return errorResponse("Informe o livro (slug).", 400);
  }
  const supabase = getServiceClient();
  const { data: book, error: bookError } = await supabase.from("books").select("slug, title, author, pdf_path, files_ready").eq("slug", slug).maybeSingle();
  if (bookError) {
    return errorResponse(`Falha ao buscar o livro: ${bookError.message}`, 500);
  }
  if (!book) {
    return errorResponse("Livro n\xE3o encontrado.", 404);
  }
  if (!book.files_ready) {
    return errorResponse(
      "Este livro ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.",
      409
    );
  }
  const key = storageKey(book.pdf_path, book.slug);
  const { data: files, error: listError } = await supabase.storage.from("livros").list("", { limit: 1e3 });
  if (listError) {
    return errorResponse(
      "Este livro ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.",
      409
    );
  }
  const exists = (files ?? []).some(
    (f) => f.name === key
  );
  if (!exists) {
    return errorResponse(
      "Este livro ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.",
      409
    );
  }
  const { data: signed, error: signError } = await supabase.storage.from("livros").createSignedUrl(key, SIGNED_URL_SECONDS);
  if (signError || !signed?.signedUrl) {
    return errorResponse(
      "N\xE3o foi poss\xEDvel abrir o livro agora. Tente de novo em alguns minutos.",
      500
    );
  }
  const { error: eventError } = await isAdmin(authed.client) ? { error: null } : await supabase.from("reading_events").insert({ user_id: authed.user.id, book_slug: book.slug });
  if (eventError) {
    console.error("open-book: falha ao registrar reading_events:", eventError.message);
  }
  return jsonResponse({
    ok: true,
    url: signed.signedUrl,
    title: book.title,
    author: book.author
  });
});
