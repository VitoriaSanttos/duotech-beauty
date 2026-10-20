// =====================================================================
//  DuoTech Beauty — função "agenda-ics"  (Verify JWT: DESLIGADO)
//  Link secreto que o Google Agenda / iPhone "assinam": GET ?t=TOKEN
//  Devolve os atendimentos (30 dias para trás, 120 para frente) e os bloqueios
//  no formato de calendário (.ics). Só leitura.
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Edge Function = programa que roda no SERVIDOR do Supabase. Esta transforma
// a agenda do studio num "calendário assinável" (arquivo .ics), aquele que
// o Google Agenda e o calendário do iPhone sabem ler sozinhos.
//
// QUEM CHAMA: não é uma pessoa, é o próprio Google Agenda / iPhone. A dona
// do studio copia o link em Configurações e "assina" no celular. A partir
// daí o calendário dela vem buscar este link de tempos em tempos (cerca de
// 1 em 1 hora) e mostra os atendimentos junto com os compromissos pessoais.
// Exemplo real: link https://.../agenda-ics?t=3f9a...  → o iPhone da Ana
// mostra "Júlia · Manicure" sexta às 14h.
//
// O QUE RECEBE: só o "?t=TOKEN" no endereço (um código secreto e longo).
// O QUE DEVOLVE: um texto no formato de calendário (.ics), não JSON.
//
// "Verify JWT: DESLIGADO" porque o Google/iPhone não fazem login. A
// segurança é o próprio token: quem não tem o link certo não vê nada. Se o
// link vazar, a dona gera outro em Configurações e o antigo para de funcionar.
// Por cuidado, as observações das clientes NÃO entram no calendário.
//
// SEGREDOS: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (o Supabase preenche).
// A service role (chave mestra) é necessária porque não há usuário logado;
// ela fica só no servidor porque, no navegador ou num chat, daria acesso a
// todos os dados de todos os studios.
// ---------------------------------------------------------------------

// Biblioteca do Supabase para ler o banco.
import { createClient } from 'npm:@supabase/supabase-js@2';

