// =====================================================================
//  DuoTech Beauty — função "agenda-ics"  (Verify JWT: DESLIGADO)
//  Link secreto que o Google Agenda / iPhone "assinam": GET ?t=TOKEN
//  Devolve os atendimentos (30 dias para trás, 120 para frente) e os bloqueios
//  no formato de calendário (.ics). Só leitura.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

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
const semLink = (s: string) => new Response(s, { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const STATUS: Record<string, string> = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Atendendo', concluido: 'Concluído' };

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get('t') || '';
  if (req.method !== 'GET' && req.method !== 'HEAD') return semLink('Use GET');
  if (!/^[a-f0-9]{36}$/.test(t)) return semLink('Link inválido');
  const { data: e } = await admin.from('empresas').select('id, nome, fuso, endereco, cidade').eq('agenda_token', t).maybeSingle();
  if (!e) return semLink('Link inválido ou trocado. Gere um novo em Configurações.');
  const { data: liberada } = await admin.rpc('empresa_liberada', { eid: e.id });
  if (!liberada) return semLink('Acesso pausado. Regularize a assinatura do DuoTech Beauty.');

  const de = new Date(Date.now() - 30 * 86400e3).toISOString();
  const ate = new Date(Date.now() + 120 * 86400e3).toISOString();
  const [{ data: ags }, { data: blq }] = await Promise.all([
    admin.from('agendamentos').select('id, inicio, fim, status, servico_nome, preco, desconto, sinal_valor, sinal_pago, atualizado_em, clientes(nome, whatsapp)')
      .eq('empresa_id', e.id).gte('inicio', de).lte('inicio', ate).not('status', 'in', '(cancelado,faltou)').order('inicio').limit(2000),
    admin.from('bloqueios').select('id, inicio, fim, motivo').eq('empresa_id', e.id).gte('fim', de).lte('inicio', ate).limit(500),
  ]);

  const agora = utc(new Date().toISOString());
  const local = [e.endereco, e.cidade].filter(Boolean).join(', ');
  const L: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DuoTech Beauty//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(e.nome)} (DuoTech)`, `X-WR-TIMEZONE:${e.fuso || 'America/Sao_Paulo'}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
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
  for (const b of (blq || []) as any[]) {
    L.push('BEGIN:VEVENT', `UID:bloqueio-${b.id}@duotechbeauty`, `DTSTAMP:${agora}`, `DTSTART:${utc(b.inicio)}`, `DTEND:${utc(b.fim)}`,
      dobrar(`SUMMARY:${escapar('🔒 ' + (b.motivo || 'Bloqueado'))}`), 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return new Response(L.filter(Boolean).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="agenda.ics"', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' },
  });
});
