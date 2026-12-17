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

// functions/open-audio/index.ts
var SIGNED_URL_SECONDS = 3600;
var AUDIO_BUCKET = "audios";
var B2_DEFAULT_BUCKET = "romance-gay-plus-audios";
var B2_DEFAULT_ENDPOINT = "https://s3.us-east-005.backblazeb2.com";
var AUDIO_PREPARING_MESSAGE = "Este \xE1udio ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.";
var AUDIO_ALLOWLIST = {
  "a-melhor-idade-para-amar": {
    "prologo": "a-melhor-idade-para-amar/prologo.mp3",
    "capitulo-01": "a-melhor-idade-para-amar/capitulo-01.mp3",
    "capitulo-02": "a-melhor-idade-para-amar/capitulo-02.mp3",
    "capitulo-03": "a-melhor-idade-para-amar/capitulo-03.mp3",
    "capitulo-04": "a-melhor-idade-para-amar/capitulo-04.mp3",
    "capitulo-05": "a-melhor-idade-para-amar/capitulo-05.mp3",
    "capitulo-06": "a-melhor-idade-para-amar/capitulo-06.mp3",
    "capitulo-07": "a-melhor-idade-para-amar/capitulo-07.mp3",
    "capitulo-08": "a-melhor-idade-para-amar/capitulo-08.mp3",
    "capitulo-09": "a-melhor-idade-para-amar/capitulo-09.mp3",
    "capitulo-10": "a-melhor-idade-para-amar/capitulo-10.mp3",
    "capitulo-11": "a-melhor-idade-para-amar/capitulo-11.mp3",
    "capitulo-12": "a-melhor-idade-para-amar/capitulo-12.mp3"
  },
  "a-parte-de-mim-que-faltava": {
    "prologo": "a-parte-de-mim-que-faltava/prologo.mp3",
    "capitulo-01": "a-parte-de-mim-que-faltava/capitulo-01.mp3",
    "capitulo-02": "a-parte-de-mim-que-faltava/capitulo-02.mp3",
    "capitulo-03": "a-parte-de-mim-que-faltava/capitulo-03.mp3",
    "capitulo-04": "a-parte-de-mim-que-faltava/capitulo-04.mp3",
    "capitulo-05": "a-parte-de-mim-que-faltava/capitulo-05.mp3",
    "capitulo-06": "a-parte-de-mim-que-faltava/capitulo-06.mp3",
    "capitulo-07": "a-parte-de-mim-que-faltava/capitulo-07.mp3",
    "capitulo-08": "a-parte-de-mim-que-faltava/capitulo-08.mp3",
    "capitulo-09": "a-parte-de-mim-que-faltava/capitulo-09.mp3",
    "capitulo-10": "a-parte-de-mim-que-faltava/capitulo-10.mp3",
    "capitulo-11": "a-parte-de-mim-que-faltava/capitulo-11.mp3",
    "capitulo-12": "a-parte-de-mim-que-faltava/capitulo-12.mp3"
  },
  "a-sociedade-dos-desejos": {
    "prologo": "a-sociedade-dos-desejos/prologo.mp3",
    "capitulo-01": "a-sociedade-dos-desejos/capitulo-01.mp3",
    "capitulo-02": "a-sociedade-dos-desejos/capitulo-02.mp3",
    "capitulo-03": "a-sociedade-dos-desejos/capitulo-03.mp3",
    "capitulo-04": "a-sociedade-dos-desejos/capitulo-04.mp3",
    "capitulo-05": "a-sociedade-dos-desejos/capitulo-05.mp3",
    "capitulo-06": "a-sociedade-dos-desejos/capitulo-06.mp3",
    "capitulo-07": "a-sociedade-dos-desejos/capitulo-07.mp3",
    "capitulo-08": "a-sociedade-dos-desejos/capitulo-08.mp3",
    "capitulo-09": "a-sociedade-dos-desejos/capitulo-09.mp3",
    "capitulo-10": "a-sociedade-dos-desejos/capitulo-10.mp3"
  },
  "entre-quatro": {
    "prologo": "entre-quatro/prologo.mp3",
    "capitulo-01": "entre-quatro/capitulo-01.mp3",
    "capitulo-02": "entre-quatro/capitulo-02.mp3",
    "capitulo-03": "entre-quatro/capitulo-03.mp3",
    "capitulo-04": "entre-quatro/capitulo-04.mp3",
    "capitulo-05": "entre-quatro/capitulo-05.mp3",
    "capitulo-06": "entre-quatro/capitulo-06.mp3",
    "capitulo-07": "entre-quatro/capitulo-07.mp3",
    "capitulo-08": "entre-quatro/capitulo-08.mp3",
    "capitulo-09": "entre-quatro/capitulo-09.mp3",
    "capitulo-10": "entre-quatro/capitulo-10.mp3"
  },
  "mare-de-desejo": {
    "prologo": "mare-de-desejo/prologo.mp3",
    "capitulo-01": "mare-de-desejo/capitulo-01.mp3",
    "capitulo-02": "mare-de-desejo/capitulo-02.mp3",
    "capitulo-03": "mare-de-desejo/capitulo-03.mp3",
    "capitulo-04": "mare-de-desejo/capitulo-04.mp3",
    "capitulo-05": "mare-de-desejo/capitulo-05.mp3",
    "capitulo-06": "mare-de-desejo/capitulo-06.mp3",
    "capitulo-07": "mare-de-desejo/capitulo-07.mp3",
    "capitulo-08": "mare-de-desejo/capitulo-08.mp3",
    "capitulo-09": "mare-de-desejo/capitulo-09.mp3",
    "capitulo-10": "mare-de-desejo/capitulo-10.mp3"
  }
};
var B2_AUDIO_ALLOWLIST = {
  "amor-em-tempo-de-carnaval": {
    "prologo": "amor-em-tempo-de-carnaval/prologo.mp3",
    "capitulo-01": "amor-em-tempo-de-carnaval/capitulo-01.mp3",
    "capitulo-02": "amor-em-tempo-de-carnaval/capitulo-02.mp3",
    "capitulo-03": "amor-em-tempo-de-carnaval/capitulo-03.mp3",
    "capitulo-04": "amor-em-tempo-de-carnaval/capitulo-04.mp3",
    "capitulo-05": "amor-em-tempo-de-carnaval/capitulo-05.mp3",
    "capitulo-06": "amor-em-tempo-de-carnaval/capitulo-06.mp3",
    "capitulo-07": "amor-em-tempo-de-carnaval/capitulo-07.mp3",
    "capitulo-08": "amor-em-tempo-de-carnaval/capitulo-08.mp3",
    "capitulo-09": "amor-em-tempo-de-carnaval/capitulo-09.mp3",
    "capitulo-10": "amor-em-tempo-de-carnaval/capitulo-10.mp3",
    "capitulo-11": "amor-em-tempo-de-carnaval/capitulo-11.mp3",
    "capitulo-12": "amor-em-tempo-de-carnaval/capitulo-12.mp3",
    "capitulo-13": "amor-em-tempo-de-carnaval/capitulo-13.mp3",
    "capitulo-14": "amor-em-tempo-de-carnaval/capitulo-14.mp3"
  },
  "colecionador-de-encontros": {
    "prologo": "colecionador-de-encontros/prologo.mp3",
    "capitulo-01": "colecionador-de-encontros/capitulo-01.mp3",
    "capitulo-02": "colecionador-de-encontros/capitulo-02.mp3",
    "capitulo-03": "colecionador-de-encontros/capitulo-03.mp3",
    "capitulo-04": "colecionador-de-encontros/capitulo-04.mp3",
    "capitulo-05": "colecionador-de-encontros/capitulo-05.mp3",
    "capitulo-06": "colecionador-de-encontros/capitulo-06.mp3",
    "capitulo-07": "colecionador-de-encontros/capitulo-07.mp3",
    "capitulo-08": "colecionador-de-encontros/capitulo-08.mp3",
    "capitulo-09": "colecionador-de-encontros/capitulo-09.mp3",
    "capitulo-10": "colecionador-de-encontros/capitulo-10.mp3",
    "capitulo-11": "colecionador-de-encontros/capitulo-11.mp3",
    "capitulo-12": "colecionador-de-encontros/capitulo-12.mp3"
  },
  "desejo-proibido": {
    "prologo": "desejo-proibido/prologo.mp3",
    "capitulo-01": "desejo-proibido/capitulo-01.mp3",
    "capitulo-02": "desejo-proibido/capitulo-02.mp3",
    "capitulo-03": "desejo-proibido/capitulo-03.mp3",
    "capitulo-04": "desejo-proibido/capitulo-04.mp3",
    "capitulo-05": "desejo-proibido/capitulo-05.mp3",
    "capitulo-06": "desejo-proibido/capitulo-06.mp3",
    "capitulo-07": "desejo-proibido/capitulo-07.mp3",
    "capitulo-08": "desejo-proibido/capitulo-08.mp3",
    "capitulo-09": "desejo-proibido/capitulo-09.mp3",
    "capitulo-10": "desejo-proibido/capitulo-10.mp3"
  },
  "do-odio-ao-desejo": {
    "prologo": "do-odio-ao-desejo/prologo.mp3",
    "capitulo-01": "do-odio-ao-desejo/capitulo-01.mp3",
    "capitulo-02": "do-odio-ao-desejo/capitulo-02.mp3",
    "capitulo-03": "do-odio-ao-desejo/capitulo-03.mp3",
    "capitulo-04": "do-odio-ao-desejo/capitulo-04.mp3",
    "capitulo-05": "do-odio-ao-desejo/capitulo-05.mp3",
    "capitulo-06": "do-odio-ao-desejo/capitulo-06.mp3",
    "capitulo-07": "do-odio-ao-desejo/capitulo-07.mp3",
    "capitulo-08": "do-odio-ao-desejo/capitulo-08.mp3",
    "capitulo-09": "do-odio-ao-desejo/capitulo-09.mp3",
    "capitulo-10": "do-odio-ao-desejo/capitulo-10.mp3"
  },
  "entre-dois-espelhos": {
    "prologo": "entre-dois-espelhos/prologo.mp3",
    "capitulo-01": "entre-dois-espelhos/capitulo-01.mp3",
    "capitulo-02": "entre-dois-espelhos/capitulo-02.mp3",
    "capitulo-03": "entre-dois-espelhos/capitulo-03.mp3",
    "capitulo-04": "entre-dois-espelhos/capitulo-04.mp3",
    "capitulo-05": "entre-dois-espelhos/capitulo-05.mp3",
    "capitulo-06": "entre-dois-espelhos/capitulo-06.mp3",
    "capitulo-07": "entre-dois-espelhos/capitulo-07.mp3",
    "capitulo-08": "entre-dois-espelhos/capitulo-08.mp3",
    "capitulo-09": "entre-dois-espelhos/capitulo-09.mp3",
    "capitulo-10": "entre-dois-espelhos/capitulo-10.mp3",
    "capitulo-11": "entre-dois-espelhos/capitulo-11.mp3",
    "capitulo-12": "entre-dois-espelhos/capitulo-12.mp3"
  },
  "entre-o-vento-e-o-mar": {
    "prologo": "entre-o-vento-e-o-mar/prologo.mp3",
    "capitulo-01": "entre-o-vento-e-o-mar/capitulo-01.mp3",
    "capitulo-02": "entre-o-vento-e-o-mar/capitulo-02.mp3",
    "capitulo-03": "entre-o-vento-e-o-mar/capitulo-03.mp3",
    "capitulo-04": "entre-o-vento-e-o-mar/capitulo-04.mp3",
    "capitulo-05": "entre-o-vento-e-o-mar/capitulo-05.mp3",
    "capitulo-06": "entre-o-vento-e-o-mar/capitulo-06.mp3",
    "capitulo-07": "entre-o-vento-e-o-mar/capitulo-07.mp3",
    "capitulo-08": "entre-o-vento-e-o-mar/capitulo-08.mp3",
    "capitulo-09": "entre-o-vento-e-o-mar/capitulo-09.mp3",
    "epilogo": "entre-o-vento-e-o-mar/epilogo.mp3"
  },
  "entre-tres-desejos": {
    "prologo": "entre-tres-desejos/prologo.mp3",
    "capitulo-01": "entre-tres-desejos/capitulo-01.mp3",
    "capitulo-02": "entre-tres-desejos/capitulo-02.mp3",
    "capitulo-03": "entre-tres-desejos/capitulo-03.mp3",
    "capitulo-04": "entre-tres-desejos/capitulo-04.mp3",
    "capitulo-05": "entre-tres-desejos/capitulo-05.mp3",
    "capitulo-06": "entre-tres-desejos/capitulo-06.mp3",
    "capitulo-07": "entre-tres-desejos/capitulo-07.mp3",
    "capitulo-08": "entre-tres-desejos/capitulo-08.mp3",
    "capitulo-09": "entre-tres-desejos/capitulo-09.mp3",
    "capitulo-10": "entre-tres-desejos/capitulo-10.mp3",
    "capitulo-11": "entre-tres-desejos/capitulo-11.mp3",
    "capitulo-12": "entre-tres-desejos/capitulo-12.mp3",
    "epilogo": "entre-tres-desejos/epilogo.mp3"
  },
  "naufragos-do-destino": {
    "prologo": "naufragos-do-destino/prologo.mp3",
    "capitulo-01": "naufragos-do-destino/capitulo-01.mp3",
    "capitulo-02": "naufragos-do-destino/capitulo-02.mp3",
    "capitulo-03": "naufragos-do-destino/capitulo-03.mp3",
    "capitulo-04": "naufragos-do-destino/capitulo-04.mp3",
    "capitulo-05": "naufragos-do-destino/capitulo-05.mp3",
    "capitulo-06": "naufragos-do-destino/capitulo-06.mp3",
    "capitulo-07": "naufragos-do-destino/capitulo-07.mp3",
    "capitulo-08": "naufragos-do-destino/capitulo-08.mp3",
    "capitulo-09": "naufragos-do-destino/capitulo-09.mp3",
    "capitulo-10": "naufragos-do-destino/capitulo-10.mp3",
    "epilogo": "naufragos-do-destino/epilogo.mp3"
  },
  "nosso-segredo": {
    "prologo": "nosso-segredo/prologo.mp3",
    "capitulo-01": "nosso-segredo/capitulo-01.mp3",
    "capitulo-02": "nosso-segredo/capitulo-02.mp3",
    "capitulo-03": "nosso-segredo/capitulo-03.mp3",
    "capitulo-04": "nosso-segredo/capitulo-04.mp3",
    "capitulo-05": "nosso-segredo/capitulo-05.mp3",
    "capitulo-06": "nosso-segredo/capitulo-06.mp3",
    "capitulo-07": "nosso-segredo/capitulo-07.mp3",
    "capitulo-08": "nosso-segredo/capitulo-08.mp3",
    "capitulo-09": "nosso-segredo/capitulo-09.mp3",
    "capitulo-10": "nosso-segredo/capitulo-10.mp3",
    "epilogo": "nosso-segredo/epilogo.mp3"
  },
  "o-amor-que-eu-escondia": {
    "prologo": "o-amor-que-eu-escondia/prologo.mp3",
    "capitulo-01": "o-amor-que-eu-escondia/capitulo-01.mp3",
    "capitulo-02": "o-amor-que-eu-escondia/capitulo-02.mp3",
    "capitulo-03": "o-amor-que-eu-escondia/capitulo-03.mp3",
    "capitulo-04": "o-amor-que-eu-escondia/capitulo-04.mp3",
    "capitulo-05": "o-amor-que-eu-escondia/capitulo-05.mp3",
    "capitulo-06": "o-amor-que-eu-escondia/capitulo-06.mp3",
    "capitulo-07": "o-amor-que-eu-escondia/capitulo-07.mp3",
    "capitulo-08": "o-amor-que-eu-escondia/capitulo-08.mp3",
    "capitulo-09": "o-amor-que-eu-escondia/capitulo-09.mp3",
    "capitulo-10": "o-amor-que-eu-escondia/capitulo-10.mp3",
    "epilogo": "o-amor-que-eu-escondia/epilogo.mp3"
  },
  "o-amor-que-nao-podemos-viver": {
    "capitulo-01": "o-amor-que-nao-podemos-viver/capitulo-01.mp3",
    "capitulo-02": "o-amor-que-nao-podemos-viver/capitulo-02.mp3",
    "capitulo-03": "o-amor-que-nao-podemos-viver/capitulo-03.mp3",
    "capitulo-04": "o-amor-que-nao-podemos-viver/capitulo-04.mp3",
    "capitulo-05": "o-amor-que-nao-podemos-viver/capitulo-05.mp3",
    "capitulo-06": "o-amor-que-nao-podemos-viver/capitulo-06.mp3",
    "capitulo-07": "o-amor-que-nao-podemos-viver/capitulo-07.mp3",
    "capitulo-08": "o-amor-que-nao-podemos-viver/capitulo-08.mp3",
    "capitulo-09": "o-amor-que-nao-podemos-viver/capitulo-09.mp3",
    "capitulo-10": "o-amor-que-nao-podemos-viver/capitulo-10.mp3",
    "capitulo-11": "o-amor-que-nao-podemos-viver/capitulo-11.mp3",
    "capitulo-12": "o-amor-que-nao-podemos-viver/capitulo-12.mp3",
    "epilogo": "o-amor-que-nao-podemos-viver/epilogo.mp3"
  },
  "o-jogo-da-pegacao": {
    "prologo": "o-jogo-da-pegacao/prologo.mp3",
    "capitulo-01": "o-jogo-da-pegacao/capitulo-01.mp3",
    "capitulo-02": "o-jogo-da-pegacao/capitulo-02.mp3",
    "capitulo-03": "o-jogo-da-pegacao/capitulo-03.mp3",
    "capitulo-04": "o-jogo-da-pegacao/capitulo-04.mp3",
    "capitulo-05": "o-jogo-da-pegacao/capitulo-05.mp3",
    "capitulo-06": "o-jogo-da-pegacao/capitulo-06.mp3",
    "capitulo-07": "o-jogo-da-pegacao/capitulo-07.mp3",
    "capitulo-08": "o-jogo-da-pegacao/capitulo-08.mp3",
    "capitulo-09": "o-jogo-da-pegacao/capitulo-09.mp3",
    "capitulo-10": "o-jogo-da-pegacao/capitulo-10.mp3",
    "epilogo": "o-jogo-da-pegacao/epilogo.mp3"
  },
  "o-preco-da-lealdade": {
    "prologo": "o-preco-da-lealdade/prologo.mp3",
    "capitulo-01": "o-preco-da-lealdade/capitulo-01.mp3",
    "capitulo-02": "o-preco-da-lealdade/capitulo-02.mp3",
    "capitulo-03": "o-preco-da-lealdade/capitulo-03.mp3",
    "capitulo-04": "o-preco-da-lealdade/capitulo-04.mp3",
    "capitulo-05": "o-preco-da-lealdade/capitulo-05.mp3",
    "capitulo-06": "o-preco-da-lealdade/capitulo-06.mp3",
    "capitulo-07": "o-preco-da-lealdade/capitulo-07.mp3",
    "capitulo-08": "o-preco-da-lealdade/capitulo-08.mp3",
    "capitulo-09": "o-preco-da-lealdade/capitulo-09.mp3",
    "capitulo-10": "o-preco-da-lealdade/capitulo-10.mp3",
    "capitulo-11": "o-preco-da-lealdade/capitulo-11.mp3",
    "capitulo-12": "o-preco-da-lealdade/capitulo-12.mp3"
  },
  "o-reino-dos-tres-reis": {
    "prologo": "o-reino-dos-tres-reis/prologo.mp3",
    "capitulo-01": "o-reino-dos-tres-reis/capitulo-01.mp3",
    "capitulo-02": "o-reino-dos-tres-reis/capitulo-02.mp3",
    "capitulo-03": "o-reino-dos-tres-reis/capitulo-03.mp3",
    "capitulo-04": "o-reino-dos-tres-reis/capitulo-04.mp3",
    "capitulo-05": "o-reino-dos-tres-reis/capitulo-05.mp3",
    "capitulo-06": "o-reino-dos-tres-reis/capitulo-06.mp3",
    "capitulo-07": "o-reino-dos-tres-reis/capitulo-07.mp3",
    "capitulo-08": "o-reino-dos-tres-reis/capitulo-08.mp3",
    "capitulo-09": "o-reino-dos-tres-reis/capitulo-09.mp3",
    "capitulo-10": "o-reino-dos-tres-reis/capitulo-10.mp3",
    "capitulo-11": "o-reino-dos-tres-reis/capitulo-11.mp3",
    "capitulo-12": "o-reino-dos-tres-reis/capitulo-12.mp3"
  },
  "o-terceiro-de-nos-dois": {
    "prologo": "o-terceiro-de-nos-dois/prologo.mp3",
    "capitulo-01": "o-terceiro-de-nos-dois/capitulo-01.mp3",
    "capitulo-02": "o-terceiro-de-nos-dois/capitulo-02.mp3",
    "capitulo-03": "o-terceiro-de-nos-dois/capitulo-03.mp3",
    "capitulo-04": "o-terceiro-de-nos-dois/capitulo-04.mp3",
    "capitulo-05": "o-terceiro-de-nos-dois/capitulo-05.mp3",
    "capitulo-06": "o-terceiro-de-nos-dois/capitulo-06.mp3",
    "capitulo-07": "o-terceiro-de-nos-dois/capitulo-07.mp3",
    "capitulo-08": "o-terceiro-de-nos-dois/capitulo-08.mp3",
    "capitulo-09": "o-terceiro-de-nos-dois/capitulo-09.mp3",
    "capitulo-10": "o-terceiro-de-nos-dois/capitulo-10.mp3"
  },
  "o-verao-de-nos-tres": {
    "prologo": "o-verao-de-nos-tres/prologo.mp3",
    "capitulo-01": "o-verao-de-nos-tres/capitulo-01.mp3",
    "capitulo-02": "o-verao-de-nos-tres/capitulo-02.mp3",
    "capitulo-03": "o-verao-de-nos-tres/capitulo-03.mp3",
    "capitulo-04": "o-verao-de-nos-tres/capitulo-04.mp3",
    "capitulo-05": "o-verao-de-nos-tres/capitulo-05.mp3",
    "capitulo-06": "o-verao-de-nos-tres/capitulo-06.mp3",
    "capitulo-07": "o-verao-de-nos-tres/capitulo-07.mp3",
    "capitulo-08": "o-verao-de-nos-tres/capitulo-08.mp3",
    "capitulo-09": "o-verao-de-nos-tres/capitulo-09.mp3",
    "capitulo-10": "o-verao-de-nos-tres/capitulo-10.mp3"
  },
  "onde-o-amor-cabe-em-tres": {
    "prologo": "onde-o-amor-cabe-em-tres/prologo.mp3",
    "capitulo-01": "onde-o-amor-cabe-em-tres/capitulo-01.mp3",
    "capitulo-02": "onde-o-amor-cabe-em-tres/capitulo-02.mp3",
    "capitulo-03": "onde-o-amor-cabe-em-tres/capitulo-03.mp3",
    "capitulo-04": "onde-o-amor-cabe-em-tres/capitulo-04.mp3",
    "capitulo-05": "onde-o-amor-cabe-em-tres/capitulo-05.mp3",
    "capitulo-06": "onde-o-amor-cabe-em-tres/capitulo-06.mp3",
    "capitulo-07": "onde-o-amor-cabe-em-tres/capitulo-07.mp3",
    "capitulo-08": "onde-o-amor-cabe-em-tres/capitulo-08.mp3",
    "capitulo-09": "onde-o-amor-cabe-em-tres/capitulo-09.mp3",
    "capitulo-10": "onde-o-amor-cabe-em-tres/capitulo-10.mp3"
  },
  "pecado-e-redencao": {
    "prologo": "pecado-e-redencao/prologo.mp3",
    "capitulo-01": "pecado-e-redencao/capitulo-01.mp3",
    "capitulo-02": "pecado-e-redencao/capitulo-02.mp3",
    "capitulo-03": "pecado-e-redencao/capitulo-03.mp3",
    "capitulo-04": "pecado-e-redencao/capitulo-04.mp3",
    "capitulo-05": "pecado-e-redencao/capitulo-05.mp3",
    "capitulo-06": "pecado-e-redencao/capitulo-06.mp3",
    "capitulo-07": "pecado-e-redencao/capitulo-07.mp3",
    "capitulo-08": "pecado-e-redencao/capitulo-08.mp3",
    "capitulo-09": "pecado-e-redencao/capitulo-09.mp3",
    "capitulo-10": "pecado-e-redencao/capitulo-10.mp3",
    "capitulo-11": "pecado-e-redencao/capitulo-11.mp3",
    "capitulo-12": "pecado-e-redencao/capitulo-12.mp3"
  },
  "quando-nossos-corpos-mentem": {
    "capitulo-01": "quando-nossos-corpos-mentem/capitulo-01.mp3",
    "capitulo-02": "quando-nossos-corpos-mentem/capitulo-02.mp3",
    "capitulo-03": "quando-nossos-corpos-mentem/capitulo-03.mp3",
    "capitulo-04": "quando-nossos-corpos-mentem/capitulo-04.mp3",
    "capitulo-05": "quando-nossos-corpos-mentem/capitulo-05.mp3",
    "capitulo-06": "quando-nossos-corpos-mentem/capitulo-06.mp3",
    "capitulo-07": "quando-nossos-corpos-mentem/capitulo-07.mp3",
    "capitulo-08": "quando-nossos-corpos-mentem/capitulo-08.mp3",
    "capitulo-09": "quando-nossos-corpos-mentem/capitulo-09.mp3",
    "capitulo-10": "quando-nossos-corpos-mentem/capitulo-10.mp3",
    "epilogo": "quando-nossos-corpos-mentem/epilogo.mp3"
  },
  "rivais-na-pista": {
    "capitulo-01": "rivais-na-pista/capitulo-01.mp3",
    "capitulo-02": "rivais-na-pista/capitulo-02.mp3",
    "capitulo-03": "rivais-na-pista/capitulo-03.mp3",
    "capitulo-04": "rivais-na-pista/capitulo-04.mp3",
    "capitulo-05": "rivais-na-pista/capitulo-05.mp3",
    "capitulo-06": "rivais-na-pista/capitulo-06.mp3",
    "capitulo-07": "rivais-na-pista/capitulo-07.mp3",
    "capitulo-08": "rivais-na-pista/capitulo-08.mp3",
    "capitulo-09": "rivais-na-pista/capitulo-09.mp3",
    "capitulo-10": "rivais-na-pista/capitulo-10.mp3",
    "capitulo-11": "rivais-na-pista/capitulo-11.mp3",
    "capitulo-12": "rivais-na-pista/capitulo-12.mp3"
  },
  "terra-a-vista": {
    "prologo": "terra-a-vista/prologo.mp3",
    "capitulo-01": "terra-a-vista/capitulo-01.mp3",
    "capitulo-02": "terra-a-vista/capitulo-02.mp3",
    "capitulo-03": "terra-a-vista/capitulo-03.mp3",
    "capitulo-04": "terra-a-vista/capitulo-04.mp3",
    "capitulo-05": "terra-a-vista/capitulo-05.mp3",
    "capitulo-06": "terra-a-vista/capitulo-06.mp3",
    "capitulo-07": "terra-a-vista/capitulo-07.mp3",
    "capitulo-08": "terra-a-vista/capitulo-08.mp3",
    "capitulo-09": "terra-a-vista/capitulo-09.mp3",
    "capitulo-10": "terra-a-vista/capitulo-10.mp3",
    "capitulo-11": "terra-a-vista/capitulo-11.mp3",
    "capitulo-12": "terra-a-vista/capitulo-12.mp3",
    "epilogo": "terra-a-vista/epilogo.mp3"
  },
  "tres-homens-e-uma-cama": {
    "prologo": "tres-homens-e-uma-cama/prologo.mp3",
    "capitulo-01": "tres-homens-e-uma-cama/capitulo-01.mp3",
    "capitulo-02": "tres-homens-e-uma-cama/capitulo-02.mp3",
    "capitulo-03": "tres-homens-e-uma-cama/capitulo-03.mp3",
    "capitulo-04": "tres-homens-e-uma-cama/capitulo-04.mp3",
    "capitulo-05": "tres-homens-e-uma-cama/capitulo-05.mp3",
    "capitulo-06": "tres-homens-e-uma-cama/capitulo-06.mp3",
    "capitulo-07": "tres-homens-e-uma-cama/capitulo-07.mp3",
    "capitulo-08": "tres-homens-e-uma-cama/capitulo-08.mp3",
    "capitulo-09": "tres-homens-e-uma-cama/capitulo-09.mp3",
    "capitulo-10": "tres-homens-e-uma-cama/capitulo-10.mp3",
    "epilogo": "tres-homens-e-uma-cama/epilogo.mp3"
  },
  "o-ultimo-segredo-de-nos-dois": {
    "capitulo-01": "o-ultimo-segredo-de-nos-dois/capitulo-01.mp3",
    "capitulo-02": "o-ultimo-segredo-de-nos-dois/capitulo-02.mp3",
    "capitulo-03": "o-ultimo-segredo-de-nos-dois/capitulo-03.mp3",
    "capitulo-04": "o-ultimo-segredo-de-nos-dois/capitulo-04.mp3",
    "capitulo-05": "o-ultimo-segredo-de-nos-dois/capitulo-05.mp3",
    "capitulo-06": "o-ultimo-segredo-de-nos-dois/capitulo-06.mp3",
    "capitulo-07": "o-ultimo-segredo-de-nos-dois/capitulo-07.mp3",
    "capitulo-08": "o-ultimo-segredo-de-nos-dois/capitulo-08.mp3",
    "capitulo-09": "o-ultimo-segredo-de-nos-dois/capitulo-09.mp3",
    "capitulo-10": "o-ultimo-segredo-de-nos-dois/capitulo-10.mp3"
  },
  "um-amor-de-peso": {
    "prologo": "um-amor-de-peso/prologo.mp3",
    "capitulo-01": "um-amor-de-peso/capitulo-01.mp3",
    "capitulo-02": "um-amor-de-peso/capitulo-02.mp3",
    "capitulo-03": "um-amor-de-peso/capitulo-03.mp3",
    "capitulo-04": "um-amor-de-peso/capitulo-04.mp3",
    "capitulo-05": "um-amor-de-peso/capitulo-05.mp3",
    "capitulo-06": "um-amor-de-peso/capitulo-06.mp3",
    "capitulo-07": "um-amor-de-peso/capitulo-07.mp3",
    "capitulo-08": "um-amor-de-peso/capitulo-08.mp3",
    "capitulo-09": "um-amor-de-peso/capitulo-09.mp3",
    "capitulo-10": "um-amor-de-peso/capitulo-10.mp3",
    "capitulo-11": "um-amor-de-peso/capitulo-11.mp3",
    "capitulo-12": "um-amor-de-peso/capitulo-12.mp3"
  }
};
function b2RegionFromEndpoint(endpoint) {
  let hostname;
  try {
    hostname = new URL(endpoint).hostname;
  } catch {
    return null;
  }
  const match = /^s3\.([a-z0-9-]+)\./i.exec(hostname);
  return match ? match[1].toLowerCase() : null;
}
function uriEncode(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")
  );
}
function encodeObjectKey(objectKey) {
  return objectKey.split("/").map(uriEncode).join("/");
}
function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text)
  );
  return bytesToHex(new Uint8Array(digest));
}
async function hmacSha256(key, data) {
  const keyBytes = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(data)
  );
  return new Uint8Array(signature);
}
async function presignB2GetUrl(params) {
  const {
    keyId,
    applicationKey,
    bucket,
    endpoint,
    objectKey,
    expiresSeconds
  } = params;
  if (!Number.isInteger(expiresSeconds) || expiresSeconds < 1 || expiresSeconds > 604800) {
    throw new Error("validade da URL B2 fora de 1..604800 segundos");
  }
  let endpointUrl;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    throw new Error("B2_ENDPOINT inv\xE1lido");
  }
  if (endpointUrl.protocol !== "https:") {
    throw new Error("B2_ENDPOINT precisa ser https");
  }
  const region = b2RegionFromEndpoint(endpoint);
  if (!region) {
    throw new Error("n\xE3o foi poss\xEDvel derivar a regi\xE3o do B2_ENDPOINT");
  }
  const now = params.now ?? /* @__PURE__ */ new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const basePath = endpointUrl.pathname === "/" ? "" : endpointUrl.pathname.replace(/\/+$/, "");
  const canonicalUri = `${basePath}/${uriEncode(bucket)}/${encodeObjectKey(objectKey)}`;
  const queryPairs = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${keyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresSeconds)],
    ["X-Amz-SignedHeaders", "host"],
    ["response-content-disposition", "inline"]
  ];
  const canonicalQuery = queryPairs.map(([name, value]) => [uriEncode(name), uriEncode(value)]).sort(
    (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
  ).map(([name, value]) => `${name}=${value}`).join("&");
  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQuery,
    `host:${endpointUrl.host}
`,
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest)
  ].join("\n");
  const kDate = await hmacSha256(`AWS4${applicationKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, "s3");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = bytesToHex(await hmacSha256(kSigning, stringToSign));
  return `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
function getB2Config() {
  const keyId = Deno.env.get("B2_KEY_ID")?.trim() ?? "";
  const applicationKey = Deno.env.get("B2_APPLICATION_KEY")?.trim() ?? "";
  const bucket = Deno.env.get("B2_BUCKET")?.trim() || B2_DEFAULT_BUCKET;
  const endpoint = Deno.env.get("B2_ENDPOINT")?.trim() || B2_DEFAULT_ENDPOINT;
  if (!keyId || !applicationKey) {
    const missing = [
      !keyId ? "B2_KEY_ID" : "",
      !applicationKey ? "B2_APPLICATION_KEY" : ""
    ].filter(Boolean).join(", ");
    console.error(`open-audio B2: secrets ausentes (${missing})`);
    return null;
  }
  return { keyId, applicationKey, bucket, endpoint };
}
async function recordListening(supabase, userId, slug, chapter, isAdminUser) {
  if (isAdminUser) return;
  try {
    const since = new Date(Date.now() - 60 * 60 * 1e3).toISOString();
    const { data: recent, error: selError } = await supabase.from("listening_events").select("id").eq("user_id", userId).eq("book_slug", slug).eq("chapter", chapter).gte("created_at", since).limit(1);
    if (selError) throw selError;
    if (recent && recent.length > 0) return;
    const { error: insError } = await supabase.from("listening_events").insert({ user_id: userId, book_slug: slug, chapter });
    if (insError) throw insError;
  } catch (err) {
    console.error(
      "open-audio: falha ao registrar listening_events:",
      err instanceof Error ? err.message : "erro desconhecido"
    );
  }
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
  let chapter = "";
  try {
    const body = await req.json();
    slug = typeof body.slug === "string" ? body.slug.trim() : "";
    chapter = typeof body.chapter === "string" ? body.chapter.trim() : "";
  } catch {
    slug = "";
    chapter = "";
  }
  if (!slug || !chapter) {
    return errorResponse("Informe o livro (slug) e o cap\xEDtulo (chapter).", 400);
  }
  const supabaseChapters = Object.hasOwn(AUDIO_ALLOWLIST, slug) ? AUDIO_ALLOWLIST[slug] : void 0;
  const b2Chapters = Object.hasOwn(B2_AUDIO_ALLOWLIST, slug) ? B2_AUDIO_ALLOWLIST[slug] : void 0;
  if (!supabaseChapters && !b2Chapters) {
    return errorResponse("Livro n\xE3o encontrado.", 404);
  }
  const supabasePath = supabaseChapters && Object.hasOwn(supabaseChapters, chapter) ? supabaseChapters[chapter] : void 0;
  const b2Path = b2Chapters && Object.hasOwn(b2Chapters, chapter) ? b2Chapters[chapter] : void 0;
  const target = supabasePath ? { source: "supabase", path: supabasePath } : b2Path ? { source: "b2", path: b2Path } : void 0;
  if (!target) {
    return errorResponse("Cap\xEDtulo n\xE3o encontrado.", 404);
  }
  const supabase = getServiceClient();
  const { data: book, error: bookError } = await supabase.from("books").select("slug, title, author").eq("slug", slug).maybeSingle();
  if (bookError) {
    return errorResponse(`Falha ao buscar o livro: ${bookError.message}`, 500);
  }
  if (!book) {
    return errorResponse("Livro n\xE3o encontrado.", 404);
  }
  if (target.source === "b2") {
    const b2 = getB2Config();
    if (!b2) {
      return errorResponse(AUDIO_PREPARING_MESSAGE, 503);
    }
    let url;
    try {
      url = await presignB2GetUrl({
        keyId: b2.keyId,
        applicationKey: b2.applicationKey,
        bucket: b2.bucket,
        endpoint: b2.endpoint,
        objectKey: target.path,
        expiresSeconds: SIGNED_URL_SECONDS
      });
    } catch (error) {
      console.error(
        "open-audio B2: falha ao assinar URL:",
        error instanceof Error ? error.message : "erro desconhecido"
      );
      return errorResponse(AUDIO_PREPARING_MESSAGE, 503);
    }
    await recordListening(supabase, authed.user.id, book.slug, chapter, await isAdmin(authed.client));
    return jsonResponse({
      ok: true,
      url,
      title: book.title,
      author: book.author
    });
  }
  const path = target.path;
  const slash = path.lastIndexOf("/");
  const folder = slash >= 0 ? path.slice(0, slash) : "";
  const file = slash >= 0 ? path.slice(slash + 1) : path;
  const { data: files, error: listError } = await supabase.storage.from(AUDIO_BUCKET).list(folder, { limit: 1e3 });
  if (listError) {
    return errorResponse(
      "Este \xE1udio ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.",
      409
    );
  }
  const exists = (files ?? []).some(
    (f) => f.name === file
  );
  if (!exists) {
    return errorResponse(
      "Este \xE1udio ainda est\xE1 sendo preparado. Tente de novo em alguns minutos.",
      409
    );
  }
  const { data: signed, error: signError } = await supabase.storage.from(AUDIO_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  if (signError || !signed?.signedUrl) {
    return errorResponse(
      "N\xE3o foi poss\xEDvel abrir o \xE1udio agora. Tente de novo em alguns minutos.",
      500
    );
  }
  await recordListening(supabase, authed.user.id, book.slug, chapter, await isAdmin(authed.client));
  return jsonResponse({
    ok: true,
    url: signed.signedUrl,
    title: book.title,
    author: book.author
  });
});
