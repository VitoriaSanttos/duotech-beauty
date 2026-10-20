/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a LISTA DE ESPERA. Quando um dia está lotado, a cliente pode entrar na
 * fila pelo link de agendamento do studio (página /studio). Se alguém
 * desmarca, a profissional abre esta janela e chama a primeira da fila no
 * WhatsApp com um toque.
 *
 * Em qual tela aparece: não é uma "página" do menu. É uma JANELINHA (modal
 * do Bootstrap) que abre por cima da Agenda:
 *   - no botão "Lista de espera" da agenda (app/agenda.js chama ESPERA.abrir);
 *   - sozinha, quando um horário é desmarcado e existe gente esperando
 *     aquele dia (agenda.js pergunta "Abriu uma vaga! ... Ver agora?").
 *
 * Tabela do banco usada: lista_espera (com a ligação para "clientes").
 * Cada linha da fila tem: data desejada, período (manhã/tarde/noite),
 * serviço, status ("aguardando", "avisada" ou "cancelada") e datas.
 *
 * Como se registra: no final, publica window.ESPERA = { abrir, contar }.
 * Assim, outros arquivos (a agenda) podem usar ESPERA.abrir(...) e
 * ESPERA.contar(...) sem saber como elas funcionam por dentro.
 *
 * ESTE É O ARQUIVO PARA ESTUDAR PRIMEIRO (veja GUIA-DO-CODIGO.md, seção 8).
 * Ele mostra, pequenininho, o padrão que se repete no sistema todo:
 *     1) BUSCAR os dados no banco         -> função listar()
 *     2) MONTAR o HTML com esses dados    -> innerHTML = `...`
 *     3) LIGAR os botões (onclick)        -> $$('[data-chamar]').forEach(...)
 *
 * Mapa das seções:
 *   1. Atalhos e pequenas funções de formatação (linhas do começo)
 *   2. listar()  -> traz a fila do banco
 *   3. contar()  -> só conta quantas estão na fila (para o numerozinho)
 *   4. abrir()   -> cria a janela, desenha a lista e liga os botões
 *   5. window.ESPERA -> deixa abrir/contar disponíveis para a agenda
 */

