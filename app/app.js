/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É o "MAESTRO" do painel da profissional (endereço /app/). Ele:
 *   1. confere se a pessoa está logada (senão, manda para /entrar);
 *   2. descobre QUAL studio abrir e carrega os dados dele (tabela empresas);
 *   3. decide o que cada PLANO libera (cadeados nos recursos do plano Pro/Diamante);
 *   4. monta o objeto APP, que entrega tudo isso para as outras telas;
 *   5. faz o ROTEAMENTO: olha o endereço depois do # e mostra a tela certa;
 *   6. desenha as telas que moram aqui: Início, Mais, Configurações e Minha conta;
 *   7. fica "escutando" o banco em TEMPO REAL e toca um sininho quando uma
 *      cliente agenda, remarca ou cancela pelo link.
 *
 * Ordem de carregamento (app/index.html): js/config.js → js/base.js → as
 * telas (agenda.js, clientes.js, avisos.js, assinatura.js...) → ESTE arquivo
 * por último. Por quê por último? Porque cada tela primeiro se inscreve em
 * window.PAGINAS_APP, e só depois o maestro lê essa lista.
 *
 * Tabelas usadas aqui: empresas (+ planos), agendamentos, clientes, servicos,
 * produtos, presentes, clube_assinaturas, ia_pausas; Storage "fotos".
 * RPCs (funções SQL do banco): resumo_inicio, expirar_sinais, clientes_sumidas,
 * gerar_token_agenda. Canal em tempo real: "agenda-<id do studio>".
 *
 * MAPA DAS SEÇÕES (procure pelos títulos com "-----" ou "====="):
 *   qual studio abrir · o que cada plano libera · APP · bloqueio por pagamento
 *   · roteador · menu recolhível · INÍCIO (cartões, novidades, meta, primeiros
 *   passos, gráfico) · MAIS · Google Agenda · CONFIGURAÇÕES (+ baixar CSV)
 *   · salvar e enviar imagem · MINHA CONTA · TEMPO REAL · início (arranque).
 *
 * CONCEITOS NOVOS (explicados de novo no lugar onde aparecem):
 * - Login: o arquivo começa com D.exigirLogin (veja js/base.js), que usa
 *   sb.auth para ver se há uma sessão (o "crachá" de login) guardada.
 *   A tela de login em si é o entrar/entrar.js, que usa sb.auth.signInWithPassword
 *   e sb.auth.onAuthStateChange ("me avise quando o login mudar").
 *   Aqui usamos sb.auth.getUser (quem está logado) e sb.auth.updateUser (trocar senha).
 * - Roteamento por hash: o pedaço depois do # no endereço (/app/#agenda).
 *   Mudar o hash NÃO recarrega a página; o navegador só dispara o evento
 *   "hashchange", e nós trocamos o conteúdo da caixa #pagina.
 * - PAGINAS_APP: a "lista de telas" onde cada arquivo se inscreve.
 * - Objeto APP: a "mochila" que o maestro entrega para cada tela.
 * - temRecurso: o plano libera tal recurso? temArea: o studio é daquela área
 *   (cabelo, cílios, unhas...)?
 * - NOVIDADES: a lista do cartão "Novidades no sistema", atualizada a cada versão.
 * - Primeiros passos: checklist para a profissional nova deixar o studio pronto.
 * - Exportar CSV: gerar uma planilha no próprio navegador e baixar.
 * - "get" num objeto: um campo que é calculado na hora em que é lido.
 */
