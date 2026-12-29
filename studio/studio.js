/*
 * =====================================================================
 *  PARA QUE SERVE ESTE ARQUIVO (studio/studio.js)
 * =====================================================================
 *
 *  Este é o "link da bio" do studio: a página pública onde as CLIENTES
 *  escolhem um serviço e marcam um horário sozinhas, sem precisar falar
 *  com a profissional. Exemplo de endereço: seusite.com/studio-da-ana
 *  A parte "studio-da-ana" se chama SLUG: é o "apelido" do studio no link.
 *
 *  QUEM USA: a cliente final, pelo celular, SEM login da profissional.
 *  A cliente pode ter a conta dela (nome + WhatsApp + senha), mas isso é
 *  bem diferente da conta da profissional que usa o painel (pasta app/).
 *
 *  COMO CONVERSA COM O BANCO (Supabase):
 *  Esta página NUNCA lê nem grava tabelas diretamente. Ela só chama
 *  "funções rpc" (funções guardadas dentro do banco de dados) que rodam
 *  com "security definer" — ou seja, rodam com permissão do dono do banco,
 *  mas só fazem exatamente o que foram programadas para fazer.
 *  Por quê? Porque esta página é pública: qualquer pessoa da internet pode
 *  abri-la e até mexer no código pelo navegador. Se ela pudesse ler a
 *  tabela de clientes direto, alguém mal-intencionado poderia baixar os
 *  dados de todas as clientes. O banco tem RLS (Row Level Security, "segurança
 *  por linha"), que bloqueia o acesso direto às tabelas para quem não está
 *  logado como profissional. As funções rpc são as "portinhas" controladas.
 *
 *  Funções rpc usadas aqui (as principais):
 *   - link_studio ............ dados públicos do studio (nome, cores, serviços...)
 *   - link_proximos .......... próximo horário livre de cada serviço
 *   - link_dias / link_horarios  dias com vaga e horários livres de um dia
 *   - link_agendar ........... cria o agendamento
 *   - link_cupom_ver / link_cupom_aplicar  confere e aplica cupom de desconto
 *   - link_espera_entrar ..... entra na lista de espera
 *   - cliente_cadastrar / cliente_entrar / cliente_sair / cliente_eu
 *   - cliente_remarcar / cliente_cancelar / cliente_trocar_senha
 *   - cliente_informar_sinal . a cliente avisa "já paguei o sinal"
 *   - cliente_avaliar ........ avaliação feita dentro de "Minha conta"
 *   - avaliacao_ver / avaliar_por_link  avaliação em 1 toque (link do WhatsApp)
 *   - confirmar_ver / confirmar_por_link  a cliente confirma o horário pelo link
 *   - link_presente_criar / _informar / _ver  vale-presente
 *   - cliente_clube_assinar / cliente_clube_informar  clube de assinatura
 *
 *  ROTEAMENTO POR HASH (como a página troca de "tela" sem recarregar):
 *  O "hash" é o pedaço do endereço depois do #. Ex.: seusite.com/ana#conta
 *  Mudar o hash NÃO recarrega a página; o navegador só dispara um aviso
 *  chamado "hashchange". A função rotear() escuta esse aviso, lê o hash e
 *  decide qual tela desenhar dentro da <div id="miolo">:
 *    (vazio) ........ lista de serviços (tela inicial)
 *    #horario ....... escolher dia e horário
 *    #confirmar ..... conferir e confirmar (e entrar/criar conta)
 *    #pronto ........ "Agendado!" (+ Pix do sinal, se tiver)
 *    #conta ......... Minha conta (próximos horários, histórico, senha)
 *    #avaliar ....... Minha conta, rolando até a caixa de avaliação
 *    #galeria ....... todas as fotos de trabalhos
 *    #avaliacoes .... todas as avaliações
 *    #presente ...... comprar vale-presente
 *    #clube ......... planos do clube de assinatura
 *    #s=ID .......... atalho direto para um serviço (vindo da galeria, Instagram...)
 *    #vale/CODIGO ... ver um vale-presente
 *    #av/ID/TOKEN ... avaliar um atendimento em 1 toque, sem login
 *    #cf/ID/TOKEN ... confirmar um horário marcado pela profissional, sem login
 *  Vantagem: o botão "voltar" do celular funciona naturalmente e cada tela
 *  tem um endereço próprio que pode ser enviado no WhatsApp.
 *
 *  OS DOIS OBJETOS MAIS IMPORTANTES:
 *   S = dados do Studio (vêm da rpc link_studio): nome, cores, serviços,
 *       fuso, Pix, regras de sinal, galeria, avaliações, relâmpagos...
 *   E = Escolhas da cliente nesta visita: qual serviço, qual dia, qual
 *       horário, se está remarcando, cupom, relâmpago, se vai pagar sinal...
 *
 *  A SEQUÊNCIA DO AGENDAMENTO:
 *   1. serviço (telaServicos)  → guarda em E.servico
 *   2. dia (telaHorario)       → guarda em E.dia
 *   3. horário (carregarHoras) → guarda em E.horario
 *   4. confirmar (telaConfirmar + confirmar) → chama link_agendar
 *   5. pronto (telaPronto)     → mostra o resumo e o Pix do sinal
 *
 *  MAPA DAS SEÇÕES DESTE ARQUIVO (na ordem em que aparecem):
 *   - preparação: slug, conta da cliente, função rpc, datas no fuso, sinal/Pix
 *   - CARREGAR O STUDIO (link_studio) e ligar o roteador
 *   - tema, barra "Agendar agora", capa, chip da conta
 *   - ROTAS: rotear()
 *   - 1. SERVIÇOS · 2. DIA E HORÁRIO (+ lista de espera) · 3. CONFIRMAR
 *   - entrar / criar conta · PRONTO! (+ Google Agenda / arquivo .ics)
 *   - MINHA CONTA (remarcar, cancelar, senha, clube, avaliar)
 *   - PIX genérico · HORÁRIO RELÂMPAGO e PROMOÇÃO · VITRINE (galeria e avaliações)
 *   - AVALIAR PELO LINK · AVALIAR (Minha conta) · VALE-PRESENTE · CLUBE
 * =====================================================================
 */