// O comentário original abaixo resume a ideia. "(1.13)" é a versão do
// sistema em que a lista de espera nasceu.
// =====================================================================
//  Lista de espera — clientes que querem um horário num dia lotado.
//  Elas entram pelo link; quando alguém desmarca, a profissional chama
//  a primeira da fila no WhatsApp com 1 toque.                    (1.13)
// =====================================================================
// IIFE: a função que roda sozinha e guarda tudo num "cômodo fechado"
// (explicado no topo de js/base.js). Nada daqui vaza para outros arquivos,
// a não ser o que publicarmos de propósito em window.ESPERA no final.
(function () {
  // D = a caixa de ferramentas comum (js/base.js publica em window.DB).
  const D = window.DB;
  // Desestruturação: tiramos de D só as ferramentas que vamos usar aqui:
  //   sb      -> conexão com o banco Supabase
  //   $ / $$  -> achar UM elemento / TODOS os elementos na tela
  //   esc     -> deixa texto seguro antes de ir para o HTML (anti-XSS)
  //   toast   -> o aviso que aparece no canto da tela
  //   erroPt  -> traduz mensagens de erro do banco para português
  //   linkWa  -> monta o link do WhatsApp com número e mensagem
  const { sb, $, $$, esc, toast, erroPt, linkWa } = D;
  // pn = "primeiro nome". Ex.: pn('Ana Paula Souza') -> 'Ana'.
  // O (n || '') evita erro se o nome vier vazio: vira texto vazio.
  // split(' ') corta o nome nos espaços e [0] pega o primeiro pedaço.
  const pn = (n) => (n || '').split(' ')[0];
  // PER = um "dicionário" para traduzir o período gravado no banco
  // (palavras sem acento, curtas) para o texto bonito da tela.
  // Ex.: PER['manha'] -> 'manhã'.
  const PER = { qualquer: 'qualquer hora', manha: 'manhã', tarde: 'tarde', noite: 'noite' };
  // diaLongo('2026-10-21') -> 'quarta-feira, 21 de outubro'.
  // Por que o 'T12:00:00'? Se criássemos a data só com '2026-10-21', o
  // navegador entenderia meia-noite no fuso de Londres; no Brasil (3 horas
  // antes) isso viraria o dia ANTERIOR. Meio-dia evita esse tropeço.
  const diaLongo = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  // diaCurto('2026-10-21') -> '21/10'. Usado no título da janela.
  const diaCurto = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

  // ---------------------------------------------------------------------
  // 2. listar(app, dia): BUSCA a fila no banco.
  //   Recebe: app (o objeto APP, com app.empresa.id = o studio logado) e
  //           dia (opcional, ex.: '2026-10-21' para ver só aquele dia).
  //   Devolve: uma lista (array) de pedidos de espera, cada um com os dados
  //            da cliente dentro de "clientes". Ex. de um item:
  //     { id: 'a1...', data_desejada: '2026-10-21', periodo: 'tarde',
  //       status: 'aguardando', servico_nome: 'Design de sobrancelha',
  //       clientes: { id: 'c9...', nome: 'Ana Souza', whatsapp: '11999...' } }
  // ---------------------------------------------------------------------
  async function listar(app, dia) {
    // Montamos a pergunta ao banco ("q" de query = consulta) aos poucos:
    //   select(...)  -> quais colunas trazer. O "clientes(id, nome, whatsapp)"
    //                   pede para já trazer junto os dados da cliente ligada.
    let q = sb.from('lista_espera').select('id, data_desejada, periodo, status, servico_nome, avisada_em, criado_em, clientes(id, nome, whatsapp)')
      //   .eq('empresa_id', ...) -> só do studio logado (cada studio vê só o seu)
      //   .in('status', [...])   -> só quem ainda espera ou já foi chamada
      //                             (as "canceladas" ficam de fora)
      //   .gte('data_desejada', hoje) -> "maior ou igual a hoje": dias que já
      //                             passaram não interessam mais.
      .eq('empresa_id', app.empresa.id).in('status', ['aguardando', 'avisada']).gte('data_desejada', D.hojeISO())
      //   .order(...) -> ordena por dia e, dentro do dia, por quem chegou
      //                  primeiro (criado_em). É isso que define a FILA: 1º, 2º...
      .order('data_desejada').order('criado_em');
    // Se pediram um dia específico, acrescentamos mais um filtro.
    if (dia) q = q.eq('data_desejada', dia);
    // Só agora a pergunta vai de fato ao banco. "await" = espere a resposta.
    const { data, error } = await q;
    // "throw" joga o erro para cima: quem chamou listar() decide o que fazer
    // (em abrir(), ele vira um aviso vermelho na tela).
    if (error) throw error;
    // "data || []": se não veio nada, devolvemos uma lista vazia em vez de
    // null, para o resto do código não quebrar.
    return data || [];
  }

  // ---------------------------------------------------------------------
  // 3. contar(app, dia): só CONTA quantas pessoas estão esperando.
  //   Recebe os mesmos app e dia de listar(). Devolve um número. Ex.: 3.
  //   A agenda usa para mostrar o numerozinho no botão "Lista de espera" e
  //   para perguntar "Abriu uma vaga! 3 cliente(s) na lista..." ao desmarcar.
  // ---------------------------------------------------------------------
  async function contar(app, dia) {
    // { count: 'exact', head: true } = "não me mande as linhas, só me diga
    // QUANTAS são". É bem mais leve do que trazer a lista inteira.
    let q = sb.from('lista_espera').select('id', { count: 'exact', head: true })
      // Os mesmos filtros de listar(): este studio, ainda na fila, de hoje em diante.
      .eq('empresa_id', app.empresa.id).in('status', ['aguardando', 'avisada']).gte('data_desejada', D.hojeISO());
    if (dia) q = q.eq('data_desejada', dia);
    // Aqui não usamos "error": se der problema, count vem vazio e devolvemos 0.
    // Contar é só um enfeite; não vale a pena incomodar a profissional com erro.
    const { count } = await q;
    return count || 0;
  }

  // ---------------------------------------------------------------------
  // 4. abrir(app, dia): abre a JANELA da lista de espera.
  //   Recebe: app (o APP) e dia (opcional). Com dia, mostra só aquele dia e
  //           um botão "Ver todos os dias" no rodapé.
  //   Devolve: nada (só mostra a janela).
  //   Ex.: ESPERA.abrir(APP, '2026-10-21') -> janela "Lista de espera · 21/10".
  // ---------------------------------------------------------------------
  async function abrir(app, dia) {
    // Cria a "moldura" da janela no fim da página, mas só na PRIMEIRA vez.
    // Se já existe um elemento #mEspera, não criamos outro (senão haveria duas).
    // insertAdjacentHTML('beforeend', ...) = "cole este HTML no fim do body".
    if (!$('#mEspera')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mEspera" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    // Pede ao Bootstrap o "controle" desta janela (para mostrar e esconder).
    // getOrCreateInstance: usa o que já existe ou cria um novo.
    const m = bootstrap.Modal.getOrCreateInstance('#mEspera');
    // desenhar(): função que (re)desenha o conteúdo da janela. Ela fica aqui
    // dentro para poder ser chamada de novo depois de cada ação (chamar, tirar
    // da lista...), atualizando a tela com os dados novos do banco.
    const desenhar = async () => {
      // PASSO 1 do padrão: BUSCAR os dados.
      let lista;
      // try/catch = "tente; se der erro, faça isto". Se o banco falhar,
      // mostramos o aviso vermelho e paramos (return).
      try { lista = await listar(app, dia); } catch (e) { return toast(erroPt(e), 'erro'); }
      // Agrupamos a fila por dia, para mostrar um título por data.
      // Resultado: { '2026-10-21': [item, item], '2026-10-22': [item] }.
      // A linha de baixo diz: "se ainda não tem a gaveta deste dia, crie uma
      // lista vazia; depois coloque o item nela".
      const grupos = {};
      lista.forEach(l => (grupos[l.data_desejada] = grupos[l.data_desejada] || []).push(l));
      // PASSO 2 do padrão: MONTAR o HTML.
      // Tudo entre as crases `...` abaixo é o HTML da janela (template literal).
      // Onde aparece ${...}, entra um valor. Lá dentro acontece:
      //   - título "Lista de espera" (+ " · 21/10" se veio um dia);
      //   - se a lista está vazia (!lista.length), uma mensagem explicando como
      //     a fila funciona;
      //   - senão, para cada dia (Object.entries(grupos).map), o nome do dia e,
      //     para cada cliente, um cartão com: a posição na fila (i + 1 = 1º, 2º),
      //     o nome, o serviço, o período e "já chamada" se status for 'avisada';
      //   - três botões por cliente: WhatsApp (só se ela tem número), Agendar e
      //     Tirar da lista. Cada botão guarda o id do pedido num atributo
      //     data-chamar / data-agendar / data-tirar. É assim que, no passo 3,
      //     sabemos QUAL cliente o botão representa.
      //   - .join('') junta os pedaços de HTML num texto só.
      //   - repare no esc(...) em volta dos nomes: proteção contra XSS.
      $('#mEspera .modal-dialog').innerHTML = `
        <div class="modal-content">
          <div class="modal-header"><h5 class="modal-title"><i class="bi bi-hourglass-split me-1" style="color:var(--rose)"></i>Lista de espera${dia ? ' · ' + diaCurto(dia) : ''}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
          <div class="modal-body">
            ${!lista.length ? `<div class="vazio py-3"><i class="bi bi-hourglass"></i>Ninguém esperando${dia ? ' para esse dia' : ''}.
              <div class="small mt-2">Quando um dia lotar, as clientes entram na fila pelo seu link. Se alguém desmarcar, você chama daqui.</div></div>`
            : Object.entries(grupos).map(([d, ls]) => `
              <div class="fw-600 small text-uppercase muted mt-2 mb-2">${esc(diaLongo(d))}</div>
              <div class="d-flex flex-column gap-2 mb-3">${ls.map((l, i) => {
                const c = l.clientes || {};
                return `<div class="espera-item">
                  <div class="espera-pos">${i + 1}º</div>
                  <div class="flex-grow-1">
                    <div class="fw-600" style="color:var(--plum)">${esc(c.nome || 'Cliente')}</div>
                    <div class="small muted">${esc(l.servico_nome || '')} · ${PER[l.periodo] || l.periodo}${l.status === 'avisada' ? ' · <b style="color:var(--ok)">já chamada</b>' : ''}</div>
                  </div>
                  ${c.whatsapp ? `<button class="btn btn-wa btn-icon" title="Chamar no WhatsApp" data-chamar="${l.id}"><i class="bi bi-whatsapp"></i></button>` : ''}
                  <button class="btn btn-soft btn-icon" title="Agendar" data-agendar="${l.id}"><i class="bi bi-calendar-plus"></i></button>
                  <button class="btn btn-ghost btn-icon" title="Tirar da lista" data-tirar="${l.id}"><i class="bi bi-x-lg"></i></button>
                </div>`; }).join('')}</div>`).join('')}
          </div>
          ${dia ? '<div class="modal-footer"><button class="btn btn-ghost btn-sm" id="espTodas">Ver todos os dias</button></div>' : ''}
        </div>`;
      // PASSO 3 do padrão: LIGAR os botões.
      // achar(id): procura na lista já carregada o pedido com aquele id.
      // Não precisa ir ao banco de novo: os dados já estão na memória.
      const achar = (id) => lista.find(l => l.id === id);
      // Botão WhatsApp: para cada botão com data-chamar, definimos o que fazer
      // no clique (onclick). b.dataset.chamar lê o valor de data-chamar (o id).
      $$('[data-chamar]').forEach(b => b.onclick = async () => {
        const l = achar(b.dataset.chamar), c = l.clientes;
        // Monta a mensagem para a cliente. ${pn(c.nome)} = primeiro nome;
        // *texto* fica em negrito no WhatsApp; no fim vai o link do studio
        // (location.origin = o endereço do site, app.empresa.slug = o "apelido"
        // do studio no link). Ex.: ".../studio-da-fernanda".
        const txt = `Oi, ${pn(c.nome)}! 💖 Abriu um horário ${diaLongo(l.data_desejada)} para *${l.servico_nome}*, que você estava esperando. Quer? Me responde aqui ou garante pelo link: ${location.origin}/${app.empresa.slug}`;
        // Abre o WhatsApp numa nova aba já com a mensagem escrita.
        window.open(linkWa(c.whatsapp, txt), '_blank');
        // Marca no banco que ela foi avisada (e quando). Ela continua na lista,
        // porque pode não responder; a profissional vê "já chamada" e sabe que
        // pode tentar a próxima.
        await sb.from('lista_espera').update({ status: 'avisada', avisada_em: new Date().toISOString() }).eq('id', l.id);
        // Redesenha a janela para aparecer o "já chamada".
        desenhar();
      });
      // Botão Agendar: leva a cliente para a tela de novo agendamento.
      $$('[data-agendar]').forEach(b => b.onclick = () => {
        const c = achar(b.dataset.agendar).clientes;
        // sessionStorage = gavetinha do navegador que dura só enquanto a aba está
        // aberta. Guardamos a cliente ali (JSON.stringify transforma o objeto em
        // texto) para a agenda já abrir o formulário com ela preenchida.
        // O try/catch vazio é porque em alguns navegadores (modo privado) a
        // gaveta pode estar bloqueada; nesse caso só seguimos sem ela.
        try { sessionStorage.setItem('duo_agendar_cliente', JSON.stringify({ id: c.id, nome: c.nome, whatsapp: c.whatsapp })); } catch (e) {}
        // Fecha a janela e troca o endereço para "#agenda?novo=1": o app.js
        // percebe a troca e a agenda abre o "novo agendamento".
        m.hide(); location.hash = '#agenda?novo=1';
      });
      // Botão Tirar da lista: pergunta antes (confirm) para evitar toque sem querer.
      $$('[data-tirar]').forEach(b => b.onclick = async () => {
        if (!confirm('Tirar essa cliente da lista de espera?')) return;
        // Não apagamos a linha do banco: só mudamos o status para 'cancelada'.
        // Assim fica o histórico, e listar() já não mostra mais (ela filtra só
        // 'aguardando' e 'avisada').
        const { error } = await sb.from('lista_espera').update({ status: 'cancelada' }).eq('id', b.dataset.tirar);
        if (error) return toast(erroPt(error), 'erro');
        desenhar();
      });
      // Botão "Ver todos os dias" (só existe quando abrimos com um dia): limpa
      // o filtro (dia = null) e redesenha mostrando a fila inteira.
      const t = $('#espTodas'); if (t) t.onclick = () => { dia = null; desenhar(); };
    };
    // Fora da função desenhar(): desenhamos a primeira vez e mostramos a janela.
    await desenhar();
    m.show();
  }

  // 5. Publica as funções que a agenda (app/agenda.js) usa:
  //    ESPERA.abrir(APP, dia?) e ESPERA.contar(APP, dia?).
  window.ESPERA = { abrir, contar };
})();