// =====================================================================
//  Painel do studio — estrutura, Início, Configurações, Assinatura, Conta
//  Agenda → agenda.js · Serviços/Horários/Folgas → servicos.js
//  (Clientes, Financeiro e Relatórios chegam nos próximos lotes)
// =====================================================================
// Tudo fica dentro de uma IIFE async (veja js/base.js): roda sozinha e pode usar await.
(async function () {
  // D = a caixa de ferramentas do js/base.js. A linha seguinte tira de dentro
  // dela só as ferramentas usadas aqui (desestruturação).
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, horaBR, diasAte,
    linkWa, foneBonito, soNumeros, hojeISO, C } = D;

  // LOGIN: exigirLogin (js/base.js) confere se há sessão e se o tipo de usuário
  // pode entrar aqui ('admin' = dona do studio; 'super' = DuoTech). Se não
  // puder, ele mesmo manda para /entrar e devolve null; aí paramos (return).
  // "eu" = o perfil de quem está logado (tipo, nome, empresa_id...).
  const eu = await D.exigirLogin(['admin', 'super']);
  if (!eu) return;

  // PAINEL DA PROFISSIONAL DA EQUIPE (1.60): no plano com equipe, a dona cria
  // um login para a outra profissional (tela Equipe). Esse login tem
  // eu.profissional_id e vê só o que é dela: agenda, clientes, caixa e a conta.
  // O banco garante (regras da atualização 1.60); aqui só escondemos o resto.
  const MEMBRO = !!eu.profissional_id;
  const PODE_MEMBRO = ['inicio', 'agenda', 'clientes', 'financeiro', 'perfil', 'avisos', 'mais'];
  let minhaProf = null;   // { id, nome, slug, cor } da profissional logada (só para MEMBRO)

  // ---------- qual studio abrir ----------
  // A profissional sempre abre o próprio studio (eu.empresa_id).
  // Você (super) não tem studio próprio: escolhe qual abrir no /super. O id
  // vem no endereço (?empresa=...) ou da última escolha guardada no
  // localStorage. Sem nenhum dos dois, volta para o /super.
  // O try/catch no localStorage existe porque, em modo anônimo, ele pode dar erro.
  let empresaId = eu.empresa_id;
  if (eu.tipo === 'super') {
    const q = new URLSearchParams(location.search).get('empresa');
    let salvo = null; try { salvo = localStorage.getItem('duo_empresa'); } catch (e) {}
    empresaId = q || salvo;
    if (!empresaId) { location.href = '/super/'; return; }
  }

  // Variáveis "globais" deste arquivo: o studio aberto, o plano dele e o
  // gráfico do Início (guardado para poder apagar ao trocar de tela).
  let empresa = null, plano = null;
  let grafico = null;

  // carregarEmpresa(): busca o studio no banco e "veste" o painel com ele.
  // - select('*, planos(*)'): traz o studio E, junto, o plano ligado a ele
  //   (o Supabase segue a ligação plano_id → tabela planos);
  // - maybeSingle(): espera 1 resultado (ou nenhum, sem dar erro);
  // Devolve true se deu certo e false se o studio não existe.
  async function carregarEmpresa() {
    const { data, error } = await sb.from('empresas').select('*, planos(*)').eq('id', empresaId).maybeSingle();
    if (error || !data) { toast('Studio não encontrado.', 'erro'); if (eu.tipo === 'super') location.href = '/super/'; return false; }
    empresa = data; plano = data.planos;
    D.definirPais(empresa.fuso);   // studio de Portugal: euro, +351 e palavras de Portugal (1.63)
    if (MEMBRO) {
      const rp = await sb.from('profissionais').select('id, nome, slug, cor').eq('id', eu.profissional_id).maybeSingle();
      minhaProf = rp.data || { id: eu.profissional_id, nome: eu.nome, slug: null };
    }
    // Aplica as cores do studio, a cor da barra do celular (theme-color),
    // o nome e a logo na lateral e no topo.
    D.aplicarCores(empresa.cor_principal, empresa.cor_destaque);
    document.querySelector('meta[name=theme-color]').content = empresa.cor_principal;
    $('#nomeLateral').textContent = empresa.nome;
    $('#topoSub').textContent = empresa.nome;
    $('#logoLateral').src = empresa.logo_url || empresa.foto_url || '/icons/icon-192.png';
    $('#logoLateral').classList.toggle('redondo', !empresa.logo_url && !!empresa.foto_url);
    // Avatar (bolinha no canto): a primeira letra do nome ou a foto da profissional.
    // Quando é você entrando pelo /super, aparece "DuoTech" e a faixa roxa de aviso.
    const nome = eu.tipo === 'super' ? 'DuoTech' : MEMBRO ? (minhaProf?.nome || eu.nome || '') : (empresa.profissional || eu.nome || '');
    $('#avatar').textContent = (nome || '?')[0].toUpperCase();
    if (empresa.foto_url && eu.tipo !== 'super' && !MEMBRO) { $('#avatar').style.backgroundImage = `${D.cssUrl(empresa.foto_url)}`; $('#avatar').textContent = ''; }
    $('#menuNome').textContent = nome;
    if (eu.tipo === 'super') { $('#faixaSuper').classList.remove('d-none'); $('#faixaSuper').style.display = 'flex'; $('#superNome').textContent = empresa.nome; }
    return true;
  }

  // linkAgendamento(): o link que vai na bio. Ex.: https://beauty.duotechsistem.com.br/kellystudio
  // Profissional da equipe: o link dela abre só os horários dela (/studio/apelido).
  const linkAgendamento = () => `${location.origin}/${empresa.slug}${MEMBRO && minhaProf?.slug ? '/' + minhaProf.slug : ''}`;

  // POR QUE travar por plano? O preço de cada plano depende do que ele libera.
  // O plano mais simples tem a agenda e o link; os extras (financeiro,
  // estoque, sinal no Pix...) são do Pro; os automáticos são do Diamante.
  // IMPORTANTE: o cadeado aqui é só "visual". A segurança de verdade fica no banco.
  // PAG_RECURSO: tela (#hash) → nome do recurso que ela exige.
  // ---------- o que cada plano libera ----------
  // telas inteiras que pedem um recurso do plano (o banco diz quais recursos cada plano tem)
  const PAG_RECURSO = { financeiro: 'financeiro', relatorios: 'relatorios', estoque: 'estoque', fidelidade: 'fidelidade',
    vitrine: 'vitrine', vendas: 'vendas', aparencia: 'aparencia', cabelo: 'cabelo', equipe: 'equipe' };
  // VENDE: título e frase de venda que aparecem no cartão de cadeado de cada recurso.
  const VENDE = {
    financeiro: ['Financeiro', 'Entradas, despesas, contas a pagar e o lucro do mês, tudo calculado sozinho.'],
    relatorios: ['Relatórios', 'Faturamento, serviços que mais vendem e melhores clientes por dia, semana e mês.'],
    estoque: ['Estoque', 'Controle de produtos, baixa automática a cada atendimento e alerta de reposição.'],
    equipe: ['Equipe', 'Cadastre uma 2ª profissional: cada uma com sua agenda e suas cores, e a cliente escolhe com quem agendar no link.'],
    fidelidade: ['Clube fidelidade', 'Pontos a cada atendimento, prêmios e ranking: a cliente volta mais vezes.'],
    vitrine: ['Vitrine do link', 'Galeria de trabalhos, avaliações das clientes e horário relâmpago com desconto.'],
    vendas: ['Vendas online', 'Venda vale-presente e clube de assinatura pelo seu link, com pagamento no Pix.'],
    aparencia: ['Personalizar', 'Sua logo, sua foto e as cores do seu studio no sistema e no link.'],
    sinal: ['Sinal pelo Pix', 'A cliente paga um sinal para garantir o horário. Acabou a falta sem aviso.'],
    pacotes: ['Pacotes de sessões', 'Venda sessões adiantadas e garanta o retorno da cliente.'],
    anamnese: ['Ficha de anamnese', 'Perguntas de saúde, termo de consentimento e assinatura da cliente no celular.'],
    vales: ['Vale-presente e parabéns', 'Mande parabéns com vale-presente e dê vales para as clientes especiais.'],
    retorno: ['Hora de voltar', 'Veja quem passou do tempo de voltar e chame no WhatsApp com a mensagem pronta.'],
    espera: ['Lista de espera', 'Dia lotado? A cliente entra na fila pelo link e você chama quando abrir vaga.'],
    cupons: ['Cupons de desconto', 'Crie cupons para usar no link de agendamento e veja quantas vezes foram usados.'],
    cabelo: ['Painel da cabeleireira', 'Retorno de 72h pós-química marcado na hora, cuidados no WhatsApp e a fórmula de cada cliente guardada.'],
    ia: ['Assistente IA', 'Resumo do mês, legendas para posts e respostas prontas para as clientes.'],
    whatsapp_auto: ['WhatsApp automático', 'Confirmação, lembretes e parabéns saem sozinhos do seu WhatsApp.'],
  };
  // PLANO_DO_RECURSO(k): qual plano mostrar no cadeado (WhatsApp automático e IA
  // são do Diamante; o resto, do Pro).
  // temRecurso(k): o plano do studio libera o recurso k? Lê plano.recursos,
  // um objeto vindo do banco, ex.: { financeiro: true, estoque: true }.
  // O "!!" transforma qualquer coisa em true/false. Ex.: temRecurso('estoque').
  const PLANO_DO_RECURSO = (k) => ['whatsapp_auto', 'ia'].includes(k) ? 'Diamante' : k === 'equipe' ? 'Pro + Equipe' : 'Pro';
  const temRecurso = (k) => !!(plano && plano.recursos && plano.recursos[k]);
  // travado(k, compacto): devolve o HTML do cartão "🔒 Recurso · plano Pro",
  // com a frase de venda e um botão para #assinatura.
  // compacto = true tira a moldura do cartão (para usar dentro de outro cartão).
  function travado(k, compacto) {
    const [titulo, txt] = VENDE[k] || ['Recurso', ''];
    const pl = PLANO_DO_RECURSO(k);
    return `<div class="${compacto ? '' : 'card-db '}travado text-center py-4">
      <div class="travado-ic"><i class="bi bi-gem"></i></div>
      <div class="fw-600 mt-2" style="color:var(--plum)">${esc(titulo)} · plano ${pl}</div>
      <p class="muted small mx-auto mb-3" style="max-width:360px">${esc(txt)}</p>
      <a href="#assinatura" class="btn btn-rose btn-sm"><i class="bi bi-gem me-1"></i>Conhecer o ${pl}</a></div>`;
  }
  // cadeado nos atalhos para telas que o plano não libera
  // marcarTravados(): percorre todos os links que começam com "#" e, se a tela
  // de destino exige um recurso que o plano não tem, coloca o cadeado 🔒
  // (e tira o cadeado quando o plano passa a ter). Roda a cada troca de tela.
  function marcarTravados(raiz = document) {
    if (MEMBRO) esconderParaMembro(raiz);
    $$('a[href^="#"]', raiz).forEach(a => {
      const k = PAG_RECURSO[a.getAttribute('href').slice(1)];
      const fechado = k && !temRecurso(k);
      a.classList.toggle('travado-link', !!fechado);
      const ic = a.querySelector('.trava');
      if (fechado && !ic) a.insertAdjacentHTML('beforeend', '<i class="bi bi-lock-fill trava"></i>');
      if (!fechado && ic) ic.remove();
    });
  }

  // esconderParaMembro(): some com os atalhos das telas que são só da dona
  // (configurações, serviços, equipe, assinatura, relatórios...).
  function esconderParaMembro(raiz = document) {
    $$('a[href^="#"]', raiz).forEach(a => {
      const pg = a.getAttribute('href').slice(1).split('?')[0];
      if (pg && !PODE_MEMBRO.includes(pg)) (a.closest('li') || a).style.display = 'none';
    });
  }

  // contexto para as páginas dos outros arquivos
  // O objeto APP é a "mochila" entregue a cada tela (as telas recebem como
  // segundo parâmetro: fn(box, APP)). Assim, agenda.js, clientes.js etc. não
  // precisam buscar o studio de novo: usam APP.empresa, APP.temRecurso('x'),
  // APP.salvarEmpresa({...}), APP.recarregarPagina()...
  // "get empresa()" é um GETTER: toda vez que alguém lê APP.empresa, ele
  // devolve o valor ATUAL (que muda depois de salvar). Se fosse empresa: empresa,
  // ficaria preso ao valor do momento em que o APP foi criado.
  const APP = {
    eu,
    membro: MEMBRO,                                   // true = login de uma profissional da equipe
    get minhaProfissional() { return minhaProf; },   // { id, nome, slug, cor } (só para membro)
    get empresa() { return empresa; },
    get plano() { return plano; },
    temRecurso,
    // temArea(k): o studio trabalha com a área k? Ex.: APP.temArea('cabelo').
    // O "?." (encadeamento opcional) evita erro se empresa ainda for null.
    temArea: (k) => (empresa?.areas || []).includes(k),   // área de atuação definida pela DuoTech no /super
    travado,
    linkAgendamento: () => linkAgendamento(),
    recarregarEmpresa: () => carregarEmpresa(),
    salvarEmpresa: (campos) => salvarEmpresa(campos),
    enviarImagem: (arq, prefixo, opc) => enviarImagem(arq, prefixo, opc),
    recarregarPagina: () => ir(),
    situacaoAcesso: () => situacaoAcesso(),
  };
  // window.APP: deixa o APP acessível também para quem não recebeu como parâmetro.
  window.APP = APP;

  // mesma regra do banco (empresa_liberada)
  // situacaoAcesso(): o studio pode usar o sistema hoje? Devolve um objeto:
  // { liberada, dias (até vencer), analise (pagamento em conferência),
  //   tolerancia (dias que faltam para pausar) }.
  // Regras (as mesmas do banco, para a tela e o banco concordarem):
  // - bloqueada/cancelada pela DuoTech: sem acesso;
  // - pagamento em análise: liberado até a data analise_ate (não é justo bloquear
  //   quem já pagou só porque a DuoTech ainda não conferiu);
  // - em teste grátis: liberado até teste_ate;
  // - assinante: liberado até 5 dias DEPOIS do vencimento (carência para um
  //   atraso pequeno não travar a agenda dela no meio do dia).
  function situacaoAcesso() {
    const hoje = hojeISO();
    const tol = 5;
    // Exemplo: venceu há 2 dias → d = -2 → liberada (≥ -5) e tolerancia = 3 dias.
    if (['bloqueada', 'cancelada'].includes(empresa.situacao)) return { liberada: false };
    if (empresa.analise_ate && empresa.analise_ate >= hoje) return { liberada: true, analise: true, dias: diasAte(empresa.analise_ate) };
    if (empresa.situacao === 'teste') return { liberada: empresa.teste_ate >= hoje, dias: diasAte(empresa.teste_ate) };
    const venc = empresa.pago_ate || empresa.teste_ate;
    const d = diasAte(venc);
    return { liberada: d >= -5, dias: d, tolerancia: d < 0 ? 5 + d : null };
  }

  // checarBloqueio(pag): se o acesso não está liberado, cobre a tela com o
  // aviso de bloqueio. Exceções: você (super) nunca é bloqueada, e as telas
  // "assinatura" e "perfil" sempre abrem, para ela conseguir pagar e trocar senha.
  // Os dados NÃO são apagados: o texto deixa isso claro para tranquilizar.
  function checarBloqueio(pag) {
    const s = situacaoAcesso();
    const bloquear = !s.liberada && eu.tipo !== 'super' && !['assinatura', 'perfil'].includes(pag);
    $('#telaBloqueio').classList.toggle('d-none', !bloquear);
    if (bloquear) {
      $('#bloqueioTxt').textContent = empresa.situacao === 'teste'
        ? 'Seu teste grátis terminou. Assine para continuar usando — tudo o que você cadastrou está guardado.'
        : 'Seu acesso está pausado por falta de pagamento. Seus dados estão guardados e voltam na hora.';
      $('#bloqueioWa').href = linkWa(C.SUPORTE_WHATSAPP, `Olá! Quero regularizar a assinatura do studio ${empresa.nome}.`);
    }
  }

  // ---------- roteador ----------
  // ROTEAMENTO: PAGINAS liga cada nome de tela (o que vem depois do #) a um
  // título e à função que desenha a tela. Ex.: #perfil → pagPerfil.
  const PAGINAS = {
    inicio:     { titulo: 'Início', fn: pagInicio },
    config:     { titulo: 'Configurações', fn: pagConfig },
    perfil:     { titulo: 'Minha conta', fn: pagPerfil },
    mais:       { titulo: 'Mais', fn: pagMais },
  };

  // páginas que vêm de outros arquivos (servicos.js, agenda.js, ...)
  // Object.assign junta, nesta lista, as telas que os outros arquivos
  // inscreveram em window.PAGINAS_APP (ex.: avisos.js fez PAGINAS_APP.avisos = ...).
  Object.assign(PAGINAS, window.PAGINAS_APP || {});

  let limparPagina = null;   // função que a página anterior deixou para "desmontar" (ex.: calendário)

  // ir(): mostra a tela que o endereço pede. É chamada na abertura, a cada
  // "hashchange" e sempre que uma tela pede APP.recarregarPagina().
  // Passo a passo:
  // 1. Se a tela anterior deixou uma função de "limpeza", roda (ex.: desligar um calendário).
  // 2. Lê o hash: "#vendas?aba=clube" → "vendas" (tira o # e o que vem depois do ?).
  //    Sem hash, ou hash desconhecido, vai para o Início.
  async function ir() {
    if (limparPagina) { try { limparPagina(); } catch (e) {} limparPagina = null; }
    const pag = (location.hash || '#inicio').slice(1).split('?')[0];
    const p = PAGINAS[pag] || PAGINAS.inicio;
    const nomePag = PAGINAS[pag] ? pag : 'inicio';
    if (MEMBRO && !PODE_MEMBRO.includes(nomePag)) { location.hash = '#agenda'; return; }
    // 3. Atualiza o título do topo e da aba do navegador.
    // 4. Acende no menu o item da tela atual (várias telas acendem o botão "Mais" do celular).
    $('#topoTitulo').textContent = p.titulo;
    document.title = `${p.titulo} · ${empresa.nome}`;
    $$('[data-pag]').forEach(a => a.classList.toggle('ativo', a.dataset.pag === nomePag ||
      (a.dataset.pag === 'mais' && ['servicos', 'relatorios', 'config', 'assinatura', 'perfil', 'avisos', 'aparencia', 'fidelidade', 'whatsapp', 'assistente', 'cabelo', 'protocolo', 'stories'].includes(nomePag))));
    // 5. Apaga o gráfico antigo, confere bloqueio e cadeados, e mostra itens de cabelo (se for o caso).
    if (grafico) { grafico.destroy(); grafico = null; }
    checarBloqueio(nomePag);
    marcarTravados();
    if (window.CABELO) CABELO.revelar(APP).catch(() => {});
    const box = $('#pagina');
    // 6. Truque para reiniciar a animação de entrada da página: tira, força o
    // navegador a recalcular (offsetHeight) e devolve.
    box.style.animation = 'none'; box.offsetHeight; box.style.animation = '';
    // 7. Se a tela exige um recurso que o plano não tem, mostra o cadeado e para.
    const req = PAG_RECURSO[nomePag];
    if (req && !temRecurso(req)) { box.innerHTML = travado(req); window.scrollTo(0, 0); return; }
    // 8. Chama a função da tela: p.fn(box, APP). Se ela devolver uma função, essa
    // será a "limpeza" da próxima troca. Se der erro (ex.: sem internet), mostra
    // o erro traduzido no lugar da tela, em vez de deixar a tela em branco.
    try { const r = await p.fn(box, APP); if (typeof r === 'function') limparPagina = r; } catch (e) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
    marcarTravados(box);
    window.scrollTo(0, 0);
  }

  // Um único "escutador" de cliques na página inteira (delegação de eventos):
  // qualquer botão com data-sair, data-copiar-link ou data-embreve funciona,
  // mesmo que tenha sido desenhado depois. closest() sobe do elemento tocado
  // até achar um que tenha aquele atributo.
  document.addEventListener('click', (ev) => {
    const s = ev.target.closest('[data-sair]');
    if (s) { ev.preventDefault(); D.sair(); }
    const c = ev.target.closest('[data-copiar-link]');
    if (c) { ev.preventDefault(); copiarLink(); }
    const b = ev.target.closest('[data-embreve]');
    if (b) { ev.preventDefault(); toast(b.dataset.embreve, 'info'); }
  });
  $('#btnCopiarLinkTopo').onclick = copiarLink;

  // ---------- menu lateral recolhível (computador) ----------
  // No computador o menu da esquerda pode ficar recolhido (só ícones).
  // O title mostra o nome ao passar o mouse; a escolha fica guardada no localStorage ('duo_menu').
  $$('.menu a').forEach(a => { if (!a.title) a.title = a.textContent.trim(); });
  const recolher = (sim) => { document.body.classList.toggle('menu-recolhido', sim); try { localStorage.setItem('duo_menu', sim ? '1' : '0'); } catch (e) {} };
  try { recolher(localStorage.getItem('duo_menu') === '1'); } catch (e) {}
  $('#btnMenu').onclick = () => recolher(!document.body.classList.contains('menu-recolhido'));

  // copiarLink(): no celular abre o "Compartilhar" do aparelho (navigator.share);
  // no computador copia para a área de transferência. Se nada funcionar,
  // mostra o link num aviso para ela copiar à mão.
  async function copiarLink() {
    const url = linkAgendamento();
    if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      try { await navigator.share({ title: empresa.nome, text: `Agende seu horário no ${empresa.nome} ✨`, url }); return; } catch (e) { /* cancelou */ }
    }
    try { await navigator.clipboard.writeText(url); toast('Link de agendamento copiado!', 'ok'); }
    catch (e) { toast(url, 'info'); }
  }

  // emBreve(...): cartão "Em construção" para telas que ainda não existem.
  function emBreve(icone, titulo, texto) {
    $('#pagina').innerHTML = `
      <div class="card-db em-breve">
        <div class="bola"><i class="bi ${icone}"></i></div>
        <h3 class="h5">${esc(titulo)}</h3>
        <p class="muted mx-auto" style="max-width:420px">${esc(texto)}</p>
        <span class="selo pro"><i class="bi bi-stars"></i> Em construção</span>
      </div>`;
  }

  // =================================================================
  //  INÍCIO
  // =================================================================
  // pagInicio(box): a tela inicial. Primeiro roda expirar_sinais (o banco solta
  // os horários cujo sinal do Pix venceu sem pagamento; o erro é ignorado para
  // não travar o Início). Depois faz 8 buscas AO MESMO TEMPO (Promise.all):
  async function pagInicio(box) {
    const expirados = await Promise.resolve(sb.rpc('expirar_sinais', { eid: empresa.id })).then(r => Number(r && r.data) || 0).catch(() => 0);
    // Avisa quando o sistema cancelou horários porque o sinal venceu (antes isso acontecia em silêncio).
    if (expirados) toast(`${expirados} horário(s) cancelado(s) porque o sinal não foi pago no prazo. Veja na Agenda → "Mostrar cancelados".`, 'info');
    const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
    const [{ data: r, error }, { data: sinais }, { data: prods }, { data: pres }, { data: clubes }, { data: chamados }, { count: feitosMes }, { data: voltar }] = await Promise.all([
      // resumo_inicio: números do dia/mês, próximos atendimentos, aniversariantes, gráfico da semana
      sb.rpc('resumo_inicio', { eid: empresa.id }),
      // sinais do Pix ainda não confirmados (de ontem para frente), até 10
      sb.from('agendamentos').select('id, inicio, servico_nome, sinal_valor, sinal_ate, sinal_informado_em, clientes(nome, whatsapp)')
        .eq('empresa_id', empresa.id).in('status', ['agendado', 'confirmado']).gt('sinal_valor', 0).eq('sinal_pago', false)
        .gte('inicio', new Date(Date.now() - 86400000).toISOString()).order('sinal_informado_em', { ascending: true, nullsFirst: false }).order('inicio').limit(10),
      // produtos ativos (para achar os que estão abaixo do mínimo)
      sb.from('produtos').select('id, nome, saldo, minimo, unidade').eq('empresa_id', empresa.id).eq('ativo', true),
      // vales-presente que a cliente disse que pagou; mensalidades do clube a conferir;
      // clientes que pediram para falar com uma pessoa (a IA pausou a conversa)
      sb.from('presentes').select('id').eq('empresa_id', empresa.id).eq('status', 'informado'),
      sb.from('clube_assinaturas').select('id').eq('empresa_id', empresa.id).neq('status', 'cancelada').not('informado_em', 'is', null),
      sb.from('ia_pausas').select('telefone, motivo').eq('empresa_id', empresa.id).not('motivo', 'is', null).gt('ate', new Date().toISOString()),
      // quantos atendimentos concluídos no mês (count + head: só conta, não traz as linhas)
      sb.from('agendamentos').select('id', { count: 'exact', head: true }).eq('empresa_id', empresa.id).eq('status', 'concluido')
        .gte('inicio', inicioMes.toISOString()),
      // clientes sumidas (passaram do tempo de voltar): só busca se o plano tem o recurso retorno
      temRecurso('retorno') ? sb.rpc('clientes_sumidas', { p_empresa: empresa.id }) : Promise.resolve({ data: [] }),
    ]);
    // "Precisa da sua atenção": cada item só aparece se tiver algo (senão vira '').
    // join('') junta tudo num texto só de HTML.
    const repor = (prods || []).filter(p => Number(p.saldo) <= Number(p.minimo));
    const conferir = [
      (pres || []).length ? `<a class="item text-decoration-none" href="#vendas?aba=presentes"><div class="hora" style="color:var(--gold)"><i class="bi bi-gift"></i></div>
        <div class="corpo"><div class="t">${pres.length} vale(s)-presente pago(s) para conferir</div><div class="s">Confira o Pix e libere o vale</div></div><i class="bi bi-chevron-right muted"></i></a>` : '',
      (clubes || []).length ? `<a class="item text-decoration-none" href="#vendas?aba=clube"><div class="hora" style="color:var(--rose)"><i class="bi bi-gem"></i></div>
        <div class="corpo"><div class="t">${clubes.length} mensalidade(s) do clube para conferir</div><div class="s">A cliente disse que pagou</div></div><i class="bi bi-chevron-right muted"></i></a>` : '',
      (chamados || []).length ? `<a class="item text-decoration-none" href="#whatsapp"><div class="hora" style="color:#25D366"><i class="bi bi-stars"></i></div>
        <div class="corpo"><div class="t">${chamados.length} cliente(s) pediram para falar com você</div><div class="s">${esc(chamados[0].motivo || '')}</div></div><i class="bi bi-chevron-right muted"></i></a>` : '',
      repor.length ? `<a class="item text-decoration-none" href="#estoque"><div class="hora text-danger"><i class="bi bi-box-seam"></i></div>
        <div class="corpo"><div class="t">${repor.length} produto(s) para repor</div><div class="s">${repor.slice(0, 3).map(p => esc(p.nome)).join(', ')}${repor.length > 3 ? '...' : ''}</div></div><i class="bi bi-chevron-right muted"></i></a>` : '',
    ].join('');
    if (error) throw error;
    // sinaisHtml: uma linha para cada sinal pendente, com o botão "Recebi" e, se a
    // cliente ainda não pagou, um botão de WhatsApp com a cobrança gentil pronta.
    // pnome = só o primeiro nome (mais carinhoso na mensagem).
    const sinaisHtml = (sinais || []).map(a => {
      const cli = a.clientes || {}; const pnome = (cli.nome || 'Cliente').split(' ')[0];
      return `<div class="item">
        <div class="hora" style="color:${a.sinal_informado_em ? 'var(--ok)' : '#B7791F'}"><i class="bi ${a.sinal_informado_em ? 'bi-bell' : 'bi-hourglass-split'}"></i></div>
        <div class="corpo"><div class="t">${esc(cli.nome || 'Cliente')} · ${moeda(a.sinal_valor)}</div>
          <div class="s">${esc(a.servico_nome)} ${dataCurta(a.inicio)} ${horaBR(a.inicio)} · ${a.sinal_informado_em ? '<b>disse que pagou</b>' : a.sinal_ate ? 'paga até ' + horaBR(a.sinal_ate) : 'vai pagar pelo Pix'}</div></div>
        ${!a.sinal_informado_em && cli.whatsapp ? `<a class="btn btn-wa btn-icon" target="_blank" rel="noopener" title="Lembrar do sinal" href="${linkWa(cli.whatsapp, `Oi, ${pnome}! Tudo bem? Seu horário de ${a.servico_nome} ${dataCurta(a.inicio)} às ${horaBR(a.inicio)} está reservado 💖 Para garantir, falta o sinal de ${moeda(a.sinal_valor)} pelo Pix (o QR está no link, em Minha conta).`)}"><i class="bi bi-whatsapp"></i></a>` : ''}
        <button class="btn btn-rose btn-sm" data-sinal-ok="${a.id}" data-nome="${esc(pnome)}" data-valor="${a.sinal_valor}">Recebi</button>
      </div>`; }).join('');

    // Saudação pela hora do dia (antes das 12h, Bom dia; antes das 18h, Boa tarde)
    // e a data por extenso em português ("segunda-feira, 20 de outubro").
    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const nome = (empresa.profissional || eu.nome || '').split(' ')[0];
    const hojeTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

    // Faixa de aviso no topo do Início, conforme a situação do acesso:
    // em análise (tranquiliza) · teste grátis (quantos dias faltam) ·
    // mensalidade vencida mas ainda na carência (quantos dias até pausar).
    const s = situacaoAcesso();
    let faixa = '';
    if (s.analise) {
      faixa = `<div class="faixa"><i class="bi bi-hourglass-split ic"></i><div class="txt"><b>Pagamento em análise</b><br>
        <span class="muted">Seu acesso está liberado enquanto a DuoTech confere. Obrigada! 💖</span></div></div>`;
    } else if (empresa.situacao === 'teste' && s.liberada) {
      faixa = `<div class="faixa"><i class="bi bi-hourglass-split ic"></i>
        <div class="txt"><b>${s.dias === 0 ? 'Seu teste grátis acaba hoje' : `Faltam ${s.dias} dia(s) do seu teste grátis`}</b> · plano ${esc(plano?.nome || '')}<br>
        <span class="muted">Escolha o plano e pague pelo Pix para não perder o acesso.</span></div>
        <a href="#assinatura" class="btn btn-gold btn-sm">Ver planos</a></div>`;
    } else if (s.tolerancia != null && s.liberada) {
      faixa = `<div class="faixa bad"><i class="bi bi-exclamation-triangle ic"></i>
        <div class="txt"><b>Mensalidade vencida</b><br><span class="muted">O acesso pausa em ${s.tolerancia} dia(s).</span></div>
        <a href="#assinatura" class="btn btn-rose btn-sm">Pagar com Pix</a></div>`;
    }

    // Próximos atendimentos: hora, cliente, serviço, valor, situação e o botão de
    // WhatsApp com a mensagem de confirmação pronta.
    const proximos = (r.proximos || []).map(a => `
      <div class="item">
        <div class="hora">${horaBR(a.inicio)}<div class="muted" style="font-size:.66rem;font-weight:500">${dataCurta(a.inicio)}</div></div>
        <div class="corpo">
          <div class="t">${esc(a.cliente || 'Cliente sem cadastro')}</div>
          <div class="s">${esc(a.servico)} · ${moeda(a.preco)}</div>
        </div>
        <span class="selo ${esc(a.status)} d-none d-sm-inline-flex">${nomeStatus(a.status)}</span>
        ${a.whatsapp ? `<a class="btn btn-wa btn-icon" href="${linkWa(a.whatsapp, `Oi, ${(a.cliente || '').split(' ')[0]}! Passando para confirmar seu horário de ${a.servico} ${dataCurta(a.inicio)} às ${horaBR(a.inicio)}. 💖`)}" target="_blank" rel="noopener"><i class="bi bi-whatsapp"></i></a>` : ''}
      </div>`).join('');

    // Aniversariantes do dia, com o botão "Parabéns + vale" (data-aniv = posição na lista).
    const aniv = (r.aniversariantes || []).map((c, i) => `
      <div class="item">
        <div class="hora" style="color:var(--gold)"><i class="bi bi-cake2"></i></div>
        <div class="corpo"><div class="t">${esc(c.nome)}</div><div class="s">Faz aniversário hoje 🎉</div></div>
        ${c.whatsapp ? `<button class="btn btn-gold btn-sm" data-aniv="${i}"><i class="bi bi-gift me-1"></i>Parabéns + vale</button>` : ''}
      </div>`).join('');

    // Lucro do mês = faturamento − despesas (números vindos do resumo_inicio).
    const lucro = Number(r.faturamento_mes) - Number(r.despesas_mes);

    // Monta a tela do Início: faixa, saudação, 4 números (KPIs), primeiros passos,
    // novidades, meta do mês, próximos atendimentos, "precisa da sua atenção",
    // sinais, aniversariantes, gráfico de 7 dias e o link de agendamento.
    // cartaoMeta recebe também quantas clientes sumidas não foram chamadas nos
    // últimos 15 dias (15 * 864e5 = 15 dias em milissegundos).
    box.innerHTML = `
      ${faixa}
      <div class="ola">
        <h2>${saud}${nome ? ', ' + esc(nome) : ''}! ✨</h2>
        <p>${esc(hojeTxt.charAt(0).toUpperCase() + hojeTxt.slice(1))} · ${r.agendamentos_hoje ? `${r.agendamentos_hoje} atendimento(s) hoje` : 'agenda livre hoje'}</p>
      </div>
      <div id="inStory"></div>

      <div class="row g-3 mb-3">
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-calendar-check"></i></div>
          <div class="valor">${r.agendamentos_hoje}</div><div class="rotulo">Atendimentos hoje · ${r.concluidos_hoje} feitos</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi ok"><div class="ic"><i class="bi bi-cash-stack"></i></div>
          <div class="valor">${moeda(r.faturamento_hoje)}</div><div class="rotulo">Recebido hoje</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi gold"><div class="ic"><i class="bi bi-graph-up-arrow"></i></div>
          <div class="valor">${moeda(r.faturamento_mes)}</div><div class="rotulo">No mês · lucro ${moeda(lucro)}</div></div></div>
        <div class="col-6 col-xl-3"><div class="kpi"><div class="ic"><i class="bi bi-people"></i></div>
          <div class="valor">${r.clientes_total}</div><div class="rotulo">Clientes cadastradas</div></div></div>
      </div>

      ${passosIniciais()}
      ${cartaoNovidades()}
      ${cartaoMeta(Number(r.faturamento_mes) || 0, feitosMes || 0, (voltar || []).filter(v => !v.avisada_em || (Date.now() - new Date(v.avisada_em)) > 15 * 864e5).length)}

      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clock me-1" style="color:var(--rose)"></i> Próximos atendimentos</h3>
              <a href="#agenda" class="small">Ver agenda</a></div>
            <div class="lista">${proximos || `<div class="vazio"><i class="bi bi-calendar-heart"></i>Nenhum atendimento marcado.<br>
              <button class="btn btn-soft btn-sm mt-3" data-copiar-link><i class="bi bi-link-45deg me-1"></i>Enviar meu link para as clientes</button></div>`}</div>
          </div>
          ${conferir ? `<div class="card-db"><div class="card-titulo"><h3><i class="bi bi-bell me-1" style="color:var(--rose)"></i> Precisa da sua atenção</h3></div><div class="lista">${conferir}</div></div>` : ''}
          ${sinaisHtml ? `<div class="card-db"><div class="card-titulo"><h3><i class="bi bi-shield-check me-1" style="color:var(--gold)"></i> Sinais para conferir</h3>
            <span class="muted small">confira no app do banco</span></div><div class="lista">${sinaisHtml}</div></div>` : ''}
          ${aniv ? `<div class="card-db"><div class="card-titulo"><h3><i class="bi bi-balloon-heart me-1" style="color:var(--gold)"></i> Aniversariantes do dia</h3></div><div class="lista">${aniv}</div></div>` : ''}
        </div>
        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-bar-chart me-1" style="color:var(--rose)"></i> Últimos 7 dias</h3></div>
            <div class="grafico-caixa"><canvas id="grafSemana"></canvas></div>
          </div>
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Seu link de agendamento</h3></div>
            <div class="link-studio"><code>${esc(linkAgendamento())}</code>
              <a class="btn btn-ghost btn-sm" href="${esc(linkAgendamento())}" target="_blank" rel="noopener" title="Ver como a cliente vê"><i class="bi bi-eye"></i></a>
              <button class="btn btn-rose btn-sm" data-copiar-link><i class="bi bi-share me-1"></i>Enviar</button></div>
            <p class="muted small mt-2 mb-0">Coloque na bio do Instagram e no status do WhatsApp. As clientes escolhem o serviço e o horário livre sozinhas.</p>
          </div>
        </div>
      </div>`;

    // Depois de colocar o HTML na tela, desenha o gráfico e liga os botões.
    desenharGrafico(r.semana || []);
    // Horários livres hoje/amanhã? Aviso com o atalho para o story pronto (stories.js).
    // Chega depois do resto da tela, para não atrasar o Início.
    if (window.STORIES) STORIES.cartao({ empresa }).then(h => { const c = $('#inStory'); if (c) c.innerHTML = h; }).catch(() => {});
    $$('[data-meta]').forEach(b => b.onclick = editarMeta);
    // parabéns personalizado com vale (tela de Clientes)
    // Busca a ficha completa das aniversariantes (pelo WhatsApp), para o
    // "Parabéns + vale" do clientes.js ter todos os dados.
    const { data: anivCli } = (r.aniversariantes || []).length
      ? await sb.from('clientes').select('*').eq('empresa_id', empresa.id).in('whatsapp', r.aniversariantes.map(c => c.whatsapp).filter(Boolean))
      : { data: [] };
    // Botão "Recebi" do sinal: marca o sinal como pago e o horário como confirmado,
    // depois redesenha o Início (ir()).
    $$('[data-sinal-ok]').forEach(b => b.onclick = async () => {
      if (!confirm(`Confirma que o sinal de ${moeda(b.dataset.valor)} da ${b.dataset.nome} caiu na sua conta?`)) return;
      carregando(b, true, '...');
      const { error: er } = await sb.from('agendamentos').update({ sinal_pago: true, sinal_pago_em: new Date().toISOString(), sinal_ate: null, status: 'confirmado' })
        .eq('id', b.dataset.sinalOk);
      if (er) { carregando(b, false); return toast(erroPt(er), 'erro'); }
      toast('Sinal recebido! Horário confirmado ✨', 'ok'); ir();
    });
    // Botão "Parabéns + vale": abre a janela de parabéns do clientes.js (window.CLIENTES).
    $$('[data-aniv]').forEach(b => b.onclick = () => {
      const a = r.aniversariantes[b.dataset.aniv];
      const c = (anivCli || []).find(x => x.whatsapp === a.whatsapp);
      if (c && window.CLIENTES) window.CLIENTES.parabens(c, () => ir());
    });
  }

  // ---------- meta do mês (1.13) ----------
  // novidades da versão: atalhos para o que acabou de chegar (some quando ela fecha)
  // ---------- Novidades no sistema (card no Início) ----------
  // A CADA VERSÃO: coloque os itens novos no TOPO da lista, com a versão. O card volta a aparecer
  // para todas (mesmo quem tocou em "Já vi") e mostra as novidades das 2 últimas versões.
  // area: só aparece para studios daquela área (definida no /super); sem area = para todas.
  // Cada item: v = versão, ic = ícone, cor, t = título, s = explicação,
  // href = para onde o toque leva, area (opcional) = só para essa área.
  const NOVIDADES = [
    { v: '1.61', ic: 'bi-whatsapp', cor: '#3E9C74', t: 'Avisar todas as clientes do dia', s: 'Agenda → "Avisar clientes do dia": escolha o dia e um modelo (lembrete, atraso, imprevisto ou livre) e toque em "Enviar para a próxima" para mandar para cada cliente, com o nome e o horário dela', href: '#agenda' },
    { v: '1.61', ic: 'bi-file-text', cor: '#C2477A', t: 'Termos do sinal no agendamento pelo painel', s: 'Quando você marca o horário e liga "Cobrar sinal pelo Pix", os termos de Serviços → Sinal e Pix → Regras aparecem na hora e vão junto na mensagem do sinal para a cliente', href: '#servicos?aba=sinal' },
    { v: '1.60', ic: 'bi-person-badge', cor: '#5B7DB1', t: 'Painel próprio para cada profissional', s: 'Pro + Equipe: em Menu → Equipe, toque em "Criar acesso". A outra profissional entra com o e-mail dela e vê só a agenda, as clientes e o caixa dela. Cada uma tem o próprio link de agendamento ("Copiar link dela").', href: '#equipe' },
    { v: '1.59', ic: 'bi-people', cor: '#3E9C74', t: 'Plano Pro + Equipe', s: 'Para studios com duas profissionais: tudo do Pro, com agenda por profissional e a cliente escolhendo com quem agendar no link. Veja em Minha assinatura → Como funciona o Pro + Equipe.' },
    { v: '1.58', ic: 'bi-stars', cor: '#C2477A', t: 'Assistente IA que marca horário', s: 'WhatsApp → Assistente IA → "Ela pode marcar o horário": a assistente confere os horários livres, confirma com a cliente e já marca na sua agenda (com sinal, se você usa)', href: '#whatsapp' },
    { v: '1.56', ic: 'bi-people', cor: '#6B8F71', t: 'Mais de uma profissional (plano Pro + Equipe)', s: 'Menu → Equipe: cadastre uma 2ª profissional, cada uma com sua cor na agenda. A cliente escolhe com quem agendar no link. Ligue "Atendem na mesma sala" se vocês dividem o espaço', href: '#equipe' },
    { v: '1.55', ic: 'bi-arrow-repeat', cor: '#8E6C8A', area: 'cilios', t: 'Valores de manutenção no serviço', s: 'Serviços → abra um serviço de cílios → "Valores de manutenção": coloque, por exemplo, "Até 15 dias R$ 75" e "Após 15 dias R$ 90". Aparecem embaixo do preço, na lista e no seu link de agendamento', href: '#servicos' },
    { v: '1.54', ic: 'bi-pencil-square', cor: '#C2477A', t: 'Corrigir o histórico e o pacote', s: 'Ficha da cliente → Histórico: toque no lápis para mudar data, serviço, valor, pagamento e se o atendimento conta como sessão do pacote. Em Pacotes: "Editar pacote" (início, sessões usadas, validade, valor)', href: '#clientes' },
    { v: '1.52', ic: 'bi-file-earmark-richtext', cor: '#9C6B53', t: 'Protocolo: novos modelos e cores', s: 'Mais → Meu protocolo: modelos de Boas-vindas, Fim de ano, Tabela de valores e Manutenção, 9 paletas de cores prontas e a página de agendar só com o QR Code', href: '#protocolo' },
    { v: '1.52', ic: 'bi-instagram', cor: '#C2477A', t: 'Gerar stories', s: 'Mais → Gerar stories: 8 modelos prontos (horários livres, vagas da semana, relâmpago, serviço, antes e depois, avaliação, cupom e agenda do mês), em story ou feed, com sua logo e suas cores', href: '#stories' },
    { v: '1.52', ic: 'bi-link-45deg', cor: '#C2477A', t: 'Quantas clientes vieram do story', s: 'Em Gerar stories, copie o link para a figurinha do Instagram: a tela conta quantos agendamentos vieram do story no mês', href: '#stories' },
    { v: '1.51', ic: 'bi-cash-coin', cor: '#3E9C74', t: 'Sinal com valor fixo', s: 'Serviços → Sinal e Pix → "Valor do sinal": escolha "Valor fixo" (ex.: R$ 30) para reservar qualquer horário, em vez de uma % do serviço', href: '#servicos?aba=sinal' },
    { v: '1.49', ic: 'bi-person-bounding-box', cor: '#9C6B53', t: 'Protocolo com sua foto e novos modelos', s: 'Meu protocolo: coloque sua foto na capa, escolha o modelo (Agenda do mês, Regras do studio ou Guia de cuidados) e use as páginas novas: Sobre mim, valores, cuidados, manutenção e QR Code do link', href: '#protocolo' },
    { v: '1.48', ic: 'bi-hand-thumbs-up', cor: '#6B8F71', t: 'A cliente confirma pelo link', s: 'Horários → "Pedir para a cliente confirmar pelo link": quando você marca o horário, a mensagem leva um link. Ela toca em Confirmar e a agenda fica Confirmado sozinha', href: '#servicos?aba=horarios' },
    { v: '1.47', ic: 'bi-file-earmark-richtext', cor: '#9C6B53', t: 'Meu protocolo de atendimento em PDF', s: 'Mais → Meu protocolo: guia pronto com sua logo, cores, sinal, horários e Pix. Mude o que quiser e baixe o PDF para mandar às clientes', href: '#protocolo' },
    { v: '1.45', ic: 'bi-shield-check', cor: '#B7791F', t: 'Sinal sem sustos', s: 'Horário que você lança na agenda não é mais cancelado sozinho pelo sinal (o prazo vem "Sem prazo"). Se algum for cancelado por sinal, o sistema avisa e "Reativar" resolve', href: '#agenda' },
    { v: '1.42', ic: 'bi-person-rolodex', cor: '#8E6C8A', t: 'Puxar cliente dos contatos do celular', s: 'Em Nova cliente, no novo agendamento e em Importar: toque em "contatos" e escolha na agenda do celular (Android)', href: '#clientes' },
    { v: '1.34', ic: 'bi-stars', cor: '#B76E79', t: 'Promoção em destaque no link', s: 'Serviços → abra o serviço → "Promoção em destaque": nome (ex.: Outubro Rosa), preço "de" e até quando. Aparece no topo do seu link', href: '#servicos' },
    { v: '1.33', ic: 'bi-lightning-charge', cor: '#C9A45C', t: 'Avisar que vagou horário', s: 'Horário relâmpago agora pode ser "Sem desconto": só avisa que abriu vaga. Ou escolha um desconto, se quiser', href: '#vitrine?aba=relampago' },
    { v: '1.32', ic: 'bi-box-seam', cor: '#8C6A4F', t: 'Estoque mais fácil', s: 'Ao cadastrar: "pote de 1000 g" e quanto cada serviço gasta (ex.: 5 g). Toque em "1 kg = 1000 g" e pronto', href: '#estoque' },
    { v: '1.31', ic: 'bi-box-seam', cor: '#8C6A4F', t: 'Estoque: lançar vários atendimentos', s: 'Estoque → Movimentar → Atendimentos: ex. 5 atendimentos × 5 g = 25 g. Avisa quando chegar no mínimo', href: '#estoque' },
    { v: '1.30', ic: 'bi-star', cor: '#C9A45C', t: 'Avaliações em 1 toque', s: 'Ao concluir, toque em "Pedir avaliação": a cliente dá as estrelinhas pelo link do WhatsApp, sem login, e aparece no seu link', href: '#vitrine?aba=avaliacoes' },
    { v: '1.25', ic: 'bi-trash', cor: '#C2475A', t: 'Excluir horário marcado errado', s: 'Abra o horário na Agenda e toque na lixeira 🗑️. Se a cliente desmarcou, use "Cancelar"', href: '#agenda' },
    { v: '1.24', ic: 'bi-list-check', cor: '#C9A45C', t: 'Primeiros passos no Início', s: 'Uma lista com o que falta para o seu studio ficar pronto: serviços, horários, clientes, Pix, link e avisos', href: '#inicio' },
    { v: '1.24', ic: 'bi-clipboard2-pulse', cor: '#9C6B53', area: 'cabelo', t: 'Ficha técnica de cabelo', s: 'Técnica, produtos com quantidade e fórmula de cada cliente: Clientes → abra a cliente → Histórico', href: '#clientes' },
    { v: '1.24', ic: 'bi-eye', cor: '#8E6C8A', area: 'cilios', t: 'Ficha lash', s: 'Curvatura, espessura e mapping de cada cliente: Clientes → abra a cliente → Histórico', href: '#clientes' },
    { v: '1.24', ic: 'bi-brush', cor: '#B76E79', area: 'sobrancelha', t: 'Ficha de sobrancelha', s: 'Técnica, formato, cor da henna e tempo de fixação de cada cliente: Clientes → Histórico', href: '#clientes' },
    { v: '1.24', ic: 'bi-palette', cor: '#D46A92', area: 'unhas', t: 'Ficha de unhas', s: 'Técnica, formato, tamanho e cores de cada cliente: Clientes → Histórico', href: '#clientes' },
    { v: '1.24', ic: 'bi-download', cor: '#6B8F71', t: 'Baixe seus dados', s: 'Clientes e atendimentos em planilha: Mais → Configurações → Seus dados', href: '#config' },
    { v: '1.23', ic: 'bi-collection', cor: '#B76E79', t: 'Vários serviços para a mesma cliente', s: 'No novo agendamento: "Adicionar outro serviço". Eles ficam um depois do outro', href: '#agenda' },
    { v: '1.23', ic: 'bi-box-arrow-in-down-right', cor: '#C9A45C', t: 'Encaixe no mesmo horário', s: 'Mãe e filha juntas? Ligue "Encaixe" no agendamento. O link continua sem deixar choque', href: '#agenda' },
    { v: '1.22', ic: 'bi-whatsapp', cor: '#25D366', area: 'cilios', t: 'Cuidados pós-aplicação e manutenção', s: 'Ao concluir cílios, os cuidados vão no WhatsApp e a manutenção já sai marcada', href: '#servicos' },
    { v: '1.19', ic: 'bi-clock-history', cor: '#9C6B53', area: 'cabelo', t: 'Serviços de até 12 horas', s: 'Duração em horas e minutos no serviço e no agendamento', href: '#servicos' },
    { v: '1.17', ic: 'bi-scissors', cor: '#9C6B53', area: 'cabelo', t: 'Painel da cabeleireira', s: 'Lavagem de 72h depois da química e cuidados no WhatsApp', href: '#cabelo' },
    { v: '1.16', ic: 'bi-box2-heart', cor: '#B76E79', t: 'Pacotes com valor por tipo/tamanho', s: 'Recebendo no início, no fim ou a cada sessão', href: '#servicos?aba=pacotes' },
  ];
  // novidadesVisiveis(): filtra pela área do studio, pega as 2 versões mais
  // novas (new Set tira repetidas; a lista está da mais nova para a mais velha)
  // e cria um id, ex.: 'novidades-1.34'. Esse id é a "marca" no localStorage
  // de que ela tocou em "Já vi". Como o id muda a cada versão nova, o cartão
  // volta a aparecer sozinho.
  const novidadesVisiveis = () => {
    const minhas = NOVIDADES.filter(n => !n.area || (empresa.areas || []).includes(n.area));
    const versoes = [...new Set(minhas.map(n => n.v))].slice(0, 2);
    return { itens: minhas.filter(n => versoes.includes(n.v)), id: 'novidades-' + (versoes[0] || '') };
  };
  // cartaoNovidades(): devolve o HTML do cartão, ou '' (nada) se não houver
  // novidades ou se ela já tocou em "Já vi" nesta versão.
  function cartaoNovidades() {
    const { itens, id } = novidadesVisiveis();
    if (!itens.length) return '';
    try { if (localStorage.getItem(id)) return ''; } catch (e) {}
    return `<div class="card-db novidades mb-3" id="cardNovidades">
      <div class="card-titulo"><h3><i class="bi bi-stars me-1" style="color:var(--gold)"></i> Novidades no sistema</h3>
        <button class="btn btn-link btn-sm text-decoration-none muted p-0" data-fechar-novidades>Já vi</button></div>
      ${itens.map(n => `<a class="novidade" href="${n.href}"><span class="mais-ic" style="background:${n.cor}"><i class="bi ${n.ic}"></i></span>
        <span class="flex-grow-1"><b>${esc(n.t)}</b><small>${esc(n.s)}</small></span><i class="bi bi-chevron-right"></i></a>`).join('')}
    </div>`;
  }
  // "Já vi": guarda a marca no localStorage e tira o cartão da tela.
  document.addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-fechar-novidades]')) return;
    try { localStorage.setItem(novidadesVisiveis().id, '1'); } catch (e) {}
    const c = document.getElementById('cardNovidades'); if (c) c.remove();
  });

  // META DO MÊS. cartaoMeta(feito, atend, voltar) recebe o faturamento do mês,
  // quantos atendimentos foram feitos e quantas clientes sumiram.
  // Sem meta definida: convite para definir. Com meta: barra de progresso e
  // "quanto falta". Exemplo: meta R$ 5.000, feito R$ 3.000, 20 atendimentos →
  // ticket médio R$ 150 → faltam R$ 2.000, uns 14 atendimentos.
  function cartaoMeta(feito, atend, voltar) {
    if (MEMBRO) return '';   // a meta do mês é do studio (da dona)
    const meta = Number(empresa.meta_mensal) || 0;
    const dicaVoltar = voltar ? `<a href="#clientes?f=voltar" class="meta-dica"><i class="bi bi-arrow-repeat me-1"></i>${voltar} cliente(s) passaram do tempo de voltar. Chamar agora →</a>` : '';
    if (!meta) return `<div class="card-db meta-card"><div class="d-flex align-items-center gap-3">
        <div class="meta-ic"><i class="bi bi-bullseye"></i></div>
        <div class="flex-grow-1"><b style="color:var(--plum)">Qual é a sua meta do mês?</b><div class="muted small">Defina quanto quer faturar e acompanhe aqui todo dia.</div></div>
        <button class="btn btn-rose btn-sm" data-meta>Definir meta</button></div>${dicaVoltar}</div>`;
    // pct nunca passa de 100%; falta nunca fica negativa.
    // new Date(ano, mês + 1, 0) = o último dia do mês atual (o "dia 0" do próximo mês).
    // restam = dias que faltam no mês, contando hoje. ticket = valor médio por atendimento.
    const pct = Math.min(100, Math.round(feito / meta * 100)), falta = Math.max(0, meta - feito);
    const hoje = new Date(), ultimo = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate(), restam = ultimo - hoje.getDate() + 1;
    const ticket = atend ? feito / atend : 0;
    const txt = falta <= 0 ? '<b style="color:var(--ok)">Meta batida! 🎉 Parabéns!</b>'
      : `Faltam <b>${moeda(falta)}</b>${ticket ? ` · uns <b>${Math.ceil(falta / ticket)} atendimentos</b>` : ''} · ${moeda(falta / restam)} por dia nos ${restam} dia(s) que restam`;
    return `<div class="card-db meta-card">
      <div class="d-flex align-items-center gap-2 mb-2">
        <div class="meta-ic"><i class="bi bi-bullseye"></i></div>
        <div class="flex-grow-1"><b style="color:var(--plum)">Meta do mês · ${moeda(meta)}</b><div class="muted small">${moeda(feito)} até agora (${pct}%)</div></div>
        <button class="btn btn-ghost btn-icon" title="Mudar a meta" data-meta><i class="bi bi-pencil"></i></button></div>
      <div class="meta-barra"><span style="width:${pct}%"></span></div>
      <div class="small mt-2">${txt}</div>${dicaVoltar}</div>`;
  }
  // editarMeta(): pergunta o valor (prompt), aceita "5.000,00" ou "5000"
  // (tira pontos de milhar e troca vírgula por ponto) e salva em empresas.meta_mensal.
  // Deixar vazio remove a meta.
  async function editarMeta() {
    const atual = Number(empresa.meta_mensal) || '';
    const v = prompt('Quanto você quer faturar este mês? (R$)', atual ? String(atual).replace('.', ',') : '');
    if (v === null) return;
    const n = Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    if (v.trim() && !(n > 0)) return toast('Digite um valor, por exemplo 5000.', 'erro');
    const { error } = await sb.from('empresas').update({ meta_mensal: v.trim() ? n : null }).eq('id', empresa.id);
    if (error) return toast(erroPt(error), 'erro');
    empresa.meta_mensal = v.trim() ? n : null;
    toast(v.trim() ? 'Meta salva! Bora bater 💪' : 'Meta removida.', 'ok'); ir();
  }

  // ---------- primeiros passos guiados (some quando tudo estiver feito) ----------
  // PRIMEIROS PASSOS: um checklist para a profissional nova. POR QUÊ? Quem
  // não configura o básico nos primeiros dias desiste do sistema; a lista
  // mostra exatamente o que falta. Cada studio tem sua marca "Esconder" no
  // localStorage ('passos-ocultos-<id>').
  // passosIniciais() devolve um esqueleto (cartão "carregando") e agenda o
  // preenchimento para logo depois (setTimeout 0 = "assim que o HTML estiver na tela").
  const PASSOS_OCULTO = () => 'passos-ocultos-' + empresa.id;
  function passosIniciais() {
    try { if (localStorage.getItem(PASSOS_OCULTO())) return ''; } catch (e) {}
    setTimeout(preencherPassos, 0);
    return '<div class="card-db" id="cardPassos"><div class="esqueleto" style="height:180px"></div></div>';
  }
  // preencherPassos(): conta serviços ativos, clientes e agendamentos que vieram
  // pelo link (count exato, sem trazer as linhas) e testa se os avisos estão
  // ligados neste aparelho (mesma lógica do avisos.js).
  async function preencherPassos() {
    const box = $('#cardPassos'); if (!box) return;
    const [rs, rc, rl] = await Promise.all([
      sb.from('servicos').select('id', { count: 'exact', head: true }).eq('empresa_id', empresa.id).eq('ativo', true),
      sb.from('clientes').select('id', { count: 'exact', head: true }).eq('empresa_id', empresa.id),
      sb.from('agendamentos').select('id', { count: 'exact', head: true }).eq('empresa_id', empresa.id).eq('origem', 'link'),
    ]);
    let avisos = false;
    try { const reg = await navigator.serviceWorker.getRegistration('/'); avisos = !!(reg && await reg.pushManager.getSubscription()) && Notification.permission === 'granted'; } catch (e) {}
    const h = empresa.horarios || {};
    // Cada passo: ok (já feito?), txt, dica e href (para onde levar).
    // Regras: horários = algum dia com faixa de horário; clientes = pelo menos 5;
    // link = já recebeu 1 agendamento pelo link.
    const passos = [
      { ok: (rs.count || 0) > 0, txt: 'Cadastrar seus serviços e preços', dica: 'Nome, preço e quanto tempo leva', href: '#servicos' },
      { ok: Object.values(h).some(t => (t || []).length), txt: 'Colocar seus dias e horários de trabalho', dica: 'O link só mostra horários livres dentro deles', href: '#servicos?aba=horarios' },
      { ok: (rc.count || 0) >= 5, txt: 'Trazer suas clientes', dica: 'Importe da planilha, da lista ou dos contatos do celular', href: '#clientes' },
      { ok: !!empresa.pix_chave, txt: 'Cadastrar sua chave Pix', dica: 'Para o sinal: a cliente paga e não falta', href: '#servicos?aba=sinal' },
      { ok: (rl.count || 0) > 0, txt: 'Colocar o link na bio e receber o 1º agendamento', dica: 'Toque aqui para copiar o seu link', href: '#', copiar: true },
      { ok: avisos, txt: 'Ligar os avisos neste celular', dica: 'Ele toca a cada agendamento novo', href: '#avisos' },
      { ok: !!(empresa.logo_url || empresa.foto_url), txt: 'Colocar sua logo, foto e cores', dica: 'Seu link fica com a cara do seu studio', href: '#aparencia' },
    ];
    // Tudo feito? O cartão some sozinho. Senão, desenha a barra e a lista
    // (o feito aparece riscado; o que falta, com número e dica).
    const feitos = passos.filter(p => p.ok).length;
    if (feitos === passos.length) { box.remove(); return; }
    const pct = Math.round(feitos / passos.length * 100);
    box.innerHTML = `
      <div class="card-titulo"><h3><i class="bi bi-list-check me-1" style="color:var(--gold)"></i> Primeiros passos · ${feitos} de ${passos.length}</h3>
        <button class="btn btn-link btn-sm text-decoration-none muted p-0" id="passosEsconder">Esconder</button></div>
      <div class="passos-barra"><span style="width:${pct}%"></span></div>
      <div class="lista">${passos.map((p, i) => `
        <a class="item text-decoration-none ${p.ok ? 'feito' : ''}" href="${p.href}" ${p.copiar ? 'data-copiar-link' : ''}>
          <i class="bi ${p.ok ? 'bi-check-circle-fill' : 'bi-' + (i + 1) + '-circle'}" style="color:${p.ok ? 'var(--ok)' : 'var(--rose)'};font-size:1.25rem"></i>
          <div class="corpo"><div class="t" style="${p.ok ? 'text-decoration:line-through;opacity:.6' : ''}">${p.txt}</div>${p.ok ? '' : `<div class="s">${p.dica}</div>`}</div>
          ${p.ok ? '' : '<i class="bi bi-chevron-right muted"></i>'}
        </a>`).join('')}</div>`;
    $('#passosEsconder').onclick = () => { try { localStorage.setItem(PASSOS_OCULTO(), '1'); } catch (e) {} box.remove(); };
  }

  // desenharGrafico(semana): gráfico de barras dos últimos 7 dias usando a
  // biblioteca Chart.js (window.Chart). Recebe [{ dia: '2026-10-20', valor: 350 }, ...].
  // A cor vem da cor principal do studio (variável CSS --rose).
  // O "T12:00:00" (meio-dia) evita que o fuso horário faça a data voltar 1 dia.
  function desenharGrafico(semana) {
    const cv = $('#grafSemana'); if (!cv || !window.Chart) return;
    const cor = getComputedStyle(document.documentElement).getPropertyValue('--rose').trim() || '#B76E79';
    grafico = new Chart(cv, {
      type: 'bar',
      data: {
        labels: semana.map(d => new Date(d.dia + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')),
        datasets: [{ data: semana.map(d => Number(d.valor)), backgroundColor: cor, borderRadius: 10, maxBarThickness: 34 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => moeda(c.parsed.y) } } },
        scales: {
          x: { grid: { display: false }, ticks: { font: { family: 'Poppins' } } },
          y: { beginAtZero: true, grid: { color: '#F1E6E1' }, ticks: { font: { family: 'Poppins' }, callback: (v) => 'R$ ' + v } }
        }
      }
    });
  }

  // dataCurta(iso): "hoje", "amanhã" ou "20/10". nomeStatus: traduz a situação do agendamento.
  const dataCurta = (iso) => {
    const d = D.isoLocal(iso);
    const hoje = hojeISO();
    if (d === hoje) return 'hoje';
    if (diasAte(d) === 1) return 'amanhã';
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const nomeStatus = (s) => ({ agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Atendendo',
    concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' }[s] || s);

  // =================================================================
  //  MAIS (celular)
  // =================================================================
  // pagMais(box): a tela "Mais" do celular, com a lista de todas as outras telas.
  // linha(...) é uma mini "fábrica" de HTML para cada item da lista
  // (endereço, ícone, cor, texto, explicação e atributos extras).
  // O item Cabelo nasce escondido (data-so-cabelo) e o cabelo.js mostra só
  // para studios dessa área.
  function pagMais(box) {
    const linha = (href, ic, cor, txt, sub, extra = '') => `
      <a class="mais-linha" href="${href}" ${extra}>
        <span class="mais-ic" style="background:${cor}"><i class="bi ${ic}"></i></span>
        <span class="mais-txt"><b>${txt}</b><small>${sub}</small></span>
        <i class="bi bi-chevron-right mais-seta"></i>
      </a>`;
    const nome = eu.tipo === 'super' ? 'DuoTech' : (empresa.profissional || eu.nome || '');
    const foto = empresa.foto_url || empresa.logo_url;
    box.innerHTML = `
      <div class="mais-perfil">
        <div class="mais-avatar" style="${foto ? `background-image:${D.cssUrl(foto)}` : ''}">${foto ? '' : esc((nome || '?')[0].toUpperCase())}</div>
        <div class="flex-grow-1 min-w-0"><div class="fw-600" style="color:var(--plum)">${esc(nome)}</div>
          <div class="muted small text-truncate">${esc(empresa.nome)} · plano ${esc(plano?.nome || '')}</div></div>
        <a class="btn btn-soft btn-sm" href="#perfil">Conta</a>
      </div>
      <div class="mais-grupo-t">Gestão</div>
      <div class="mais-grupo">
        ${linha('#servicos', 'bi-magic', '#B76E79', 'Serviços e horários', 'Preços, duração, dias de trabalho e folgas')}
        ${linha('#cabelo', 'bi-scissors', '#9C6B53', 'Cabelo', 'Retorno de 72h, cuidados e fórmulas', 'data-so-cabelo style="display:none"')}
        ${linha('#fidelidade', 'bi-trophy', '#C9A45C', 'Clube fidelidade', 'Pontos, prêmios e ranking das clientes')}
        ${linha('#relatorios', 'bi-bar-chart-line', '#6B8F71', 'Relatórios', 'Dia, semana e mês')}
        ${linha('#whatsapp', 'bi-whatsapp', '#25D366', 'WhatsApp', 'Lembretes, parabéns, retorno e assistente IA')}
        ${linha('#assistente', 'bi-stars', '#8E6C8A', 'Assistente IA', 'Resumo do mês, legendas e respostas prontas')}
        ${linha('#estoque', 'bi-box-seam', '#8C6A4F', 'Estoque', 'Produtos, compras, vendas e reposição')}
      </div>
      <div class="mais-grupo-t">Vender mais</div>
      <div class="mais-grupo">
        ${linha('#servicos?aba=pacotes', 'bi-box2-heart', '#B76E79', 'Pacotes', 'Pacotes com valor por tipo/tamanho')}
        ${linha('#vitrine?aba=avaliacoes', 'bi-star', '#C9A45C', 'Avaliações', 'O que as clientes acharam do atendimento')}
        ${linha('#vitrine', 'bi-shop-window', '#C9A45C', 'Vitrine do link', 'Galeria, avaliações e horário relâmpago')}
        ${linha('#stories', 'bi-instagram', '#C2477A', 'Gerar stories', 'Artes com seus horários livres, serviços e avaliações')}
        ${linha('#vendas', 'bi-bag-heart', '#B76E79', 'Vendas online', 'Vale-presente e clube de assinatura')}
        ${empresa.protocolo ? linha('#protocolo', 'bi-file-earmark-richtext', '#9C6B53', 'Meu protocolo', 'Guia de atendimento em PDF para as clientes') : ''}
      </div>
      <div class="mais-grupo-t">Studio</div>
      <div class="mais-grupo">
        ${linha('#aparencia', 'bi-palette', '#8E6C8A', 'Personalizar', 'Logo, foto e cores')}
        ${linha('#avisos', 'bi-bell', '#D9922E', 'Avisos no celular', 'Tocar a cada agendamento')}
        ${linha('#config', 'bi-sliders', '#7E8A97', 'Configurações', 'Dados do studio e link')}
        ${linha('#assinatura', 'bi-gem', '#4A2530', 'Minha assinatura', 'Plano e pagamento')}
      </div>
      <div class="mais-grupo">
        ${linha('#assistente?aba=ajuda', 'bi-question-circle', '#8E6C8A', 'Tirar dúvida', 'A IA te mostra o caminho no sistema')}
        ${linha(linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.'), 'bi-headset', '#3E6E8E', 'Suporte DuoTech', 'Falar no WhatsApp', 'target="_blank" rel="noopener"')}
        <a class="mais-linha" href="#" data-sair><span class="mais-ic" style="background:#C2475A"><i class="bi bi-box-arrow-left"></i></span>
          <span class="mais-txt"><b>Sair</b><small>Encerrar sessão neste aparelho</small></span></a>
      </div>`;
    if (window.CABELO) CABELO.revelar(APP).catch(() => {});
  }

  // link secreto (.ics) que o Google Agenda assina
  // desenharGoogleAgenda(): mostra o link secreto da agenda (formato .ics,
  // que o Google Agenda e o iPhone sabem "assinar") ou o botão para gerá-lo.
  // O token é uma senha no próprio link: quem tem o link vê a agenda, por isso
  // dá para gerar um novo (rpc gerar_token_agenda) e o antigo para de funcionar.
  // Quem monta o arquivo .ics é a Edge Function agenda-ics.
  function desenharGoogleAgenda() {
    const box = $('#gAgenda'); if (!box) return;
    const url = empresa.agenda_token ? `${C.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/agenda-ics?t=${empresa.agenda_token}` : null;
    box.innerHTML = url ? `
      <div class="link-studio"><code class="text-truncate">${esc(url)}</code>
        <button class="btn btn-rose btn-sm" id="gaCopiar" title="Copiar"><i class="bi bi-clipboard"></i></button></div>
      <details class="small mt-2"><summary style="color:var(--rose)">Como colocar no Google Agenda</summary>
        <ol class="mt-2 ps-3 mb-2"><li>No <b>computador</b>, abra <b>calendar.google.com</b> (pelo celular o Google não deixa adicionar).</li>
          <li>Na lateral, em <b>Outras agendas</b>, toque no <b>+</b> → <b>Do URL</b>.</li>
          <li>Cole o link acima → <b>Adicionar agenda</b>. Pronto: aparece no celular também.</li></ol>
        <span class="muted">iPhone: Ajustes → Calendário → Contas → Adicionar conta → Outra → Calendário assinado → cole o link.</span></details>
      <button class="btn btn-link btn-sm px-0 text-danger text-decoration-none" id="gaNovo">Gerar um link novo (o antigo para de funcionar)</button>`
      : '<button class="btn btn-soft w-100" id="gaGerar"><i class="bi bi-link-45deg me-1"></i>Gerar meu link do Google Agenda</button>';
    const gerar = async () => {
      const { data, error } = await sb.rpc('gerar_token_agenda');
      if (error) return toast(erroPt(error), 'erro');
      empresa.agenda_token = data; desenharGoogleAgenda(); toast('Link gerado! Agora cole no Google Agenda.', 'ok');
    };
    if ($('#gaGerar')) $('#gaGerar').onclick = gerar;
    if ($('#gaNovo')) $('#gaNovo').onclick = () => { if (confirm('Gerar um link novo? Quem usa o link antigo para de ver a agenda.')) gerar(); };
    if ($('#gaCopiar')) $('#gaCopiar').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado!', 'ok'); } catch (e) { toast('Selecione e copie o link.', 'info'); } };
  }

  // =================================================================
  //  CONFIGURAÇÕES
  // =================================================================
  // ---------- baixar meus dados (planilha CSV, de 1000 em 1000) ----------
  // EXPORTAR CSV. POR QUÊ? "Os dados são seus": ela pode levar as clientes e o
  // histórico para uma planilha quando quiser (e isso passa confiança).
  // buscarTudo(fazer): o Supabase entrega no máximo 1000 linhas por vez, então
  // busca de 1000 em 1000 (range(0, 999), range(1000, 1999)...) até acabar,
  // com limite de segurança de 50.000. "fazer" é uma função que monta a consulta.
  async function buscarTudo(fazer) {
    const todos = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await fazer().range(de, de + 999);
      if (error) throw error;
      todos.push(...(data || []));
      if (!data || data.length < 1000 || todos.length >= 50000) break;
    }
    return todos;
  }
  // baixarCsv(nome, linhas): transforma uma lista de linhas numa planilha CSV e baixa.
  // - cada valor vai entre aspas (aspas internas viram "") e separado por ";"
  //   (o Excel brasileiro espera ";", porque a vírgula é usada nos números);
  // - '\ufeff' no começo (BOM) faz o Excel entender os acentos;
  // - Blob + createObjectURL criam um "arquivo" na memória; um link <a download>
  //   invisível é clicado sozinho para baixar; depois a memória é liberada.
  function baixarCsv(nome, linhas) {
    const csv = '\ufeff' + linhas.map(c => c.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  // exportar(tipo, btn): monta a planilha de "clientes" ou de "atendimentos".
  // O nome do arquivo leva o slug e a data. Ex.: clientes-kellystudio-2026-10-20.csv
  // A primeira linha são os títulos das colunas; as datas e telefones saem formatados.
  async function exportar(tipo, btn) {
    carregando(btn, true, 'Preparando...');
    try {
      const hoje = hojeISO(), base = (empresa.slug || 'studio');
      if (tipo === 'clientes') {
        const l = await buscarTudo(() => sb.from('clientes').select('nome, whatsapp, email, nascimento, alergias, observacoes, criado_em').eq('empresa_id', empresa.id).order('nome'));
        baixarCsv(`clientes-${base}-${hoje}.csv`, [['Nome', 'WhatsApp', 'E-mail', 'Nascimento', 'Alergias', 'Observações', 'Cadastrada em']]
          .concat(l.map(c => [c.nome, c.whatsapp ? foneBonito(c.whatsapp) : '', c.email, c.nascimento ? D.dataBR(c.nascimento) : '', c.alergias, c.observacoes, c.criado_em ? D.dataBR(c.criado_em.slice(0, 10)) : ''])));
        toast(`${l.length} cliente(s) baixadas! 💖`, 'ok');
      // Atendimentos: valor = preço − desconto, com vírgula (padrão brasileiro).
      } else {
        const l = await buscarTudo(() => sb.from('agendamentos').select('inicio, servico_nome, status, preco, desconto, forma_pagamento, pago, ficha_tecnica, clientes(nome, whatsapp)')
          .eq('empresa_id', empresa.id).order('inicio', { ascending: false }));
        const ST = { agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado', faltou: 'Faltou' };
        baixarCsv(`atendimentos-${base}-${hoje}.csv`, [['Data', 'Hora', 'Cliente', 'WhatsApp', 'Serviço', 'Situação', 'Valor', 'Forma', 'Pago', 'Ficha técnica']]
          .concat(l.map(a => [D.dataBR(D.isoLocal(new Date(a.inicio))), horaBR(a.inicio), a.clientes?.nome, a.clientes?.whatsapp ? foneBonito(a.clientes.whatsapp) : '', a.servico_nome,
            ST[a.status] || a.status, String((Number(a.preco || 0) - Number(a.desconto || 0)).toFixed(2)).replace('.', ','), a.forma_pagamento, a.pago ? 'sim' : 'não', a.ficha_tecnica])));
        toast(`${l.length} atendimento(s) baixados! 💖`, 'ok');
      }
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  }

  // pagConfig(box): tela Configurações (dados do studio, link, Google Agenda e
  // baixar dados). Todo valor vindo do banco passa por esc() antes de entrar no HTML.
  function pagConfig(box) {
    const e = empresa;
    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7">
          <form class="card-db" id="fDados">
            <div class="card-titulo"><h3><i class="bi bi-shop me-1" style="color:var(--rose)"></i> Dados do studio</h3></div>
            <div class="row g-3">
              <div class="col-md-6"><label class="form-label">Nome do studio</label><input class="form-control" id="cNome" required value="${esc(e.nome)}"></div>
              <div class="col-md-6"><label class="form-label">Seu nome (aparece para as clientes)</label><input class="form-control" id="cProf" value="${esc(e.profissional || '')}"></div>
              <div class="col-md-6"><label class="form-label">WhatsApp do studio</label><input class="form-control" id="cWhats" inputmode="tel" value="${esc(foneBonito(e.whatsapp || ''))}" placeholder="(44) 99999-9999"></div>
              <div class="col-md-6"><label class="form-label">Instagram</label>
                <div class="input-group"><span class="input-group-text">@</span><input class="form-control" id="cInsta" value="${esc((e.instagram || '').replace('@', ''))}"></div></div>
              <div class="col-md-6"><label class="form-label">Cidade</label><input class="form-control" id="cCidade" value="${esc(e.cidade || '')}" placeholder="Maringá - PR"></div>
              <div class="col-md-6"><label class="form-label">Endereço</label><input class="form-control" id="cEnd" value="${esc(e.endereco || '')}" placeholder="Rua, número, sala"></div>
              <div class="col-12"><label class="form-label">E-mail de contato</label><input class="form-control" id="cEmail" type="email" value="${esc(e.email || '')}"></div>
            </div>
            <div class="text-end mt-3"><button class="btn btn-rose" id="btnDados"><i class="bi bi-check2 me-1"></i> Salvar dados</button></div>
          </form>
        </div>

        <div class="col-lg-5">
          <a class="card-db d-flex align-items-center gap-3 text-decoration-none" href="#aparencia">
            <div class="det-ic" style="background:linear-gradient(135deg,var(--rose),var(--gold))"><i class="bi bi-palette"></i></div>
            <div class="flex-grow-1"><div class="fw-600" style="color:var(--plum)">Personalizar</div>
              <div class="muted small">Logo, sua foto e as cores do seu studio</div></div>
            <i class="bi bi-chevron-right muted"></i>
          </a>

          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-link-45deg me-1" style="color:var(--rose)"></i> Link de agendamento</h3></div>
            <div class="link-studio"><code>${esc(linkAgendamento())}</code>
              <button class="btn btn-rose btn-sm" data-copiar-link><i class="bi bi-share"></i></button></div>
            <p class="muted small mt-2 mb-0">Para trocar o endereço do link, fale com a DuoTech.</p>
          </div>

          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-google me-1" style="color:var(--rose)"></i> Ver a agenda no Google Agenda</h3></div>
            <p class="small muted">Seus atendimentos aparecem no Google Agenda do celular, junto com seus compromissos. O Google atualiza sozinho algumas vezes por dia (só leitura: para marcar e mudar, use o DuoTech).</p>
            <div id="gAgenda"></div>
          </div>

          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-download me-1" style="color:var(--rose)"></i> Seus dados</h3></div>
            <p class="small muted">Os dados são seus. Baixe quando quiser, em planilha (abre no Excel e no Google Planilhas).</p>
            <div class="d-flex flex-wrap gap-2">
              <button class="btn btn-soft btn-sm" data-exportar="clientes"><i class="bi bi-people me-1"></i>Baixar clientes</button>
              <button class="btn btn-soft btn-sm" data-exportar="atendimentos"><i class="bi bi-calendar-check me-1"></i>Baixar atendimentos</button>
            </div>
          </div>
        </div>
      </div>`;
    // Liga as partes da tela: Google Agenda, botões de baixar e o formulário.
    // Ao salvar: tira espaços (trim), guarda só os números do WhatsApp e tira o "@"
    // do Instagram. "|| null" grava vazio como "sem valor" no banco.
    desenharGoogleAgenda();

    $$('[data-exportar]', box).forEach(b => b.onclick = () => exportar(b.dataset.exportar, b));
    $('#fDados').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('#btnDados'); carregando(btn, true, 'Salvando...');
      await salvarEmpresa({
        nome: $('#cNome').value.trim(), profissional: $('#cProf').value.trim() || null,
        whatsapp: soNumeros($('#cWhats').value) || null, instagram: $('#cInsta').value.trim().replace('@', '') || null,
        cidade: $('#cCidade').value.trim() || null, endereco: $('#cEnd').value.trim() || null,
        email: $('#cEmail').value.trim() || null,
      });
      carregando(btn, false);
    };

  }

  // salvarEmpresa(campos): grava as mudanças do studio (só os campos enviados),
  // avisa "Salvo!" e recarrega o studio para a tela ficar atualizada.
  // Devolve true/false. As outras telas usam pelo APP.salvarEmpresa({...}).
  async function salvarEmpresa(campos) {
    const { error } = await sb.from('empresas').update(campos).eq('id', empresa.id);
    if (error) { toast(erroPt(error), 'erro'); return false; }
    toast('Salvo!', 'ok');
    await carregarEmpresa();
    return true;
  }

  // reduz a imagem (máx. 800px; ou recorta quadrada no centro) e envia para o Storage (pasta do studio)
  // POR QUE reduzir? Foto de celular pesa vários MB; reduzida em .webp fica
  // leve, carrega rápido no link e gasta menos espaço.
  // Recebe: arquivo (do <input type=file>), prefixo (ex.: 'logo') e opc
  // ({ quadrado: 400 } ou { max: 1200 }). Devolve o endereço público da imagem.
  // 1) Abre o arquivo como imagem (Promise: espera a imagem carregar).
  async function enviarImagem(arquivo, prefixo, opc = {}) {
    const img = await new Promise((ok, erro) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Imagem inválida.'));
      i.src = URL.createObjectURL(arquivo);
    });
    // 2) Desenha a imagem num <canvas> (uma "tela de pintura" invisível) já no tamanho novo:
    // quadrado = recorta o centro; senão = reduz mantendo a proporção.
    const cv = document.createElement('canvas');
    if (opc.quadrado) {
      const lado = Math.min(img.width, img.height), t = Math.min(opc.quadrado, lado);
      cv.width = cv.height = t;
      cv.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, t, t);
    } else {
      const max = opc.max || 800, esc_ = Math.min(1, max / Math.max(img.width, img.height));
      cv.width = Math.round(img.width * esc_); cv.height = Math.round(img.height * esc_);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    }
    // 3) Converte para .webp (qualidade 86%) e envia para o Storage do Supabase
    // (o "HD" de arquivos), na pasta com o id do studio. Date.now() no nome evita
    // que o navegador mostre a foto antiga guardada.
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/webp', 0.86));
    const caminho = `${empresa.id}/${prefixo}-${Date.now()}.webp`;
    const { error } = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/webp', upsert: true });
    if (error) throw error;
    return sb.storage.from('fotos').getPublicUrl(caminho).data.publicUrl;
  }

  // =================================================================
  //  MINHA CONTA
  // =================================================================
  // pagPerfil(box): tela Minha conta. sb.auth.getUser() diz quem está logado
  // (o e-mail aparece só para leitura). Trocar a senha usa sb.auth.updateUser;
  // antes, confere se as duas senhas digitadas são iguais.
  async function pagPerfil(box) {
    const { data: u } = await sb.auth.getUser();
    box.innerHTML = `
      <div class="row g-3"><div class="col-lg-6">
        <form class="card-db" id="fSenha">
          <div class="card-titulo"><h3><i class="bi bi-person-circle me-1" style="color:var(--rose)"></i> Minha conta</h3></div>
          <div class="mb-3"><label class="form-label">E-mail de acesso</label><input class="form-control" value="${esc(u?.user?.email || '')}" disabled></div>
          <div class="mb-3"><label class="form-label">Nova senha</label><input class="form-control" id="pSenha" type="password" minlength="8" maxlength="72" required autocomplete="new-password"></div>
          <div class="mb-3"><label class="form-label">Repita a nova senha</label><input class="form-control" id="pSenha2" type="password" minlength="8" maxlength="72" required autocomplete="new-password"></div>
          <button class="btn btn-rose w-100" id="btnSenha"><i class="bi bi-key me-1"></i> Trocar senha</button>
        </form>
      </div>
      <div class="col-lg-6"><div class="card-db">
        <div class="card-titulo"><h3><i class="bi bi-phone me-1" style="color:var(--rose)"></i> Usar como aplicativo</h3></div>
        <p class="small mb-2"><b>Android (Chrome):</b> menu <i class="bi bi-three-dots-vertical"></i> → <i>Instalar aplicativo</i> ou <i>Adicionar à tela inicial</i>.</p>
        <p class="small mb-0"><b>iPhone (Safari):</b> botão compartilhar <i class="bi bi-box-arrow-up"></i> → <i>Adicionar à Tela de Início</i>.</p>
      </div></div></div>`;
    $('#fSenha').onsubmit = async (ev) => {
      ev.preventDefault();
      if ($('#pSenha').value !== $('#pSenha2').value) return toast('As senhas não são iguais.', 'erro');
      const btn = $('#btnSenha'); carregando(btn, true, 'Trocando...');
      const { error } = await sb.auth.updateUser({ password: $('#pSenha').value });
      carregando(btn, false);
      if (error) return toast(erroPt(error), 'erro');
      toast('Senha trocada!', 'ok'); ev.target.reset();
    };
  }

  // =================================================================
  //  TEMPO REAL: chegou agendamento pelo link → aviso na tela + atualiza
  // =================================================================
  // TEMPO REAL. O Supabase consegue "avisar" o navegador quando uma linha
  // de uma tabela muda (Realtime). Assim o Início se atualiza sozinho e toca
  // um sininho quando chega agendamento pelo link, sem recarregar a página.
  // Os sons são "fabricados" na hora com a Web Audio API (não há arquivo de áudio):
  // cada nota é [frequência em Hz, quando começa em segundos].
  function tempoReal() {
    // um "sininho" diferente para cada aviso: [nota, quando começa (s)]
    const SONS = {
      novo:      [[784, 0], [988, 0.16], [1319, 0.32], [1319, 0.75], [1568, 0.9]],   // sobe e repete: alegre
      remarcado: [[880, 0], [1175, 0.2], [880, 0.4], [1175, 0.6]],                 // vai e volta
      cancelado: [[988, 0], [784, 0.22], [587, 0.44]],                             // desce: atenção
    };
    // contexto(): cria (uma vez só) o "aparelho de som" do navegador e o acorda se estiver pausado.
    let ctx = null;
    const contexto = () => {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    };
    // o navegador só libera som depois do primeiro toque na tela
    ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { try { contexto(); } catch (e) {} }, { once: true }));
    // tocar(tipo): toca a melodia do tipo ('novo', 'remarcado' ou 'cancelado').
    // Para cada nota: um oscilador (gera o som) + um ganho (volume) que sobe
    // rápido e some devagar, como um sino. try/catch: som nunca pode travar o app.
    const tocar = (tipo = 'novo') => {
      try {
        const c = contexto(), t0 = c.currentTime + 0.05;
        (SONS[tipo] || SONS.novo).forEach(([f, d]) => {
          // nota principal + um harmônico baixinho = timbre de sino
          [[f, 0.35], [f * 2, 0.08]].forEach(([freq, vol]) => {
            const o = c.createOscillator(), g = c.createGain();
            o.type = 'sine'; o.frequency.value = freq; o.connect(g); g.connect(c.destination);
            g.gain.setValueAtTime(0.0001, t0 + d);
            g.gain.exponentialRampToValueAtTime(vol, t0 + d + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.7);
            o.start(t0 + d); o.stop(t0 + d + 0.72);
          });
        });
      } catch (e) {}
    };
    window.tocarSom = tocar;   // a página Avisos usa para testar
    // sb.channel(...).on('postgres_changes', ...): "me avise de qualquer mudança
    // (INSERT, UPDATE...) na tabela agendamentos DESTE studio".
    // p.new = a linha como ficou; p.old = como era antes.
    // - INSERT vindo do link → "Novo agendamento"; cliente cancelou → "cancelou";
    //   aviso_pendente 'remarcado' → "remarcou".
    sb.channel('agenda-' + empresa.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos', filter: `empresa_id=eq.${empresa.id}` }, (p) => {
        const n = p.new || {}, v = p.old || {};
        if (p.eventType === 'INSERT' && n.origem === 'link') { toast('Novo agendamento pelo link! ✨', 'ok'); tocar('novo'); }
        else if (p.eventType === 'UPDATE' && n.status === 'cancelado' && n.cancelado_por === 'cliente' && v.status !== 'cancelado') { toast('Uma cliente cancelou pelo link.', 'info'); tocar('cancelado'); }
        // confirmou pelo link (1.48): o p.old só traz o id, então só avisamos se
        // a confirmação é de agora (menos de 1 min). Vários serviços da mesma
        // visita chegam juntos: um aviso só a cada 5 s.
        else if (p.eventType === 'UPDATE' && n.status === 'confirmado' && n.confirmado_por === 'cliente' && n.confirmado_em
          && Date.now() - new Date(n.confirmado_em).getTime() < 60000 && Date.now() - (tempoReal.confEm || 0) > 5000) {
          tempoReal.confEm = Date.now();
          toast('Uma cliente confirmou o horário pelo link ✅', 'ok'); tocar('novo');
        }
        else if (p.eventType === 'UPDATE' && n.aviso_pendente === 'remarcado') { toast('Uma cliente remarcou pelo link.', 'info'); tocar('remarcado'); }
        // Avisa as outras telas (ex.: a Agenda) com um evento próprio 'agenda-mudou'.
        // Se ela está no Início, redesenha. O setTimeout de 600 ms junta várias
        // mudanças seguidas num redesenho só (para não piscar).
        window.dispatchEvent(new CustomEvent('agenda-mudou'));
        const pag = (location.hash || '#inicio').slice(1).split('?')[0];
        if (pag === 'inicio' || pag === '') { clearTimeout(tempoReal.t); tempoReal.t = setTimeout(ir, 600); }
      })
      .subscribe();
  }

  // ---------- início ----------
  // ARRANQUE: o que roda ao abrir o painel, nesta ordem:
  // mostra a versão e o link do suporte; carrega o studio (se falhar, para);
  // passa a escutar a troca de hash; liga o tempo real; e mostra a primeira tela.
  $('#versao').textContent = D.VERSAO;
  $('#menuSuporte').href = linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.');
  if (!(await carregarEmpresa())) return;
  window.addEventListener('hashchange', ir);
  tempoReal();
  ir();
})();
