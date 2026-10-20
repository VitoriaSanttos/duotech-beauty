/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Desenha a aba "Cupons", que fica dentro da tela Serviços (menu Serviços ->
 * aba Cupons). Aqui a profissional CRIA códigos de desconto (ex.: PRIMEIRAVEZ),
 * PAUSA/ATIVA um cupom e COPIA um texto pronto para divulgar no Instagram ou
 * no WhatsApp. Quem USA o cupom é a cliente, lá no link público de
 * agendamento (pasta /studio), na hora de confirmar o horário.
 *
 * Este é o SEGUNDO arquivo de estudo indicado no GUIA-DO-CODIGO.md, porque
 * mostra o caminho completo de quase toda tela do sistema:
 *
 *     1. LER do banco  ->  2. DESENHAR na tela  ->  3. a pessoa preenche
 *     um FORMULÁRIO  ->  4. VALIDAR (conferir se está certo)  ->
 *     5. GRAVAR no banco  ->  6. REDESENHAR a tela com a novidade.
 *
 * O que ele usa do banco (Supabase):
 * - tabela "cupons": um cupom por linha. Colunas principais: empresa_id (de
 *   qual studio é), codigo, tipo ('pct' = porcentagem ou 'valor' = reais),
 *   valor, servico_id (vazio = vale para todos), validade (data limite),
 *   limite_usos, usos (quantas vezes já foi usado), so_primeira e ativo.
 * - tabela "servicos": só para listar os serviços no campo "Vale para".
 * - No servidor, as funções SQL _cupom_calcular, link_cupom_ver e
 *   link_cupom_aplicar (arquivo sql/atualizacao-1.13.sql) é que conferem o
 *   cupom de verdade quando a cliente digita o código. ESTE arquivo não
 *   confere nada disso: ele só cadastra. A conferência fica no banco porque
 *   o navegador da cliente pode ser "enganado"; o banco não.
 *
 * Como se registra e quem chama:
 * - No final ele publica window.CUPONS = { aba }.
 * - O arquivo app/servicos.js, quando a pessoa abre a aba Cupons, chama
 *   CUPONS.aba(caixa, APP) (só se o plano tiver o recurso 'cupons').
 *
 * Mapa das seções:
 * - textoDesc ........ escreve "10% off" ou "R$ 20,00 off"
 * - aba() ............ busca os cupons, desenha os cartões e liga os botões
 * - novo() ........... abre a janela "Novo cupom", valida e grava
 * - window.CUPONS .... deixa a função aba visível para servicos.js
 *
 * Ferramentas de js/base.js usadas aqui (veja js/base.js para detalhes):
 * sb (banco), $ e $$ (achar elementos na tela), esc (proteger texto), moeda,
 * toast (aviso), erroPt (erro em português), carregando (botão girando),
 * dataBR (data no formato 31/12/2026) e hojeISO (data de hoje 2026-12-31).
 */
