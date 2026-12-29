// =====================================================================
//  Painel da plataforma (DuoTech) — studios, acessos, planos
// =====================================================================
//
// ---------------------------------------------------------------------
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// ---------------------------------------------------------------------
// Este é o "cérebro" do SEU painel, Vitória: a página /super/. Só quem tem
// o perfil do tipo "super" (você, a dona da DuoTech) consegue usar. Daqui
// você cuida da plataforma inteira, ou seja, de TODOS os studios:
//   • Studios     → criar um studio novo com login e senha, editar plano,
//                   situação, vencimento, trocar senha, excluir, "entrar" no
//                   painel do studio para ajudar a profissional;
//   • Saúde       → quem está usando bem e quem está em risco de cancelar;
//   • Interessadas→ as pessoas (leads) que se cadastraram na página de vendas;
//   • Pagamentos  → confirmar os Pix que as profissionais disseram ter pago;
//   • Meu Pix e planos → sua chave Pix, preços, oferta Fundadora, Asaas,
//                   "Indique e ganhe" e o botão que libera o Diamante.
//
// QUEM CHAMA: o arquivo super/index.html carrega este script (depois do
// js/config.js e do js/base.js). Ele roda NO NAVEGADOR, no seu celular ou
// computador.
//
// DADOS: lê e grava direto nas tabelas do Supabase (empresas, planos,
// faturas, leads, plataforma_config, empresas_notas) e chama funções do
// banco (rpc) como resumo_plataforma, saude_plataforma, confirmar_pagamento.
//
// "SOU_SUPER" (conceito novo): no banco existe a função sou_super(), que
// responde "sim" só quando quem está logada é a super. As regras de
// segurança (RLS, veja o GUIA-DO-CODIGO.md) usam essa função: por isso SÓ
// você consegue ver a lista de todos os studios e mexer neles. Mesmo que
// alguém copiasse este arquivo, o banco recusaria, porque a pessoa não é
// super. A segurança de verdade está no banco, não aqui.
//
// SEGREDOS: este arquivo NÃO tem nenhuma chave secreta (ele roda no
// navegador, onde tudo é visível). Coisas que precisam da chave-mestra, como
// CRIAR o login de uma profissional, são pedidas à Edge Function
// "plataforma" (supabase/functions/plataforma/index.ts), que roda no
// servidor e confere se quem pediu é mesmo a super.
// ---------------------------------------------------------------------
//
// "(async function () { ... })();" = uma função que é criada e já executada
// na hora. "async" deixa usar "await" (esperar o banco responder) lá dentro.
(async function () {
  // Pega as ferramentas comuns do js/base.js (window.DB). Exemplos:
  //   sb = conexão com o Supabase;  $('#id') = acha um elemento da página;
  //   esc = deixa um texto seguro para pôr no HTML; moeda(49.9) = "R$ 49,90";
  //   toast('Salvo!', 'ok') = aquele aviso que aparece e some;
  //   funcao('plataforma', {...}) = chama uma Edge Function.
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, diasAte, slugify, gerarSenha,
    linkWa, foneBonito, funcao, C } = D;

  // O "porteiro": só deixa ficar quem é do tipo 'super'. Se não for, o
  // exigirLogin manda para outra página e devolve null, e aqui paramos.
  const eu = await D.exigirLogin(['super']);
  if (!eu) return;

  // Preenche o topo: número da versão, a letra do avatar e o começo do
  // endereço dos links (ex.: "duotech.app/") no formulário de novo studio.
  $('#versao').textContent = D.VERSAO;
  $('#avatar').textContent = (eu.nome || 'D')[0].toUpperCase();
  $('#nBase').textContent = location.host + '/';

  // As janelinhas (modais) do Bootstrap: Novo studio, Acessos e Editar.
  const mNovo = new bootstrap.Modal('#mNovo');
  const mAcessos = new bootstrap.Modal('#mAcessos');
  const mEditar = new bootstrap.Modal('#mEditar');

  // Memória da tela:
  //   studios  → a lista de todos os studios que veio do banco;
  //   planos   → os planos por id (ex.: planos.pro.nome = "Pro");
  //   filtro   → o botão de filtro escolhido (todos, teste, ativa...);
  //   editando → o studio aberto na janela "Editar".
  let studios = [];
  let planos = {};
  let filtro = 'todos';
  let editando = null;

  // Nome bonito de cada situação, para mostrar no selo do cartão.
  const NOME_SIT = { teste: 'Em teste', ativa: 'Pagando', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };

  // ---------- carregar ----------
  // carregar: busca, AO MESMO TEMPO (Promise.all), os studios, os planos e o
  // resumo da plataforma (rpc resumo_plataforma, que soma o MRR = quanto entra
  // por mês com quem está pagando). Depois preenche os números do topo
  // (pagando, em teste, atrasadas, MRR), desenha a lista e atualiza as
  // bolinhas de contagem do menu (pagamentos pendentes, leads novas, risco).
  // preencherPlanos(): monta as opções de plano (Novo studio e Editar studio)
  // a partir da tabela planos. Assim, qualquer plano novo (ex.: Pro + Equipe)
  // aparece sozinho, sem mexer no HTML. Mantém o que estava escolhido.
  function preencherPlanos() {
    const lista = Object.values(planos).filter(p => p.ativo !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.preco - b.preco);
    if (!lista.length) return;
    const rot = (p) => `${p.nome} · ${moeda(p.preco)}/mês${p.id === 'pro' ? ' (recomendado para o teste)' : p.id === 'dupla' ? ' · 2 profissionais' : ''}`;
    ['#nPlano', '#ePlano'].forEach(sel => {
      const el = $(sel); if (!el) return;
      const atual = el.value;
      el.innerHTML = lista.map(p => `<option value="${esc(p.id)}">${esc(rot(p))}</option>`).join('');
      if (atual && lista.some(p => p.id === atual)) el.value = atual;
    });
  }

  async function carregar() {
    const [r1, r2, r3, r4] = await Promise.all([
      sb.from('empresas').select('*').order('criado_em', { ascending: false }),
      sb.from('planos').select('*'),
      sb.rpc('resumo_plataforma'),
      sb.from('plataforma_config').select('tolerancia_dias').eq('id', 1).maybeSingle(),
    ]);
    if (r4 && r4.data && r4.data.tolerancia_dias != null) TOL = Number(r4.data.tolerancia_dias);
    await precoReal(studios.filter(e => renovacao(e)));
    if (r1.error) return toast(erroPt(r1.error), 'erro');
    studios = r1.data || [];
    (r2.data || []).forEach(p => planos[p.id] = p);
    preencherPlanos();
    const k = r3.data || {};
    $('#kAtivas').textContent = studios.filter(e => sit(e) === 'ativa').length;
    $('#kTeste').textContent = studios.filter(e => sit(e) === 'teste').length;
    $('#kAtrasadas').textContent = studios.filter(e => ['atrasada', 'bloqueada', 'cancelada'].includes(sit(e))).length;
    $('#kMrr').textContent = moeda(k.mrr);
    render();
    contarPendentes(); contarLeads(); contarRisco();
  }

  // sit(e) = a situação REAL do studio, calculada na hora. Por quê? O banco
  // guarda "ativa", mas se o pago_ate já passou, na prática ela está
  // atrasada. Exemplos:
  //   situacao 'ativa', pago_ate ontem   → 'atrasada';
  //   situacao 'teste', teste acabou     → 'atrasada';
  //   disse "Já paguei" (analise_ate no futuro) → continua liberada enquanto
  //   você não confere o Pix ("Em análise").
  // situação de verdade (ativa com vencimento passado = atrasada; teste acabado = atrasada)
  function sit(e) {
    const hoje = D.hojeISO();
    if (e.analise_ate && e.analise_ate >= hoje && ['ativa', 'teste', 'atrasada'].includes(e.situacao)) return e.situacao === 'teste' ? 'teste' : 'ativa';
    if (e.situacao === 'ativa' && e.pago_ate && e.pago_ate < hoje) return 'atrasada';
    if (e.situacao === 'teste' && e.teste_ate < hoje) return 'atrasada';
    return e.situacao;
  }

  // ---------- renovação (1.54) ----------
  // TOL = dias de tolerância depois do vencimento antes de pausar o acesso
  // (o mesmo número de "Meu Pix e planos"). renovacao(e) devolve a mensagem
  // pronta de WhatsApp quando o vencimento está chegando (até 7 dias antes),
  // é hoje, já passou (ainda na tolerância) ou o acesso já pausou.
  // Devolve null quando ainda falta mais de 7 dias (nada a avisar).
  let TOL = 5;
  function dataMaisDias(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return D.isoLocal(d); }
  function renovacao(e) {
    if (['bloqueada', 'cancelada'].includes(e.situacao)) return null;
    if (e.analise_ate && e.analise_ate >= D.hojeISO()) return null;   // já disse que pagou: aguardando você conferir
    const pn = (e.profissional || e.nome || '').split(' ')[0] || 'tudo bem';
    const entrar = `${location.origin}/entrar`;
    const passo = `Para renovar é rapidinho:\n1️⃣ Abra o sistema: ${entrar}\n2️⃣ Toque em *Minha assinatura*\n3️⃣ Pague pelo Pix e toque em *Já paguei*`;
    const guarda = 'Seus dados (clientes, agenda, histórico) ficam guardados e voltam na hora quando renovar.';
    if (e.situacao === 'teste') {
      const d = diasAte(e.teste_ate);
      if (d > 5) return null;
      const quando = d < 0 ? `terminou dia ${dataBR(e.teste_ate)}` : d === 0 ? 'termina *hoje*' : `termina em *${d} dia(s)* (${dataBR(e.teste_ate)})`;
      return { d, rotulo: d < 0 ? 'Teste acabou' : d === 0 ? 'Teste acaba hoje' : `Teste acaba em ${d}d`, nivel: d <= 0 ? 'bad' : 'warn',
        msg: `Oi, ${pn}! 💖 Seu teste grátis do DuoTech Beauty ${quando}.\n\n${d < 0 ? 'Seu acesso à agenda e ao link de agendamento está pausado.' : 'Para *não perder o acesso* à agenda, ao link de agendamento e aos lembretes, é só ativar o seu plano.'}\n\n${passo}\n\n${guarda} Qualquer dúvida, me chama! 💖` };
    }
    if (!e.pago_ate) return null;
    const d = diasAte(e.pago_ate);
    if (d > 7) return null;
    // valor de verdade da mensalidade dela (oferta de lançamento, desconto próprio...),
    // o mesmo de "Minha assinatura": vem do banco em precoReal(). Sem ele, não mostra valor.
    const valor = e._valor != null ? ` (${moeda(e._valor)})` : '';
    const limite = dataMaisDias(e.pago_ate, TOL), dl = diasAte(limite);
    let rotulo, nivel, txt;
    if (d > 0) {
      rotulo = `Vence em ${d}d`; nivel = 'warn';
      txt = `Oi, ${pn}! 💖 Passando para lembrar que a sua mensalidade do DuoTech Beauty${valor} vence em *${d} dia(s)*, dia *${dataBR(e.pago_ate)}*.\n\n${passo}\n\nSe não renovar, o acesso à agenda, ao link de agendamento e aos lembretes *fica pausado* depois do dia ${dataBR(limite)}. ${guarda}`;
    } else if (d === 0) {
      rotulo = 'Vence hoje'; nivel = 'warn';
      txt = `Oi, ${pn}! 💖 Hoje é o dia de renovar a sua mensalidade do DuoTech Beauty${valor}.\n\n${passo}\n\nPara você *não perder o acesso*: se não renovar, a agenda, o link de agendamento e os lembretes ficam pausados depois do dia ${dataBR(limite)}. ${guarda}`;
    } else if (dl >= 0) {
      rotulo = `Venceu há ${-d}d`; nivel = 'bad';
      txt = `Oi, ${pn}! 💖 A sua mensalidade do DuoTech Beauty${valor} venceu dia ${dataBR(e.pago_ate)}.\n\nSeu acesso continua liberado só até *${dataBR(limite)}*${dl === 0 ? ' (hoje)' : ''}. Depois disso, a agenda, o link de agendamento e os lembretes *ficam pausados*.\n\n${passo}\n\n${guarda}`;
    } else {
      rotulo = 'Acesso pausado'; nivel = 'bad';
      txt = `Oi, ${pn}! 💖 O seu acesso ao DuoTech Beauty está pausado porque a mensalidade${valor} venceu dia ${dataBR(e.pago_ate)}.\n\n${passo}\n\n${guarda}`;
    }
    return { d, rotulo, nivel, msg: txt + '\n\nQualquer dúvida, é só me chamar. 😉' };
  }

  // precoReal(lista): pergunta ao banco (minha_assinatura) quanto CADA studio
  // paga de verdade (R$ 49,90 na oferta de lançamento, desconto próprio etc.)
  // e guarda em e._valor. Só para quem vai receber aviso, então são poucas.
  async function precoReal(lista) {
    await Promise.all(lista.map(async (e) => {
      if (e.situacao === 'teste') return;
      const { data } = await sb.rpc('minha_assinatura', { p_empresa: e.id });
      if (data && data.valor != null) e._valor = Number(data.valor);
    }));
  }

  // vencimentoTexto: a frase de vencimento do cartão.
  // Ex.: "Teste: faltam 4 dia(s)", "Venceu há 2 dia(s)", "Pago até 10/11/2026".
  function vencimentoTexto(e) {
    if (e.situacao === 'teste') {
      const d = diasAte(e.teste_ate);
      return d < 0 ? `Teste acabou há ${-d} dia(s)` : d === 0 ? 'Teste acaba hoje' : `Teste: faltam ${d} dia(s)`;
    }
    if (e.pago_ate) {
      const d = diasAte(e.pago_ate);
      return d < 0 ? `Venceu há ${-d} dia(s)` : `Pago até ${dataBR(e.pago_ate)}`;
    }
    return 'Sem pagamento registrado';
  }

  // render: desenha os cartões dos studios na tela "Studios". Primeiro filtra
  // pelo botão escolhido e pelo que foi digitado na busca (procura no nome,
  // profissional, cidade, e-mail e endereço do link). Ex.: buscar "bella"
  // mostra o "Studio Bella".
  function render() {
    const q = $('#busca').value.trim().toLowerCase();
    const lista = studios.filter(e => {
      if (filtro === 'bloqueada' && !['bloqueada', 'cancelada'].includes(sit(e))) return false;
      if (filtro === 'vencendo') { if (!renovacao(e)) return false; }
      else if (!['todos', 'bloqueada'].includes(filtro) && sit(e) !== filtro) return false;
      if (!q) return true;
      return [e.nome, e.profissional, e.cidade, e.email, e.slug].some(v => (v || '').toLowerCase().includes(q));
    });

    // Lista vazia: mostra um aviso (e o botão "Novo studio" se não há nenhum).
    const box = $('#listaStudios');
    if (!lista.length) {
      box.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-shop"></i>
        ${studios.length ? 'Nenhum studio neste filtro.' : 'Nenhum studio ainda. Crie o primeiro!'}
        ${studios.length ? '' : '<div class="mt-3"><button class="btn btn-rose" data-novo><i class="bi bi-plus-lg me-1"></i> Novo studio</button></div>'}
      </div></div>`;
      return;
    }

    // Para cada studio, monta o HTML de um cartão: logo (ou a inicial com as
    // cores do studio), nome, /endereço, selo da situação, plano, vencimento,
    // áreas, cidade, WhatsApp e os botões Entrar / Editar / WhatsApp.
    // Tudo que veio do banco passa pelo esc(...), para ninguém conseguir
    // "injetar" código na sua página pelo nome de um studio.
    box.innerHTML = lista.map(e => {
      const ren = renovacao(e);
      const ini = esc((e.nome || '?').trim()[0].toUpperCase());
      const img = e.logo_url || e.foto_url;
      const logo = img
        ? `style="background-image:${D.cssUrl(img)};background-color:#fff;background-size:${e.logo_url ? 'contain' : 'cover'};background-repeat:no-repeat;${e.logo_url ? '' : 'border-radius:50%'}"`
        : `style="background:linear-gradient(135deg, ${D.corSegura(e.cor_principal, '#c2185b')}, ${D.corSegura(e.cor_destaque, '#d4a373')})"`;
      return `
      <div class="col-md-6 col-xl-4">
        <div class="studio">
          <div class="cab">
            <div class="logo" ${logo}>${img ? '' : ini}</div>
            <div class="flex-grow-1 min-w-0">
              <div class="nome">${esc(e.nome)}</div>
              <div class="link">/${esc(e.slug)}</div>
            </div>
            <span class="selo ${esc(sit(e))}">${e.analise_ate && e.analise_ate >= D.hojeISO() ? 'Em análise' : NOME_SIT[sit(e)] || sit(e)}</span>
          </div>
          <div class="info">
            <span><i class="bi bi-gem me-1"></i>${esc(planos[e.plano_id]?.nome || e.plano_id)}${e.lancamento ? ' <b style="color:var(--gold)">· fundadora</b>' : ''}</span>
            <span><i class="bi bi-calendar-event me-1"></i>${vencimentoTexto(e)}</span>
            ${(e.areas || []).length ? `<span><i class="bi bi-tags me-1"></i>${e.areas.map(a => esc((AREAS.find(x => x[0] === a) || [a, a])[1])).join(', ')}</span>` : ''}
            ${e.cidade ? `<span><i class="bi bi-geo-alt me-1"></i>${esc(e.cidade)}</span>` : ''}
            ${e.whatsapp ? `<span><i class="bi bi-whatsapp me-1"></i>${esc(foneBonito(e.whatsapp))}</span>` : ''}
          </div>
          ${ren ? `<div class="small fw-600 px-1 pb-2" style="color:${ren.nivel === 'bad' ? 'var(--bad)' : '#B7791F'}"><i class="bi bi-alarm me-1"></i>${esc(ren.rotulo)}${e.whatsapp ? ' · toque em Renovar para mandar o aviso' : ' · cadastre o WhatsApp para avisar'}</div>` : ''}
          <div class="acoes">
            <button class="btn btn-rose" data-entrar="${e.id}"><i class="bi bi-box-arrow-in-right me-1"></i>Entrar</button>
            <button class="btn btn-soft" data-editar="${e.id}"><i class="bi bi-pencil me-1"></i>Editar</button>
            ${e.whatsapp && ren ? `<a class="btn btn-wa" href="${linkWa(e.whatsapp, ren.msg)}" target="_blank" rel="noopener" title="Mandar aviso de renovação"><i class="bi bi-whatsapp me-1"></i>Renovar</a>`
              : e.whatsapp ? `<a class="btn btn-wa btn-icon" style="flex:0 0 40px" href="${linkWa(e.whatsapp)}" target="_blank" rel="noopener" title="WhatsApp"><i class="bi bi-whatsapp"></i></a>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- ações da tela ----------
  // Um único "ouvinte" de cliques para a página toda: vê qual botão foi
  // tocado pelo atributo data-... e chama a função certa. Ex.: o botão
  // <button data-editar="ID"> abre a janela de editar daquele studio.
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-novo],[data-sair],[data-entrar],[data-editar],[data-embreve]');
    if (!t) return;
    ev.preventDefault();
    if (t.hasAttribute('data-novo')) abrirNovo();
    else if (t.hasAttribute('data-sair')) D.sair();
    else if (t.dataset.entrar) entrarNoPainel(t.dataset.entrar);
    else if (t.dataset.editar) abrirEditar(t.dataset.editar);
    else if (t.dataset.embreve) toast(t.dataset.embreve, 'info');
  });

  // Busca: redesenha a cada letra. Filtros: marca o botão escolhido e redesenha.
  $('#busca').oninput = render;
  $('#filtros').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    $$('#filtros button').forEach(x => x.classList.toggle('ativo', x === b));
    filtro = b.dataset.f; render();
  };

  // "Entrar" no painel de um studio: guarda qual studio você escolheu e abre
  // o /app/ como se fosse ele. Serve para ajudar a profissional a configurar.
  // (O banco deixa porque você é super; uma profissional comum não conseguiria.)
  function entrarNoPainel(id) {
    try { localStorage.setItem('duo_empresa', id); } catch (e) {}
    location.href = '/app/?empresa=' + id;
  }

  // ---------- área de atuação (o que aparece no sistema de cada studio) ----------
  // AREAS: as áreas de atuação possíveis (código e nome). A área muda o que
  // aparece no sistema do studio (ex.: "cabelo" libera o menu Cabelo).
  const AREAS = [['cabelo', 'Cabelo'], ['sobrancelha', 'Sobrancelhas'], ['cilios', 'Cílios'], ['unhas', 'Unhas'],
    ['estetica', 'Estética'], ['laser', 'Laser'], ['maquiagem', 'Maquiagem'], ['outros', 'Outros']];
  // caixasArea desenha as caixinhas de marcar; areasMarcadas devolve quais
  // estão marcadas. Ex.: ['cabelo', 'unhas'].
  const caixasArea = (box, nome, marcadas) => {
    $(box).innerHTML = AREAS.map(([v, t]) => `<label class="form-check"><input class="form-check-input" type="checkbox" name="${nome}" value="${v}" ${(marcadas || []).includes(v) ? 'checked' : ''}> <span class="form-check-label">${t}</span></label>`).join('');
  };
  const areasMarcadas = (nome) => $$(`input[name=${nome}]:checked`).map(i => i.value);

  // ---------- novo studio ----------
  // ---- Novo studio ----
  // slugManual: vira true quando você mexe no endereço à mão (aí o nome para
  // de mudar o endereço sozinho). leadDoNovo: se o studio está sendo criado a
  // partir de uma interessada, guarda qual, para marcá-la como "em teste".
  let slugManual = false;
  let leadDoNovo = null, paisNovo = 'BR';   // paisNovo: 'PT' quando o studio vem do CRM de Portugal (1.63)
  // abrirNovo: limpa e abre o formulário. Já gera uma senha, põe 7 dias de
  // teste e plano Pro. Se vier "pre" (uma interessada), preenche sozinho:
  // ex.: lead "Maria Souza", Instagram "maria.lash" → nome "maria lash",
  // endereço "maria-lash", profissional "Maria". O campo de indicação só
  // aparece se o "Indique e ganhe" estiver ligado.
  function abrirNovo(pre, op) {
    $('#formNovo').reset();
    paisNovo = (op && op.pais) || (pre && /^portugal/.test(pre.origem || '') ? 'PT' : 'BR');
    $('#nSenha').value = gerarSenha();
    $('#nDias').value = 7;
    slugManual = false;
    leadDoNovo = pre ? pre.id : null;
    $('#nPlano').value = 'pro';
    $('#nIndica').value = pre && /^indica:/.test(pre.origem || '') ? pre.origem.slice(7) : '';
    sb.from('plataforma_config').select('indicacao_ativa').eq('id', 1).maybeSingle()
      .then(({ data }) => { const box = $('#nIndica').closest('[class*="col"]'); if (box) box.classList.toggle('d-none', !(data && data.indicacao_ativa)); });
    caixasArea('#nAreas', 'area', pre && pre.area && AREAS.some(a => a[0] === pre.area) ? [pre.area] : []);
    if (pre) {
      $('#nNome').value = pre.instagram ? pre.instagram.replace(/[._]/g, ' ') : ('Studio ' + (pre.nome || '').split(' ')[0]);
      $('#nSlug').value = slugify($('#nNome').value);
      $('#nProf').value = (pre.nome || '').split(' ')[0];
      $('#nWhats').value = foneBonito(pre.whatsapp);
      if ($('#nCidade')) $('#nCidade').value = pre.cidade || '';
    }
    mNovo.show();
  }
  // Enquanto digita o nome, o endereço (slug) acompanha: "Studio Bella" →
  // "studio-bella". Se você editar o endereço, ele para de acompanhar.
  $('#nNome').oninput = () => { if (!slugManual) $('#nSlug').value = slugify($('#nNome').value); };
  $('#nSlug').oninput = () => { slugManual = true; $('#nSlug').value = slugify($('#nSlug').value).replace(/-$/, ''); };
  $('#nGerar').onclick = () => $('#nSenha').value = gerarSenha();

  // CRIAR STUDIO PELA FUNÇÃO "plataforma" (conceito novo): criar um studio
  // é mais do que gravar uma linha: precisa criar o LOGIN (e-mail e senha) da
  // profissional no sistema de autenticação do Supabase. Isso exige a
  // chave-mestra (service role), que NUNCA pode estar no navegador. Por isso
  // este código só junta os dados do formulário e pede à Edge Function
  // "plataforma" (acao 'criar_studio'); ela, no servidor, confere que você é
  // super, cria o login, o studio e o perfil, e devolve o studio criado.
  $('#formNovo').onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('#btnCriar'); carregando(btn, true, 'Criando...');
    const dados = {
      acao: 'criar_studio',
      nome: $('#nNome').value.trim(),
      profissional: $('#nProf').value.trim(),
      slug: $('#nSlug').value.trim(),
      whatsapp: D.soNumeros($('#nWhats').value),
      cidade: $('#nCidade').value.trim(),
      plano_id: $('#nPlano').value,
      dias_teste: Number($('#nDias').value || 7),
      areas: $$('input[name=area]:checked').map(i => i.value),
      email: $('#nEmail').value.trim().toLowerCase(),
      senha: $('#nSenha').value,
      obs_duotech: $('#nObs').value.trim(),
    };
    // Se a função der erro (ex.: e-mail já usado, endereço já existe), mostra
    // a mensagem e para aqui; nada foi criado.
    let r;
    try { r = await funcao('plataforma', dados); }
    catch (e) { toast(erroPt(e), 'erro'); carregando(btn, false); return; }
    // o studio já existe: a mensagem com login e senha aparece mesmo se algum passo abaixo falhar
    mNovo.hide();
    toast('Studio criado! 🎉', 'ok');
    // Passos extras depois de criar: salvar as áreas marcadas; registrar a
    // indicação (rpc registrar_indicacao, com o código de quem indicou); e, se
    // veio de uma interessada, marcar a lead como "teste" e ligá-la ao studio.
    try {
      if (r.empresa?.id && dados.areas.length) {
        const { error: ea } = await sb.from('empresas').update({ areas: dados.areas }).eq('id', r.empresa.id);
        if (ea) toast('Studio criado, mas a área não foi salva: ' + erroPt(ea), 'erro');
      }
      const indica = $('#nIndica').value.trim();
      if (indica && r.empresa?.id) {
        const { data: ri, error: ei } = await sb.rpc('registrar_indicacao', { p_indicada: r.empresa.id, p_codigo: indica });
        if (ei || ri?.erro) toast('Studio criado, mas a indicação não foi registrada: ' + (ri?.erro || erroPt(ei)), 'erro');
        else toast(`Indicação de ${ri.quem} registrada 💖`, 'ok');
      }
      if (paisNovo === 'PT' && r.empresa?.id) {   // Portugal: horário de Lisboa = euro, +351, MB WAY e palavras de Portugal
        const { error: ep } = await sb.from('empresas').update({ fuso: 'Europe/Lisbon' }).eq('id', r.empresa.id);
        if (ep) toast('Studio criado, mas não ficou como Portugal: ' + erroPt(ep), 'erro'); else toast('Studio de Portugal 🇵🇹', 'ok');
      }
      if (leadDoNovo) { await sb.from('leads').update({ status: 'teste', empresa_id: r.empresa?.id || null, atualizado_em: new Date().toISOString() }).eq('id', leadDoNovo); leadDoNovo = null; contarLeads(); }
    } catch (e) { toast('Studio criado, mas: ' + erroPt(e), 'erro'); }
    // Por fim, abre a janela com a mensagem de boas-vindas (login e senha)
    // e recarrega a lista.
    carregando(btn, false);
    mostrarAcessos({ ...dados, ...(r.empresa || {}) }, dados.email, dados.senha);
    carregar().catch(() => {});
  };

  // espera a janela anterior fechar antes de abrir a dos acessos (abrir duas ao mesmo tempo pode falhar)
  // (esperarFechar devolve uma "promessa" que se cumpre quando a janela
  // fecha, ou depois de 0,8 segundo, o que vier primeiro.)
  const esperarFechar = (sel) => new Promise(res => {
    const el = document.querySelector(sel);
    if (!el || !el.classList.contains('show')) return res();
    el.addEventListener('hidden.bs.modal', () => res(), { once: true });
    setTimeout(res, 800);
  });

  // mostrarAcessos: monta a mensagem de boas-vindas pronta para mandar no
  // WhatsApp da profissional, com o link de acesso, e-mail, senha, o link de
  // agendamento e (se estiver em teste) até quando vai o teste grátis. A
  // janela tem botões para copiar ou abrir direto no WhatsApp dela.
  // O texto entre crases logo abaixo é a própria mensagem.
  async function mostrarAcessos(emp, email, senha) {
    await Promise.all([esperarFechar('#mNovo'), esperarFechar('#mEditar')]);
    const nome = emp.profissional || emp.nome;
    const texto =
`Oi, ${nome}! ✨ Seu sistema *${C.APP_NOME}* está pronto.

📲 *Acesse:* ${location.origin}/entrar
📧 *E-mail:* ${email}
🔑 *Senha:* ${senha}

💅 *Seu link de agendamento* (para colocar na bio do Instagram):
${location.origin}/${emp.slug}

Dica: no celular, abra o link de acesso e toque em *"Adicionar à tela inicial"* para usar como aplicativo.
${emp.situacao === 'teste' ? `\nVocê tem teste grátis até ${dataBR(emp.teste_ate)}. Qualquer dúvida, é só me chamar! 💖` : '\nQualquer dúvida, é só me chamar! 💖'}`;
    // Coloca o texto na janela e prepara os botões WhatsApp e Copiar.
    $('#txtAcessos').textContent = texto;
    $('#btnWaAcessos').href = linkWa(emp.whatsapp || '', texto);
    $('#btnCopiarAcessos').onclick = async () => {
      try { await navigator.clipboard.writeText(texto); toast('Copiado!', 'ok'); } catch (e) { toast('Não consegui copiar.', 'erro'); }
    };
    mAcessos.show();
  }

  // ---------- editar ----------
  // ---- Editar ----
  // abrirEditar: acha o studio pelo id e preenche a janela com os dados dele.
  // As anotações da DuoTech (obs) vêm de outra tabela, empresas_notas, que
  // só a super enxerga: a profissional nunca vê o que você anotou sobre ela.
  function abrirEditar(id) {
    const e = studios.find(x => x.id === id); if (!e) return;
    editando = e;
    $('#eTitulo').textContent = e.nome;
    $('#eNome').value = e.nome || '';
    $('#eProf').value = e.profissional || '';
    $('#eSlug').value = e.slug || '';
    $('#eWhats').value = foneBonito(e.whatsapp || '');
    $('#ePlano').value = e.plano_id;
    $('#eSituacao').value = e.situacao;
    $('#eInst').value = e.instancia_whatsapp || '';
    $('#eTeste').value = e.teste_ate || '';
    $('#ePais').value = /^(Europe\/Lisbon|Atlantic\/(Madeira|Azores))$/.test(e.fuso || '') ? 'PT' : 'BR';
    $('#ePago').value = e.pago_ate || '';
    $('#eObs').value = '';
    sb.from('empresas_notas').select('obs').eq('empresa_id', e.id).maybeSingle()
      .then(({ data }) => { if (editando && editando.id === e.id) $('#eObs').value = (data && data.obs) || ''; });
    $('#eLanc').checked = !!e.lancamento;
    $('#eDesc').value = Number(e.desconto_mensal) > 0 ? Number(e.desconto_mensal).toFixed(2) : '';
    caixasArea('#eAreas', 'eArea', e.areas);
    $('#eSenha').value = '';
    mEditar.show();
  }

  // somaDias('2026-10-20', 30) → '2026-11-19'. (O "T12:00:00" usa meio-dia
  // para o fuso horário não empurrar a data para o dia anterior.)
  const somaDias = (iso, n) => {
    const d = new Date((iso || D.hojeISO()) + 'T12:00:00'); d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  // Botões "+30 dias", "+1 ano" etc. do vencimento: somam a partir do
  // vencimento atual (se ainda não passou) ou de hoje, e marcam "ativa".
  // Ex.: pago até 05/11 e hoje é 20/10 → +30 dias = 05/12.
  // Os botões do teste fazem o mesmo com a data do teste.
  $$('[data-mais]').forEach(b => b.onclick = () => {
    const base = $('#ePago').value && $('#ePago').value > D.hojeISO() ? $('#ePago').value : D.hojeISO();
    $('#ePago').value = somaDias(base, Number(b.dataset.mais));
    $('#eSituacao').value = 'ativa';
  });
  $$('[data-teste]').forEach(b => b.onclick = () => {
    const base = $('#eTeste').value && $('#eTeste').value > D.hojeISO() ? $('#eTeste').value : D.hojeISO();
    $('#eTeste').value = somaDias(base, Number(b.dataset.teste));
    $('#eSituacao').value = 'teste';
  });
  $('#eGerar').onclick = () => $('#eSenha').value = gerarSenha();

  // Salvar a edição: grava direto na tabela empresas (o banco permite porque
  // você é super). "|| null" = se o campo ficou vazio, grava "vazio" de
  // verdade. Marcar "fundadora" grava também a data em que ela entrou na oferta.
  $('#formEditar').onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('#btnSalvarEd'); carregando(btn, true, 'Salvando...');
    const { error } = await sb.from('empresas').update({
      nome: $('#eNome').value.trim(),
      profissional: $('#eProf').value.trim() || null,
      slug: slugify($('#eSlug').value),
      whatsapp: D.soNumeros($('#eWhats').value) || null,
      plano_id: $('#ePlano').value,
      situacao: $('#eSituacao').value,
      instancia_whatsapp: $('#eInst').value.trim() || null,
      teste_ate: $('#eTeste').value || editando.teste_ate,
      // País (1.63): Portugal = fuso de Lisboa (euro, +351, MB WAY e palavras de Portugal no app e no link)
      fuso: $('#ePais').value === 'PT' ? (/^(Europe\/Lisbon|Atlantic\/(Madeira|Azores))$/.test(editando.fuso || '') ? editando.fuso : 'Europe/Lisbon')
        : (/^(Europe\/Lisbon|Atlantic\/(Madeira|Azores))$/.test(editando.fuso || '') ? 'America/Sao_Paulo' : (editando.fuso || 'America/Sao_Paulo')),
      pago_ate: $('#ePago').value || null,
      areas: areasMarcadas('eArea'),
      desconto_mensal: Math.max(0, Number(String($('#eDesc').value).replace(',', '.')) || 0),
      lancamento: $('#eLanc').checked, lancamento_em: $('#eLanc').checked ? (editando.lancamento_em || new Date().toISOString()) : null,
    }).eq('id', editando.id);
    if (!error) {   // anotações da DuoTech ficam numa tabela só sua (o studio não enxerga)
      const { error: en } = await sb.from('empresas_notas').upsert({ empresa_id: editando.id, obs: $('#eObs').value.trim() || null, atualizado_em: new Date().toISOString() });
      if (en) console.error(en);
    }
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Studio atualizado!', 'ok');
    mEditar.hide();
    carregar();
  };

  // Trocar a senha da profissional: também passa pela função "plataforma"
  // (acao 'trocar_senha'), porque mexer em login exige a chave-mestra. Depois
  // mostra a mensagem de acessos com a senha nova para você mandar a ela.
  $('#btnTrocarSenha').onclick = async () => {
    const senha = $('#eSenha').value.trim();
    if (senha.length < 8) return toast('Digite ou gere uma senha com pelo menos 8 caracteres.', 'erro');
    const btn = $('#btnTrocarSenha'); carregando(btn, true, 'Trocando...');
    try {
      const r = await funcao('plataforma', { acao: 'trocar_senha', empresa_id: editando.id, senha });
      mEditar.hide();
      mostrarAcessos(editando, r.email || editando.email, senha);
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  };

  // Excluir studio: apaga TUDO dele. Para não acontecer por engano, pede
  // para digitar o endereço do studio (ex.: "studio-bella"); a função
  // "plataforma" confere esse texto antes de apagar.
  $('#btnExcluir').onclick = async () => {
    const conf = window.prompt(`Isso apaga o studio "${editando.nome}" e TODOS os dados dele (agenda, clientes, financeiro).\n\nPara confirmar, digite: ${editando.slug}`);
    if (conf === null) return;
    try {
      await funcao('plataforma', { acao: 'excluir_studio', empresa_id: editando.id, confirmar: conf });
      toast('Studio excluído.', 'ok');
      mEditar.hide();
      carregar();
    } catch (e) { toast(erroPt(e), 'erro'); }
  };

  // =================================================================
  //  NAVEGAÇÃO ENTRE TELAS
  // =================================================================
  // VIEWS: as telas do seu painel e o título de cada uma. A tela muda pelo
  // "hash" do endereço (ex.: /super/#pagamentos), como no app (veja o GUIA).
  // trocarView mostra a tela certa, esconde as outras, marca o menu e
  // carrega os dados daquela tela.
  const VIEWS = { studios: ['vStudios', 'Studios'], saude: ['vSaude', 'Saúde dos studios'], leads: ['vLeads', 'Interessadas'], pagamentos: ['vPagamentos', 'Pagamentos'], pix: ['vPix', 'Meu Pix e planos'], portugal: ['vPortugal', 'Portugal · CRM'], parcerias: ['vParcerias', 'Parcerias'] };
  function trocarView() {
    const v = VIEWS[(location.hash || '#studios').slice(1)] ? (location.hash || '#studios').slice(1) : 'studios';
    Object.entries(VIEWS).forEach(([k, [id]]) => $('#' + id).classList.toggle('d-none', k !== v));
    $('#tituloView').textContent = VIEWS[v][1];
    $$('[data-view]').forEach(a => a.classList.toggle('ativo', a.dataset.view === v));
    if (v === 'pagamentos') viewPagamentos();
    if (v === 'leads') viewLeads();
    if (v === 'saude') viewSaude();
    if (v === 'pix') viewPix();
    if (v === 'parcerias') viewParcerias();
    if (v === 'portugal') window.CrmPortugal.render($('#vPortugal'), { abrirNovo, contar: contarLeads });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', trocarView);

  // Menu lateral que recolhe: lembra a sua escolha no localStorage
  // (memória do navegador, só deste aparelho).
  // menu lateral recolhível
  $$('.menu a').forEach(a => { if (!a.title) a.title = a.textContent.trim(); });
  const recolher = (sim) => { document.body.classList.toggle('menu-recolhido', sim); try { localStorage.setItem('duo_menu', sim ? '1' : '0'); } catch (e) {} };
  try { recolher(localStorage.getItem('duo_menu') === '1'); } catch (e) {}
  $('#btnMenu').onclick = () => recolher(!document.body.classList.contains('menu-recolhido'));

  // =================================================================
  //  SAÚDE DOS STUDIOS (1.15): quem está usando, quem pode cancelar
  // =================================================================
  // SAÚDE / RISCO DE CANCELAR (conceito novo): uma profissional que não usa
  // o sistema acaba cancelando. Esta tela olha sinais de uso e dá uma "nota":
  //   risco   → grave: sem serviços, 7+ dias sem agendamento novo,
  //             mensalidade vencida ou teste acabado;
  //   atencao → teste acabando em até 5 dias, link nunca usado, sem Pix,
  //             avisos do celular desligados;
  //   ok      → saudável.
  // Para cada problema já vem uma mensagem pronta (m) para mandar no WhatsApp.
  // A ideia é você ajudar ANTES de ela desistir.
  // diasDesde('2026-10-13...') hoje 20/10 → 7.
  const diasDesde = (iso) => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : null;
  // diagnostico(s): recebe os números de um studio (vindos da rpc
  // saude_plataforma) e devolve { nivel, p }, onde p é a lista de problemas.
  // Ex.: { nivel: 'risco', p: [{ n: 'risco', t: 'Nenhum agendamento novo há
  // 9 dias', m: 'Oi, Ana! Tudo bem? ...' }] }. "pn" = primeiro nome.
  function diagnostico(s) {
    const p = [], pn = (s.profissional || s.nome || '').split(' ')[0];
    const idade = diasDesde(s.criado_em), semAg = diasDesde(s.ultimo_ag || s.criado_em);
    const link = `${location.origin}/${s.slug}`;
    if (!s.servicos) p.push({ n: 'risco', t: 'Nenhum serviço cadastrado', m: `Oi, ${pn}! 💖 Vi que os seus serviços ainda não estão no DuoTech. Quer que eu cadastre com você? Me manda a sua tabela de preços em foto.` });
    if (semAg >= 7) p.push({ n: 'risco', t: `Nenhum agendamento novo há ${semAg} dias`, m: `Oi, ${pn}! Tudo bem? 💖 Passando para saber como está sendo usar o DuoTech. Posso te ajudar em alguma coisa?` });
    const ren = renovacao({ ...(studios.find(x => x.id === s.id) || {}), ...s });
    if (s.situacao === 'ativa' && s.pago_ate && s.pago_ate < D.hojeISO()) p.push({ n: 'risco', t: `Mensalidade venceu em ${dataBR(s.pago_ate)}`, m: ren ? ren.msg : `Oi, ${pn}! 💖 Sua mensalidade do DuoTech venceu dia ${dataBR(s.pago_ate)}. Para não pausar seu acesso, é só pagar pelo Pix em Minha assinatura.` });
    else if (s.situacao === 'ativa' && ren) p.push({ n: 'atencao', t: ren.d === 0 ? 'Mensalidade vence hoje' : `Mensalidade vence em ${ren.d} dia(s)`, m: ren.msg });
    if (s.situacao === 'teste') {
      const d = diasAte(s.teste_ate);
      if (d < 0) p.push({ n: 'risco', t: `O teste acabou há ${-d} dia(s)`, m: ren ? ren.msg : `Oi, ${pn}! 💖 Seu teste grátis do DuoTech terminou. Para continuar, é só entrar em Minha assinatura e pagar pelo Pix.` });
      else if (d <= 5) p.push({ n: 'atencao', t: d === 0 ? 'O teste acaba hoje' : `O teste acaba em ${d} dia(s)`, m: ren ? ren.msg : `Oi, ${pn}! 💖 Seu teste grátis termina dia ${dataBR(s.teste_ate)}. Para continuar, é só entrar em Minha assinatura e pagar pelo Pix.` });
    }
    if (!s.link_total && idade >= 3) p.push({ n: 'atencao', t: 'Ainda não recebeu agendamento pelo link', m: `Oi, ${pn}! 💖 Já colocou o seu link na bio do Instagram? É ele que faz as clientes agendarem sozinhas: ${link} . Quer que eu te ajude? Leva 2 minutinhos.` });
    if (!s.tem_pix) p.push({ n: 'atencao', t: 'Sem chave Pix (o sinal não funciona)', m: `Oi, ${pn}! 💖 Faltou só colocar a sua chave Pix no DuoTech (Serviços → Sinal e Pix). Com ela, as clientes pagam o sinal e quase ninguém falta. Te ajudo?` });
    if (!s.avisos) p.push({ n: 'atencao', t: 'Avisos no celular desligados', m: `Oi, ${pn}! 💖 Ativa os avisos no celular (Mais → Avisos no celular)? Assim ele toca a cada agendamento novo.` });
    if (!s.tem_logo) p.push({ n: 'leve', t: 'Sem logo nem foto no link' });
    // O nível final é o PIOR problema encontrado: se tem algum "risco", é
    // risco; senão, se tem "atencao", é atenção; senão, ok.
    const nivel = p.some(x => x.n === 'risco') ? 'risco' : p.some(x => x.n === 'atencao') ? 'atencao' : 'ok';
    return { nivel, p };
  }
  // contarRisco: conta quantos studios (sem contar cancelados e bloqueados)
  // estão em risco e mostra o número na bolinha vermelha do menu "Saúde".
  let saude = [], filtroSaude = 'todos';
  async function contarRisco() {
    const { data } = await sb.rpc('saude_plataforma');
    saude = data || [];
    const n = saude.filter(s => !['cancelada', 'bloqueada'].includes(s.situacao) && diagnostico(s).nivel === 'risco').length;
    const b = $('#bRisco'); if (b) { b.textContent = n || ''; b.classList.toggle('d-none', !n); }
  }
  // viewSaude: desenha a tela Saúde: 4 números no topo, filtros, e um
  // cartão por studio com os "primeiros passos" (barra de progresso: serviços,
  // 5+ clientes, Pix, link usado, avisos, logo), números dos últimos dias,
  // a lista de problemas e o botão "Ajudar", que abre o WhatsApp com a
  // mensagem do primeiro problema. Os em risco aparecem primeiro (ordem).
  async function viewSaude() {
    const box = $('#vSaude');
    box.innerHTML = '<div class="esqueleto" style="height:240px"></div>';
    const { data, error } = await sb.rpc('saude_plataforma');
    if (error) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(error))}</div>`; return; }
    saude = (data || []).filter(s => !['cancelada'].includes(s.situacao));
    const lista = saude.map(s => ({ s, d: diagnostico(s) }));
    const cont = (n) => lista.filter(x => x.d.nivel === n).length;
    const ordem = { risco: 0, atencao: 1, ok: 2 };
    const NOME = { risco: ['Em risco', 'bad', 'bi-exclamation-octagon'], atencao: ['Atenção', 'gold', 'bi-exclamation-triangle'], ok: ['Saudável', 'ok', 'bi-heart-pulse'] };
    const desenhar = () => {
      const vis = lista.filter(x => filtroSaude === 'todos' || x.d.nivel === filtroSaude).sort((a, b) => ordem[a.d.nivel] - ordem[b.d.nivel]);
      box.innerHTML = `
        <div class="row g-3 mb-3">
          <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-exclamation-octagon"></i></div><div class="valor">${cont('risco')}</div><div class="rotulo">Em risco de cancelar</div></div></div>
          <div class="col-6 col-lg-3"><div class="kpi gold"><div class="ic"><i class="bi bi-exclamation-triangle"></i></div><div class="valor">${cont('atencao')}</div><div class="rotulo">Precisam de atenção</div></div></div>
          <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-heart-pulse"></i></div><div class="valor">${cont('ok')}</div><div class="rotulo">Saudáveis</div></div></div>
          <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-link-45deg"></i></div><div class="valor">${saude.reduce((t, s) => t + Number(s.link_30d || 0), 0)}</div><div class="rotulo">Agendamentos pelo link (30 dias)</div></div></div>
        </div>
        <div class="filtros mb-3" id="fSaude">${[['todos', 'Todos'], ['risco', 'Em risco'], ['atencao', 'Atenção'], ['ok', 'Saudáveis']].map(([k, n]) =>
          `<button data-f="${k}" class="${filtroSaude === k ? 'ativo' : ''}">${n}</button>`).join('')}</div>
        <p class="muted small">Toque no WhatsApp para mandar a mensagem certa para cada caso. A ideia é ajudar <b>antes</b> de ela desistir.</p>
        <div class="row g-3">${vis.map(({ s, d }) => {
          const [nn, cls, ic] = NOME[d.nivel];
          const msg = (d.p.find(x => x.m) || {}).m;
          return `<div class="col-md-6 col-xl-4"><div class="card-db saude-card ${d.nivel}">
            <div class="d-flex align-items-start gap-2 mb-2">
              <div class="flex-grow-1 min-w-0"><div class="fw-600" style="color:var(--plum)">${esc(s.nome)}</div>
                <div class="small muted">/${esc(s.slug)} · ${esc(planos[s.plano]?.nome || s.plano)}${s.lancamento ? ' · fundadora' : ''}</div></div>
              <span class="selo-saude ${cls}"><i class="bi ${ic} me-1"></i>${nn}</span>
            </div>
            ${(() => { const ps = [s.servicos > 0, s.clientes >= 5, s.tem_pix, s.link_total > 0, s.avisos > 0, s.tem_logo], n = ps.filter(Boolean).length;
              return `<div class="small mb-2"><i class="bi bi-list-check me-1" style="color:var(--gold)"></i>Primeiros passos: <b>${n} de ${ps.length}</b>
                <div class="passos-barra mt-1"><span style="width:${Math.round(n / ps.length * 100)}%"></span></div></div>`; })()}
            <div class="saude-num">
              <div><b>${s.ag_7d}</b><span>agend. 7 dias</span></div>
              <div><b>${s.link_30d}</b><span>pelo link 30d</span></div>
              <div><b>${s.feitos_30d}</b><span>feitos 30d</span></div>
              <div><b>${s.clientes}</b><span>clientes</span></div>
            </div>
            ${d.p.length ? `<ul class="saude-prob">${d.p.map(x => `<li class="${x.n}">${esc(x.t)}</li>`).join('')}</ul>` : '<div class="small" style="color:var(--ok)"><i class="bi bi-check2-circle me-1"></i>Tudo certo: está usando bem.</div>'}
            <div class="small muted mt-2">Último agendamento: ${s.ultimo_ag ? (diasDesde(s.ultimo_ag) === 0 ? 'hoje' : `há ${diasDesde(s.ultimo_ag)} dia(s)`) : 'nenhum'}</div>
            <div class="d-flex gap-2 mt-3">
              <button class="btn btn-soft btn-sm flex-fill" data-entrar="${s.id}"><i class="bi bi-box-arrow-in-right me-1"></i>Entrar</button>
              ${s.whatsapp ? `<a class="btn btn-wa btn-sm flex-fill" target="_blank" rel="noopener" href="${linkWa(s.whatsapp, msg || `Oi, ${(s.profissional || '').split(' ')[0]}! 💖 Tudo certo com o DuoTech? Precisando, é só me chamar.`)}"><i class="bi bi-whatsapp me-1"></i>${msg ? 'Ajudar' : 'Falar'}</a>` : ''}
            </div></div></div>`;
        }).join('') || '<div class="col-12"><div class="card-db vazio"><i class="bi bi-emoji-smile"></i>Nenhum studio neste filtro.</div></div>'}</div>`;
      // Trocar o filtro redesenha só esta tela, sem buscar de novo no banco.
      $('#fSaude').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { filtroSaude = b.dataset.f; desenhar(); } };
    };
    desenhar();
  }

  // contarLeads: conta as interessadas com status "nova" para a bolinha do
  // menu. "head: true" = só quero a contagem, não os dados (mais rápido).
  async function contarLeads() {
    const { count } = await sb.from('leads').select('id', { count: 'exact', head: true }).eq('status', 'nova');
    const b = $('#bLeads'); if (!b) return; b.textContent = count || ''; b.classList.toggle('d-none', !count);
  }

  // =================================================================
  //  INTERESSADAS (quem preencheu a página de lançamento)
  // =================================================================
  // ST_L: as etapas de cada interessada (como um funil de vendas):
  //   nova → contatada → demonstração → em teste → assinou (ou perdida).
  // Cada uma com nome, ícone e cor. AREA e COMO traduzem o que ela marcou
  // no formulário da página de vendas.
  const ST_L = { nova: ['Nova', 'bi-star-fill', '#C2475A'], contatada: ['Contatada', 'bi-chat-dots', '#D9922E'], demonstracao: ['Demonstração', 'bi-camera-video', '#8E6C8A'],
    teste: ['Em teste', 'bi-hourglass-split', '#3E6E8E'], assinou: ['Assinou', 'bi-gem', '#3E9C74'], perdida: ['Perdida', 'bi-x-circle', '#8C7A7E'] };
  const AREA = { cabelo: 'Cabelo', sobrancelha: 'Sobrancelhas', unhas: 'Unhas', cilios: 'Cílios', laser: 'Laser', estetica: 'Estética', outro: 'Outra' };
  const COMO = { whatsapp: 'agenda pelo WhatsApp', caderno: 'usa caderno', outro_app: 'usa outro app', nao_agenda: 'ainda não atende' };
  let filtroLead = 'abertas';
  // viewLeads: a tela "Interessadas". Busca as últimas 500 da tabela leads
  // (preenchida pela página de vendas) e calcula: total, novas, em teste,
  // assinaram e a CONVERSÃO (assinaram ÷ total). Ex.: 3 de 40 → 8%.
  // msg(x) = a primeira mensagem pronta para chamar a interessada.
  async function viewLeads() {
    const box = $('#vLeads');
    box.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    const { data, error } = await sb.from('leads').select('*').order('criado_em', { ascending: false }).limit(500);
    if (error) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(error))}<br><small>Rodou o atualizacao-1.8.sql?</small></div>`; return; }
    const l = data || [];
    const cont = (st) => l.filter(x => x.status === st).length;
    const abertas = l.filter(x => !['assinou', 'perdida'].includes(x.status));
    const lista = filtroLead === 'abertas' ? abertas : l.filter(x => x.status === filtroLead);
    const conv = l.length ? Math.round(cont('assinou') / l.length * 100) : 0;
    const site = location.origin + '/';
    const msg = (x) => `Oi, ${x.nome.split(' ')[0]}! Aqui é da DuoTech 💖 Vi que você se cadastrou para testar o DuoTech Beauty${x.area ? ` (${(AREA[x.area] || x.area).toLowerCase()})` : ''}. Posso te mostrar em 10 minutinhos como funciona e já deixar seu studio pronto para o teste de 7 dias grátis?`;
    // Desenha os números, o seu link da página (com a dica do ?origem=...
    // para saber de onde cada uma veio), os filtros e um cartão por lead com
    // anotações, botão Chamar (WhatsApp), Criar studio e a etapa.
    box.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-person-heart"></i></div><div class="valor">${l.length}</div><div class="rotulo">Cadastros na página</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-star"></i></div><div class="valor">${cont('nova')}</div><div class="rotulo">Novas (chamar hoje)</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div class="valor">${cont('teste')}</div><div class="rotulo">Em teste</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-gem"></i></div><div class="valor">${cont('assinou')}</div><div class="rotulo">Assinaram · ${conv}% de conversão</div></div></div>
      </div>
      <div class="card-db mb-3 d-flex flex-wrap align-items-center gap-2">
        <div class="flex-grow-1 small"><b style="color:var(--plum)">Sua página:</b> <code>${esc(site)}</code><br>
          <span class="muted">Para saber de onde veio: <code>${esc(site)}?origem=instagram</code> na bio, <code>?origem=grupo</code> em grupos...</span></div>
        <a class="btn btn-soft btn-sm" href="${site}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right me-1"></i>Abrir</a>
        <button class="btn btn-rose btn-sm" id="copiarSite"><i class="bi bi-clipboard me-1"></i>Copiar link</button>
      </div>
      <div class="filtros mb-3" id="fLeads">
        <button data-f="abertas">Em aberto (${abertas.length})</button>
        ${Object.entries(ST_L).map(([k, [n]]) => `<button data-f="${k}">${n} (${cont(k)})</button>`).join('')}
      </div>
      <div class="row g-3">${lista.map(x => { const [n, ic, cor] = ST_L[x.status];
        return `<div class="col-md-6 col-xl-4"><div class="card-db h-100 m-0 lead-card">
          <div class="d-flex align-items-start gap-2">
            <div class="flex-grow-1 min-w-0"><div class="fw-600" style="color:var(--plum)">${esc(x.nome)}</div>
              <div class="small muted">${foneBonito(x.whatsapp)}${x.cidade ? ' · ' + esc(x.cidade) : ''}</div></div>
            <span class="selo" style="background:${cor}1f;color:${cor}"><i class="bi ${ic}"></i>${n}</span>
          </div>
          <div class="small mt-2">
            ${x.instagram ? `<a href="https://instagram.com/${encodeURIComponent(x.instagram)}" target="_blank" rel="noopener"><i class="bi bi-instagram me-1"></i>@${esc(x.instagram)}</a> · ` : ''}
            ${x.area ? esc(AREA[x.area] || x.area) : ''}${x.como_agenda ? ' · ' + esc(COMO[x.como_agenda] || x.como_agenda) : ''}
          </div>
          ${x.mensagem ? `<div class="small fst-italic mt-1">“${esc(x.mensagem)}”</div>` : ''}
          <div class="small muted mt-1">${dataBR(x.criado_em)} ${D.horaBR(x.criado_em)}${x.origem ? (/^indica:/.test(x.origem) ? ` · <b style="color:var(--gold)">indicada por ${esc(x.origem.slice(7))}</b>` : ' · veio de ' + esc(x.origem)) : ''}</div>
          <textarea class="form-control form-control-sm mt-2" rows="1" placeholder="Anotações (ex.: demo quinta 14h)" data-obs="${x.id}">${esc(x.obs || '')}</textarea>
          <div class="d-flex flex-wrap gap-1 mt-2">
            <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(x.whatsapp, msg(x))}" data-chamar="${x.id}"><i class="bi bi-whatsapp me-1"></i>Chamar</a>
            ${x.empresa_id ? '' : `<button class="btn btn-rose btn-sm" data-criar="${x.id}"><i class="bi bi-shop me-1"></i>Criar studio</button>`}
            <select class="form-select form-select-sm w-auto ms-auto" data-st="${x.id}">${Object.entries(ST_L).map(([k, [n]]) => `<option value="${k}" ${k === x.status ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </div>
        </div></div>`; }).join('') || `<div class="col-12"><div class="card-db vazio"><i class="bi bi-person-heart"></i>${l.length ? 'Nada neste filtro.' : 'Ninguém se cadastrou ainda. Divulgue sua página na bio do Instagram!'}</div></div>`}</div>`;
    // Liga os botões depois de desenhar: filtro, copiar link e o "salvar",
    // que grava mudanças na lead (etapa ou anotação) com a data de agora.
    $$('#fLeads button').forEach(b => b.classList.toggle('ativo', b.dataset.f === filtroLead));
    $('#fLeads').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { filtroLead = b.dataset.f; viewLeads(); } };
    $('#copiarSite').onclick = async () => { try { await navigator.clipboard.writeText(site); toast('Link copiado!', 'ok'); } catch (e) { toast(site, 'info'); } };
    const salvar = async (id, campos) => {
      const { error: er } = await sb.from('leads').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', id);
      if (er) toast(erroPt(er), 'erro'); else contarLeads();
    };
    // Mudou a etapa → salva. Escreveu anotação → salva ao sair do campo.
    // Tocou em "Chamar" numa lead "nova" → vira "contatada" sozinha.
    // "Criar studio" → abre o formulário de novo studio já preenchido.
    $$('[data-st]', box).forEach(s => s.onchange = async () => { await salvar(s.dataset.st, { status: s.value }); toast('Atualizado!', 'ok'); viewLeads(); });
    $$('[data-obs]', box).forEach(t => t.onchange = () => salvar(t.dataset.obs, { obs: t.value.trim() || null }));
    $$('[data-chamar]', box).forEach(a => a.addEventListener('click', () => { const x = l.find(y => y.id === a.dataset.chamar); if (x.status === 'nova') salvar(x.id, { status: 'contatada' }).then(viewLeads); }));
    $$('[data-criar]', box).forEach(b => b.onclick = () => abrirNovo(l.find(y => y.id === b.dataset.criar)));
  }

  // PARCERIAS: o kit para as instrutoras de cursos indicarem o sistema
  // (super/kit-parceira.js). Passa as interessadas, os studios e os planos
  // para o kit contar os resultados de cada parceira.
  async function viewParcerias() {
    const box = $('#vParcerias');
    box.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    const { data, error } = await sb.from('leads').select('id, origem, status, empresa_id').like('origem', 'parceira-%').limit(2000);
    if (error) { box.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(error))}</div>`; return; }
    window.KitParceira.render(box, { leads: data || [], studios, planos, sit });
  }

  // contarPendentes: quantas faturas estão "em_analise" (a profissional
  // disse "Já paguei" e você ainda não conferiu). Vai na bolinha do menu.
  async function contarPendentes() {
    const { count } = await sb.from('faturas').select('id', { count: 'exact', head: true }).eq('status', 'em_analise');
    const b = $('#bPend'); b.textContent = count || ''; b.classList.toggle('d-none', !count);
  }

  // Ajudantes: o nome de um studio pelo id, e o preço do plano dele.
  const nomeStudio = (id) => (studios.find(x => x.id === id) || {}).nome || 'Studio';
  const valorPlano = (e) => Number((planos[e.plano_id] || {}).preco || 0);

  // =================================================================
  //  PAGAMENTOS
  // =================================================================
  // viewPagamentos: a tela Pagamentos. Busca as últimas 80 faturas e o
  // resumo (recebido no mês, MRR) e separa: para confirmar (em_analise),
  // pagas, e os studios vencendo (mensalidade em até 7 dias ou já vencida;
  // teste acabando em até 3 dias), do mais urgente para o menos.
  async function viewPagamentos() {
    const box = $('#vPagamentos');
    box.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    const [rf, rr] = await Promise.all([
      sb.from('faturas').select('*').order('criado_em', { ascending: false }).limit(80),
      sb.rpc('resumo_plataforma'),
    ]);
    const faturas = rf.data || [], k = rr.data || {};
    const pend = faturas.filter(f => f.status === 'em_analise');
    const pagas = faturas.filter(f => f.status === 'paga');
    const hoje = D.hojeISO();
    const vencendo = studios.filter(e => ['ativa', 'atrasada'].includes(sit(e)) && e.pago_ate && diasAte(e.pago_ate) <= 7)
      .concat(studios.filter(e => e.situacao === 'teste' && diasAte(e.teste_ate) <= 3))
      .sort((a, b) => (a.pago_ate || a.teste_ate).localeCompare(b.pago_ate || b.teste_ate));

    // Desenha os 4 números, a lista "Pagamentos para confirmar" (botões
    // Recebi / Não caiu), os "Vencimentos próximos" (botão Cobrar com a
    // mensagem pronta no WhatsApp) e a lista dos já recebidos.
    box.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-6 col-lg-3"><div class="kpi ok"><div class="ic"><i class="bi bi-cash-stack"></i></div><div class="valor">${moeda(k.recebido_mes)}</div><div class="rotulo">Recebido este mês</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi gold"><div class="ic"><i class="bi bi-graph-up-arrow"></i></div><div class="valor">${moeda(k.mrr)}</div><div class="rotulo">Receita mensal (pagando)</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi"><div class="ic"><i class="bi bi-hourglass-split"></i></div><div class="valor">${pend.length}</div><div class="rotulo">Para confirmar</div></div></div>
        <div class="col-6 col-lg-3"><div class="kpi bad"><div class="ic"><i class="bi bi-calendar-x"></i></div><div class="valor">${vencendo.length}</div><div class="rotulo">Vencendo / vencidos</div></div></div>
      </div>
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-hourglass-split me-1" style="color:var(--gold)"></i> Pagamentos para confirmar</h3></div>
          <p class="muted small">Confira no app do seu banco se o Pix caiu.</p>
          <div class="lista">${pend.map(f => `<div class="item">
            <div class="corpo"><div class="t">${esc(nomeStudio(f.empresa_id))}</div><div class="s">${moeda(f.valor)} · ${f.ciclo} · plano ${esc((planos[f.plano_id] || {}).nome || '')} · informado ${dataBR(f.criado_em)}</div></div>
            <button class="btn btn-rose btn-sm" data-ok="${f.id}">Recebi</button><button class="btn btn-ghost btn-sm" data-nao="${f.id}">Não caiu</button></div>`).join('')
            || '<div class="vazio py-3"><i class="bi bi-check2-all"></i>Nada para confirmar.</div>'}</div>
        </div></div>
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi bi-calendar-event me-1" style="color:var(--rose)"></i> Vencimentos próximos</h3></div>
          <div class="lista">${vencendo.map(e => {
            const data = e.situacao === 'teste' ? e.teste_ate : e.pago_ate, d = diasAte(data);
            const msg = (renovacao(e) || {}).msg || `Oi, ${(e.profissional || e.nome).split(' ')[0]}! 💖 Passando para lembrar da renovação do DuoTech Beauty: é em Minha assinatura, no sistema.`;
            return `<div class="item"><div class="corpo"><div class="t">${esc(e.nome)}</div>
              <div class="s">${e.situacao === 'teste' ? 'teste' : 'mensalidade'} · ${d < 0 ? `<b class="text-danger">venceu há ${-d} dia(s)</b>` : d === 0 ? '<b>hoje</b>' : `em ${d} dia(s)`}</div></div>
              ${e.whatsapp ? `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${linkWa(e.whatsapp, msg)}"><i class="bi bi-whatsapp me-1"></i>Cobrar</a>` : ''}</div>`;
          }).join('') || '<div class="vazio py-3"><i class="bi bi-emoji-smile"></i>Ninguém vencendo nos próximos dias.</div>'}</div>
        </div></div>
        <div class="col-12"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-receipt me-1" style="color:var(--ok)"></i> Recebidos</h3></div>
          <div class="lista">${pagas.map(f => `<div class="item"><div class="corpo"><div class="t">${esc(nomeStudio(f.empresa_id))}</div>
            <div class="s">${f.ciclo} · plano ${esc((planos[f.plano_id] || {}).nome || '')} · confirmado ${dataBR(f.pago_em)}</div></div><b style="color:var(--ok)">${moeda(f.valor)}</b></div>`).join('')
            || '<div class="vazio py-3">Nenhum pagamento confirmado ainda.</div>'}</div>
        </div></div>
      </div>`;

    // CONFIRMAR PAGAMENTO (conceito novo): quando a profissional paga o Pix
    // "manual" e toca em "Já paguei", a fatura fica "em_analise" e o studio
    // ganha uns dias de liberação provisória (analise_ate). Você confere no
    // app do banco se o dinheiro caiu e toca:
    //   "Recebi"   → rpc confirmar_pagamento(fatura, true): a fatura vira
    //                paga e o vencimento (pago_ate) avança 1 mês ou 1 ano.
    //                Se ela foi indicada por alguém, quem indicou ganha 1
    //                mês grátis (aparece o aviso 🎁);
    //   "Não caiu" → rpc confirmar_pagamento(fatura, false): a fatura é
    //                recusada e a liberação provisória é cortada.
    // A função do banco começa com "if not sou_super()": só você pode fazer isso.
    // (Quem paga pelo Asaas não precisa disso: confirma sozinho, veja
    // cobranca/index.ts.)
    const confirmar = async (id, ok) => {
      const { data: rc, error } = await sb.rpc('confirmar_pagamento', { p_fatura: id, p_recebido: ok });
      if (error) return toast(erroPt(error), 'erro');
      toast(ok ? 'Confirmado! Vencimento avançou. ✅' : 'Marcado como não recebido.', ok ? 'ok' : 'info');
      if (ok && rc && rc.premio_para) setTimeout(() => toast(`🎁 ${rc.premio_para} ganhou 1 mês grátis pela indicação!`, 'ok'), 1500);
      await carregar(); viewPagamentos();
    };
    $$('[data-ok]', box).forEach(b => b.onclick = () => confirmar(b.dataset.ok, true));
    $$('[data-nao]', box).forEach(b => b.onclick = () => { if (confirm('O Pix não caiu? O studio perde a liberação provisória.')) confirmar(b.dataset.nao, false); });
  }

  // =================================================================
  //  MEU PIX E PLANOS
  // =================================================================
  // viewPix: a tela "Meu Pix e planos". Lê a configuração geral da
  // plataforma (tabela plataforma_config, sempre a linha id = 1) e os planos
  // em ordem, e desenha o formulário.
  async function viewPix() {
    const box = $('#vPix');
    const { data: cfg } = await sb.from('plataforma_config').select('*').eq('id', 1).maybeSingle();
    const c = cfg || {};
    const lp = Object.values(planos).sort((a, b) => a.ordem - b.ordem);
    // O formulário tem: sua chave Pix (onde caem as mensalidades), studio de
    // exemplo, seu WhatsApp, dias de tolerância após o vencimento, os
    // interruptores "Indique e ganhe" e "Cobrança automática (Asaas)", dias de
    // liberação após "Já paguei"; ao lado, o QR de teste de R$ 1,00, os
    // preços dos planos, a Oferta Fundadora e o "Diamante liberado".
    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7"><form class="card-db" id="fPix">
          <div class="card-titulo"><h3><i class="bi bi-qr-code me-1" style="color:var(--rose)"></i> Seu Pix (onde as mensalidades caem)</h3></div>
          <div class="row g-3">
            <div class="col-5"><label class="form-label">Tipo de chave</label><select class="form-select" id="pxTipo">
              ${[['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['email', 'E-mail'], ['telefone', 'Celular'], ['aleatoria', 'Aleatória']].map(([k, n]) => `<option value="${k}" ${c.pix_tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="col-7"><label class="form-label">Chave Pix</label><input class="form-control" id="pxChave" value="${esc(c.pix_chave || '')}" required></div>
            <div class="col-7"><label class="form-label">Nome (igual ao do banco)</label><input class="form-control" id="pxNome" maxlength="25" value="${esc(c.pix_nome || '')}" required></div>
            <div class="col-5"><label class="form-label">Cidade</label><input class="form-control" id="pxCidade" maxlength="15" value="${esc(c.pix_cidade || '')}" required></div>
            <div class="col-12"><label class="form-label">Studio de exemplo na página de lançamento (endereço do link)</label>
              <div class="input-group"><span class="input-group-text">${esc(location.host)}/</span><input class="form-control" id="pxDemo" value="${esc(c.demo_slug || '')}" placeholder="studio-demo"></div>
              <div class="muted small mt-1">Aparece o botão "Ver um studio de exemplo". Crie um studio só para demonstração.</div></div>
            <div class="col-12"><label class="form-label">Studio de exemplo de Portugal (página /pt)</label>
              <div class="input-group"><span class="input-group-text">${esc(location.host)}/</span><input class="form-control" id="pxDemoPt" value="${esc(c.pt_demo_slug || '')}" placeholder="exemplo-portugal"></div>
              <div class="muted small mt-1">Aparece o botão "Ver um exemplo" na página de Portugal. Use um studio com País: Portugal.</div></div>
            <div class="col-12"><label class="form-label">Seu WhatsApp (recebe comprovantes e as interessadas da página)</label><input class="form-control" id="pxWa" inputmode="tel" value="${esc(foneBonito(c.whatsapp || ''))}"></div>
            <div class="col-6"><label class="form-label">Tolerância depois do vencimento</label><div class="input-group"><input class="form-control" id="pxTol" type="number" min="0" max="30" value="${c.tolerancia_dias ?? 5}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">dias</span></div></div>
            <div class="col-12"><div class="ret-quimica"><div class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" id="pxIndica" ${c.indicacao_ativa ? 'checked' : ''}>
              <label class="form-check-label" for="pxIndica"><b>Indique e ganhe</b> (1 mês grátis para quem indicar)</label></div>
              <div class="muted small">Desligado: some do painel das profissionais e ninguém ganha mês grátis por indicação. A página de vendas não fala mais disso.</div></div></div>
            <div class="col-12"><div class="ret-quimica"><div class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" id="pxAsaas" ${c.asaas_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="pxAsaas"><b>Cobrança automática (Asaas)</b></label></div>
              <div class="muted small">Os studios pagam um Pix (ou cartão/boleto) gerado pelo Asaas e o acesso é liberado sozinho. Ligue só depois de cadastrar as chaves do Asaas nos Secrets do Supabase (passo a passo no arquivo ASAAS.md). O "Já paguei" continua como opção.</div></div></div>
            <div class="col-6"><label class="form-label">Liberação após "Já paguei"</label><div class="input-group"><input class="form-control" id="pxAn" type="number" min="1" max="10" value="${c.analise_dias ?? 3}" style="border-radius:14px 0 0 14px"><span class="input-group-text" style="border-radius:0 14px 14px 0">dias</span></div></div>
          </div>
          <button class="btn btn-rose w-100 mt-3" id="pxSalvar"><i class="bi bi-check2 me-1"></i>Salvar</button>
        </form></div>
        <div class="col-lg-5">
          <div class="card-db pix-box">
            <div class="card-titulo justify-content-center"><h3>Teste: Pix de R$ 1,00</h3></div>
            <div class="pix-qr" id="pxQr"></div>
            <div class="muted small">Pague este QR com seu banco para conferir se cai na sua conta.</div>
          </div>
          <div class="card-db mt-3">
            <div class="card-titulo"><h3><i class="bi bi-gem me-1" style="color:var(--gold)"></i> Preços dos planos</h3></div>
            ${lp.map(p => `<div class="row g-2 align-items-end mb-2">
              <div class="col-4 fw-600" style="color:var(--plum)">${esc(p.nome)}</div>
              <div class="col-4"><label class="form-label">Mensal</label><input class="form-control" type="number" step="0.01" data-pm="${p.id}" value="${p.preco}"></div>
              <div class="col-4"><label class="form-label">Anual</label><input class="form-control" type="number" step="0.01" data-pa="${p.id}" value="${p.preco_anual ?? ''}"></div></div>`).join('')}
            <hr>
            <div class="d-flex align-items-center mb-2"><b class="flex-grow-1" style="color:var(--plum)"><i class="bi bi-rocket-takeoff me-1" style="color:var(--gold)"></i>Oferta Fundadora</b>
              <span class="muted small">${studios.filter(x => x.lancamento).length} de ${c.lanc_vagas ?? 10} vagas usadas</span></div>
            <div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" id="lcAtivo" ${c.lanc_ativo !== false ? 'checked' : ''}>
              <label class="form-check-label" for="lcAtivo">Oferta aberta (aparece no site e em Minha assinatura)</label></div>
            <div class="row g-2">
              <div class="col-4"><label class="form-label">Preço</label><input class="form-control" type="number" step="0.01" id="lcPreco" value="${c.lanc_preco ?? 49.9}"></div>
              <div class="col-4"><label class="form-label">Meses (0 = sempre)</label><input class="form-control" type="number" min="0" max="24" id="lcMeses" value="${c.lanc_meses ?? 0}"></div>
              <div class="col-4"><label class="form-label">Vagas</label><input class="form-control" type="number" min="0" id="lcVagas" value="${c.lanc_vagas ?? 10}"></div>
              <div class="col-6"><label class="form-label">Preço Fundadora no Diamante</label><input class="form-control" type="number" step="0.01" id="lcPrecoD" value="${c.lanc_preco_diamante ?? 49.9}"></div>
              <div class="col-6"><label class="form-label">Meses no Diamante (0 = sempre)</label><input class="form-control" type="number" min="0" max="24" id="lcMesesD" value="${c.lanc_meses_diamante ?? c.lanc_meses ?? 0}"></div>
            </div>
            <button type="button" class="btn btn-soft w-100 mt-2" id="lcSalvar">Salvar oferta</button>
            <p class="muted small mt-2 mb-0">Preço de Fundadora do Pro e do Diamante (contado a partir do lançamento) no mensal. Com meses = 0, vale para sempre; senão, depois dos meses a mensalidade volta sozinha para o preço normal do plano (acima). Ex.: Diamante R$ 49,90 por 1 mês e depois o preço normal.</p>
            <hr>
            <div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="pxProLib" ${c.pro_liberado ? 'checked' : ''}>
              <label class="form-check-label" for="pxProLib"><b>Diamante liberado</b> (WhatsApp automático e IA no ar)</label></div>
            <p class="muted small mb-2">Deixe desligado até a Evolution (WhatsApp automático) estar funcionando. Desligado, o Diamante aparece como "Em breve" e quem já está nele paga o preço do Pro.</p>
            <button class="btn btn-soft w-100 mt-2" id="pxPlanos">Salvar preços</button>
            <p class="muted small mt-2 mb-0">Vale para as próximas cobranças de todos os studios.</p>
          </div>
        </div>
      </div>`;
    // previa: a cada letra digitada, refaz o QR Code de teste de R$ 1,00 com
    // a sua chave (usando js/pix.js). Pague esse QR para conferir que cai na
    // sua conta antes de as profissionais usarem.
    const previa = () => {
      if (!$('#pxChave').value) { $('#pxQr').innerHTML = '<div class="muted small pt-5">Preencha a chave</div>'; return; }
      $('#pxQr').innerHTML = window.PIX.qrSvg(window.PIX.payload({ tipo: $('#pxTipo').value, chave: $('#pxChave').value, nome: $('#pxNome').value, cidade: $('#pxCidade').value, valor: 1, txid: 'TESTE' }));
    };
    $('#fPix').oninput = previa; previa();
    // Salvar o Pix e as configurações. Também grava o site_url (o endereço
    // atual), que as Edge Functions usam para montar links dos studios.
    // asaas_ativo: ligar só depois de pôr as chaves do Asaas nos Secrets.
    $('#fPix').onsubmit = async (ev) => {
      ev.preventDefault();
      const b = $('#pxSalvar'); carregando(b, true, 'Salvando...');
      const { error } = await sb.from('plataforma_config').update({ pix_tipo: $('#pxTipo').value, pix_chave: $('#pxChave').value.trim(),
        pix_nome: $('#pxNome').value.trim(), pix_cidade: $('#pxCidade').value.trim(), whatsapp: D.soNumeros($('#pxWa').value) || null,
        tolerancia_dias: Number($('#pxTol').value || 5), analise_dias: Number($('#pxAn').value || 3), site_url: location.origin,
        demo_slug: slugify($('#pxDemo').value) || null, pt_demo_slug: slugify($('#pxDemoPt').value) || null, asaas_ativo: $('#pxAsaas').checked, indicacao_ativa: $('#pxIndica').checked,
        atualizado_em: new Date().toISOString() }).eq('id', 1);
      carregando(b, false);
      if (error) return toast(erroPt(error), 'erro');
      toast('Pix salvo! Os studios já veem o QR com o valor. ✅', 'ok');
    };
    // Salvar a Oferta Fundadora: preço, por quantos meses vale (0 = sempre),
    // quantas vagas e o preço Fundadora do Diamante. Ex.: R$ 49,90, 0 meses,
    // 10 vagas.
    $('#lcSalvar').onclick = async () => {
      const dados = { lanc_ativo: $('#lcAtivo').checked, lanc_preco: Number($('#lcPreco').value || 0), lanc_meses: Number($('#lcMeses').value || 0),
        lanc_vagas: Number($('#lcVagas').value || 0), lanc_preco_diamante: Number($('#lcPrecoD').value || 0) || null, lanc_meses_diamante: Number($('#lcMesesD').value || 0), atualizado_em: new Date().toISOString() };
      if (!(dados.lanc_preco > 0)) return toast('Informe o preço da oferta.', 'erro');
      const { error } = await sb.from('plataforma_config').update(dados).eq('id', 1);
      if (error) return toast(erroPt(error), 'erro');
      toast('Oferta de lançamento salva! 🚀', 'ok');
    };
    // Interruptor "Diamante liberado": vale na hora. Se der erro ao salvar,
    // volta o interruptor para como estava, para a tela não mentir.
    $('#pxProLib').onchange = async (ev) => {
      const { error } = await sb.from('plataforma_config').update({ pro_liberado: ev.target.checked, atualizado_em: new Date().toISOString() }).eq('id', 1);
      if (error) { ev.target.checked = !ev.target.checked; return toast(erroPt(error), 'erro'); }
      toast(ev.target.checked ? 'Diamante liberado para os studios 💎' : 'Diamante voltou para "Em breve".', 'ok');
    };
    // Salvar preços: atualiza cada plano (mensal e anual). Vale para as
    // próximas cobranças; quem já pagou não muda.
    $('#pxPlanos').onclick = async () => {
      for (const p of lp) {
        const { error } = await sb.from('planos').update({ preco: Number($(`[data-pm="${p.id}"]`).value), preco_anual: Number($(`[data-pa="${p.id}"]`).value) || null }).eq('id', p.id);
        if (error) return toast(erroPt(error), 'erro');
      }
      toast('Preços salvos!', 'ok'); carregar();
    };
  }

  // Começo de tudo: carrega os dados e mostra a tela do endereço atual.
  await carregar();
  trocarView();
})();