// =====================================================================
//  Link de agendamento da cliente final  — seusite.com/nome-do-studio
//  Etapas: serviço → dia e horário → confirmar (entrar/criar conta) → pronto (+ sinal pelo Pix)
//  Minha conta: próximos horários (remarcar/cancelar), histórico, senha, clube, avaliar
//  Vitrine: galeria, avaliações, vale-presente, clube de assinatura, horário relâmpago
// =====================================================================
(async function () {
  // A linha acima "(async function () { ... })();" cria uma função que roda
  // sozinha assim que o arquivo carrega. Ela é "async" para poder usar
  // "await" (esperar o banco responder) lá dentro. Tudo que é declarado aqui
  // dentro fica "guardado" nesta função e não bagunça o resto da página.

  // window.DB é a "caixa de ferramentas" comum do sistema (arquivo compartilhado).
  // A linha seguinte "desembrulha" as ferramentas que vamos usar. Exemplos:
  //   sb      → conexão com o Supabase
  //   $ / $$  → atalhos para achar 1 elemento / vários elementos na página
  //   esc     → "escapa" texto antes de colocar no HTML (explicado mais abaixo)
  //   moeda   → 35 vira "R$ 35,00"
  //   toast   → mostra aquele aviso rápido no canto da tela
  //   carregando → põe o botão em modo "Carregando..." para evitar clique duplo
  //   linkWa  → monta o link do WhatsApp com mensagem pronta
  //   funcao  → chama uma Edge Function (ex.: notificar o celular da profissional)
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, carregando, linkWa, foneBonito, CATEGORIAS, duracaoTxt, funcao } = D;

  // location.pathname é o caminho do endereço. Em "seusite.com/Studio-Da-Ana#conta"
  // o pathname é "/Studio-Da-Ana"; pegamos o 1º pedaço e deixamos minúsculo:
  // slug = "studio-da-ana". É ele que diz ao banco DE QUAL studio estamos falando.
  // CHAVE é o nome da "gaveta" no localStorage onde guardamos a conta da cliente
  // (uma gaveta por studio, assim a mesma cliente pode ter contas em studios diferentes).
  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  // CANAL (1.52): de onde a cliente veio, ex.: ?origem=story (a figurinha de link
  // do Instagram, copiada em "Gerar stories"). Fica guardado na aba do navegador
  // para não se perder ao trocar de tela ou entrar na conta, e é gravado no
  // horário depois de marcado (rpc link_canal). Sem origem = null.
  const CANAL = (() => {
    try {
      const q = String(new URLSearchParams(location.search).get('origem') || '').toLowerCase();
      if (/^[a-z0-9_-]{1,20}$/.test(q)) sessionStorage.setItem('duo_canal', q);
      return sessionStorage.getItem('duo_canal');
    } catch (e) { return null; }
  })();
  const CHAVE = 'duo_cli_' + slug;
  // S começa vazio (null) e é preenchido quando a rpc link_studio responder.
  // conta = a cliente logada neste celular (ou null se ninguém entrou).
  // E = as escolhas da cliente. Cada campo:
  //   servico  → o serviço escolhido (objeto com id, nome, preço, duração...)
  //   dia      → "2026-10-15" (texto no formato ano-mês-dia)
  //   horario  → "2026-10-15T14:00:00-03:00" (data e hora completas)
  //   remarcar → o agendamento antigo, quando ela está remarcando
  //   cat      → filtro de categoria na lista de serviços ('todas' = sem filtro)
  //   diasCarregados → dias já buscados no banco (para não buscar de novo)
  //   feito    → o agendamento que acabou de ser criado (usado na tela "pronto")
  //   pagarSinal → true/false quando o sinal é opcional e ela escolhe
  //   relampago → o horário relâmpago escolhido (vaga de última hora)
  //   cupom    → cupom de desconto aplicado
  let S = null;                      // dados do studio
  let conta = lerConta();            // { token, nome, whatsapp }
  const E = { servico: null, profissional: null, dia: null, horario: null, remarcar: null, cat: 'todas', diasCarregados: [], feito: null, pagarSinal: null, relampago: null, cupom: null };

  // ---------- lembrar a conta da cliente neste celular ----------
  // localStorage é um "caderninho" que o navegador guarda no próprio celular,
  // mesmo depois de fechar a página. Só aceita texto, por isso usamos
  // JSON.stringify (objeto → texto) para guardar e JSON.parse (texto → objeto) para ler.
  // Guardamos { token, nome, whatsapp }. O TOKEN é uma senha temporária e
  // secreta que o banco entrega quando a cliente entra: nas próximas visitas
  // ela não precisa digitar a senha de novo, basta mandar o token.
  // O "try { } catch" existe porque em modo anônimo ou com o armazenamento
  // bloqueado o localStorage dá erro — aí simplesmente seguimos sem lembrar.
  // Exemplo: lerConta() → { token: "a1b2...", nome: "Maria Souza", whatsapp: "44999998888" }
  function lerConta() { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; } }
  // salvarConta(c): guarda a conta (ou apaga, se c for null = "sair") e
  // atualiza o botãozinho do topo, que mostra o 1º nome ou "Entrar".
  function salvarConta(c) { conta = c; try { c ? localStorage.setItem(CHAVE, JSON.stringify(c)) : localStorage.removeItem(CHAVE); } catch (e) {} atualizarChip(); }

  // ---------- rpc(nome, args): o "telefone" desta página com o banco ----------
  // Recebe o nome da função do banco e os parâmetros; devolve a resposta.
  // Exemplo: await rpc('link_studio', { p_slug: 'studio-da-ana' })
  //          → { nome: 'Studio da Ana', servicos: [...], fuso: 'America/Sao_Paulo', ... }
  // Conceito de PROMISE: pedir algo ao banco leva um tempinho (internet).
  // Uma Promise é uma "promessa de resposta futura". O "await" faz o código
  // esperar a resposta chegar antes de seguir para a próxima linha.
  // Se der erro, lançamos (throw) um erro com mensagem amigável em português.
  // Se o banco responder { sair: true } (token vencido/inválido), apagamos a
  // conta guardada no celular, para a cliente entrar de novo.
  const rpc = async (nome, args) => {
    const { data, error } = await sb.rpc(nome, args);
    if (error) throw new Error(/Failed to fetch/i.test(error.message) ? 'Sem conexão com a internet.' : error.message);
    if (data && data.sair) salvarConta(null);
    return data;
  };

  // ---------- formatação no fuso do studio ----------
  // FUSO HORÁRIO: o banco guarda os horários num padrão mundial (UTC).
  // Para mostrar "14:00" certinho, convertemos para o fuso DO STUDIO (não o
  // do celular da cliente). Assim, uma cliente viajando em outro fuso ainda
  // vê o horário certo do studio. Se o studio não informou, usamos São Paulo.
  // Exemplos (fuso de São Paulo):
  //   hora('2026-10-15T17:00:00Z')      → "14:00"
  //   dataLonga('2026-10-15T17:00:00Z') → "quinta-feira, 15 de outubro"
  //   diaSemana('2026-10-15') → "qui"   ·  diaMes('2026-10-15') → "out"
  //   somaDias('2026-10-30', 3) → "2026-11-02"   ·  pn('Maria Souza') → "Maria"
  // O truque "+ 'T12:00:00'" (meio-dia) evita que a data "pule" para o dia
  // anterior por causa de diferença de fuso ao transformar texto em data.
  const fuso = () => (S && S.fuso) || 'America/Sao_Paulo';
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso() });
  const dataLonga = (iso) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: fuso() });
  const diaSemana = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const diaMes = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return D.isoLocal(x); };
  const pn = (n) => (n || '').split(' ')[0];

  // ---------- sinal ----------
  // SINAL = um valor pago adiantado pelo Pix para garantir o horário.
  // POR QUÊ? Para diminuir as faltas ("bolo"): quem paga um pedacinho antes
  // dificilmente esquece de ir, e se faltar o studio não fica no prejuízo.
  // O modo pode ser: 'desligado', 'opcional' (cliente escolhe) ou 'obrigatorio'.
  // Só existe sinal se o studio cadastrou uma chave Pix (S.pix).
  // sinalDe(servico) → valor do sinal daquele serviço, ou 0 se não tiver.
  //   Ex.: serviço com sinal 20 e modo 'obrigatorio' → 20
  // prazoTxt(min) → texto do prazo para pagar. Ex.: 120 → "2 hora(s)"; 2880 → "2 dia(s)"
  const modoSinal = () => (S && S.pix && S.sinal_modo) || 'desligado';
  const sinalDe = (s) => (modoSinal() !== 'desligado' && s && Number(s.sinal) > 0) ? Number(s.sinal) : 0;
  const prazoTxt = (min) => min >= 1440 ? `${Math.round(min / 1440)} dia(s)` : min >= 60 ? `${Math.round(min / 60)} hora(s)` : `${min} minutos`;

  // bloco do Pix do sinal (QR + copia e cola + "Já paguei")
  // pixSinalHtml(ag): recebe o agendamento { id, sinal, servico, inicio } e
  // DEVOLVE um pedaço de HTML (texto) com o QR Code e o "Pix copia e cola".
  // window.PIX.payload monta o código Pix oficial com chave, valor e um
  // identificador (txid) — aqui "SNL" + id do agendamento, para o studio
  // reconhecer de qual horário é aquele pagamento no extrato.
  //
  // TEMPLATE LITERAL: o texto entre crases `...` permite misturar HTML com
  // valores do JavaScript usando ${ ... }. Ex.: `Olá ${nome}` → "Olá Maria".
  //
  // ESCAPE DE HTML com esc(): todo texto que veio de pessoas (nome, recado,
  // comentário...) passa por esc() antes de entrar no HTML. Ele troca < > & "
  // por códigos inofensivos. Sem isso, alguém poderia cadastrar o nome
  // "<script>roubar()</script>" e esse código rodaria no celular de outras
  // pessoas (ataque chamado XSS). Com esc(), aparece só como texto.
  // Portugal: telemóvel de 9 dígitos vai com o 351 na frente (igual ao que fica guardado)
  const waLink = (v) => D.pais() === 'PT' ? D.foneLimpo(v) : v;

  function pixSinalHtml(ag) {
    if (!S.pix) return '';
    // Portugal (1.63): não existe Pix. A cliente paga o sinal por MB WAY para o
    // telemóvel do studio (guardado no lugar da chave) e toca em "Já paguei".
    if (D.pais() === 'PT') {
      const num = foneBonito(S.pix.chave);
      return `<div class="sinal-pix" data-pix="${ag.id}" data-sem-traducao>
      <div class="fw-semibold mb-1">Pague o sinal de ${esc(moeda(ag.sinal))} por MB WAY</div>
      <div class="muted small mb-2">Abra a app MB WAY → <b>Enviar dinheiro</b> → para o número:</div>
      <div class="pix-copia" style="font-size:20px;font-weight:700;text-align:center">${esc(num)}</div>
      <div class="d-grid gap-2 mt-2">
        <button class="btn btn-soft" data-copiar-pix="${esc(D.soNumeros(S.pix.chave).replace(/^351/, ''))}"><i class="bi bi-clipboard me-1"></i>Copiar número</button>
        <button class="btn btn-rose py-3" data-ja-paguei="${ag.id}"><i class="bi bi-check2-circle me-1"></i>Já paguei o sinal</button>
      </div>
      <div class="muted small mt-2">Destinatário: ${esc(S.pix.nome || S.nome)}</div>
    </div>`;
    }
    if (!window.PIX) return '';
    const codigo = window.PIX.payload({ tipo: S.pix.tipo, chave: S.pix.chave, nome: S.pix.nome, cidade: S.pix.cidade,
      valor: ag.sinal, txid: ('SNL' + String(ag.id).replace(/[^a-z0-9]/gi, '')).toUpperCase().slice(0, 25), descricao: 'Sinal ' + ag.servico });
    return `<div class="sinal-pix" data-pix="${ag.id}">
      <div class="pix-qr">${window.PIX.qrSvg(codigo)}</div>
      <div class="muted small mb-2">Abra o app do seu banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
      <div class="pix-copia">${esc(codigo)}</div>
      <div class="d-grid gap-2 mt-2">
        <button class="btn btn-soft" data-copiar-pix="${esc(codigo)}"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
        <button class="btn btn-rose py-3" data-ja-paguei="${ag.id}"><i class="bi bi-check2-circle me-1"></i>Já paguei o sinal</button>
      </div>
      <div class="muted small mt-2">Recebedor: ${esc(S.pix.nome || S.nome)}</div>
    </div>`;
  }

  // ligarPix(box, ag, depois): dá vida aos botões do bloco do Pix que
  // pixSinalHtml desenhou dentro de "box".
  //  - "Copiar código Pix": copia para a área de transferência do celular.
  //  - "Já paguei o sinal": avisa o banco (rpc cliente_informar_sinal) e manda
  //    notificação para a profissional. POR QUÊ "avisar"? Um Pix comum não
  //    avisa o sistema sozinho; então a cliente informa e a profissional
  //    confere no app do banco antes de confirmar. Depois oferecemos o
  //    WhatsApp para a cliente mandar o comprovante.
  //  - "depois" é uma função opcional para rodar no final (se alguém pedir).
  function ligarPix(box, ag, depois) {
    // navigator.clipboard copia texto; se o celular bloquear, damos a dica de
    // segurar o dedo no código para copiar manualmente.
    $$('[data-copiar-pix]', box).forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiarPix); toast(D.pais() === 'PT' ? 'Número copiado! Cole na app MB WAY.' : 'Código Pix copiado! Cole no app do banco.', 'ok'); }
      catch (e) { toast('Segure o dedo no código acima para copiar.', 'info'); }
    });
    $$('[data-ja-paguei]', box).forEach(b => b.onclick = async () => {
      carregando(b, true, 'Avisando...');
      const r = await rpc('cliente_informar_sinal', { p_slug: slug, p_token: conta && conta.token, p_agendamento: ag.id }).catch(e => ({ erro: e.message }));
      if (r.erro) { toast(r.erro, 'erro'); carregando(b, false); return; }
      funcao('notificar', { agendamento_id: ag.id }).catch(() => {});
      toast('Obrigada! O studio vai conferir o Pix. 💖', 'ok');
      if (S.whatsapp) {
        const txt = `Oi! Paguei o sinal de ${moeda(ag.sinal)} do meu horário de *${ag.servico}* — ${dataLonga(ag.inicio)}, às ${hora(ag.inicio)}. Segue o comprovante:`;
        box.insertAdjacentHTML('beforeend', `<a class="btn btn-wa w-100 mt-2" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txt)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante no WhatsApp</a>`);
      }
      b.outerHTML = '<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado</b><br><span class="muted">O studio confere e confirma seu horário.</span></div></div>';
      if (depois) depois();
    });
  }

  // =================================================================
  //  CARREGAR O STUDIO
  // =================================================================
  // Primeira coisa que a página faz: pedir ao banco os dados do studio pelo slug.
  // Se a internet falhar → tela "Sem conexão". Se o slug não existir → tela
  // "Studio não encontrado". O "return" para tudo aqui: sem studio, não há o que mostrar.
  try { S = await rpc('link_studio', { p_slug: slug }); }
  catch (e) { return telaErro('bi-wifi-off', 'Sem conexão', 'Confira sua internet e tente de novo.'); }
  if (!S || S.erro) return telaErro('bi-shop', 'Studio não encontrado', 'Confira se o endereço do link está certinho.');
  D.definirPais(S.fuso);   // studio de Portugal: euro, +351, MB WAY e palavras de Portugal (1.63)

  // LINK DE UMA PROFISSIONAL (1.60): seusite/studio/apelido. Se o 2º pedaço do
  // endereço for o apelido de uma profissional da equipe, o link mostra só ela
  // (os horários livres e a agenda são os dela) e o topo leva o nome dela.
  const apelidoProf = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '').toLowerCase();
  if (apelidoProf) {
    const dela = (S.profissionais || []).find(p => (p.slug || '').toLowerCase() === apelidoProf);
    if (dela) { S.profissionais = [dela]; E.profissional = dela; S.profissional = dela.nome; }
  }

  // Deu certo: pintamos a página com as cores do studio, aplicamos o tema,
  // trocamos o título da aba e desenhamos a capa (logo, nome, botões).
  D.aplicarCores(S.cor_principal, S.cor_destaque);
  document.querySelector('meta[name=theme-color]').content = S.cor_principal;
  aplicarTema();
  document.title = `${S.nome} · Agende seu horário`;
  desenharCapa();
  atualizarChip();
  // Aqui ligamos o roteador: toda vez que o hash (#...) do endereço mudar,
  // o navegador chama rotear(). E chamamos rotear() uma vez agora, para
  // desenhar a primeira tela de acordo com o endereço que a cliente abriu.
  window.addEventListener('hashchange', rotear);
  rotear();

  // Curiosidade: as funções abaixo (aplicarTema, desenharCapa...) são usadas
  // ACIMA antes de "aparecerem" no arquivo. Isso funciona porque o JavaScript
  // "conhece" todas as declarações "function nome() {}" antes de rodar.

  // ---------- tema do link (1.14): clássico · luxo · rosa  (?tema=x mostra a prévia) ----------
  // aplicarTema(): o studio escolhe no painel o visual do link (clássico,
  // luxo ou rosa). Cada tema tem uma fonte do Google Fonts e uma classe CSS.
  // Ex.: abrir seusite.com/ana?tema=luxo mostra a prévia do tema luxo
  // (útil para a profissional testar antes de escolher), sem mudar nada salvo.
  function aplicarTema() {
    const FONTES = { luxo: 'Cormorant+Garamond:wght@500;600;700', rosa: 'DM+Serif+Display:ital@0;1' };
    const pedido = new URLSearchParams(location.search).get('tema');
    const tema = (FONTES[pedido] || pedido === 'classico') ? pedido : S.tema;
    if (!FONTES[tema]) return;
    document.body.classList.add('tema-' + tema);
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${FONTES[tema]}&display=swap`;
    document.head.appendChild(l);
    if (tema === 'luxo') document.querySelector('meta[name=theme-color]').content = '#141112';
  }

  // barra fixa "Agendar agora" (só na tela de serviços)
  // montarBarra(): cria uma vez só (por isso o "if ... return") a barra fixa
  // no rodapé com "Agendar agora" + botão do WhatsApp. Tocar em "Agendar
  // agora" rola a tela suavemente até a lista de serviços.
  function montarBarra() {
    if ($('#barraAgendar')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="barra-agendar" id="barraAgendar"><div class="dentro">
      <button class="btn btn-rose" id="barraIr"><i class="bi bi-calendar-check me-1"></i>Agendar agora</button>
      ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" aria-label="Chamar no WhatsApp" href="${linkWa(S.whatsapp, 'Oi! Vim pelo seu link de agendamento 💖')}"><i class="bi bi-whatsapp"></i></a>` : ''}
    </div></div>`);
    $('#barraIr').onclick = () => { const l = $('.lista-serv'); if (l) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); else location.hash = ''; };
  }

  // próximo horário livre de cada serviço ("Livre hoje às 15h")
  // livreTxt(iso): recebe a data/hora do próximo horário livre e devolve um
  // texto curtinho. Ex.: hoje às 15:00 → "● Livre hoje às 15h";
  // amanhã às 9:30 → "● Livre amanhã às 9h30"; daqui a 3 dias → "● Livre sex às 10h".
  // (O formato 'en-CA' é só um truque para obter a data como "2026-10-15".)
  // POR QUÊ mostrar isso? Ver que há vaga logo dá um empurrãozinho para agendar.
  function livreTxt(iso) {
    if (!iso) return '';
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: fuso() }).format(new Date(iso));
    const dif = Math.round((new Date(dia + 'T12:00:00') - new Date(S.hoje + 'T12:00:00')) / 864e5);
    const quando = dif === 0 ? 'hoje' : dif === 1 ? 'amanhã' : diaSemana(dia);
    const [h, m] = hora(iso).split(':');
    return `● Livre ${quando} às ${+h}h${m === '00' ? '' : m}`;
  }
  // carregarProximos(): busca (só uma vez por visita) o próximo horário livre
  // de cada serviço pela rpc link_proximos e preenche os chips "Livre hoje..."
  // que já estão na tela. Ela chega DEPOIS da lista, para a página abrir rápido.
  async function carregarProximos() {
    if (S.proximos) return;
    S.proximos = {};
    try { S.proximos = (await rpc('link_proximos', { p_slug: slug })) || {}; } catch (e) { return; }
    $$('[data-livre]').forEach(el => { el.textContent = livreTxt(S.proximos[el.dataset.livre]); });
  }

  // blocoSobre(): cartão "Oi! Eu sou a Ana" com foto, texto e selos
  // (ex.: "Certificada", "10 anos de experiência"). Devolve '' (nada) se a
  // profissional não preencheu o "sobre" no painel.
  function blocoSobre() {
    const so = S.sobre || {};
    const selos = (so.selos || []).filter(Boolean);
    if (!so.texto && !selos.length) return '';
    const foto = S.foto_url ? `<div class="sobre-foto" style="background-image:${D.cssUrl(S.foto_url)}"></div>` : '<div class="sobre-foto"><i class="bi bi-person-heart"></i></div>';
    return `<div class="sobre-card">${foto}<div>
      <div class="t">Oi! Eu sou ${esc(pn(S.profissional) || S.nome)}</div>
      ${so.texto ? `<div class="d">${esc(so.texto)}</div>` : ''}
      ${selos.length ? `<div class="sobre-selos">${selos.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div></div>`;
  }

  // =================================================================
  // desenharCapa(): preenche o topo da página: nome do studio, profissional,
  // cidade, nota média das avaliações, logo/foto e os botões da capa.
  // Usa textContent (não innerHTML) para o nome: textContent sempre trata o
  // valor como texto puro, então é seguro mesmo sem esc().
  function desenharCapa() {
    $('#nomeStudio').textContent = S.nome;
    $('#subStudio').innerHTML = [S.profissional ? esc(S.profissional) : '', S.cidade ? `<i class="bi bi-geo-alt"></i> ${esc(S.cidade)}` : '']
      .filter(Boolean).join(' · ') + (S.avaliacao && S.avaliacao.qtd > 0 ? `<a href="#avaliacoes" class="nota-capa"><i class="bi bi-star-fill"></i> ${String(S.avaliacao.media).replace('.', ',')} <span>(${S.avaliacao.qtd} ${S.avaliacao.qtd === 1 ? 'avaliação' : 'avaliações'})</span></a>` : '');
    const lg = $('#logoStudio');
    // logo + foto no cantinho · só logo · só foto (redonda) · inicial do nome
    if (S.logo_url) {
      lg.style.backgroundImage = D.cssUrl(S.logo_url); lg.classList.add('contem');
      if (S.foto_url) { const sp = document.createElement('span'); sp.className = 'foto-canto'; sp.style.backgroundImage = D.cssUrl(S.foto_url); lg.replaceChildren(sp); }
    } else if (S.foto_url) {
      lg.style.backgroundImage = D.cssUrl(S.foto_url); lg.classList.add('redondo');
    } else lg.textContent = (S.nome || '?').trim()[0].toUpperCase();
    const fav = document.querySelector('link[rel=icon]'); if (fav && (S.logo_url || S.foto_url)) fav.href = D.urlSegura(S.logo_url || S.foto_url) || fav.href;
    // Botões da capa: só aparecem se o studio tiver aquela informação.
    // encodeURIComponent prepara um texto para ir dentro de um link
    // (troca espaços e acentos por códigos que o endereço aceita).
    const b = [];
    if (S.whatsapp) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Vim pelo seu link de agendamento 💖')}"><i class="bi bi-whatsapp"></i> WhatsApp</a>`);
    if (S.instagram) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://instagram.com/${encodeURIComponent(S.instagram)}"><i class="bi bi-instagram"></i> Instagram</a>`);
    if (S.endereco) b.push(`<a class="btn-capa" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(S.endereco + (S.cidade ? ', ' + S.cidade : ''))}"><i class="bi bi-geo-alt"></i> Como chegar</a>`);
    if (S.presente) b.push(`<a class="btn-capa" href="#presente"><i class="bi bi-gift"></i> Vale-presente</a>`);
    if ((S.clube || []).length) b.push(`<a class="btn-capa" href="#clube"><i class="bi bi-gem"></i> Clube</a>`);
    $('#botoesStudio').innerHTML = b.join('');
    $('#btnConta').onclick = () => { location.hash = '#conta'; };
  }

  // atualizarChip(): botão do topo mostra "Maria" (logada) ou "Entrar".
  function atualizarChip() {
    const t = $('#txtConta'); if (!t) return;
    t.textContent = conta ? pn(conta.nome) : 'Entrar';
  }

  // telaErro(ícone, título, texto): tela simples de erro.
  // Ex.: telaErro('bi-shop', 'Studio não encontrado', 'Confira o link.')
  function telaErro(ic, titulo, txt) {
    $('#capa').classList.add('capa-min');
    $('#nomeStudio').textContent = '';
    $('#miolo').innerHTML = `<div class="card-db vazio mt-3"><i class="bi ${ic}"></i><h2 class="h5">${titulo}</h2><p class="mb-0">${txt}</p></div>`;
  }

  // etapas(n): desenha a "trilha" Serviço → Horário → Confirmar, marcando as
  // etapas já feitas (✓) e a atual. Ex.: etapas(2) = Serviço feito, Horário atual.
  // Ajuda a cliente a saber quanto falta — menos gente desiste no meio.
  function etapas(n) {
    const nomes = ['Serviço', 'Horário', 'Confirmar'];
    return `<div class="etapas">${nomes.map((t, i) => `<div class="etapa ${i + 1 < n ? 'feita' : i + 1 === n ? 'atual' : ''}">
      <span>${i + 1 < n ? '<i class="bi bi-check"></i>' : i + 1}</span>${t}</div>`).join('<div class="linha"></div>')}</div>`;
  }

  // =================================================================
  //  ROTAS (#horario, #confirmar, #pronto, #conta)
  // =================================================================
  // rotear(): o "guarda de trânsito" da página. Lê o hash do endereço e
  // chama a tela certa. Ex.: endereço "...#conta" → r = "conta" → telaConta().
  // location.hash devolve "#conta"; o .slice(1) tira o "#".
  // A ORDEM dos testes importa:
  //  1. vale-presente e avaliação por link funcionam MESMO com a agenda
  //     pausada (a cliente pode ver o vale ou avaliar um atendimento antigo);
  //  2. se o studio pausou a agenda online (S.aberto falso) → telaFechada;
  //  3. as outras telas. #confirmar e #horario só abrem se a cliente já
  //     escolheu serviço/horário; senão (ex.: ela recarregou a página e as
  //     escolhas se perderam) voltamos para a lista de serviços.
  function rotear() {
    const r = location.hash.slice(1);
    document.body.classList.remove('com-barra');
    window.scrollTo({ top: r ? Math.max(0, $('#miolo').offsetTop - 12) : 0, behavior: 'smooth' });
    if (r.startsWith('vale/')) return telaValeVer(decodeURIComponent(r.slice(5)));
    // "#av/123/abc" → split('/') vira ['av', '123', 'abc'] → id = '123', tk = 'abc'
    if (r.startsWith('av/')) { const [, id, tk] = r.split('/'); return telaAvaliarLink(id, tk); }
    if (r.startsWith('cf/')) { const [, id, tk] = r.split('/'); return telaConfirmarLink(id, tk); }
    if (!S.aberto) return telaFechada();
    if (r.startsWith('s=')) {                                   // link direto de um serviço (galeria, IA, Instagram)
      const sv = (S.servicos || []).find(x => x.id === r.slice(2));
      // Achou o serviço: zera as escolhas antigas e pula direto para "escolher horário".
      // history.replaceState troca o endereço para #horario SEM disparar
      // hashchange e sem criar uma entrada a mais no botão "voltar".
      if (sv) { E.servico = sv; E.dia = null; E.horario = null; E.diasCarregados = []; E.pagarSinal = null; E.relampago = null; history.replaceState(null, '', '#horario'); return telaHorario(); }
    }
    if (r === 'conta' || r === 'avaliar') return telaConta(r === 'avaliar');
    if (r === 'galeria') return telaGaleria();
    if (r === 'avaliacoes') return telaAvaliacoes();
    if (r === 'presente') return telaPresente();
    if (r === 'clube') return telaClube();
    if (r === 'pronto' && E.feito) return telaPronto();
    if (r === 'confirmar' && E.servico && E.horario) return telaConfirmar();
    if (r === 'horario' && E.servico) return telaHorario();
    // Nenhuma rota combinou (ou hash vazio): tela inicial, saindo de
    // qualquer remarcação ou relâmpago que estivesse em andamento.
    E.remarcar = null; E.relampago = null;
    return telaServicos();
  }

  // telaFechada(): quando a profissional desliga a agenda online no painel
  // (férias, agenda cheia...), a cliente vê este aviso + botão do WhatsApp.
  function telaFechada() {
    $('#miolo').innerHTML = `
      <div class="card-db vazio"><i class="bi bi-calendar-x"></i>
        <h2 class="h5">Agenda online pausada</h2>
        <p>No momento não estamos recebendo agendamentos pelo link.</p>
        ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Queria agendar um horário 💖')}"><i class="bi bi-whatsapp me-1"></i>Chamar no WhatsApp</a>` : ''}
      </div>`;
  }

  // =================================================================
  //  1. SERVIÇOS
  // =================================================================
  // telaServicos(): ETAPA 1. Mostra, de cima para baixo: "sobre", promoções,
  // horários relâmpago, a trilha de etapas, os filtros de categoria, os
  // cartões de serviço e, no fim, a vitrine (fotos e avaliações).
  // Ao tocar num serviço: guarda em E.servico e vai para #horario.
  function telaServicos() {
    const lista = S.servicos || [];
    if (!lista.length) {
      $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-magic"></i>Ainda não há serviços disponíveis para agendar online.
        ${S.whatsapp ? `<div class="mt-3"><a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp)}"><i class="bi bi-whatsapp me-1"></i>Chamar no WhatsApp</a></div>` : ''}</div>`;
      return;
    }
    // new Set(...) remove repetidos: de ['unhas','cilios','unhas'] fica ['unhas','cilios'].
    // Assim montamos os botões de filtro só com categorias que existem.
    const cats = [...new Set(lista.map(s => s.categoria))];
    const filtrada = lista.filter(s => E.cat === 'todas' || s.categoria === E.cat);
    montarBarra(); document.body.classList.add('com-barra');
    // innerHTML troca TODO o conteúdo do "miolo" pelo HTML montado no template
    // abaixo. Cada cartão mostra foto (ou ícone da categoria), selo "Mais pedido",
    // duração, preço, o chip "Livre hoje..." e o chip do sinal, quando houver.
    // O .map(...).join('') transforma a lista de serviços numa sequência de cartões.
    if ((S.profissionais || []).length && !E.profissional) E.profissional = S.profissionais[0];
    $('#miolo').innerHTML = `
      ${blocoSobre()}
      ${blocoPromo()}
      ${blocoRelampago()}
      ${etapas(1)}
      ${(S.profissionais || []).length >= 2 ? `<div class="mb-3"><div class="muted small mb-1"><i class="bi bi-person-heart me-1"></i>Com quem você quer agendar?</div>
        <div class="filtros" id="profChips">${S.profissionais.map(p => `<button type="button" data-p="${p.id}" class="${E.profissional && E.profissional.id === p.id ? 'ativo' : ''}"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(p.cor || '#C2477A')};margin-right:6px;vertical-align:middle"></span>${esc(p.nome)}</button>`).join('')}</div></div>` : ''}
      <h2 class="titulo-etapa">Qual serviço você quer?</h2>
      ${cats.length > 1 ? `<div class="filtros mb-3" id="cats"><button data-c="todas" class="${E.cat === 'todas' ? 'ativo' : ''}">Todos</button>
        ${cats.map(c => `<button data-c="${c}" class="${E.cat === c ? 'ativo' : ''}"><i class="bi ${CATEGORIAS[c]?.icone || 'bi-heart'} me-1"></i>${CATEGORIAS[c]?.nome || c}</button>`).join('')}</div>` : ''}
      <div class="lista-serv">${filtrada.map(s => {
        const cat = CATEGORIAS[s.categoria] || CATEGORIAS.outros;
        const capa = s.foto_url ? `background-image:${D.cssUrl(s.foto_url)}` : 'background:linear-gradient(135deg, var(--rose), color-mix(in srgb, var(--rose) 45%, white))';   // cor do studio
        return `<button class="serv-card" data-s="${s.id}">
          <div class="capa" style="${capa}">${s.foto_url ? '' : `<i class="bi ${cat.icone}"></i>`}</div>
          <div class="info">${s.id === S.mais_pedido ? '<div class="selo-top">Mais pedido</div>' : ''}<div class="t">${esc(s.nome)}</div>
            ${s.descricao ? `<div class="d">${esc(s.descricao)}</div>` : ''}
            <div class="m"><span><i class="bi bi-clock"></i> ${duracaoTxt(s.duracao_min)}</span><b>${moeda(s.preco)}</b></div>
            ${Array.isArray(s.manutencao) && s.manutencao.length ? `<div class="manut">${s.manutencao.map(m => `<span><i class="bi bi-arrow-repeat"></i> ${esc(m.rotulo)}</span><b>${moeda(m.preco)}</b>`).join('')}</div>` : ''}
            <div class="livre-chip" data-livre="${s.id}">${livreTxt((S.proximos || {})[s.id])}</div>
            ${sinalDe(s) ? `<div class="chip-sinal"><i class="bi bi-shield-check"></i>Sinal ${moeda(sinalDe(s))}${modoSinal() === 'opcional' ? ' (opcional)' : ''}</div>` : ''}</div>
          <i class="bi bi-chevron-right seta"></i></button>`;
      }).join('')}</div>`;
    // Depois de desenhar, "ligamos" os botões. HTML recém-criado não faz nada
    // sozinho: precisamos dizer o que acontece no clique (onclick).
    $('#miolo').insertAdjacentHTML('beforeend', blocoVitrine());
    ligarRelampago(); ligarGaleria($('#miolo')); carregarProximos();
    const c = $('#cats'); if (c) c.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.cat = b.dataset.c; telaServicos(); } };
    const pc = $('#profChips'); if (pc) pc.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.profissional = (S.profissionais || []).find(p => p.id === b.dataset.p) || null; telaServicos(); } };
    $$('[data-s]').forEach(b => b.onclick = () => {
      E.servico = S.servicos.find(s => s.id === b.dataset.s); E.dia = null; E.horario = null; E.diasCarregados = []; E.pagarSinal = null; E.relampago = null;
      location.hash = '#horario';
    });
  }

  // =================================================================
  //  2. DIA E HORÁRIO
  // =================================================================
  // telaHorario(): ETAPA 2. Desenha a "moldura" (resumo do serviço, faixa de
  // dias, área dos horários e a lista de espera) e depois vai enchendo:
  //  1. busca os dias com vaga (se ainda não buscou);
  //  2. se nenhum dia foi escolhido, seleciona sozinha o 1º dia com vaga —
  //     a cliente já vê horários sem precisar tocar em nada;
  //  3. carrega os horários desse dia. Sem vaga nenhuma → botão "Pedir encaixe".
  // Também é usada para REMARCAR (aí aparece a faixa "Remarcando").
  async function telaHorario() {
    const s = E.servico;
    $('#miolo').innerHTML = `
      ${E.remarcar ? '<div class="faixa"><i class="bi bi-arrow-repeat ic"></i><div class="txt"><b>Remarcando</b> — escolha o novo dia e horário.</div></div>' : etapas(2)}
      <div class="resumo-serv"><div><div class="t">${esc(s.nome)}</div><div class="muted small">${duracaoTxt(s.duracao_min)} · ${moeda(s.preco)}${(S.profissionais || []).length >= 2 && E.profissional ? ' · com ' + esc(E.profissional.nome) : ''}</div></div>
        ${E.remarcar ? '' : '<a href="#" id="trocarServ">Trocar</a>'}</div>
      <h2 class="titulo-etapa">Escolha o dia</h2>
      <div class="dias" id="dias"><div class="esqueleto" style="height:78px;width:100%"></div></div>
      <h2 class="titulo-etapa mt-3" id="tituloHoras">Horários livres</h2>
      <div id="horas"></div>
      <div id="espera"></div>`;
    const t = $('#trocarServ'); if (t) t.onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    if (!E.diasCarregados.length) await carregarDias(S.hoje);
    desenharDias();
    if (!E.dia) { const livre = E.diasCarregados.find(d => d.livres > 0); E.dia = livre ? livre.dia : null; }
    desenharDias();
    desenharEspera();
    if (E.dia) carregarHoras(); else $('#horas').innerHTML = `<div class="card-db vazio"><i class="bi bi-calendar-x"></i>Sem horários livres nos próximos dias.
      ${S.whatsapp ? `<div class="mt-3"><a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Queria um horário para ${s.nome}. Tem algum encaixe? 💖`)}"><i class="bi bi-whatsapp me-1"></i>Pedir encaixe</a></div>` : ''}</div>`;
  }

  // carregarDias(de): busca no banco (rpc link_dias) até 14 dias a partir da
  // data "de", sem passar do limite que o studio abre para agendar
  // (S.dias_abertos, ex.: 30 dias à frente). Cada item vem como
  // { dia: '2026-10-15', livres: 4 } e é ACRESCENTADO em E.diasCarregados.
  // Buscar aos pouquinhos (14 por vez) deixa a tela rápida; o botão "mais"
  // busca os próximos 14 quando a cliente quiser.
  async function carregarDias(de) {
    const fim = somaDias(S.hoje, S.dias_abertos);
    if (de > fim) return;
    const qtd = Math.min(14, Math.round((new Date(fim) - new Date(de)) / 86400000) + 1);
    const lista = await rpc('link_dias', { p_slug: slug, p_servico: E.servico.id, p_de: de, p_qtd: qtd, p_profissional: E.profissional ? E.profissional.id : null });
    E.diasCarregados = E.diasCarregados.concat(lista || []);
  }

  // desenharDias(): desenha a faixa de "bolinhas" dos dias (hoje, qui 15 out...).
  // Dias sem vaga ficam desativados (disabled). Tocar num dia → carrega os horários.
  // No fim, rola a faixa para deixar o dia escolhido no centro.
  function desenharDias() {
    const box = $('#dias'); if (!box) return;
    const ultimo = E.diasCarregados.length ? E.diasCarregados[E.diasCarregados.length - 1].dia : S.hoje;
    const temMais = ultimo < somaDias(S.hoje, S.dias_abertos);
    box.innerHTML = E.diasCarregados.map(d => `
      <button class="dia ${d.dia === E.dia ? 'ativo' : ''}" data-d="${d.dia}" ${d.livres ? '' : 'disabled'}>
        <span class="sem">${d.dia === S.hoje ? 'hoje' : diaSemana(d.dia)}</span>
        <span class="num">${+d.dia.slice(8)}</span>
        <span class="mes">${diaMes(d.dia)}</span>
        <span class="pt ${d.livres ? '' : 'off'}"></span>
      </button>`).join('') + (temMais ? '<button class="dia mais" id="maisDias"><i class="bi bi-chevron-right"></i><span class="mes">mais</span></button>' : '');
    $$('[data-d]', box).forEach(b => b.onclick = () => { E.dia = b.dataset.d; E.horario = null; desenharDias(); carregarHoras(); });
    const m = $('#maisDias');
    if (m) m.onclick = async () => { m.disabled = true; await carregarDias(somaDias(ultimo, 1)); desenharDias(); box.scrollTo({ left: box.scrollWidth, behavior: 'smooth' }); };
    const at = $('.dia.ativo', box); if (at) at.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  // carregarHoras(): busca os horários livres do dia escolhido (rpc
  // link_horarios). Quem calcula as vagas é o BANCO (olhando expediente,
  // duração do serviço e outros agendamentos) — nunca a página, para que
  // ninguém consiga "inventar" um horário.
  // p_ignorar: na remarcação, o horário antigo da própria cliente não conta
  // como ocupado (senão ela não poderia mudar só 30 minutinhos).
  // Devolve uma lista como ['2026-10-15T12:00:00Z', '2026-10-15T13:00:00Z'].
  async function carregarHoras() {
    const box = $('#horas');
    box.innerHTML = '<div class="esqueleto" style="height:120px"></div>';
    $('#tituloHoras').textContent = `Horários livres · ${new Date(E.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`;
    let lista;
    try {
      const { data, error } = await sb.rpc('link_horarios', { p_slug: slug, p_servico: E.servico.id, p_data: E.dia, p_ignorar: E.remarcar ? E.remarcar.id : null, p_profissional: E.profissional ? E.profissional.id : null });
      if (error) throw error; lista = data || [];
    } catch (e) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(e.message)}</div>`; return; }
    if (!lista.length) { box.innerHTML = '<div class="card-db vazio"><i class="bi bi-emoji-frown"></i>Esse dia lotou. Escolha outro dia.</div>'; return; }
    // Separa os horários em Manhã (antes das 12h), Tarde (até 18h) e Noite,
    // só para ficar mais fácil de ler. Tocar num horário → vai para #confirmar.
    const grupos = { 'Manhã': [], 'Tarde': [], 'Noite': [] };
    lista.forEach(t => { const h = +hora(t).slice(0, 2); grupos[h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite'].push(t); });
    box.innerHTML = Object.entries(grupos).filter(([, v]) => v.length).map(([nome, v]) => `
      <div class="grupo-horas"><div class="rot"><i class="bi ${nome === 'Manhã' ? 'bi-sunrise' : nome === 'Tarde' ? 'bi-sun' : 'bi-moon-stars'}"></i> ${nome}</div>
        <div class="horas">${v.map(t => `<button class="hora" data-h="${t}">${hora(t)}</button>`).join('')}</div></div>`).join('');
    $$('[data-h]', box).forEach(b => b.onclick = () => { E.horario = b.dataset.h; location.hash = '#confirmar'; });
  }

  // ---------- lista de espera (dia lotado / nenhum horário bom) ----------
  // LISTA DE ESPERA — POR QUÊ? Quando o dia que a cliente quer está lotado,
  // em vez de ela desistir (e ir para outro studio), ela entra na fila.
  // Se alguém cancelar, o studio já sabe quem chamar e não perde o horário vago.
  // desenharEspera(aberta): sem "aberta" mostra só o convite "Não achou um
  // horário bom?"; com aberta = true mostra o formulário (dia + período).
  // Não aparece ao remarcar, nem se o studio desligou a lista (S.espera).
  const PERIODOS = [['qualquer', 'Qualquer hora'], ['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']];
  function desenharEspera(aberta) {
    const box = $('#espera'); if (!box) return;
    if (!S.espera || E.remarcar) { box.innerHTML = ''; return; }
    if (!aberta) {
      box.innerHTML = `<div class="espera-chamada"><i class="bi bi-hourglass-split"></i><div class="flex-grow-1"><b>Não achou um horário bom?</b>
        <div class="muted small">Entre na lista de espera: se alguém desmarcar, o studio te chama.</div></div>
        <button class="btn btn-soft btn-sm" id="abrirEspera">Quero entrar</button></div>`;
      $('#abrirEspera').onclick = () => desenharEspera(true);
      return;
    }
    const fim = somaDias(S.hoje, 90);
    box.innerHTML = `<div class="card-db" id="caixaEspera">
      <h3 class="h6 mb-3" style="color:var(--plum)"><i class="bi bi-hourglass-split me-1"></i>Lista de espera · ${esc(E.servico.nome)}</h3>
      <label class="form-label">Qual dia você quer?</label>
      <input class="form-control mb-3" type="date" id="espDia" min="${S.hoje}" max="${fim}" value="${E.dia || S.hoje}">
      <label class="form-label">Melhor período</label>
      <div class="filtros flex-wrap mb-3" id="espPer">${PERIODOS.map(([k, n], i) => `<button type="button" data-p="${k}" class="${i ? '' : 'ativo'}">${n}</button>`).join('')}</div>
      <div id="espConta"></div>
    </div>`;
    let per = 'qualquer';
    $('#espPer').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; per = b.dataset.p; $$('#espPer button').forEach(x => x.classList.toggle('ativo', x === b)); };
    // entrar(): grava na fila (rpc link_espera_entrar) e mostra a posição.
    // Ex.: resposta { posicao: 2 } → "2º da fila".
    const entrar = async () => {
      const btn = $('#btnEspera'); if (btn) carregando(btn, true, 'Entrando...');
      try {
        const r = await rpc('link_espera_entrar', { p_slug: slug, p_token: conta && conta.token, p_servico: E.servico.id, p_data: $('#espDia').value, p_periodo: per });
        if (r.erro) { toast(r.erro, 'erro'); if (r.sair) desenharContaEspera(); else if (btn) carregando(btn, false); return; }
        const dia = new Date($('#espDia').value + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        $('#caixaEspera').innerHTML = `<div class="text-center py-2"><div style="font-size:2rem">💖</div>
          <b style="color:var(--plum)">Você está na lista de espera!</b>
          <p class="muted small mb-0 mt-1">${esc(dia)} · ${r.posicao}º da fila. Se abrir um horário, o studio te chama no WhatsApp.</p></div>`;
      } catch (e) { toast(e.message, 'erro'); if (btn) carregando(btn, false); }
    };
    // Para entrar na fila o studio precisa saber QUEM chamar: se a cliente
    // já está logada, aparece o botão; senão, o formulário de conta, e logo
    // depois de entrar ela já é colocada na fila automaticamente.
    const desenharContaEspera = () => {
      const c = $('#espConta');
      if (conta) {
        c.innerHTML = `<button class="btn btn-rose w-100 py-3" id="btnEspera"><i class="bi bi-hourglass-split me-1"></i>Entrar na lista de espera</button>`;
        $('#btnEspera').onclick = entrar;
      } else {
        c.innerHTML = formularioConta('Entre ou crie sua conta para o studio saber quem chamar');
        ligarFormularioConta(() => { desenharContaEspera(); entrar(); });
      }
    };
    desenharContaEspera();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =================================================================
  //  3. CONFIRMAR (e entrar/criar conta, se precisar)
  // =================================================================
  // telaConfirmar(): ETAPA 3. Mostra o resumo (serviço, preço, dia, hora,
  // endereço), a caixa de cupom, o bloco do sinal e, no fim, o bloco da conta
  // (com o botão "Confirmar agendamento" ou o formulário para entrar).
  function telaConfirmar() {
    const s = E.servico;
    // Regra do cupom: ele vale para UM serviço e NÃO soma com relâmpago nem
    // com remarcação (para não dar dois descontos no mesmo horário).
    // Se a cliente trocou de serviço, o cupom antigo é descartado.
    // "fim" = início + duração do serviço (minutos × 60000 = milissegundos).
    if (E.cupom && (E.cupom.servico !== s.id || E.relampago || E.remarcar)) E.cupom = null;
    const fim = new Date(new Date(E.horario).getTime() + s.duracao_min * 60000);
    // O preço exibido muda conforme o caso (o "? :" é um "se ... senão"):
    //  - relâmpago COM desconto: preço riscado + preço final + "-20%"
    //  - relâmpago SEM desconto: preço normal + selo "vagou"
    //  - com cupom: preço riscado + preço com desconto + código do cupom
    //  - senão: só o preço normal
    $('#miolo').innerHTML = `
      ${E.remarcar ? '' : etapas(3)}
      <h2 class="titulo-etapa">${E.remarcar ? 'Confirmar remarcação' : 'Confira e confirme'}</h2>
      <div class="card-db resumo">
        <div class="linha-r"><i class="bi bi-magic"></i><div><b>${esc(s.nome)}</b><div class="muted small">${E.relampago && Number(E.relampago.desconto_pct) > 0
          ? `<s>${moeda(s.preco)}</s> <b style="color:var(--rose)">${moeda(E.relampago.preco_final)}</b> <span class="chip-relampago"><i class="bi bi-lightning-charge-fill"></i>-${E.relampago.desconto_pct}%</span>`
          : E.relampago ? `${moeda(s.preco)} <span class="chip-relampago"><i class="bi bi-lightning-charge-fill"></i>vagou</span>`
          : E.cupom ? `<s>${moeda(s.preco)}</s> <b style="color:var(--rose)">${moeda(E.cupom.preco_final)}</b> <span class="chip-relampago"><i class="bi bi-ticket-perforated"></i>${esc(E.cupom.codigo)}</span>` : moeda(s.preco)}</div></div></div>
        <div class="linha-r"><i class="bi bi-calendar-heart"></i><div><b class="cap">${dataLonga(E.horario)}</b><div class="muted small">${hora(E.horario)} às ${hora(fim)}</div></div></div>
        ${S.endereco ? `<div class="linha-r"><i class="bi bi-geo-alt"></i><div>${esc(S.endereco)}${S.cidade ? `<div class="muted small">${esc(S.cidade)}</div>` : ''}</div></div>` : ''}
        ${E.relampago ? '<a href="#" class="small" id="sairRelampago">Escolher outro horário</a>' : '<a href="#horario" class="small">Trocar horário</a>'}
      </div>
      ${orientHtml(s, !E.remarcar)}
      ${E.remarcar || E.relampago || !S.cupons ? '' : `<div class="card-db cupom-box">
        ${E.cupom ? `<div class="d-flex align-items-center gap-2"><i class="bi bi-ticket-perforated fs-4" style="color:var(--rose)"></i>
            <div class="flex-grow-1"><b style="color:var(--plum)">Cupom ${esc(E.cupom.codigo)} aplicado!</b><div class="muted small">${esc(E.cupom.texto)} · você economiza ${moeda(E.cupom.desconto)}</div></div>
            <a href="#" class="small" id="tirarCupom">Tirar</a></div>`
        : `<label class="form-label small mb-1"><i class="bi bi-ticket-perforated me-1"></i>Tem cupom de desconto?</label>
          <div class="input-group"><input class="form-control text-uppercase" id="cupomCod" maxlength="20" placeholder="Digite o código" autocomplete="off">
            <button class="btn btn-soft" type="button" id="cupomOk">Aplicar</button></div>`}
      </div>`}
      ${E.remarcar ? '' : blocoSinal(s)}
      <div id="blocoConta"></div>`;
    ligarBlocoSinal(s);
    ligarCupom(s);
    const sr = $('#sairRelampago'); if (sr) sr.onclick = (ev) => { ev.preventDefault(); E.relampago = null; E.horario = null; location.hash = '#horario'; };
    desenharBlocoConta();
  }

  // ligarCupom(s): faz funcionar a caixa "Tem cupom de desconto?".
  // CUPOM — POR QUÊ? É uma ferramenta de marketing da profissional (ex.: "VOLTA10"
  // para clientes sumidas, divulgado no Instagram). Aqui a rpc link_cupom_ver
  // só CONFERE se o código vale e calcula o preço — ainda não usa o cupom.
  // Ex.: digitou "VOLTA10" num serviço de R$ 50 → { codigo:'VOLTA10',
  // texto:'10% de desconto', desconto: 5, preco_final: 45 }.
  // O cupom só é gravado de verdade depois que o horário é criado (em confirmar()).
  // Apertar Enter no campo também aplica.
  function ligarCupom(s) {
    const t = $('#tirarCupom'); if (t) t.onclick = (ev) => { ev.preventDefault(); E.cupom = null; telaConfirmar(); };
    const ok = $('#cupomOk'); if (!ok) return;
    const aplicar = async () => {
      const cod = $('#cupomCod').value.trim().toUpperCase(); if (!cod) return;
      carregando(ok, true, '...');
      try {
        const r = await rpc('link_cupom_ver', { p_slug: slug, p_codigo: cod, p_servico: s.id, p_token: conta && conta.token });
        if (r.erro) { toast(r.erro, 'erro'); carregando(ok, false); return; }
        E.cupom = { ...r, servico: s.id }; toast('Cupom aplicado! 💖', 'ok'); telaConfirmar();
      } catch (e) { toast(e.message, 'erro'); carregando(ok, false); }
    };
    ok.onclick = aplicar;
    $('#cupomCod').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); aplicar(); } };
  }

  // como fica o pagamento (sinal obrigatório / opcional)
  // blocoSinal(s): devolve o HTML que explica o sinal na tela de confirmar.
  // O sinal nunca passa do preço final (se o relâmpago/cupom baixou o preço
  // para R$ 15 e o sinal era R$ 20, o sinal vira R$ 15). "resto" = o que fica
  // para pagar no dia. Ex.: preço 80, sinal 20 → "O restante (R$ 60,00) você paga no dia."
  //  - modo obrigatório: só informa o valor e o prazo para pagar;
  //  - modo opcional: dois botões, "Pagar o sinal agora" ou "Pagar tudo no dia".
  function blocoSinal(s) {
    const precoFinal = E.relampago ? Number(E.relampago.preco_final) : E.cupom ? Number(E.cupom.preco_final) : Number(s.preco);
    const v = Math.min(sinalDe(s), precoFinal);
    if (!v) return '';
    const resto = Math.max(0, precoFinal - v);
    const regras = S.sinal_regras ? `<div class="regras-sinal"><i class="bi bi-info-circle me-1"></i>${esc(S.sinal_regras)}</div>` : '';
    if (modoSinal() === 'obrigatorio') {
      return `<div class="card-db sinal-box">
        <div class="d-flex gap-3 align-items-center">
          <div class="sinal-ic"><i class="bi bi-shield-check"></i></div>
          <div class="flex-grow-1"><b style="color:var(--plum)">Sinal para garantir seu horário: ${moeda(v)}</b>
            <div class="muted small">Pelo Pix, em até ${prazoTxt(S.sinal_prazo_min)} depois de agendar. ${resto ? `O restante (${moeda(resto)}) você paga no dia.` : ''}</div></div>
        </div>${regras}</div>`;
    }
    // No modo opcional, já começa marcado "pagar o sinal agora" (o melhor para
    // o studio), mas a cliente pode trocar com um toque.
    if (E.pagarSinal === null) E.pagarSinal = true;
    return `<div class="card-db sinal-box">
      <div class="fw-600 mb-2" style="color:var(--plum)">Como você prefere pagar?</div>
      <div class="opcoes-pag" id="opPag">
        <button type="button" data-p="1"><i class="bi bi-qr-code"></i><span><b>Pagar o sinal agora</b><small>${moeda(v)} no Pix${resto ? ` · ${moeda(resto)} no dia` : ''}</small></span></button>
        <button type="button" data-p="0"><i class="bi bi-cash-coin"></i><span><b>Pagar tudo no dia</b><small>${moeda(precoFinal)} no atendimento</small></span></button>
      </div>${regras}</div>`;
  }
  // ligarBlocoSinal(): faz os dois botões do sinal opcional funcionarem
  // (destaca o escolhido e guarda a escolha em E.pagarSinal).
  function ligarBlocoSinal() {
    const op = $('#opPag'); if (!op) return;
    const marcar = () => $$('button', op).forEach(b => b.classList.toggle('ativo', (b.dataset.p === '1') === !!E.pagarSinal));
    marcar();
    op.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { E.pagarSinal = b.dataset.p === '1'; marcar(); } };
  }

  // ORIENTAÇÕES DO PROCEDIMENTO (1.53)
  // orientHtml(s, pedirOk): o "protocolo" que a profissional escreveu no
  // serviço (Serviços ou Painel Cabelo), ex.: "Não lave o cabelo por 72 horas".
  // Aparece sozinho quando a cliente escolhe o procedimento. Em um agendamento
  // novo, ela marca "Li as orientações" antes de confirmar (pedirOk = true).
  // POR QUÊ? A cliente chega sabendo os cuidados e o resultado dura mais.
  function orientHtml(s, pedirOk) {
    const txt = s && String(s.orientacoes || '').trim();
    if (!txt) return '';
    return `<div class="card-db orient-box" id="orientBox">
      <div class="orient-tit"><i class="bi bi-clipboard2-heart"></i><b>Orientações para o seu ${esc(s.nome)}</b></div>
      <div class="orient-txt">${esc(txt)}</div>
      ${pedirOk ? `<label class="orient-ok"><input type="checkbox" id="orientOk"${E.orientLida === s.id ? ' checked' : ''}> <span>Li as orientações e vou seguir</span></label>` : ''}
    </div>`;
  }
  // a marcação sobrevive a redesenhar a tela (ex.: aplicar cupom)
  document.addEventListener('change', (ev) => { if (ev.target.id === 'orientOk') E.orientLida = ev.target.checked && E.servico ? E.servico.id : null; });
  function orientFaltaLer() {
    const ok = $('#orientOk');
    if (!ok || ok.checked) return false;
    toast('Antes de confirmar, leia as orientações e marque "Li as orientações".', 'info');
    $('#orientBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('#orientBox').classList.add('piscar'); setTimeout(() => { const b = $('#orientBox'); if (b) b.classList.remove('piscar'); }, 1600);
    return true;
  }

  // tolerância de atraso do studio (1.36)
  // tolHtml(): aviso "Tolerância de 15 min de atraso..." (só se o studio
  // configurou). POR QUÊ mostrar antes de confirmar? Para a regra ficar clara
  // desde o início e evitar discussão no dia. "cls" são classes CSS de espaçamento.
  const tolHtml = (cls = 'mb-3') => Number(S.tolerancia_atraso) > 0
    ? `<div class="tol-aviso ${cls}"><i class="bi bi-alarm"></i><div>Tolerância de <b>${Number(S.tolerancia_atraso)} min</b> de atraso. Depois disso, o horário é cancelado e precisa ser reagendado.</div></div>` : '';

  // desenharBlocoConta(): se a cliente está logada, mostra o nome dela, o
  // campo de recado e o botão "Confirmar agendamento". Se não, mostra o
  // formulário de conta e, assim que ela entra, confirma sozinho (menos toques).
  function desenharBlocoConta() {
    const box = $('#blocoConta');
    if (conta) {
      box.innerHTML = `
        <div class="card-db">
          <div class="d-flex align-items-center gap-2 mb-3">
            <div class="avatar" style="width:40px;height:40px">${esc((conta.nome || '?')[0].toUpperCase())}</div>
            <div class="flex-grow-1"><div class="fw-600">${esc(conta.nome)}</div><div class="muted small">${foneBonito(conta.whatsapp)}</div></div>
            <a href="#" class="small" id="naoSouEu">Não sou eu</a>
          </div>
          ${E.remarcar ? '' : '<label class="form-label">Quer deixar um recado? (opcional)</label><input class="form-control mb-3" id="obs" maxlength="200" placeholder="Ex.: é minha primeira vez">'}
          ${tolHtml()}
          <button class="btn btn-rose w-100 py-3" id="btnConfirmar"><i class="bi bi-calendar-check me-1"></i>${E.remarcar ? 'Confirmar novo horário' : 'Confirmar agendamento'}</button>
        </div>`;
      // "Não sou eu": celular emprestado, por exemplo. Avisamos o banco para
      // invalidar o token (cliente_sair) e apagamos a conta guardada no celular.
      // O .catch(() => {}) ignora erro de internet: saímos do mesmo jeito.
      $('#naoSouEu').onclick = async (ev) => { ev.preventDefault(); await Promise.resolve(sb.rpc('cliente_sair', { p_token: conta.token })).catch(() => {}); salvarConta(null); desenharBlocoConta(); };
      $('#btnConfirmar').onclick = confirmar;
    } else {
      box.innerHTML = formularioConta('Para confirmar, entre ou crie sua conta rapidinho');
      ligarFormularioConta(() => { desenharBlocoConta(); confirmar(); });
    }
  }

  // confirmar(): o momento de gravar de verdade!
  //  - remarcando → rpc cliente_remarcar (muda o horário do agendamento antigo)
  //  - agendando  → rpc link_agendar com serviço, horário, recado, escolha do
  //    sinal (só no modo opcional) e o id do relâmpago (se for o caso).
  // O BANCO confere tudo de novo (se o horário ainda está livre, se o preço
  // do relâmpago vale...). Nunca confiamos só no que a página mandou.
  // Resposta de sucesso, ex.: { id: 'ab12...', servico: 'Manicure',
  //   inicio: '2026-10-15T17:00:00Z', sinal: 20, sinal_ate: '...' }
  async function confirmar() {
    const btn = $('#btnConfirmar');
    if (orientFaltaLer()) return;
    carregando(btn, true, 'Confirmando...');
    try {
      const r = E.remarcar
        ? await rpc('cliente_remarcar', { p_slug: slug, p_token: conta && conta.token, p_agendamento: E.remarcar.id, p_inicio: E.horario })
        : await rpc('link_agendar', { p_slug: slug, p_token: conta && conta.token, p_servico: E.servico.id, p_inicio: E.horario, p_obs: ($('#obs') || {}).value || null,
            p_pagar_sinal: modoSinal() === 'opcional' ? !!E.pagarSinal : null, p_relampago: E.relampago ? E.relampago.id : null, p_profissional: E.profissional ? E.profissional.id : null });
      // Deu erro? Se for "ocupado" (outra pessoa pegou o horário segundos
      // antes), limpamos as escolhas e devolvemos a cliente para escolher outro
      // horário. Se o relâmpago foi pego por outra, ele some da lista.
      if (r.erro) {
        toast(r.erro, 'erro');
        if (r.ocupado) { E.horario = null; E.diasCarregados = []; if (E.relampago) { E.relampago = null; S.relampago = []; location.hash = ''; } else location.hash = '#horario'; }
        else if (r.sair) desenharBlocoConta();
        carregando(btn, false); return;
      }
      // cupom: aplica no horário que acabou de ser criado (o banco confere tudo de novo)
      // POR QUE o cupom é aplicado DEPOIS de criar o horário? Porque o cupom
      // pode ter limite de usos; só "gastamos" o cupom quando o horário existe
      // de verdade. Se der erro, o horário continua marcado e avisamos.
      if (!E.remarcar && E.cupom) {
        const k = await rpc('link_cupom_aplicar', { p_slug: slug, p_token: conta && conta.token, p_agendamento: r.id, p_codigo: E.cupom.codigo }).catch(e => ({ erro: e.message }));
        if (k.erro) toast('Horário marcado, mas o cupom não entrou: ' + k.erro, 'erro');
        else { r.sinal = k.sinal; r.preco = k.preco; }
        E.cupom = null;
      }
      // de onde ela veio (ex.: story): só registra, sem atrapalhar se der erro
      if (!E.remarcar && CANAL) rpc('link_canal', { p_slug: slug, p_token: conta && conta.token, p_agendamento: r.id, p_canal: CANAL }).catch(() => {});
      funcao('notificar', { agendamento_id: r.id }).catch(() => {});   // avisa o celular da profissional
      // Guarda o resultado em E.feito para a tela #pronto. O "...r" copia todos
      // os campos da resposta e depois ajustamos alguns (remarcação não cobra sinal).
      E.feito = { ...r, sinal: E.remarcar ? 0 : Number(r.sinal || 0), remarcado: !!E.remarcar, duracao: E.servico.duracao_min, preco: E.servico.preco, orientacoes: String(E.servico.orientacoes || '').trim() };
      E.orientLida = null;
      if (E.relampago) { S.relampago = (S.relampago || []).filter(x => x.id !== E.relampago.id); E.relampago = null; }
      E.remarcar = null;
      location.hash = '#pronto';
    } catch (e) { toast(e.message, 'erro'); carregando(btn, false); }
  }

  // ---------- entrar / criar conta ----------
  // formularioConta(titulo): DEVOLVE o HTML do formulário com duas abas:
  // "Primeira vez" (nome, WhatsApp, senha, aniversário) e "Já tenho conta"
  // (WhatsApp e senha). Os campos com classe "so-nova" / "so-entrar" aparecem
  // só na aba correspondente. É reaproveitado em vários lugares (confirmar,
  // lista de espera, Minha conta, clube). Quem dá vida a ele é ligarFormularioConta.
  // O aniversário é opcional e serve para o studio mandar um mimo na data.
  function formularioConta(titulo) {
    return `
      <div class="card-db" id="caixaConta">
        <h3 class="h6 mb-3" style="color:var(--plum)">${titulo}</h3>
        <div class="filtros mb-3" id="abasConta">
          <button data-a="nova" class="ativo">Primeira vez</button>
          <button data-a="entrar">Já tenho conta</button>
        </div>
        <form id="fConta" autocomplete="on">
          <div class="mb-3 so-nova"><label class="form-label">Seu nome</label><input class="form-control" id="cNome" autocomplete="name" maxlength="80"></div>
          <div class="mb-3"><label class="form-label">WhatsApp</label><input class="form-control" id="cWa" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(44) 99999-9999" required></div>
          <div class="mb-3"><label class="form-label"><span class="so-nova">Crie uma senha</span><span class="so-entrar d-none">Senha</span></label>
            <input class="form-control" id="cSenha" type="password" minlength="6" maxlength="72" required autocomplete="new-password" placeholder="mínimo 6 caracteres"></div>
          <div class="alert alert-warning small d-none" id="avisoSenha"></div>
          <div class="mb-3 so-nova"><label class="form-label">Aniversário (opcional — tem mimo 🎁)</label><input class="form-control" id="cNasc" type="date"></div>
          <button class="btn btn-rose w-100 py-3" id="btnConta2">Continuar</button>
          <div class="text-center mt-3 so-entrar d-none"><a href="#" id="esqueci" class="small">Esqueci minha senha</a></div>
        </form>
      </div>`;
  }

  // ligarFormularioConta(depois): faz o formulário funcionar.
  // "depois" é uma função que roda quando a cliente entrou com sucesso
  // (ex.: confirmar o agendamento). Isso se chama "callback": passamos uma
  // tarefa para ser feita mais tarde.
  // mudar(aba) troca entre "nova" e "entrar" mostrando/escondendo campos.
  function ligarFormularioConta(depois) {
    let aba = 'nova';
    const mudar = (a) => {
      aba = a;
      $$('#abasConta button').forEach(b => b.classList.toggle('ativo', b.dataset.a === a));
      $$('.so-nova').forEach(x => x.classList.toggle('d-none', a !== 'nova'));
      $$('.so-entrar').forEach(x => x.classList.toggle('d-none', a !== 'entrar'));
      $('#cSenha').autocomplete = a === 'nova' ? 'new-password' : 'current-password';
      $('#cSenha').minLength = a === 'nova' ? 6 : 1;
      $('#cSenha').placeholder = a === 'nova' ? 'mínimo 6 caracteres' : '';
      $('#avisoSenha').classList.add('d-none');
    };
    $('#abasConta').onclick = (ev) => { const b = ev.target.closest('button'); if (b) mudar(b.dataset.a); };
    $('#esqueci').onclick = (ev) => {
      ev.preventDefault();
      if (!S.whatsapp) return toast('Fale com o studio para receber uma senha nova.', 'info');
      window.open(linkWa(S.whatsapp, `Oi! Esqueci minha senha do link de agendamento. Meu WhatsApp é ${$('#cWa').value || '...'} 🙏`), '_blank');
    };
    // Máscara do WhatsApp: enquanto a cliente digita "44999998888", o campo
    // vai se formatando sozinho como "(44) 99999-8888".
    $('#cWa').oninput = (ev) => {
      let n = D.soNumeros(ev.target.value).slice(0, 11);
      ev.target.value = n.length > 6 ? `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : n.length > 2 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : n;
    };
    // Ao enviar: cliente_cadastrar (primeira vez) ou cliente_entrar (já tem conta).
    // ev.preventDefault() impede o navegador de recarregar a página, que é o
    // comportamento padrão de um formulário.
    // O banco pode responder com dicas: tem_conta (já existe → aba "entrar"),
    // sem_conta (não existe → aba "nova") ou pedir_senha.
    $('#fConta').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnConta2'); carregando(btn, true, 'Entrando...');
      try {
        const r = aba === 'nova'
          ? await rpc('cliente_cadastrar', { p_slug: slug, p_nome: $('#cNome').value, p_whatsapp: waLink($('#cWa').value), p_senha: $('#cSenha').value, p_nascimento: $('#cNasc').value || null })
          : await rpc('cliente_entrar', { p_slug: slug, p_whatsapp: waLink($('#cWa').value), p_senha: $('#cSenha').value });
        if (r.erro) {
          toast(r.erro, 'erro');
          if (r.tem_conta) mudar('entrar');
          if (r.sem_conta) mudar('nova');
          // pedir_senha: a cliente já estava cadastrada pela profissional (no
          // painel), mas sem senha. POR SEGURANÇA não deixamos qualquer pessoa
          // "criar" a senha só sabendo o WhatsApp dela — senão um estranho
          // poderia ver e cancelar os horários dela. A senha é entregue pelo studio.
          if (r.pedir_senha) {
            mudar('entrar');
            const av = $('#avisoSenha');
            av.innerHTML = `<b>Você já é cliente do studio 💖</b><br>Por segurança, a senha é entregue pelo studio. Peça a sua pelo WhatsApp e depois entre em "Já tenho conta".`
              + (S.whatsapp ? `<a class="btn btn-wa btn-sm w-100 mt-2" target="_blank" rel="noopener" href="${esc(linkWa(S.whatsapp, 'Oi! Quero agendar pelo link e preciso da minha senha 🙏 Meu WhatsApp é ' + $('#cWa').value))}"><i class="bi bi-whatsapp me-1"></i>Pedir minha senha</a>` : '');
            av.classList.remove('d-none');
          }
          carregando(btn, false); return;
        }
        // Sucesso: guardamos o TOKEN (não a senha!) no celular e seguimos.
        salvarConta({ token: r.token, nome: r.nome, whatsapp: r.whatsapp });
        toast(`Olá, ${pn(r.nome)}! 💖`, 'ok');
        depois();
      } catch (e) { toast(e.message, 'erro'); carregando(btn, false); }
    };
  }

  // =================================================================
  //  PRONTO!
  // =================================================================
  // telaPronto(): a tela de sucesso, usando E.feito.
  //  - se tem sinal: primeiro o cartão "Falta só o sinal!" com o Pix e o
  //    prazo (depois do prazo, o horário volta a ficar livre para outra cliente);
  //  - depois o resumo, a tolerância de atraso e os botões: Google Agenda,
  //    "iPhone / outros" (arquivo .ics), avisar no WhatsApp e "Ver meus horários".
  function telaPronto() {
    const f = E.feito;
    const ini = new Date(f.inicio), fim = new Date(ini.getTime() + f.duracao * 60000);
    const txtWa = `Oi! Acabei de ${f.remarcado ? 'remarcar' : 'agendar'} pelo link: *${f.servico}* — ${dataLonga(f.inicio)}, às ${hora(f.inicio)}. 💖`;
    const sinal = Number(f.sinal || 0);
    $('#miolo').innerHTML = `
      ${sinal ? `<div class="card-db pronto text-center" id="caixaSinal">
        <div class="check-ok sinal"><i class="bi bi-qr-code"></i></div>
        <h2 class="h4 mt-3 mb-1">Falta só o sinal!</h2>
        <p class="muted mb-2">Pague <b>${moeda(sinal)}</b> pelo Pix${f.sinal_ate ? ` até <b>${hora(f.sinal_ate)}</b>${new Date(f.sinal_ate).toDateString() !== new Date().toDateString() ? ' de ' + new Date(f.sinal_ate).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: fuso() }) : ''} para garantir seu horário.<br><span class="small">Depois disso, o horário volta a ficar livre.</span>` : ' para garantir seu horário.'}</p>
        ${pixSinalHtml({ id: f.id, sinal, servico: f.servico, inicio: f.inicio })}
      </div>` : ''}
      <div class="card-db pronto text-center">
        ${sinal ? '' : '<div class="check-ok"><i class="bi bi-check-lg"></i></div>'}
        <h2 class="h4 ${sinal ? '' : 'mt-3'} mb-1">${f.remarcado ? 'Remarcado!' : sinal ? 'Seu horário' : 'Agendado!'} ✨</h2>
        <p class="muted">Te esperamos, ${esc(pn(conta && conta.nome))}!</p>
        <div class="resumo text-start">
          <div class="linha-r"><i class="bi bi-magic"></i><div><b>${esc(f.servico)}</b></div></div>
          <div class="linha-r"><i class="bi bi-calendar-heart"></i><div><b class="cap">${dataLonga(f.inicio)}</b><div class="muted small">${hora(f.inicio)} às ${hora(fim)}</div></div></div>
          ${S.endereco ? `<div class="linha-r"><i class="bi bi-geo-alt"></i><div>${esc(S.endereco)}</div></div>` : ''}
        </div>
        ${tolHtml('mt-3 text-start')}
        ${f.orientacoes ? `<div class="orient-box text-start mt-3"><div class="orient-tit"><i class="bi bi-clipboard2-heart"></i><b>Não esqueça das orientações</b></div><div class="orient-txt">${esc(f.orientacoes)}</div><div class="muted small mt-2">Elas também vão junto quando você salvar o horário na agenda do celular.</div></div>` : ''}
        <div class="d-grid gap-2 mt-3">
          <div class="d-flex gap-2">
            <a class="btn btn-soft flex-fill" target="_blank" rel="noopener" href="${linkGoogle(f, ini, fim)}"><i class="bi bi-google me-1"></i>Google Agenda</a>
            <button class="btn btn-soft flex-fill" id="btnIcs"><i class="bi bi-calendar-plus me-1"></i>iPhone / outros</button>
          </div>
          ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txtWa)}"><i class="bi bi-whatsapp me-1"></i>Avisar o studio no WhatsApp</a>` : ''}
          <a class="btn btn-ghost" href="#conta"><i class="bi bi-person me-1"></i>Ver meus horários</a>
        </div>
      </div>`;
    $('#btnIcs').onclick = () => baixarIcs(f, ini, fim);
    if (sinal) ligarPix($('#caixaSinal'), { id: f.id, sinal, servico: f.servico, inicio: f.inicio });
  }

  // ---------- adicionar à agenda do celular ----------
  // utc(data) → formato de data que as agendas entendem.
  //   Ex.: 15/10/2026 17:00 UTC → "20261015T170000Z"
  // linkGoogle(...) → link que abre o Google Agenda com o evento já preenchido.
  const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function linkGoogle(f, ini, fim) {
    const p = new URLSearchParams({ action: 'TEMPLATE', text: `${f.servico} — ${S.nome}`, dates: `${utc(ini)}/${utc(fim)}`,
      details: (f.orientacoes ? `Orientações:\n${f.orientacoes}\n\n` : '') + `Agendado pelo link ${location.origin}/${slug}`, location: [S.endereco, S.cidade].filter(Boolean).join(', ') });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }
  // baixarIcs(...): cria na hora um arquivo "meu-horario.ics" (formato padrão
  // de calendário, aceito pelo iPhone e outros) com lembrete 2 horas antes, e
  // faz o celular baixá-lo. icsTxt limpa quebras de linha e protege vírgulas
  // e ponto-e-vírgula, que têm significado especial nesse formato.
  // Blob = um "arquivo" criado na memória; createObjectURL dá um link para ele.
  const icsTxt = (t) => String(t || '').replace(/[\r\n]+/g, ' ').replace(/([,;\\])/g, '\\$1');
  // na descrição, as quebras de linha viram "\n" (o padrão do formato) para a lista continuar em linhas
  const icsDesc = (t) => String(t || '').replace(/([,;\\])/g, '\\$1').replace(/\r?\n/g, '\\n');
  function baixarIcs(f, ini, fim) {
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DuoTech Beauty//PT-BR', 'BEGIN:VEVENT',
      `UID:${f.id}@duotechbeauty`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(ini)}`, `DTEND:${utc(fim)}`,
      `SUMMARY:${icsTxt(f.servico + ' — ' + S.nome)}`, ...(f.orientacoes ? [`DESCRIPTION:${icsDesc('Orientações: ' + f.orientacoes)}`] : []), `LOCATION:${icsTxt([S.endereco, S.cidade].filter(Boolean).join(', '))}`,
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Seu horário é daqui a 2 horas', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'meu-horario.ics'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // pontos, próximo prêmio e vales da cliente
  // clubeHtml(r): cartão do PROGRAMA DE PONTOS em Minha conta (r = resposta de
  // cliente_eu). Mostra os pontos, o que ela já pode trocar ou quanto falta
  // para o próximo prêmio (com barrinha de progresso), e os vales ganhos.
  // Ex.: 80 pontos, prêmio "Esmaltação grátis" com 100 → "Faltam 20 pontos para...".
  // POR QUÊ? Pontos dão motivo para a cliente voltar sempre ao mesmo studio.
  function clubeHtml(r) {
    const vales = r.vales || [];
    if (!r.pontos_ativo && !vales.length) return '';
    const rec = r.recompensas || [];
    const prox = rec.find(x => x.pontos > r.pontos);
    const pode = rec.filter(x => x.pontos <= r.pontos);
    return `<div class="card-db clube">
      ${r.pontos_ativo ? `<div class="d-flex align-items-center gap-3">
        <div class="clube-pts"><i class="bi bi-star-fill"></i><b>${r.pontos}</b><small>pontos</small></div>
        <div class="flex-grow-1 small">
          ${pode.length ? `<b style="color:var(--plum)">Você já pode trocar por:</b> ${pode.map(x => esc(x.nome)).join(', ')} 🎉<br><span class="muted">Peça no seu próximo atendimento.</span>`
            : prox ? `Faltam <b>${prox.pontos - r.pontos} pontos</b> para <b>${esc(prox.nome)}</b>
              <div class="barra-h"><span style="width:${Math.min(100, r.pontos / prox.pontos * 100)}%"></span></div>` : 'Cada atendimento vale pontos no clube 💖'}
        </div></div>
        ${rec.length ? `<details class="mt-2"><summary class="small" style="color:var(--rose)">Ver prêmios do clube</summary>
          <div class="small mt-2">${rec.map(x => `<div class="d-flex justify-content-between py-1"><span>${esc(x.nome)}</span><b>${x.pontos} pts</b></div>`).join('')}</div></details>` : ''}` : ''}
      ${vales.map(v => `<div class="vale-card mt-2"><i class="bi bi-gift fs-3" style="color:var(--gold)"></i><div class="flex-grow-1">
        <b style="color:var(--plum)">${esc(v.titulo)}</b><div class="small muted">Código <span class="cod">${esc(v.codigo)}</span>${v.validade ? ` · até ${new Date(v.validade + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''}</div></div></div>`).join('')}
    </div>`;
  }

  // situação do sinal de um horário (Minha conta)
  // sinalConta(a): linha de situação do sinal de um horário em Minha conta:
  // "pago" ✓, "informado · o studio está conferindo" ou "pendente" + botão
  // para pagar. Só aparece para horários ainda ativos (agendado/confirmado).
  function sinalConta(a) {
    const v = Number(a.sinal || 0);
    if (!v || !['agendado', 'confirmado'].includes(a.status)) return '';
    if (a.sinal_pago) return `<div class="sinal-linha ok"><i class="bi bi-shield-check"></i>Sinal de ${moeda(v)} pago</div>`;
    if (a.sinal_informado) return `<div class="sinal-linha"><i class="bi bi-hourglass-split"></i>Sinal de ${moeda(v)} informado · o studio está conferindo</div>`;
    return `<div class="sinal-bloco"><div class="sinal-linha pend"><i class="bi bi-exclamation-circle"></i>Sinal de ${moeda(v)} pendente${a.sinal_ate ? ` · pague até ${hora(a.sinal_ate)}` : ''}</div>
      <button class="btn btn-rose btn-sm w-100 mt-2" data-pagar-sinal="${a.id}"><i class="bi bi-qr-code me-1"></i>Pagar sinal pelo Pix</button></div>`;
  }

  // =================================================================
  //  MINHA CONTA
  // =================================================================
  // telaConta(focoAvaliar): a área "Minha conta" da cliente.
  // Sem login → formulário já na aba "Já tenho conta"; ao entrar, recarrega esta tela.
  // Com login → rpc cliente_eu traz tudo de uma vez: nome, próximos horários,
  // histórico, avaliações pendentes, pontos, clube e o prazo mínimo para
  // mexer no horário (limite_min). Se focoAvaliar = true (rota #avaliar), a
  // tela rola até a caixa de avaliação.
  async function telaConta(focoAvaliar) {
    if (!conta) {
      $('#miolo').innerHTML = `${formularioConta('Entre para ver e mudar seus horários')}
        <div class="text-center mt-3"><a href="#" class="small" id="voltarAg"><i class="bi bi-arrow-left me-1"></i>Voltar para agendar</a></div>`;
      $('#abasConta [data-a=entrar]').click();
      ligarFormularioConta(() => telaConta(focoAvaliar));
      $('#abasConta [data-a=entrar]').click();
      $('#voltarAg').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
      return;
    }
    $('#miolo').innerHTML = '<div class="esqueleto mb-3" style="height:140px"></div><div class="esqueleto" style="height:140px"></div>';
    let r;
    try { r = await rpc('cliente_eu', { p_slug: slug, p_token: conta.token }); }
    catch (e) { $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(e.message)}</div>`; return; }
    if (r.erro) { toast(r.erro, 'erro'); return telaConta(); }

    // NOME traduz o status do banco para o texto da tela.
    // limite: prazo de antecedência para remarcar/cancelar sozinha.
    //   Ex.: 1440 min → "24 horas". POR QUÊ? Cancelamento em cima da hora deixa
    //   um buraco na agenda; com menos antecedência, só falando com o studio.
    // Cada próximo horário mostra "Remarcar/Cancelar" se pode_mexer, ou o aviso.
    const NOME = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Não compareceu' };
    const limite = r.limite_min >= 120 ? `${Math.round(r.limite_min / 60)} horas` : r.limite_min >= 60 ? '1 hora' : `${r.limite_min} minutos`;
    $('#miolo').innerHTML = `
      <div class="d-flex align-items-center gap-2 topo-conta">
        <h2 class="titulo-etapa m-0 flex-grow-1">Olá, ${esc(pn(r.nome))}! 💖</h2>
        <a class="btn btn-rose btn-sm" href="#" id="novoAg"><i class="bi bi-plus-lg me-1"></i>Agendar</a>
      </div>
      ${avaliarHtml(r)}
      ${clubeAssinaturaHtml(r)}
      ${clubeHtml(r)}
      <div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-calendar-heart me-1" style="color:var(--rose)"></i> Próximos horários</h3></div>
        <div class="lista">${(r.proximos || []).map(a => `
          <div class="ag-cli">
            <div class="d-flex gap-3 align-items-center">
              <div class="data-box"><span>${new Date(a.inicio).toLocaleDateString('pt-BR', { day: '2-digit', timeZone: fuso() })}</span>${new Date(a.inicio).toLocaleDateString('pt-BR', { month: 'short', timeZone: fuso() }).replace('.', '')}</div>
              <div class="flex-grow-1 min-w-0"><div class="fw-600">${esc(a.servico)}</div>
                <div class="muted small cap">${new Date(a.inicio).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: fuso() })}, ${hora(a.inicio)}</div></div>
              <span class="selo ${a.status}">${NOME[a.status]}</span>
            </div>
            ${sinalConta(a)}
            ${(() => { const sv = (S.servicos || []).find(x => x.id === a.servico_id); const o = sv && String(sv.orientacoes || '').trim();
              return o ? `<details class="orient-det mt-2"><summary><i class="bi bi-clipboard2-heart me-1"></i>Orientações do procedimento</summary><div class="orient-txt">${esc(o)}</div></details>` : ''; })()}
            ${a.pode_mexer ? `<div class="d-flex gap-2 mt-2">
                <button class="btn btn-soft btn-sm flex-fill" data-rem="${a.id}"><i class="bi bi-arrow-repeat me-1"></i>Remarcar</button>
                <button class="btn btn-ghost btn-sm flex-fill" data-can="${a.id}">Cancelar</button></div>`
              : `<div class="muted small mt-2"><i class="bi bi-info-circle me-1"></i>Para mudar com menos de ${limite} de antecedência, fale com o studio${S.whatsapp ? ` pelo <a target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Preciso mudar meu horário de ${a.servico} (${hora(a.inicio)}).`)}">WhatsApp</a>` : ''}.</div>`}
          </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-calendar-plus"></i>Nenhum horário marcado.</div>'}</div>
      </div>
      ${(r.historico || []).length ? `<div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Histórico</h3></div>
        <div class="lista">${r.historico.map(a => `<div class="item"><div class="corpo"><div class="t">${esc(a.servico)}</div>
          <div class="s">${new Date(a.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</div></div><span class="selo ${a.status}">${NOME[a.status]}</span></div>`).join('')}</div></div>` : ''}
      <div class="card-db">
        <details><summary class="fw-600" style="color:var(--plum)"><i class="bi bi-key me-1"></i>Trocar minha senha</summary>
          <form id="fSenhaCli" class="mt-3">
            <input class="form-control mb-2" type="password" id="sAtual" placeholder="Senha atual" required autocomplete="current-password">
            <input class="form-control mb-2" type="password" id="sNova" placeholder="Senha nova (mín. 6)" minlength="6" maxlength="72" required autocomplete="new-password">
            <button class="btn btn-rose w-100" id="btnSenhaCli">Salvar senha</button>
          </form></details>
      </div>
      <button class="btn btn-ghost w-100" id="sairConta"><i class="bi bi-box-arrow-left me-1"></i>Sair da conta</button>`;

    // A partir daqui ligamos todos os botões da Minha conta.
    // "Pagar sinal pelo Pix": troca o botão pelo bloco do Pix daquele horário.
    $('#novoAg').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    ligarAvaliar(r); ligarClubeConta(r);
    if (focoAvaliar && $('#caixaAvaliar')) $('#caixaAvaliar').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $$('[data-pagar-sinal]').forEach(b => b.onclick = () => {
      const a = r.proximos.find(x => x.id === b.dataset.pagarSinal);
      const box = b.parentElement;
      b.remove();
      box.insertAdjacentHTML('beforeend', pixSinalHtml(a));
      ligarPix(box, a);
    });
    // Cancelar: pede confirmação (confirm), chama cliente_cancelar e avisa a
    // profissional. Se o sinal já foi pago, lembra de combinar com o studio.
    $$('[data-can]').forEach(b => b.onclick = async () => {
      const ag = r.proximos.find(x => x.id === b.dataset.can);
      if (!confirm(ag && ag.sinal_pago ? 'Cancelar este horário?\n\nSobre o sinal já pago, combine com o studio pelo WhatsApp.' : 'Cancelar este horário?')) return;
      carregando(b, true, '...');
      const x = await rpc('cliente_cancelar', { p_slug: slug, p_token: conta.token, p_agendamento: b.dataset.can }).catch(e => ({ erro: e.message }));
      if (x.erro) { toast(x.erro, 'erro'); carregando(b, false); return; }
      funcao('notificar', { agendamento_id: b.dataset.can }).catch(() => {});
      toast('Horário cancelado.', 'ok'); telaConta();
    });
    // Remarcar: reaproveita a tela de horários, guardando em E.remarcar o
    // agendamento antigo. Assim confirmar() sabe que deve usar cliente_remarcar.
    $$('[data-rem]').forEach(b => b.onclick = () => {
      const a = r.proximos.find(x => x.id === b.dataset.rem);
      const s = S.servicos.find(x => x.id === a.servico_id);
      if (!s) return toast('Para remarcar este serviço, fale com o studio pelo WhatsApp.', 'info');
      E.servico = s; E.remarcar = a; E.dia = null; E.horario = null; E.diasCarregados = [];
      telaHorario();
    });
    // Trocar senha (precisa da atual) e Sair da conta (invalida o token no banco).
    $('#fSenhaCli').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnSenhaCli'); carregando(btn, true, 'Salvando...');
      const x = await rpc('cliente_trocar_senha', { p_slug: slug, p_token: conta.token, p_atual: $('#sAtual').value, p_nova: $('#sNova').value }).catch(e => ({ erro: e.message }));
      carregando(btn, false);
      if (x.erro) return toast(x.erro, 'erro');
      toast('Senha trocada!', 'ok'); ev.target.reset();
    };
    $('#sairConta').onclick = async () => { await Promise.resolve(sb.rpc('cliente_sair', { p_token: conta.token })).catch(() => {}); salvarConta(null); location.hash = ''; };
  }

  // =================================================================
  //  PIX genérico (vale-presente, clube)
  // =================================================================
  // pixHtml(valor, txid, descricao, rotulo): versão "genérica" do bloco do Pix,
  // usada no vale-presente e no clube. Devolve HTML com QR Code e copia e cola.
  // Ex.: pixHtml(100, 'VPAB12', 'Vale-presente AB12', 'Já paguei o vale')
  // Sem chave Pix cadastrada → "Fale com o studio para pagar."
  function pixHtml(valor, txid, descricao, rotulo) {
    if (!S.pix || !window.PIX) return '<div class="muted small">Fale com o studio para pagar.</div>';
    const codigo = window.PIX.payload({ tipo: S.pix.tipo, chave: S.pix.chave, nome: S.pix.nome, cidade: S.pix.cidade,
      valor, txid: String(txid).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 25) || 'DUOTECH', descricao });
    return `<div class="sinal-pix">
      <div class="pix-qr">${window.PIX.qrSvg(codigo)}</div>
      <div class="muted small mb-2">Abra o app do seu banco → Pix → <b>Ler QR Code</b> ou <b>Pix copia e cola</b></div>
      <div class="pix-copia">${esc(codigo)}</div>
      <div class="d-grid gap-2 mt-2">
        <button class="btn btn-soft" data-copiar-pix="${esc(codigo)}"><i class="bi bi-clipboard me-1"></i>Copiar código Pix</button>
        <button class="btn btn-rose py-3" data-paguei><i class="bi bi-check2-circle me-1"></i>${rotulo || 'Já paguei'}</button>
      </div>
      <div class="muted small mt-2">Recebedor: ${esc(S.pix.nome || S.nome)}</div></div>`;
  }
  // ligarPixGen(box, aoPagar): liga os botões do pixHtml. "aoPagar" é a
  // função (callback) que roda quando a cliente toca em "Já paguei" — cada
  // tela decide o que fazer (avisar vale-presente, avisar clube...).
  function ligarPixGen(box, aoPagar) {
    $$('[data-copiar-pix]', box).forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiarPix); toast(D.pais() === 'PT' ? 'Número copiado! Cole na app MB WAY.' : 'Código Pix copiado! Cole no app do banco.', 'ok'); }
      catch (e) { toast('Segure o dedo no código acima para copiar.', 'info'); }
    });
    $$('[data-paguei]', box).forEach(b => b.onclick = async () => { carregando(b, true, 'Avisando...'); try { await aoPagar(b); } catch (e) { toast(e.message, 'erro'); carregando(b, false); } });
  }
  // estrelas(4) → "★★★★☆"
  // quandoCurto(iso) → "Hoje 15:00", "Amanhã 09:30" ou "sex, 16/10 10:00"
  function estrelas(n) { return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function quandoCurto(iso) {
    const hoje = S.hoje, dia = new Date(iso).toLocaleDateString('en-CA', { timeZone: fuso() });
    const pre = dia === hoje ? 'Hoje' : dia === somaDias(hoje, 1) ? 'Amanhã' : new Date(dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
    return `${pre} ${hora(iso)}`;
  }

  // =================================================================
  //  HORÁRIO RELÂMPAGO
  // =================================================================
  // promoção em destaque (serviço marcado como promoção, até a data escolhida)
  // PROMOÇÃO EM DESTAQUE — POR QUÊ? A profissional marca um serviço como
  // promoção até uma data (ex.: "Semana das mães", até 10/05) e ele aparece
  // num cartão chamativo no topo, com o preço "de" riscado. O prazo cria
  // senso de urgência. Só riscamos o "de" se ele for maior que o preço atual.
  // Tocar num item usa o mesmo [data-s] dos cartões de serviço → vai para #horario.
  function blocoPromo() {
    const lista = (S.servicos || []).filter(s => s.promo);
    if (!lista.length) return '';
    return `<div class="card-db promo-box">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="relampago-ic promo-ic"><i class="bi bi-stars"></i></span>
        <div><b style="color:var(--plum)">${esc(lista.length === 1 && lista[0].promo.titulo ? lista[0].promo.titulo : 'Promoções')}</b>
          <div class="muted small">Por tempo limitado. Garanta o seu horário!</div></div></div>
      <div class="promo-lista">${lista.map(s => {
        const capa = s.foto_url ? `background-image:${D.cssUrl(s.foto_url)}` : 'background:linear-gradient(135deg, var(--rose), color-mix(in srgb, var(--rose) 45%, white))';
        const de = Number(s.promo.de) > Number(s.preco) ? Number(s.promo.de) : 0;
        return `<button class="promo-item" data-s="${s.id}">
          <span class="promo-capa" style="${capa}"></span>
          <span class="promo-info">${s.promo.titulo && lista.length > 1 ? `<span class="chip-relampago">${esc(s.promo.titulo)}</span>` : ''}
            <span class="rs">${esc(s.nome)}</span>
            <span class="rp">${de ? `<s>${moeda(de)}</s> ` : ''}<b>${moeda(s.preco)}</b></span>
            <span class="muted small">até ${new Date(s.promo.ate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span></span>
          <span class="btn btn-rose btn-sm">Agendar</span></button>`;
      }).join('')}</div></div>`;
  }
  // HORÁRIO RELÂMPAGO — POR QUÊ? Quando uma cliente cancela em cima da hora,
  // sobra um buraco na agenda que dificilmente seria preenchido. A
  // profissional publica essa vaga como "relâmpago", que aparece no topo do link:
  //  - COM desconto (ex.: -20%): título "Horários relâmpago". O desconto
  //    atrai alguém rápido; melhor ganhar um pouco menos do que nada.
  //  - SEM desconto: título "Vagou horário!". Só avisa que abriu uma vaga
  //    (útil quando a agenda é disputada e não precisa baixar o preço).
  // Cada item de S.relampago tem: { id, inicio, servico, servico_id, preco,
  //   preco_final, desconto_pct }.
  function blocoRelampago() {
    const lista = S.relampago || [];
    if (!lista.length) return '';
    const comDesc = lista.some(x => Number(x.desconto_pct) > 0);
    return `<div class="card-db relampago-box">
      <div class="d-flex align-items-center gap-2 mb-2"><span class="relampago-ic"><i class="bi bi-lightning-charge-fill"></i></span>
        <div><b style="color:var(--plum)">${comDesc ? 'Horários relâmpago' : 'Vagou horário!'}</b><div class="muted small">${comDesc ? 'Vagas de última hora com desconto. Corre!' : 'Vagas de última hora. Quem pegar primeiro leva!'}</div></div></div>
      <div class="relampago-lista">${lista.map(x => `
        <button class="relampago-item" data-rel="${x.id}">
          <span class="rq">${quandoCurto(x.inicio)}</span>
          <span class="rs">${esc(x.servico)}</span>
          <span class="rp">${Number(x.desconto_pct) > 0 ? `<s>${moeda(x.preco)}</s> ` : ''}<b>${moeda(x.preco_final)}</b></span>
          ${Number(x.desconto_pct) > 0 ? `<span class="chip-relampago">-${x.desconto_pct}%</span>` : '<span class="chip-relampago">vagou</span>'}
        </button>`).join('')}</div></div>`;
  }
  // ligarRelampago(): tocar num relâmpago pula a escolha de dia/horário
  // (o horário já é fixo) e vai direto para #confirmar.
  function ligarRelampago() {
    $$('[data-rel]').forEach(b => b.onclick = () => {
      const x = S.relampago.find(r => r.id === b.dataset.rel);
      const sv = (S.servicos || []).find(s => s.id === x.servico_id);
      if (!sv) return;
      E.servico = sv; E.horario = x.inicio; E.relampago = x; E.pagarSinal = null; E.remarcar = null;
      location.hash = '#confirmar';
    });
  }

  // =================================================================
  //  VITRINE: trabalhos e avaliações (embaixo dos serviços)
  // =================================================================
  // gradeGaleria(lista): grade de fotos dos trabalhos (com o selo "antes e
  // depois" quando a foto tem a versão "antes").
  // cartaoDepo(d): cartão de uma avaliação com estrelas, comentário e nome.
  // blocoVitrine(): junta até 6 fotos e 6 avaliações embaixo dos serviços —
  // é a "prova social": ver trabalhos e opiniões reais dá confiança para agendar.
  function gradeGaleria(lista) {
    return `<div class="galeria">${lista.map(g => `<button class="gal-item" data-gal="${g.id}" style="background-image:${D.cssUrl(g.foto)}">
      ${g.antes ? '<span class="gal-tag">antes e depois</span>' : ''}</button>`).join('')}</div>`;
  }
  function cartaoDepo(d) {
    return `<div class="depo"><div class="depo-est">${estrelas(d.nota)}</div>
      <div class="depo-txt">“${esc(d.comentario)}”</div>
      <div class="depo-nome">${esc(d.nome)}${d.servico ? ` · <span>${esc(d.servico)}</span>` : ''}</div></div>`;
  }
  function blocoVitrine() {
    const gal = S.galeria || [], dep = S.depoimentos || [];
    let h = '';
    if (gal.length) h += `<div class="vitrine-sec"><div class="d-flex align-items-center mb-2"><h2 class="titulo-etapa m-0 flex-grow-1">Nossos trabalhos</h2>
      ${gal.length > 6 ? '<a href="#galeria" class="small">Ver todos</a>' : ''}</div>${gradeGaleria(gal.slice(0, 6))}</div>`;
    if (dep.length) h += `<div class="vitrine-sec"><div class="d-flex align-items-center mb-2"><h2 class="titulo-etapa m-0 flex-grow-1">O que dizem</h2>
      <a href="#avaliacoes" class="small">${S.avaliacao ? `★ ${String(S.avaliacao.media).replace('.', ',')}` : 'Ver todas'}</a></div>
      <div class="depos">${dep.slice(0, 6).map(cartaoDepo).join('')}</div></div>`;
    return h;
  }
  function ligarGaleria(box) {
    $$('[data-gal]', box).forEach(b => b.onclick = () => abrirFoto(S.galeria.find(g => g.id === b.dataset.gal)));
  }
  // abrirFoto(g): abre a foto em tela cheia ("lightbox"). Se a foto estiver
  // ligada a um serviço, mostra o botão "Agendar <serviço>" (link #s=ID).
  // D.urlSegura só aceita endereços de imagem seguros (https), evitando links
  // maliciosos como "javascript:...". Fecha ao tocar fora, no X ou no botão.
  function abrirFoto(g) {
    const sv = g.servico_id && (S.servicos || []).find(s => s.id === g.servico_id);
    const el = document.createElement('div');
    el.className = 'lightbox';
    el.innerHTML = `<div class="lb-corpo">
      <button class="lb-x" aria-label="Fechar"><i class="bi bi-x-lg"></i></button>
      ${g.antes ? `<div class="lb-duas"><figure><img src="${esc(D.urlSegura(g.antes))}" alt=""><figcaption>Antes</figcaption></figure><figure><img src="${esc(D.urlSegura(g.foto))}" alt=""><figcaption>Depois</figcaption></figure></div>`
               : `<img src="${esc(D.urlSegura(g.foto))}" alt="">`}
      ${g.legenda ? `<div class="lb-leg">${esc(g.legenda)}</div>` : ''}
      ${sv && S.aberto ? `<a class="btn btn-rose w-100 mt-2" href="#s=${sv.id}"><i class="bi bi-calendar-heart me-1"></i>Agendar ${esc(sv.nome)}</a>` : ''}
    </div>`;
    const fechar = () => el.remove();
    el.onclick = (ev) => { if (ev.target === el || ev.target.closest('.lb-x') || ev.target.closest('a')) fechar(); };
    document.body.appendChild(el);
  }
  // telaGaleria() (#galeria) e telaAvaliacoes() (#avaliacoes): versões
  // completas da vitrine, com seta para voltar à tela inicial.
  function telaGaleria() {
    $('#miolo').innerHTML = `<div class="topo-conta d-flex align-items-center"><a href="#" class="me-2" id="voltarG"><i class="bi bi-arrow-left"></i></a>
      <h2 class="titulo-etapa m-0">Nossos trabalhos</h2></div>${gradeGaleria(S.galeria || [])}`;
    $('#voltarG').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    ligarGaleria($('#miolo'));
  }
  function telaAvaliacoes() {
    const dep = S.depoimentos || [];
    $('#miolo').innerHTML = `<div class="topo-conta d-flex align-items-center"><a href="#" class="me-2" id="voltarA"><i class="bi bi-arrow-left"></i></a>
      <h2 class="titulo-etapa m-0 flex-grow-1">Avaliações</h2>${S.avaliacao && S.avaliacao.qtd ? `<b style="color:var(--gold)">★ ${String(S.avaliacao.media).replace('.', ',')}</b><span class="muted small ms-1">(${S.avaliacao.qtd})</span>` : ''}</div>
      ${dep.length ? `<div class="d-grid gap-2">${dep.map(cartaoDepo).join('')}</div>` : '<div class="card-db vazio"><i class="bi bi-star"></i>Ainda não há avaliações com comentário.</div>'}
      ${D.urlSegura(S.google_url) ? `<a class="btn btn-soft w-100 mt-3" target="_blank" rel="noopener" href="${esc(D.urlSegura(S.google_url))}"><i class="bi bi-google me-1"></i>Ver no Google</a>` : ''}`;
    $('#voltarA').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
  }

  // =================================================================
  //  AVALIAR PELO LINK (sem login: a profissional manda no WhatsApp)
  // =================================================================
  // AVALIAÇÃO EM 1 TOQUE — POR QUÊ? Pedir para a cliente "entrar na conta"
  // para avaliar faz quase ninguém avaliar. Então a profissional manda pelo
  // WhatsApp um link como seusite.com/ana#av/ID/TOKEN: a cliente abre, toca
  // nas estrelas e pronto, sem senha.
  // O TOKEN do link é um código secreto daquele atendimento: só quem recebeu
  // o link consegue avaliar (ninguém consegue "chutar" avaliações falsas).
  // telaAvaliarLink(id, tk):
  //  1. avaliacao_ver confere o link e traz nome, serviço, data e a nota
  //     anterior (se ela já avaliou, pode atualizar);
  //  2. avaliar_por_link grava nota e comentário;
  //  3. se o studio tem link do Google, convida a avaliar lá também
  //     (avaliações no Google ajudam o studio a aparecer nas buscas).
  async function telaAvaliarLink(id, tk) {
    $('#miolo').innerHTML = '<div class="esqueleto" style="height:220px"></div>';
    const v = await rpc('avaliacao_ver', { p_slug: slug, p_agendamento: id, p_token: tk || '' }).catch(e => ({ erro: e.message }));
    if (!v || v.erro) {
      $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-star"></i>${esc((v && v.erro) || 'Link de avaliação inválido.')}
        <a href="#" class="btn btn-soft mt-3" id="avVoltar">Ver o studio</a></div>`;
      $('#avVoltar').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
      return;
    }
    // "nota" guarda quantas estrelas estão marcadas; pintar() preenche as
    // estrelas até a nota (ex.: nota 4 → 4 cheias e 1 vazia).
    let nota = v.nota || 0;
    const pintar = () => $$('#avEst [data-n] i').forEach((i, k) => i.className = k < nota ? 'bi bi-star-fill' : 'bi bi-star');
    $('#miolo').innerHTML = `
      <div class="card-db avaliar-box text-center" id="caixaAvaliar">
        <div style="font-size:2rem;color:var(--gold)"><i class="bi bi-stars"></i></div>
        <h2 class="h5 mb-1" style="color:var(--plum)">${v.nome ? `${esc(v.nome)}, como` : 'Como'} foi seu atendimento?</h2>
        <p class="muted small mb-2">${esc(v.servico || '')} · ${new Date(v.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</p>
        <div class="estrelas-in justify-content-center" id="avEst" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} estrelas"><i class="bi bi-star"></i></button>`).join('')}</div>
        <textarea class="form-control mt-3" id="avTxt" rows="3" maxlength="500" placeholder="Conte o que achou (opcional)">${esc(v.comentario || '')}</textarea>
        <button class="btn btn-rose w-100 mt-2" id="avEnviar">${v.nota ? 'Atualizar avaliação' : 'Enviar avaliação'}</button>
      </div>`;
    pintar();
    $$('#avEst [data-n]').forEach(b => b.onclick = () => { nota = +b.dataset.n; pintar(); });
    $('#avEnviar').onclick = async (ev) => {
      if (!nota) return toast('Toque nas estrelas para dar sua nota.', 'erro');
      const b = ev.currentTarget; carregando(b, true, 'Enviando...');
      const x = await rpc('avaliar_por_link', { p_slug: slug, p_agendamento: id, p_token: tk, p_nota: nota, p_comentario: $('#avTxt').value || null }).catch(e => ({ erro: e.message }));
      if (!x || x.erro) { toast((x && x.erro) || 'Não consegui enviar.', 'erro'); carregando(b, false); return; }
      $('#caixaAvaliar').innerHTML = `<div class="py-2"><div style="font-size:1.8rem;color:var(--gold)">${estrelas(nota)}</div>
        <b style="color:var(--plum)">Obrigada pela avaliação! 💖</b>
        ${D.urlSegura(x.google_url) ? `<p class="small muted mt-1 mb-2">Pode deixar essa avaliação no Google também? Ajuda muito o studio.</p>
          <a class="btn btn-soft w-100" target="_blank" rel="noopener" href="${esc(D.urlSegura(x.google_url))}"><i class="bi bi-google me-1"></i>Avaliar no Google</a>` : ''}
        <a href="#" class="btn btn-ghost w-100 mt-2" id="avAgendar"><i class="bi bi-calendar-heart me-1"></i>Agendar de novo</a></div>`;
      $('#avAgendar').onclick = (e2) => { e2.preventDefault(); location.hash = ''; };
    };
  }

  // =================================================================
  //  CONFIRMAR PELO LINK (sem login: a profissional manda no WhatsApp)
  // =================================================================
  // CONFIRMAÇÃO EM 1 TOQUE — POR QUÊ? Quando a própria profissional marca o
  // horário, ela manda a confirmação no WhatsApp e antes precisava esperar a
  // resposta e marcar "Confirmado" à mão. Agora a mensagem leva um link como
  // seusite.com/ana#cf/ID/TOKEN: a cliente toca em "Confirmar" e a agenda
  // muda para Confirmado sozinha (e avisa a profissional na hora).
  // telaConfirmarLink(id, tk):
  //  1. confirmar_ver confere o link e traz nome, serviço, dia e situação;
  //  2. confirmar_por_link marca o horário (e os outros serviços da mesma
  //     visita) como confirmado.
  async function telaConfirmarLink(id, tk) {
    $('#miolo').innerHTML = '<div class="esqueleto" style="height:220px"></div>';
    const v = await rpc('confirmar_ver', { p_slug: slug, p_agendamento: id, p_token: tk || '' }).catch(e => ({ erro: e.message }));
    const voltar = (txt, ic) => {
      $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi ${ic || 'bi-calendar-x'}"></i>${esc(txt)}
        ${S.whatsapp ? `<a class="btn btn-wa mt-3" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, 'Oi! Sobre o meu horário 💖')}"><i class="bi bi-whatsapp me-1"></i>Falar com o studio</a>` : ''}
        <a href="#" class="btn btn-soft mt-2" id="cfVoltar">Ver o studio</a></div>`;
      $('#cfVoltar').onclick = (ev) => { ev.preventDefault(); location.hash = ''; };
    };
    if (!v || v.erro) return voltar((v && v.erro) || 'Link de confirmação inválido.');
    if (['cancelado', 'faltou'].includes(v.status)) return voltar('Esse horário não está mais marcado. Fale com o studio se quiser remarcar.');
    if (v.passou && v.status !== 'confirmado') return voltar('Esse horário já passou.', 'bi-clock-history');
    const d = new Date(v.inicio);
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: fuso() });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fuso() });
    const ficha = `<div class="text-start mx-auto my-3" style="max-width:320px">
        <div class="d-flex gap-2 mb-1"><i class="bi bi-stars" style="color:var(--rose)"></i><b>${esc(v.servico || '')}</b></div>
        <div class="d-flex gap-2 mb-1"><i class="bi bi-calendar-heart" style="color:var(--rose)"></i><span><span style="text-transform:capitalize">${esc(dia)}</span>, às ${esc(hora)}</span></div>
        ${v.endereco ? `<div class="d-flex gap-2"><i class="bi bi-geo-alt" style="color:var(--rose)"></i><span>${esc(v.endereco)}</span></div>` : ''}</div>`;
    const pronto = () => {
      $('#caixaConfirmar').innerHTML = `<div style="font-size:2.4rem;color:var(--ok)"><i class="bi bi-check-circle-fill"></i></div>
        <h2 class="h5 mb-1" style="color:var(--plum)">Horário confirmado! 💖</h2>${ficha}
        <p class="muted small mb-0">Te espero lá! Se surgir algum imprevisto, avise o studio pelo WhatsApp.</p>`;
    };
    $('#miolo').innerHTML = `
      <div class="card-db text-center" id="caixaConfirmar">
        <div style="font-size:2rem;color:var(--gold)"><i class="bi bi-calendar-check"></i></div>
        <h2 class="h5 mb-1" style="color:var(--plum)">${v.nome ? `${esc(v.nome)}, confirma` : 'Confirma'} seu horário?</h2>
        ${ficha}
        <button class="btn btn-rose w-100 py-3" id="cfSim"><i class="bi bi-check2-circle me-1"></i>Sim, confirmo meu horário</button>
        ${S.whatsapp ? `<a class="btn btn-ghost w-100 mt-2" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Preciso remarcar meu horário de ${v.servico || ''} (${dia}, às ${hora}).`)}"><i class="bi bi-whatsapp me-1"></i>Preciso remarcar</a>` : ''}
      </div>`;
    if (v.status === 'confirmado') return pronto();
    $('#cfSim').onclick = async (ev) => {
      const b = ev.currentTarget; carregando(b, true, 'Confirmando...');
      const x = await rpc('confirmar_por_link', { p_slug: slug, p_agendamento: id, p_token: tk }).catch(e => ({ erro: e.message }));
      if (!x || x.erro) { toast((x && x.erro) || 'Não consegui confirmar.', 'erro'); carregando(b, false); return; }
      pronto();
    };
  }

  // =================================================================
  //  AVALIAR (Minha conta)
  // =================================================================
  // avaliarHtml(r): em Minha conta, lista os atendimentos concluídos que a
  // cliente ainda não avaliou (r.avaliar). Primeiro aparecem só as estrelas;
  // depois de tocar numa, surgem o campo de comentário e o botão de enviar
  // (ligarAvaliar). Envia pela rpc cliente_avaliar, usando o token da conta.
  function avaliarHtml(r) {
    const l = r.avaliar || [];
    if (!l.length) return '';
    return `<div class="card-db avaliar-box" id="caixaAvaliar">
      <div class="card-titulo"><h3><i class="bi bi-star me-1" style="color:var(--gold)"></i> Como foi seu atendimento?</h3></div>
      ${l.map(a => `<div class="avaliar-item" data-av="${a.id}">
        <div class="fw-600" style="color:var(--plum)">${esc(a.servico)} <span class="muted small fw-normal">· ${new Date(a.inicio).toLocaleDateString('pt-BR', { timeZone: fuso() })}</span></div>
        <div class="estrelas-in" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} estrelas"><i class="bi bi-star"></i></button>`).join('')}</div>
        <textarea class="form-control mt-2 d-none" rows="2" maxlength="500" placeholder="Conte o que achou (opcional)"></textarea>
        <button class="btn btn-rose w-100 mt-2 d-none" data-enviar>Enviar avaliação</button>
      </div>`).join('')}</div>`;
  }
  function ligarAvaliar() {
    $$('[data-av]').forEach(box => {
      let nota = 0;
      $$('[data-n]', box).forEach(b => b.onclick = () => {
        nota = +b.dataset.n;
        $$('[data-n] i', box).forEach((i, k) => i.className = k < nota ? 'bi bi-star-fill' : 'bi bi-star');
        $('textarea', box).classList.remove('d-none'); $('[data-enviar]', box).classList.remove('d-none');
      });
      $('[data-enviar]', box).onclick = async (ev) => {
        const b = ev.currentTarget; carregando(b, true, 'Enviando...');
        const x = await rpc('cliente_avaliar', { p_slug: slug, p_token: conta.token, p_agendamento: box.dataset.av, p_nota: nota, p_comentario: $('textarea', box).value || null }).catch(e => ({ erro: e.message }));
        if (x.erro) { toast(x.erro, 'erro'); carregando(b, false); return; }
        box.innerHTML = `<div class="text-center py-2"><div style="font-size:1.6rem;color:var(--gold)">${estrelas(nota)}</div><b style="color:var(--plum)">Obrigada! 💖</b>
          ${D.urlSegura(x.google_url) ? `<p class="small muted mt-1 mb-2">Pode deixar essa avaliação no Google também? Ajuda muito o studio.</p>
            <a class="btn btn-soft w-100" target="_blank" rel="noopener" href="${esc(D.urlSegura(x.google_url))}"><i class="bi bi-google me-1"></i>Avaliar no Google</a>` : ''}</div>`;
      };
    });
  }

  // =================================================================
  //  VALE-PRESENTE
  // =================================================================
  // VALE-PRESENTE — POR QUÊ? Alguém compra um vale (valor em reais ou um
  // serviço) para presentear outra pessoa. O studio recebe adiantado e ainda
  // ganha uma cliente nova. Passos:
  //  1. telaPresente: escolhe valor/serviço, para quem, mensagem, seus dados;
  //  2. link_presente_criar cria o vale (ainda "aguardando pagamento");
  //  3. telaPresentePagar: Pix → "Já paguei" (link_presente_informar);
  //  4. o studio confirma no painel e o vale passa a valer;
  //  5. telaValeVer (#vale/CODIGO): o cartão bonito para enviar a quem ganhou.
  // presenteFeito guarda o vale recém-criado, para a tela do Pix.
  var presenteFeito = null;   // var: a tela pode abrir antes desta linha rodar
  function telaPresente() {
    if (!S.presente) { location.hash = ''; return; }
    if (presenteFeito) return telaPresentePagar();
    const valores = (S.presente.valores || []).map(Number);
    const servs = S.servicos || [];
    let escolha = { tipo: 'valor', valor: valores[1] || valores[0], servico: null };
    $('#miolo').innerHTML = `
      <div class="card-db presente-topo text-center">
        <div class="presente-ic"><i class="bi bi-gift"></i></div>
        <h2 class="h5 mt-2 mb-1" style="color:var(--plum)">Dê um vale-presente</h2>
        <p class="muted small mb-0">Um mimo do ${esc(S.nome)} para quem você ama. Vale por ${Math.round(S.presente.validade_dias / 30)} meses.</p>
      </div>
      <div class="card-db">
        <div class="filtros mb-3" id="presTipo"><button data-t="valor" class="ativo">Valor</button>${servs.length ? '<button data-t="servico">Um serviço</button>' : ''}</div>
        <div id="presValores" class="valores-pres">${valores.map(v => `<button type="button" data-v="${v}">${moeda(v)}</button>`).join('')}</div>
        <select class="form-select d-none" id="presServ">${servs.map(s => `<option value="${s.id}">${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select>
        <hr>
        <div class="mb-3"><label class="form-label">Para quem é?</label><input class="form-control" id="pPara" maxlength="80" placeholder="Nome de quem vai ganhar"></div>
        <div class="mb-3"><label class="form-label">Mensagem (opcional)</label><textarea class="form-control" id="pMsg" rows="2" maxlength="300" placeholder="Ex.: Feliz aniversário, mãe! Você merece 💖"></textarea></div>
        <div class="row g-2 mb-3">
          <div class="col-7"><label class="form-label">Seu nome</label><input class="form-control" id="pDe" maxlength="80" value="${esc(conta ? conta.nome : '')}"></div>
          <div class="col-5"><label class="form-label">Seu WhatsApp</label><input class="form-control" id="pWa" type="tel" inputmode="tel" value="${esc(conta ? foneBonito(conta.whatsapp) : '')}" placeholder="(44) 99999-9999"></div>
        </div>
        <button class="btn btn-rose w-100 py-3" id="pComprar"><i class="bi bi-qr-code me-1"></i>Continuar para o Pix</button>
        <div class="muted small text-center mt-2">Depois do pagamento o studio confirma e você recebe o vale para enviar.</div>
      </div>`;
    // "escolha" lembra o que a pessoa marcou; marcar() atualiza o visual
    // (aba Valor/Um serviço e o valor destacado). Começa no 2º valor da lista.
    const marcar = () => {
      $$('#presTipo button').forEach(b => b.classList.toggle('ativo', b.dataset.t === escolha.tipo));
      $('#presValores').classList.toggle('d-none', escolha.tipo !== 'valor');
      $('#presServ').classList.toggle('d-none', escolha.tipo !== 'servico');
      $$('#presValores button').forEach(b => b.classList.toggle('ativo', +b.dataset.v === escolha.valor));
    };
    marcar();
    $('#presTipo').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { escolha.tipo = b.dataset.t; marcar(); } };
    $('#presValores').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { escolha.valor = +b.dataset.v; marcar(); } };
    $('#pComprar').onclick = async () => {
      const b = $('#pComprar'); carregando(b, true, 'Gerando o Pix...');
      const r = await rpc('link_presente_criar', { p_slug: slug, p_tipo: escolha.tipo, p_valor: escolha.tipo === 'valor' ? escolha.valor : null,
        p_servico: escolha.tipo === 'servico' ? $('#presServ').value : null, p_de_nome: $('#pDe').value, p_de_whatsapp: $('#pWa').value,
        p_para_nome: $('#pPara').value, p_mensagem: $('#pMsg').value || null }).catch(e => ({ erro: e.message }));
      if (r.erro) { toast(r.erro, 'erro'); carregando(b, false); return; }
      presenteFeito = { ...r, para: $('#pPara').value, de: $('#pDe').value };
      telaPresentePagar();
    };
  }
  // telaPresentePagar(): mostra o Pix do vale. Depois do "Já paguei", entrega o
  // link do vale (para guardar) e o botão de mandar o comprovante no WhatsApp.
  // O txid "VP" + código ajuda o studio a achar o pagamento no extrato.
  function telaPresentePagar() {
    const p = presenteFeito;
    $('#miolo').innerHTML = `<div class="card-db pronto text-center" id="caixaPres">
      <div class="check-ok sinal"><i class="bi bi-gift"></i></div>
      <h2 class="h4 mt-3 mb-1">Falta só o Pix!</h2>
      <p class="muted mb-2">Vale-presente de <b>${moeda(p.valor)}</b> para <b>${esc(p.para)}</b></p>
      ${pixHtml(p.valor, 'VP' + p.codigo, 'Vale-presente ' + p.codigo, 'Já paguei o vale')}
    </div>`;
    ligarPixGen($('#caixaPres'), async (b) => {
      await rpc('link_presente_informar', { p_slug: slug, p_codigo: p.codigo });
      const url = `${location.origin}/${slug}#vale/${p.codigo}`;
      const txt = `Oi! Comprei um vale-presente de ${moeda(p.valor)} para ${p.para} (código ${p.codigo}). Segue o comprovante do Pix:`;
      b.outerHTML = `<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b><br>
        <span class="muted">Assim que o studio confirmar, o vale fica valendo. Guarde o link do vale:</span></div></div>
        <div class="pix-copia mt-2">${esc(url)}</div>
        <div class="d-grid gap-2 mt-2">
          ${S.whatsapp ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, txt)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante ao studio</a>` : ''}
          <a class="btn btn-soft" href="#vale/${p.codigo}"><i class="bi bi-eye me-1"></i>Ver o vale</a>
        </div>`;
      presenteFeito = null;
    });
  }
  // telaValeVer(codigo): desenha o cartão do vale-presente (para quem, valor,
  // mensagem, validade). Conforme o status:
  //  'usado' → "já foi usado"; não pago → "aguardando confirmação";
  //  'pago'  → botões para enviar (compartilhar do celular / WhatsApp) e agendar.
  // navigator.share abre o menu de compartilhar do próprio celular, se existir.
  async function telaValeVer(codigo) {
    $('#miolo').innerHTML = '<div class="esqueleto" style="height:320px"></div>';
    const v = await rpc('link_presente_ver', { p_slug: slug, p_codigo: codigo }).catch(e => ({ erro: e.message }));
    if (v.erro) { $('#miolo').innerHTML = `<div class="card-db vazio"><i class="bi bi-gift"></i>${esc(v.erro)}</div>`; return; }
    const valendo = v.status === 'pago';
    const titulo = v.tipo === 'servico' ? esc(v.servico) : moeda(v.valor);
    const url = `${location.origin}/${slug}#vale/${v.codigo}`;
    $('#miolo').innerHTML = `
      <div class="vale-presente-card ${valendo ? '' : 'pendente'}">
        <div class="vp-topo"><i class="bi bi-gift"></i> Vale-presente</div>
        <div class="vp-para">Para <b>${esc(v.para)}</b></div>
        <div class="vp-valor">${titulo}</div>
        <div class="vp-studio">no ${esc(S.nome)}</div>
        ${v.mensagem ? `<div class="vp-msg">“${esc(v.mensagem)}”</div>` : ''}
        <div class="vp-de">Com carinho, ${esc(v.de)}</div>
        <div class="vp-rodape"><span>Código <b>${esc(v.codigo)}</b></span>${v.validade ? `<span>Válido até ${new Date(v.validade + 'T12:00:00').toLocaleDateString('pt-BR')}</span>` : ''}</div>
      </div>
      ${v.status === 'usado' ? '<div class="faixa mt-3"><i class="bi bi-check2-all ic"></i><div class="txt">Este vale já foi usado. 💖</div></div>'
        : !valendo ? '<div class="faixa mt-3"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Aguardando a confirmação do pagamento</b> pelo studio.</div></div>'
        : `<div class="d-grid gap-2 mt-3">
            ${navigator.share ? '<button class="btn btn-rose" id="vpEnviar"><i class="bi bi-share me-1"></i>Enviar o vale</button>' : ''}
            <a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`🎁 Você ganhou um vale-presente de ${v.tipo === 'servico' ? v.servico : moeda(v.valor)} no ${S.nome}! Veja: ${url}`)}"><i class="bi bi-whatsapp me-1"></i>Enviar pelo WhatsApp</a>
            ${S.aberto ? '<a class="btn btn-soft" href="#">Agendar e usar o vale</a>' : ''}
            <div class="muted small text-center">Na hora do atendimento, é só falar o código.</div>
          </div>`}`;
    const b = $('#vpEnviar'); if (b) b.onclick = () => navigator.share({ title: 'Vale-presente', text: `🎁 Você ganhou um vale-presente no ${S.nome}!`, url }).catch(() => {});
  }

  // =================================================================
  //  CLUBE DE ASSINATURA
  // =================================================================
  // CLUBE DE ASSINATURA — POR QUÊ? A cliente paga um valor fixo por mês e
  // tem direito a X serviços (ex.: "Mãos lindas": 4 manicures por R$ 99/mês).
  // Para o studio é renda garantida todo mês; para a cliente sai mais barato.
  // telaClube() (#clube): lista os planos de S.clube com o botão "Quero assinar".
  function telaClube() {
    const planos = S.clube || [];
    if (!planos.length) { location.hash = ''; return; }
    $('#miolo').innerHTML = `
      <div class="card-db presente-topo text-center">
        <div class="presente-ic"><i class="bi bi-gem"></i></div>
        <h2 class="h5 mt-2 mb-1" style="color:var(--plum)">Clube ${esc(S.nome)}</h2>
        <p class="muted small mb-0">Assine e tenha seus serviços garantidos todo mês, pagando menos.</p>
      </div>
      ${planos.map(p => `<div class="card-db clube-plano">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <div><b style="color:var(--plum);font-size:1.05rem">${esc(p.nome)}</b>${p.descricao ? `<div class="muted small">${esc(p.descricao)}</div>` : ''}</div>
          <div class="text-end"><div class="clube-preco">${moeda(p.preco)}</div><div class="muted small">por mês</div></div>
        </div>
        <ul class="list-unstyled small my-3">${p.itens.map(i => `<li><i class="bi bi-check2 me-1" style="color:var(--ok)"></i>${i.qtd}x ${esc(i.servico)} por mês</li>`).join('')}</ul>
        <button class="btn btn-rose w-100" data-assinar="${p.id}">Quero assinar</button>
      </div>`).join('')}
      <div id="clubeConta"></div>`;
    $$('[data-assinar]').forEach(b => b.onclick = () => assinarClube(b.dataset.assinar));
  }
  // assinarClube(planoId): precisa de conta (se não tiver, mostra o formulário
  // e tenta de novo depois de entrar). Chama cliente_clube_assinar e mostra o
  // Pix da 1ª mensalidade; "Já paguei" avisa com cliente_clube_informar.
  // A assinatura só fica ativa quando o studio confirma o pagamento no painel.
  async function assinarClube(planoId) {
    if (!conta) {
      $('#clubeConta').innerHTML = formularioConta('Para assinar, entre ou crie sua conta rapidinho');
      ligarFormularioConta(() => assinarClube(planoId));
      $('#clubeConta').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const r = await rpc('cliente_clube_assinar', { p_slug: slug, p_token: conta.token, p_plano: planoId }).catch(e => ({ erro: e.message }));
    if (r.erro) { toast(r.erro, 'erro'); if (r.sair) assinarClube(planoId); return; }
    $('#miolo').innerHTML = `<div class="card-db pronto text-center" id="caixaClube">
      <div class="check-ok sinal"><i class="bi bi-gem"></i></div>
      <h2 class="h4 mt-3 mb-1">Bem-vinda ao clube!</h2>
      <p class="muted mb-2">Pague a 1ª mensalidade do <b>${esc(r.plano)}</b> (${moeda(r.preco)}) para ativar.</p>
      ${pixHtml(r.preco, 'CL' + r.id, 'Clube ' + r.plano, 'Já paguei a mensalidade')}
    </div>`;
    ligarPixGen($('#caixaClube'), async (b) => {
      await rpc('cliente_clube_informar', { p_slug: slug, p_token: conta.token });
      b.outerHTML = `<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b><br>
        <span class="muted">O studio confirma e seu clube fica ativo. Acompanhe em Minha conta.</span></div></div>
        ${S.whatsapp ? `<a class="btn btn-wa w-100 mt-2" target="_blank" rel="noopener" href="${linkWa(S.whatsapp, `Oi! Assinei o clube ${r.plano} (${moeda(r.preco)}). Segue o comprovante:`)}"><i class="bi bi-whatsapp me-1"></i>Mandar o comprovante</a>` : ''}`;
    });
  }
  // clubeAssinaturaHtml(r): cartão do clube em Minha conta. Mostra a situação
  // ("Ativo até 10/11/2026", "Mensalidade vencida", "Aguardando o 1º pagamento"),
  // o saldo do mês (ex.: "Manicure: 2 de 4 este mês") e, quando faz sentido,
  // o botão para pagar a mensalidade: se está aguardando, vencida ou vence
  // em até 5 dias (perto) — e ainda não foi informado pagamento.
  // ligarClubeConta(r): faz esse botão abrir o Pix da mensalidade.
  function clubeAssinaturaHtml(r) {
    const c = r.clube; if (!c) return '';
    const hojeIso = S.hoje;
    const vencido = !c.valido_ate || c.valido_ate < hojeIso;
    const perto = c.valido_ate && !vencido && (new Date(c.valido_ate) - new Date(hojeIso)) / 864e5 <= 5;
    const situacao = c.status === 'aguardando' ? (c.informado ? 'Pagamento informado · aguardando o studio' : 'Aguardando o 1º pagamento')
      : vencido ? 'Mensalidade vencida' : `Ativo até ${new Date(c.valido_ate + 'T12:00:00').toLocaleDateString('pt-BR')}`;
    const podePagar = !c.informado && (c.status === 'aguardando' || vencido || perto);
    return `<div class="card-db clube-conta" id="caixaClubeConta">
      <div class="d-flex align-items-center gap-3">
        <div class="clube-pts"><i class="bi bi-gem"></i><b style="font-size:1rem">Clube</b></div>
        <div class="flex-grow-1"><b style="color:var(--plum)">${esc(c.plano)}</b><div class="small ${vencido && c.status === 'ativa' ? 'text-danger' : 'muted'}">${situacao}</div></div>
      </div>
      ${c.status === 'ativa' ? `<div class="small mt-2">${(c.saldo || []).map(i => `<div class="d-flex justify-content-between py-1"><span>${esc(i.servico)}</span>
        <b>${Math.max(0, i.qtd - i.usados)} de ${i.qtd} este mês</b></div>`).join('')}</div>` : ''}
      ${podePagar ? `<button class="btn btn-rose btn-sm w-100 mt-2" id="pagarClube"><i class="bi bi-qr-code me-1"></i>Pagar mensalidade (${moeda(c.preco)})</button>` : ''}
    </div>`;
  }
  function ligarClubeConta(r) {
    const b = $('#pagarClube'); if (!b) return;
    b.onclick = () => {
      const box = $('#caixaClubeConta'); b.remove();
      box.insertAdjacentHTML('beforeend', `<div class="mt-2">${pixHtml(r.clube.preco, 'CL' + r.clube.id, 'Clube ' + r.clube.plano, 'Já paguei a mensalidade')}</div>`);
      ligarPixGen(box, async (bt) => {
        await rpc('cliente_clube_informar', { p_slug: slug, p_token: conta.token });
        bt.outerHTML = '<div class="faixa ok-faixa mt-1"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento informado!</b> O studio confirma em breve.</div></div>';
      });
    };
  }
})();