// Cliente do banco com a chave de serviço (service role), sem guardar login.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Ajudinhas para o formato .ics:
//   utc()     escreve a data como o calendário gosta.
//             Ex.: '2026-10-16T17:00:00.000Z' → '20261016T170000Z'.
//   escapar() protege vírgula, ponto e vírgula e quebra de linha, que têm
//             significado especial no .ics. Ex.: 'Rua A, 10' → 'Rua A\, 10'.
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapar = (t: string) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// linhas do .ics têm no máximo 75 bytes (as seguintes começam com espaço) — conta em bytes UTF-8, sem partir acento/emoji
const enc = new TextEncoder();
function dobrar(linha: string) {
  const partes: string[] = []; let atual = '', bytes = 0;
  for (const ch of linha) {
    const n = enc.encode(ch).length;
    if (bytes + n > (partes.length ? 73 : 74)) { partes.push(atual); atual = ''; bytes = 0; }
    atual += ch; bytes += n;
  }
  partes.push(atual);
  return partes.map((p, i) => (i ? ' ' : '') + p).join('\r\n');
}
// semLink(): resposta de erro 404 em texto simples (link errado ou pausado).
// "X-Robots-Tag: noindex" pede ao Google para nunca listar isso em buscas.
// STATUS: traduz a situação do banco para um nome bonito.
const semLink = (s: string) => new Response(s, { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const STATUS: Record<string, string> = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Atendendo', concluido: 'Concluído' };

// Deno.serve: recebe cada pedido (Request) e devolve uma resposta (Response).
// Aqui não há CORS nem OPTIONS: quem chama é o app de calendário, não uma
// página no navegador, então essa "pergunta prévia" não acontece.
// Passos: pega o token do endereço → confere o formato → acha o studio dono
// desse token → confere se a assinatura do studio está em dia.
Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get('t') || '';
  if (req.method !== 'GET' && req.method !== 'HEAD') return semLink('Use GET');
  if (!/^[a-f0-9]{36}$/.test(t)) return semLink('Link inválido');
  const { data: e } = await admin.from('empresas').select('id, nome, fuso, endereco, cidade').eq('agenda_token', t).maybeSingle();
  if (!e) return semLink('Link inválido ou trocado. Gere um novo em Configurações.');
  const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
  if (!liberada) return semLink('Acesso pausado. Regularize a assinatura do DuoTech Beauty.');

  // Janela de datas: de 30 dias atrás até 120 dias à frente (86400e3 é
  // um dia em milissegundos). Promise.all busca atendimentos e bloqueios
  // AO MESMO TEMPO, em vez de um depois do outro, para ficar mais rápido.
  // Atendimentos cancelados ou em que a cliente faltou ficam de fora.
  const de = new Date(Date.now() - 30 * 86400e3).toISOString();
  const ate = new Date(Date.now() + 120 * 86400e3).toISOString();
  const [{ data: ags }, { data: blq }] = await Promise.all([
    admin.from('agendamentos').select('id, inicio, fim, status, servico_nome, preco, desconto, sinal_valor, sinal_pago, atualizado_em, clientes(nome, whatsapp)')
      .eq('empresa_id', e.id).gte('inicio', de).lte('inicio', ate).not('status', 'in', '(cancelado,faltou)').order('inicio').limit(2000),
    admin.from('bloqueios').select('id, inicio, fim, motivo').eq('empresa_id', e.id).gte('fim', de).lte('inicio', ate).limit(500),
  ]);

  // Agora montamos o arquivo linha por linha na lista L. Um .ics é assim:
  //   BEGIN:VCALENDAR  (abre o calendário)
  //     BEGIN:VEVENT ... END:VEVENT   (um bloco por compromisso)
  //   END:VCALENDAR    (fecha)
  // REFRESH-INTERVAL PT1H sugere ao calendário buscar de novo a cada 1 hora.
  const agora = utc(new Date().toISOString());
  const local = [e.endereco, e.cidade].filter(Boolean).join(', ');
  const L: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DuoTech Beauty//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(e.nome)} (DuoTech)`, `X-WR-TIMEZONE:${e.fuso || 'America/Sao_Paulo'}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  // Um evento por atendimento. O UID (id único) faz o calendário entender
  // que é o MESMO evento quando ele muda de horário, em vez de duplicar.
  // A descrição leva cliente, WhatsApp, valor, sinal e situação.
  for (const a of (ags || []) as any[]) {
    const cli = a.clientes || {};
    const desc = [
      `Cliente: ${cli.nome || '-'}`, cli.whatsapp ? `WhatsApp: ${cli.whatsapp}` : '',
      `Valor: R$ ${(Number(a.preco) - Number(a.desconto || 0)).toFixed(2).replace('.', ',')}`,
      a.sinal_valor ? `Sinal: R$ ${Number(a.sinal_valor).toFixed(2).replace('.', ',')} ${a.sinal_pago ? '(pago)' : '(pendente)'}` : '',
      `Situação: ${STATUS[a.status] || a.status}`,   // observações ficam só no app (o link pode ser compartilhado sem querer)
    ].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT', `UID:${a.id}@duotechbeauty`, `DTSTAMP:${agora}`, `LAST-MODIFIED:${utc(a.atualizado_em || new Date().toISOString())}`,
      `DTSTART:${utc(a.inicio)}`, `DTEND:${utc(a.fim)}`, dobrar(`SUMMARY:${escapar(`${cli.nome || 'Cliente'} · ${a.servico_nome}`)}`),
      dobrar(`DESCRIPTION:${escapar(desc)}`), local ? dobrar(`LOCATION:${escapar(local)}`) : '', 'STATUS:CONFIRMED', 'END:VEVENT');
  }
  // Os bloqueios (folga, almoço, curso...) entram com um cadeado 🔒.
  for (const b of (blq || []) as any[]) {
    L.push('BEGIN:VEVENT', `UID:bloqueio-${b.id}@duotechbeauty`, `DTSTAMP:${agora}`, `DTSTART:${utc(b.inicio)}`, `DTEND:${utc(b.fim)}`,
      dobrar(`SUMMARY:${escapar('🔒 ' + (b.motivo || 'Bloqueado'))}`), 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  // Fecha o calendário e devolve. As linhas do .ics são separadas por \r\n
  // (padrão desse formato). "text/calendar" avisa que é um calendário;
  // "max-age=300" deixa guardar uma cópia por 5 minutos.
  L.push('END:VCALENDAR');
  return new Response(L.filter(Boolean).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="agenda.ics"', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' },
  });
});
