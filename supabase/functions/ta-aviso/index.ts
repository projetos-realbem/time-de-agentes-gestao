// Time de agentes, fase 2: recebe o aviso de início ou fim de um agente do plugin
// agentes-realbem (antigo time-de-produto), mandado pelo gancho (hooks) na máquina de quem usa o Claude Code.
//
// Quem manda prova que pode com a chave de envio no cabeçalho x-ta-chave. A chave
// é um segredo DESTA função (TA_AVISO_CHAVE, 32 caracteres ou mais), não uma chave
// do Supabase: vazar a chave de envio só permite mandar avisos, que o banco limita
// (por apelido, por origem e no total). Comparação em tempo constante.
// verify_jwt = false no config.toml (quem chama não tem login do Supabase).
//
// Entrada (POST, JSON, até 2 KB): a lista fechada do tipo (inicio, fim, falha,
// fim_sessao; ver validar.ts), tudo texto. Qualquer outro campo: recusa.
// A origem (endereço de rede: o cf-connecting-ip ou, sem ele, o PRIMEIRO valor do
// x-forwarded-for; IPv6 pelo bloco /64; ver enderecoDe) e o apelido do contador
// são embaralhados aqui com TA_AVISO_SAL (HMAC) antes de ir ao banco, que só os
// usa para os limites por origem e por apelido.
//
// Modo de conferência: DESLIGADO por padrão. Só responde se o segredo
// TA_AVISO_CONFERIR for exatamente "sim" E a chamada vier com o cabeçalho
// x-ta-conferir: origem e a chave certa. Não lê o corpo e não chama o banco;
// responde só resumos curtos (HMAC) de cada cabeçalho candidato a origem, para
// conferir com uma chamada real, com cabeçalhos forjados, qual deles o cliente
// consegue mudar (LEIAME). Desligado, o cabeçalho é ignorado e a chamada segue
// como aviso comum.
//
// Saída: {resultado} e, na recusa, {motivo} com um código. Nunca conteúdo.
// Registro (console): só códigos. Nunca a chave, o corpo, o apelido, a pasta nem o endereço.
//
// Variáveis: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (injetadas pelo Supabase),
// TA_AVISO_CHAVE e TA_AVISO_SAL (segredos criados pelo dono; ver o LEIAME) e,
// só durante uma conferência da origem, TA_AVISO_CONFERIR=sim.
// Publicar SEMPRE pelo nome: supabase functions deploy ta-aviso
import {
  apelidoEmbaralhado, candidatosDeOrigem, chaveConfere, enderecoDe, origemEmbaralhada, TAMANHO_MAX, validarAviso,
} from './validar.ts'
import type { Aviso } from './validar.ts'

function resposta(status: number, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

/** Chama time_agentes_api.receber_aviso com a chave de serviço. */
async function gravar(aviso: Aviso, origem: string, resumoApelido: string): Promise<Record<string, unknown> | null> {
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
  const r = await fetch(`${url}/rest/v1/rpc/receber_aviso`, {
    method: 'POST',
    headers: cab,
    body: JSON.stringify({ p_aviso: aviso, p_origem: origem, p_resumo_apelido: resumoApelido }),
    signal: AbortSignal.timeout(5000),
  })
  if (!r.ok) return null
  const dados = await r.json()
  return dados && typeof dados === 'object' && !Array.isArray(dados) ? dados as Record<string, unknown> : null
}

Deno.serve(async (req: Request) => {
  // Sem CORS: quem chama é o gancho do plugin, nunca um navegador.
  if (req.method !== 'POST') return resposta(405, { resultado: 'recusado', motivo: 'metodo' })

  const guardada = Deno.env.get('TA_AVISO_CHAVE') ?? ''
  const sal = Deno.env.get('TA_AVISO_SAL') ?? ''
  if (guardada.length < 32 || sal.length < 32) {
    console.log('ta-aviso: segredos ausentes')
    return resposta(500, { resultado: 'erro' })
  }
  const recebida = req.headers.get('x-ta-chave') ?? ''
  if (recebida.length > 200 || !(await chaveConfere(recebida, guardada))) {
    console.log('ta-aviso: recusado (chave)')
    return resposta(401, { resultado: 'recusado', motivo: 'chave' })
  }

  if (req.headers.get('x-ta-conferir') === 'origem' && Deno.env.get('TA_AVISO_CONFERIR') === 'sim') {
    // nada é lido do corpo nem gravado; só 12 dígitos do HMAC de cada candidato
    const c = candidatosDeOrigem(req.headers)
    const curto = async (v: string | null) => v === null ? null : (await origemEmbaralhada(v, sal)).slice(0, 12)
    console.log('ta-aviso: conferencia')
    return resposta(200, {
      resultado: 'conferencia',
      usado: c.cf_connecting_ip ? 'cf_connecting_ip' : c.xff_primeiro ? 'xff_primeiro' : 'nenhum',
      origem: await curto(enderecoDe(req.headers)),
      xff_quantos: c.xff_quantos,
      xff_primeiro: await curto(c.xff_primeiro),
      xff_ultimo: await curto(c.xff_ultimo),
      cf_connecting_ip: await curto(c.cf_connecting_ip),
      x_real_ip: await curto(c.x_real_ip),
    })
  }

  const tamanho = Number(req.headers.get('content-length') ?? '0')
  if (tamanho > TAMANHO_MAX) return resposta(413, { resultado: 'recusado', motivo: 'tamanho' })
  const bruto = await req.text()
  if (bruto.length > TAMANHO_MAX) return resposta(413, { resultado: 'recusado', motivo: 'tamanho' })
  let dado: unknown
  try {
    dado = JSON.parse(bruto)
  } catch (_e) {
    return resposta(400, { resultado: 'recusado', motivo: 'formato' })
  }
  const aviso = validarAviso(dado)
  if (!aviso) {
    console.log('ta-aviso: recusado (formato)')
    return resposta(400, { resultado: 'recusado', motivo: 'formato' })
  }

  let r: Record<string, unknown> | null = null
  try {
    const origem = await origemEmbaralhada(enderecoDe(req.headers), sal)
    r = await gravar(aviso, origem, await apelidoEmbaralhado(aviso.apelido, sal))
  } catch (_e) {
    r = null
  }
  if (!r || typeof r.resultado !== 'string') {
    console.log('ta-aviso: erro ao gravar')
    return resposta(500, { resultado: 'erro' })
  }
  if (r.resultado === 'recusado') {
    const motivo = r.motivo === 'limite' ? 'limite' : 'formato'
    console.log(`ta-aviso: recusado (${motivo})`)
    return resposta(motivo === 'limite' ? 429 : 400, { resultado: 'recusado', motivo })
  }
  // aceito ou ignorado (repetido, fim sem início): o gancho não precisa saber a diferença
  return resposta(200, { resultado: r.resultado === 'aceito' ? 'aceito' : 'ignorado' })
})
