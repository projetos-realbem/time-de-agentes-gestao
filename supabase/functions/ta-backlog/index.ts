// Time de agentes, fase 1: recebe a cópia do docs/backlog.md enviada pela automação
// "sincronizar backlog" de um repositório de projeto (GitHub Actions).
//
// Não há segredo guardado: a automação prova quem é com o token OIDC do GitHub
// (Authorization: Bearer <token>), pedido com audience = TA_BACKLOG_AUD.
// verify_jwt = false no config.toml (o token é do GitHub, não do Supabase Auth);
// a conferência é feita aqui (verificar.ts) e de novo no banco.
//
// Sem dependência externa (gate, B1): o banco é chamado por fetch direto na API
// (POST /rest/v1/rpc/receber_backlog, perfil time_agentes_api), com a chave de serviço.
//
// Entrada (POST, JSON, até 2 MB): a saída do leitor (time_agentes/leitor/ler_backlog.py).
// Saída: {resultado, motivo?, ...números}. Só códigos, nunca conteúdo.
// Registro (console): só o código da recusa. Nunca o token, o corpo nem o repositório.
//
// Variáveis: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (injetadas pelo Supabase; se o
// projeto só tiver as chaves novas, ver o LEIAME) e TA_BACKLOG_AUD (o endereço público
// desta função; o mesmo vai no workflow).
// Publicar SEMPRE pelo nome: supabase functions deploy ta-backlog
import { buscadorDeChaves, Recusa, verificarTokenGithub } from './verificar.ts'

const TAMANHO_MAX = 2_000_000
const buscarChaves = buscadorDeChaves()

function resposta(status: number, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

/** Chama time_agentes_api.receber_backlog com a chave de serviço. */
async function gravar(claims: unknown, copia: unknown): Promise<Record<string, unknown> | null> {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!url || !chave) return null
  const cab: Record<string, string> = {
    apikey: chave,
    'Content-Type': 'application/json',
    'Content-Profile': 'time_agentes_api',
    Accept: 'application/json',
  }
  // chave antiga (JWT) vai também no Authorization; a chave nova (sb_secret_) só no apikey
  if (chave.startsWith('eyJ')) cab.Authorization = `Bearer ${chave}`
  const r = await fetch(`${url}/rest/v1/rpc/receber_backlog`, {
    method: 'POST',
    headers: cab,
    body: JSON.stringify({ p_claims: claims, p_copia: copia }),
  })
  if (!r.ok) return null
  const dados = await r.json()
  return dados && typeof dados === 'object' && !Array.isArray(dados) ? dados as Record<string, unknown> : null
}

Deno.serve(async (req: Request) => {
  // Sem CORS: quem chama é o GitHub Actions, nunca um navegador.
  if (req.method !== 'POST') return resposta(405, { resultado: 'recusada', motivo: 'metodo' })

  const m = /^Bearer ([A-Za-z0-9._-]{20,8000})$/.exec(req.headers.get('authorization') ?? '')
  if (!m) return resposta(401, { resultado: 'recusada', motivo: 'sem_token' })

  let claims
  try {
    claims = await verificarTokenGithub(m[1], Deno.env.get('TA_BACKLOG_AUD') ?? '', buscarChaves)
  } catch (e) {
    const codigo = e instanceof Recusa ? e.codigo : 'erro_token'
    console.log(`ta-backlog: recusado (${codigo})`)
    return resposta(401, { resultado: 'recusada', motivo: 'token' })
  }

  const tamanho = Number(req.headers.get('content-length') ?? '0')
  if (tamanho > TAMANHO_MAX) return resposta(413, { resultado: 'recusada', motivo: 'tamanho' })
  const bruto = await req.text()
  if (bruto.length > TAMANHO_MAX) return resposta(413, { resultado: 'recusada', motivo: 'tamanho' })
  let copia: unknown
  try {
    copia = JSON.parse(bruto)
  } catch (_e) {
    return resposta(400, { resultado: 'recusada', motivo: 'json_invalido' })
  }
  if (!copia || typeof copia !== 'object' || Array.isArray(copia)) {
    return resposta(400, { resultado: 'recusada', motivo: 'json_invalido' })
  }
  if ((copia as Record<string, unknown>).commit !== claims.sha) {
    return resposta(400, { resultado: 'recusada', motivo: 'commit_diferente' })
  }

  let r: Record<string, unknown> | null = null
  try {
    r = await gravar(claims, copia)
  } catch (_e) {
    r = null
  }
  if (!r) {
    console.log('ta-backlog: erro ao gravar')
    return resposta(500, { resultado: 'erro' })
  }
  if (r.resultado === 'recusada') {
    console.log(`ta-backlog: recusado (${String(r.motivo)})`)
    return resposta(422, r)
  }
  return resposta(200, r)
})