// =====================================================================
//  Cupons de desconto no link de agendamento — Serviços → Cupons  (1.13)
//  A cliente digita o código ao confirmar o horário; o banco confere
//  validade, limite de usos, serviço e "só no primeiro atendimento".
// =====================================================================
// IIFE: a função que roda sozinha na hora. Tudo que for criado aqui dentro
// fica "no cômodo fechado" e não se mistura com os outros arquivos.
// (Explicado com calma em js/base.js.)
(function () {
  // D = a caixa de ferramentas comum (window.DB, criada em js/base.js).
  // Na linha de baixo tiramos dela só as ferramentas que esta tela usa
  // ("desestruturação"), para escrever "toast(...)" em vez de "D.toast(...)".
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR } = D;

  // textoDesc: recebe um cupom (k) e devolve o texto do desconto.
  // Se o tipo é 'pct' (porcentagem) escreve o número com "%";
  // senão é um valor em reais e usa moeda() para formatar.
  // Exemplos: { tipo:'pct', valor:10 }   -> "10% off"
  //           { tipo:'valor', valor:20 } -> "R$ 20,00 off"
  // O "? :" é um "se/senão" curtinho: condição ? se_sim : se_não.
  const textoDesc = (k) => k.tipo === 'pct' ? `${Number(k.valor)}% off` : `${moeda(k.valor)} off`;

  // =================================================================
  // aba(c, app): DESENHA a aba Cupons inteira.
  // Recebe: c   = a caixa (elemento da tela) onde vamos desenhar;
  //         app = o objeto APP de app/app.js (tem app.empresa, que é o studio
  //               logado, com app.empresa.id e app.empresa.slug).
  // Devolve: nada (só desenha). É "async" porque espera o banco responder.
  // Ela é chamada de novo sempre que algo muda (cupom criado, pausado...),
  // e assim a tela é redesenhada com os dados novos: é o passo 6 do mapa.
  // =================================================================
  async function aba(c, app) {
    // PASSO 1 - LER do banco. Promise.all faz as DUAS buscas ao mesmo tempo
    // (mais rápido do que uma depois da outra) e espera as duas terminarem.
    // - 1ª busca: todos os cupons deste studio. Ordena primeiro os ativos e,
    //   dentro deles, os mais novos primeiro (ascending:false = do maior ao menor).
    // - 2ª busca: só id e nome dos serviços ativos, para o campo "Vale para".
    // O resultado vem como lista de { data, error }; renomeamos data para
    // "lista" (cupons) e "servs" (serviços).
    const [{ data: lista, error }, { data: servs }] = await Promise.all([
      sb.from('cupons').select('*').eq('empresa_id', app.empresa.id).order('ativo', { ascending: false }).order('criado_em', { ascending: false }),
      sb.from('servicos').select('id, nome').eq('empresa_id', app.empresa.id).eq('ativo', true).order('ordem').order('nome'),
    ]);
    // Se a busca dos cupons deu erro, "throw" joga o erro para cima: quem chamou
    // (servicos.js) mostra a mensagem de problema no lugar da aba.
    if (error) throw error;
    // nomeServ: recebe o id de um serviço e devolve o nome dele.
    // O "?." (encadeamento opcional) evita erro se o serviço não for achado
    // (por exemplo, se foi apagado): nesse caso devolve undefined.
    const nomeServ = (id) => (servs || []).find(s => s.id === id)?.nome;
    // Data de hoje no formato '2026-10-20'. Nesse formato dá para comparar
    // datas como texto: '2026-09-30' < '2026-10-20' é verdade.
    const hoje = D.hojeISO();
    // PASSO 2 - DESENHAR. Monta o HTML da aba num template literal (entre crases).
    // - Se a lista está vazia (!lista.length), mostra "Nenhum cupom ainda." com
    //   ideias de códigos.
    // - Senão, para cada cupom (lista.map) monta um cartão. No cartão:
    //   * vencido  = tem validade E a validade é antes de hoje;
    //   * esgotado = tem limite de usos E já foi usado esse número de vezes;
    //   * sit (situação) = Pausado, Vencido, Esgotado ou Ativo, nessa ordem de
    //     prioridade. Cartão que não está Ativo ganha a classe 'off' (fica apagado).
    //   * mostra o código, o desconto, para qual serviço vale, se é só no
    //     1º atendimento, quantas vezes foi usado e até quando vale.
    //   * dois botões: megafone (data-div = copiar divulgação) e
    //     pausar/ativar (data-tog). O "data-..." guarda o id do cupom no botão
    //     para sabermos depois em qual cupom a pessoa tocou.
    // - esc() protege o código digitado para não virar HTML na tela.
    // POR QUE as regras do cupom existem:
    // - validade: promoção com prazo (ex.: só até o fim do mês) cria urgência
    //   e evita desconto esquecido valendo para sempre;
    // - limite de usos: "só 10 vagas" controla quanto desconto você dá no total;
    // - só primeira vez: atrai cliente nova sem dar desconto para quem já vem;
    // - % ou R$: porcentagem acompanha o preço do serviço; valor fixo é mais
    //   fácil de entender ("R$ 20 off") e nunca passa do preço (o banco garante).
    c.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <p class="muted small mb-0 flex-grow-1">Crie um código, divulgue no Instagram ou no WhatsApp e a cliente usa ao agendar pelo seu link.</p>
        <button class="btn btn-rose" id="btnNovoCupom"><i class="bi bi-plus-lg me-1"></i>Novo cupom</button>
      </div>
      ${!lista.length ? `<div class="card-db vazio"><i class="bi bi-ticket-perforated"></i>Nenhum cupom ainda.
        <div class="small mt-2">Ideias: <b>PRIMEIRAVEZ</b> (10% para clientes novas), <b>NIVER</b> no mês do aniversário, <b>BLACKFRIDAY</b>.</div></div>`
      : `<div class="row g-2">${lista.map(k => {
        const vencido = k.validade && k.validade < hoje, esgotado = k.limite_usos && k.usos >= k.limite_usos;
        const sit = !k.ativo ? 'Pausado' : vencido ? 'Vencido' : esgotado ? 'Esgotado' : 'Ativo';
        return `<div class="col-md-6 col-xxl-4"><div class="cupom-card ${sit === 'Ativo' ? '' : 'off'}">
          <div class="cupom-cod">${esc(k.codigo)}</div>
          <div class="flex-grow-1 small">
            <b style="color:var(--plum)">${textoDesc(k)}</b> · <span class="${sit === 'Ativo' ? '' : 'text-danger'}">${sit}</span>
            <div class="muted">${k.servico_id ? esc(nomeServ(k.servico_id) || 'serviço removido') : 'todos os serviços'}${k.so_primeira ? ' · 1º atendimento' : ''}</div>
            <div class="muted">Usado ${k.usos}${k.limite_usos ? ` de ${k.limite_usos}` : ''} vez(es)${k.validade ? ` · até ${dataBR(k.validade)}` : ''}</div>
          </div>
          <div class="d-flex flex-column gap-1">
            <button class="btn btn-soft btn-icon" title="Copiar divulgação" data-div="${k.id}"><i class="bi bi-megaphone"></i></button>
            <button class="btn btn-ghost btn-icon" title="${k.ativo ? 'Pausar' : 'Ativar'}" data-tog="${k.id}"><i class="bi ${k.ativo ? 'bi-pause-fill' : 'bi-play-fill'}"></i></button>
          </div>
        </div></div>`; }).join('')}</div>`}`;

    // PASSO 3 começa aqui: botão "Novo cupom" abre o formulário (função novo).
    // O terceiro item, () => aba(c, app), é "o que fazer depois de salvar":
    // redesenhar esta aba. Assim novo() não precisa saber desenhar a lista.
    $('#btnNovoCupom').onclick = () => novo(app, servs || [], () => aba(c, app));
    // Botão pausar/ativar de cada cartão. $$ acha TODOS os botões com data-tog
    // e forEach liga um clique em cada um.
    // Ao tocar: acha o cupom pelo id guardado no botão, grava no banco o
    // contrário do "ativo" atual (!k.ativo: se era true vira false) e,
    // se não deu erro, redesenha a aba. Pausar é melhor que apagar: o
    // histórico de usos continua guardado e dá para reativar depois.
    $$('[data-tog]', c).forEach(b => b.onclick = async () => {
      const k = lista.find(x => x.id === b.dataset.tog);
      const { error: e } = await sb.from('cupons').update({ ativo: !k.ativo }).eq('id', k.id);
      if (e) return toast(erroPt(e), 'erro');
      aba(c, app);
    });
    // Botão megafone: monta um texto de divulgação e copia para a área de
    // transferência, para colar no Instagram ou no WhatsApp.
    $$('[data-div]', c).forEach(b => b.onclick = async () => {
      const k = lista.find(x => x.id === b.dataset.div);
      // O texto é montado em pedaços que só aparecem quando fazem sentido:
      // "em <serviço>" só se o cupom for de um serviço; "Vale até" só se tiver
      // validade; "Só N vagas!" só se tiver limite. No fim vai o link do studio
      // (location.origin = endereço do site + / + slug do studio).
      // Os asteriscos *assim* deixam a palavra em negrito no WhatsApp.
      const txt = `💖 Cupom *${k.codigo}*: ${textoDesc(k)}${k.servico_id ? ` em ${nomeServ(k.servico_id)}` : ''}${k.so_primeira ? ' no seu primeiro atendimento' : ''}!` +
        `${k.validade ? `\nVale até ${dataBR(k.validade)}.` : ''}${k.limite_usos ? `\nSó ${k.limite_usos} vagas!` : ''}` +
        `\n\nÉ só agendar pelo link e colocar o cupom na hora de confirmar 👇\n${location.origin}/${app.empresa.slug}`;
      // Tenta copiar sozinho (navigator.clipboard). Alguns celulares não deixam;
      // nesse caso (catch) abre uma caixinha com o texto para copiar à mão.
      try { await navigator.clipboard.writeText(txt); toast('Texto copiado! Cole no Instagram ou no WhatsApp 💖', 'ok'); }
      catch (e) { prompt('Copie o texto:', txt); }
    });
  }

  // =================================================================
  // novo(app, servs, depois): abre a janela (modal) "Novo cupom".
  // Recebe: app    = o APP (para saber o id do studio);
  //         servs  = lista de serviços [{ id, nome }] para o campo "Vale para";
  //         depois = função que roda depois de salvar com sucesso
  //                  (aqui: redesenhar a aba).
  // Devolve: nada. O caminho é: mostrar formulário -> validar -> gravar
  // -> fechar -> chamar depois().
  // =================================================================
  function novo(app, servs, depois) {
    // Cria a "moldura" da janela só na primeira vez (se ainda não existe
    // um elemento #mCupom na página). Nas próximas vezes reaproveita.
    if (!$('#mCupom')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mCupom" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    // Coloca o FORMULÁRIO dentro da moldura. Os campos e os ids que vamos ler:
    // #kCod   código (só letras e números, 3 a 20)
    // #kTipo  'pct' (porcentagem) ou 'valor' (reais)
    // #kValor quanto de desconto
    // #kServ  para qual serviço vale (vazio = todos)
    // #kVal   válido até (opcional; min = hoje, não deixa escolher data passada)
    // #kLim   limite de usos (opcional)
    // #kPrim  liga/desliga "só no primeiro atendimento"
    // O botão "Criar cupom" fica dentro do <form>, então tocar nele "envia" o form.
    $('#mCupom .modal-dialog').innerHTML = `
      <form class="modal-content" id="fCupom">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-ticket-perforated me-1" style="color:var(--rose)"></i>Novo cupom</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body"><div class="row g-3">
          <div class="col-12"><label class="form-label">Código</label>
            <input class="form-control text-uppercase" id="kCod" required maxlength="20" placeholder="Ex.: PRIMEIRAVEZ" autocomplete="off">
            <div class="form-text">Só letras e números, sem espaço (3 a 20).</div></div>
          <div class="col-6"><label class="form-label">Desconto</label>
            <select class="form-select" id="kTipo"><option value="pct">Porcentagem (%)</option><option value="valor">Valor (R$)</option></select></div>
          <div class="col-6"><label class="form-label">Quanto</label><input class="form-control" type="number" id="kValor" min="1" step="0.01" required inputmode="decimal" placeholder="10"></div>
          <div class="col-12"><label class="form-label">Vale para</label>
            <select class="form-select" id="kServ"><option value="">Todos os serviços</option>${servs.map(s => `<option value="${s.id}">${esc(s.nome)}</option>`).join('')}</select></div>
          <div class="col-6"><label class="form-label">Válido até <span class="muted">(opcional)</span></label><input class="form-control" type="date" id="kVal" min="${D.hojeISO()}"></div>
          <div class="col-6"><label class="form-label">Limite de usos <span class="muted">(opcional)</span></label><input class="form-control" type="number" id="kLim" min="1" step="1" placeholder="sem limite"></div>
          <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="kPrim">
            <label class="form-check-label" for="kPrim">Só no primeiro atendimento (clientes novas)</label></div></div>
        </div></div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="kSalvar"><i class="bi bi-check2 me-1"></i>Criar cupom</button></div>
      </form>`;
    // m = o controle da janela do Bootstrap (biblioteca de visual), com
    // m.show() para abrir e m.hide() para fechar.
    const m = bootstrap.Modal.getOrCreateInstance('#mCupom');
    // Enquanto a pessoa digita o código, já arrumamos o texto:
    // toUpperCase deixa MAIÚSCULO; normalize('NFD') separa os acentos das letras
    // (é vira e + acento) e o replace apaga tudo que não for A-Z ou 0-9.
    // Ex.: "Primeira vez!" vira "PRIMEIRAVEZ". Assim a cliente não erra por
    // causa de espaço, acento ou letra minúscula.
    $('#kCod').oninput = (e) => { e.target.value = e.target.value.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, ''); };
    // PASSO 4 e 5: quando o formulário é enviado (onsubmit).
    $('#fCupom').onsubmit = async (ev) => {
      // preventDefault: impede o navegador de recarregar a página (o que um
      // <form> faz sozinho). Nós mesmos vamos cuidar do envio.
      ev.preventDefault();
      // Lê os valores digitados. Number() transforma o texto "10" no número 10.
      const codigo = $('#kCod').value, tipo = $('#kTipo').value, valor = Number($('#kValor').value);
      // VALIDAR. /^[A-Z0-9]{3,20}$/ é uma "expressão regular" (um molde de texto):
      // ^ começo, [A-Z0-9] letra maiúscula ou número, {3,20} de 3 a 20 vezes, $ fim.
      // .test(codigo) responde true/false. Se não encaixar no molde, mostra um
      // aviso e "return" para tudo aqui (não grava nada).
      if (!/^[A-Z0-9]{3,20}$/.test(codigo)) return toast('O código precisa ter de 3 a 20 letras ou números.', 'erro');
      // Porcentagem acima de 100% daria preço negativo: não deixa.
      if (tipo === 'pct' && valor > 100) return toast('A porcentagem vai até 100%.', 'erro');
      // Botão fica "Salvando..." e travado, para a pessoa não tocar duas vezes
      // e criar dois cupons iguais.
      const btn = $('#kSalvar'); carregando(btn, true, 'Salvando...');
      // GRAVAR no banco: insert cria uma linha nova na tabela cupons.
      // Campos opcionais vazios viram null ("sem valor"): sem serviço = todos,
      // sem validade = não vence, sem limite = ilimitado.
      // parseInt(..., 10) transforma o texto "5" no número inteiro 5.
      // Não mandamos "usos": o banco começa em 0 e soma sozinho a cada uso.
      const { error } = await sb.from('cupons').insert({ empresa_id: app.empresa.id, codigo, tipo, valor,
        servico_id: $('#kServ').value || null, validade: $('#kVal').value || null,
        limite_usos: $('#kLim').value ? parseInt($('#kLim').value, 10) : null, so_primeira: $('#kPrim').checked });
      // Destrava o botão, tenha dado certo ou não.
      carregando(btn, false);
      // Se deu erro: o banco não aceita dois cupons com o mesmo código no mesmo
      // studio (regra "cupons_codigo_uk"). Se o erro for esse, explicamos em
      // português simples; qualquer outro erro passa por erroPt.
      if (error) return toast(/cupons_codigo_uk|duplicate/i.test(error.message) ? 'Você já tem um cupom com esse código.' : erroPt(error), 'erro');
      // Deu certo: fecha a janela, mostra o aviso e chama depois() (se existir),
      // que REDESENHA a aba já com o cupom novo. Fim do ciclo.
      m.hide(); toast('Cupom criado! 🏷️', 'ok'); depois && depois();
    };
    // Abre a janela (isto roda logo, antes de a pessoa preencher qualquer coisa).
    m.show();
  }

  // Publica a função aba como window.CUPONS.aba, para app/servicos.js chamar.
  // A função novo fica "escondida" aqui dentro: só é usada por este arquivo.
  window.CUPONS = { aba };
})();
