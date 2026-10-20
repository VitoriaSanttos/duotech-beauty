/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "Avisos no celular" do painel (endereço /app/#avisos, no menu
 * Mais → Avisos no celular). Com ela a profissional liga as NOTIFICAÇÕES:
 * o celular toca quando uma cliente agenda, remarca ou cancela pelo link,
 * MESMO com o app fechado.
 *
 * Como chega aqui: este arquivo se inscreve em window.PAGINAS_APP.avisos e
 * o app/app.js (o "maestro") chama a função pagina() quando o endereço é #avisos.
 *
 * Usa no banco (Supabase):
 *   - rpc registrar_push: guarda "o endereço" deste aparelho para receber avisos
 *   - rpc remover_push: apaga esse endereço (desligar)
 *   - Edge Function "notificar" (via funcao(), veja js/base.js): ações
 *     'chave' (entrega a chave pública), 'teste' (manda um aviso de teste)
 *     e 'verificar' (diz se está tudo configurado no servidor).
 * Usa também: /sw.js (o service worker) e window.tocarSom (criado no app.js).
 *
 * Mapa: 1) inscrição na lista de páginas · 2) testes do navegador ·
 * 3) ligar (ativar) e desligar · 4) desenhar a tela · 5) "Verificar" passo a passo.
 *
 * Conceitos novos (leia com calma, é o arquivo mais "técnico"):
 * - Web Push: o jeito de um SITE mandar notificação para o celular. Quem
 *   entrega de verdade é um serviço do Google (no Android/Chrome) ou da Apple.
 *   Nosso servidor manda o aviso para esse serviço, e ele acorda o celular.
 * - Notification: a parte do navegador que pede PERMISSÃO ("Permitir
 *   notificações?") e mostra o aviso. Notification.permission pode ser
 *   'granted' (liberado), 'denied' (bloqueado) ou 'default' (nunca perguntado).
 * - Service worker (/sw.js): um pedacinho de código que o navegador deixa
 *   rodando "por trás", mesmo com o app fechado. É ele que recebe o aviso e
 *   mostra a notificação.
 * - PushManager (reg.pushManager): a parte do service worker que faz a
 *   INSCRIÇÃO. A inscrição ("subscription") é como um endereço de entrega
 *   único deste aparelho: endpoint (para onde mandar) + chaves p256dh e
 *   auth (para criptografar o aviso, só este aparelho consegue ler).
 * - Chave VAPID: um par de chaves da DuoTech. A pública vai para o navegador
 *   na inscrição; a privada fica escondida no servidor e prova que o aviso
 *   veio mesmo de nós.
 */
// =====================================================================
//  Avisos no celular (Web Push)  — Lote 3
//  O celular toca a cada agendamento, remarcação ou cancelamento feito pelo link.
// =====================================================================
(function () {
  // D = todas as ferramentas do js/base.js; abaixo pegamos só as que usamos.
  const D = window.DB;
  const { sb, $, esc, toast, erroPt, carregando, funcao } = D;

  // 1) Inscreve esta tela na lista de páginas do painel (veja app/app.js,
  // parte do roteador): título que aparece no topo + função que desenha.
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.avisos = { titulo: 'Avisos no celular', fn: pagina };

  // APP = o "contexto" que o app.js entrega (dados do studio etc.).
  // Fica guardado aqui fora para as outras funções deste arquivo usarem.
  let APP;

  // 2) Perguntas rápidas sobre o aparelho:
  // - suporta(): este navegador tem service worker, PushManager e Notification?
  //   ("x in y" pergunta se y tem a propriedade x.) Sem os três, não dá.
  // - ehIOS(): é iPhone/iPad? (lê o "userAgent", a identidade do navegador)
  // - instalado(): está aberto como aplicativo (pelo ícone na tela de início)?
  //   No iPhone os avisos SÓ funcionam assim, por regra da Apple.
  const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ehIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  // base64ParaBytes: a chave VAPID chega como texto (base64 "de URL", que usa
  // - e _ no lugar de + e /). O navegador exige a chave em bytes (Uint8Array),
  // então esta função converte: completa com "=" no fim, troca os símbolos,
  // decodifica (atob) e transforma cada letra no seu número.
  function base64ParaBytes(b64) {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...s].map(c => c.charCodeAt(0)));
  }

  // inscricaoAtual(): devolve a inscrição deste aparelho, ou null se não tem.
  // getRegistration('/') pega o service worker já instalado no site.
  async function inscricaoAtual() {
    if (!suporta()) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
  }

  // inscreve no serviço de avisos do celular; se o serviço falhar, tenta de novo uma vez
  // Explicando: o serviço de push do Google às vezes falha na primeira tentativa.
  // Então: tenta; se o erro for desse tipo, espera 1,5 s, apaga uma inscrição
  // velha que possa ter ficado "presa" e tenta mais uma vez. Se falhar de novo,
  // mostra a mensagem amigável MSG_SERVICO (em vez de um erro técnico em inglês).
  // userVisibleOnly: true é uma promessa exigida pelo Chrome: todo aviso
  // recebido vai virar uma notificação visível (nada de push "escondido").
  async function inscrever(reg, chave) {
    const pedir = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave) });
    try { return await pedir(); }
    catch (e1) {
      if (!/push service|Registration failed|AbortError/i.test(`${e1.name} ${e1.message}`)) throw e1;
      await new Promise(r => setTimeout(r, 1500));
      const velha = await reg.pushManager.getSubscription().catch(() => null);
      if (velha) await velha.unsubscribe().catch(() => {});
      try { return await pedir(); }
      catch (e2) { throw new Error(MSG_SERVICO); }
    }
  }
  // brave(): o navegador Brave bloqueia push por padrão; usamos isso para dar
  // uma dica específica na checagem.
  const brave = () => !!(navigator.brave);
  const MSG_SERVICO = 'O celular não conseguiu ligar os avisos (o serviço de notificações do Google não respondeu). Veja as dicas em "Não está tocando?" logo abaixo.';

  // 3) ativar(): LIGA os avisos neste aparelho. A ordem importa:
  //   a) confere se o navegador aceita (no iPhone, precisa estar instalado);
  //   b) pede a permissão (aparece o "Permitir notificações?");
  //   c) registra o service worker /sw.js e espera ele ficar pronto;
  //   d) busca a chave pública VAPID na função "notificar";
  //   e) faz (ou reaproveita) a inscrição do aparelho;
  //   f) guarda a inscrição no banco (rpc registrar_push) ligada ao studio;
  //   g) manda um aviso de teste. Devolve o resultado do teste ({ ok, ... }).
  // "throw new Error(...)" interrompe e entrega a mensagem para quem chamou
  // (o botão Ligar), que mostra no toast.
  async function ativar() {
    if (!suporta()) throw new Error(ehIOS() ? 'No iPhone, primeiro adicione o sistema à Tela de Início e abra por lá.' : 'Este navegador não aceita avisos. Use o Google Chrome.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Você não permitiu os avisos. Libere nas configurações do navegador.');
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const { chave } = await funcao('notificar', { acao: 'chave' });
    let sub = await reg.pushManager.getSubscription();
    // se a chave mudou, refaz a inscrição
    // Por que comparar a chave? Se a DuoTech trocou as chaves VAPID no servidor,
    // uma inscrição antiga não recebe mais nada. Então convertemos a chave da
    // inscrição de volta para texto e, se for diferente, refazemos a inscrição.
    if (sub && sub.options && sub.options.applicationServerKey) {
      const atual = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (atual !== chave) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) sub = await inscrever(reg, chave);
    // toJSON() transforma a inscrição em dados simples: endpoint e keys.
    const j = sub.toJSON();
    const { error } = await sb.rpc('registrar_push', { p_empresa: APP.empresa.id, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    return funcao('notificar', { acao: 'teste' });
  }

  // desativar(): apaga a inscrição no banco (rpc remover_push) e no aparelho.
  async function desativar() {
    const sub = await inscricaoAtual();
    if (sub) { await sb.rpc('remover_push', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  }

  // 4) pagina(box, app): desenha a tela. Recebe "box" (a caixa da página
  // onde o HTML entra) e "app" (o objeto APP do app.js).
  // "ligado" só é verdade se existe inscrição E a permissão está liberada.
  async function pagina(box, app) {
    APP = app;
    const sub = await inscricaoAtual().catch(() => null);
    const perm = 'Notification' in window ? Notification.permission : 'indisponivel';
    const ligado = !!sub && perm === 'granted';

    // O texto entre crases abaixo é o HTML da tela (cartão "ligado/desligado",
    // dicas do iPhone, botões, área "Não está tocando?" e botões de som).
    // Os ${ ... ? ... : ... } escolhem o que mostrar conforme "ligado".
    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6">
          <div class="card-db text-center py-4">
            <div class="em-breve p-0"><div class="bola ${ligado ? 'ok-bola' : ''}"><i class="bi ${ligado ? 'bi-bell-fill' : 'bi-bell-slash'}"></i></div></div>
            <h3 class="h5">${ligado ? 'Avisos ligados neste aparelho' : 'Avisos desligados neste aparelho'}</h3>
            <p class="muted mx-auto" style="max-width:380px">${ligado
              ? 'Seu celular vai tocar a cada agendamento, remarcação ou cancelamento feito pelo link — mesmo com o app fechado.'
              : 'Ligue para o celular tocar quando uma cliente agendar pelo seu link.'}</p>
            ${ehIOS() && !instalado() ? `<div class="faixa text-start"><i class="bi bi-apple ic"></i><div class="txt">
              <b>No iPhone:</b> toque em <i class="bi bi-box-arrow-up"></i> Compartilhar → <b>Adicionar à Tela de Início</b>, abra o sistema pelo ícone e volte aqui.</div></div>` : ''}
            <div class="d-flex flex-wrap gap-2 justify-content-center">
              ${ligado
                ? `<button class="btn btn-rose" id="btnTestar"><i class="bi bi-send me-1"></i>Mandar aviso de teste</button>
                   <button class="btn btn-ghost" id="btnDesligar">Desligar</button>`
                : `<button class="btn btn-rose btn-lg px-4" id="btnLigar"><i class="bi bi-bell me-1"></i>Ligar avisos</button>`}
            </div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clipboard-check me-1" style="color:var(--rose)"></i> Não está tocando?</h3>
              <button class="btn btn-soft btn-sm" id="btnVerificar"><i class="bi bi-search me-1"></i>Verificar</button></div>
            <div id="checagem" class="lista"><div class="muted small">Toque em <b>Verificar</b> para o sistema conferir cada passo.</div></div>
            <hr>
            <div class="small fw-semibold mb-2"><i class="bi bi-volume-up me-1" style="color:var(--rose)"></i>Sons com o painel aberto</div>
            <div class="d-flex flex-wrap gap-2 mb-3">
              <button class="btn btn-soft btn-sm" data-som="novo">Novo agendamento</button>
              <button class="btn btn-soft btn-sm" data-som="remarcado">Remarcação</button>
              <button class="btn btn-soft btn-sm" data-som="cancelado">Cancelamento</button>
            </div>
            <hr>
            <ul class="small muted mb-0 ps-3">
              <li>Ative em <b>cada aparelho</b> que você usa (celular e computador).</li>
              <li>Android: Configurações → Apps → Chrome → Bateria → <b>Sem restrições</b>.</li>
              <li>Deixe o celular fora do silencioso e as notificações do Chrome ligadas.</li>
            </ul>
          </div>
        </div>
      </div>`;

    // Depois de desenhar, "ligamos" cada botão. Só existe o Ligar OU o
    // Testar/Desligar, por isso cada um é procurado e testado com "if (bl)".
    // recarregar() pede ao app.js para redesenhar esta tela com o estado novo.
    const recarregar = () => APP.recarregarPagina();
    const bl = $('#btnLigar');
    if (bl) bl.onclick = async () => {
      carregando(bl, true, 'Ligando...');
      try { const r = await ativar(); toast(r && r.ok ? 'Avisos ligados! Chegou o teste? 🔔' : 'Ligado, mas o teste não chegou. Toque em Verificar.', r && r.ok ? 'ok' : 'info'); }
      catch (e) { toast(erroPt(e), 'erro'); }
      carregando(bl, false); recarregar();
    };
    // Testar: pede para a função "notificar" mandar um aviso; r.ok = quantos
    // aparelhos receberam; r.erros = o que deu errado.
    const bt = $('#btnTestar');
    if (bt) bt.onclick = async () => {
      carregando(bt, true, 'Enviando...');
      try {
        const r = await funcao('notificar', { acao: 'teste' });
        toast(r.ok ? `Aviso enviado para ${r.ok} aparelho(s)!` : `Não foi: ${(r.erros || []).join(', ') || 'nenhum aparelho cadastrado'}`, r.ok ? 'ok' : 'erro');
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(bt, false);
    };
    const bd = $('#btnDesligar');
    if (bd) bd.onclick = async () => { await desativar().catch(() => {}); toast('Avisos desligados neste aparelho.', 'info'); recarregar(); };
    $('#btnVerificar').onclick = verificar;
    // Botões de som: cada um tem data-som="novo" (ou remarcado/cancelado) e
    // toca o "sininho" criado no app.js (window.tocarSom). O "&&" evita erro se
    // a função ainda não existir.
    box.querySelectorAll('[data-som]').forEach(b => b.onclick = () => window.tocarSom && window.tocarSom(b.dataset.som));
  }

  // 5) verificar(): o "checklist" do botão Verificar. Testa cada etapa na
  // ordem e monta uma lista com ✔ (verde) ou ✖ (vermelho) + dica de como
  // resolver. add(ok, texto, dica) coloca uma linha na lista "itens".
  // Ordem: navegador → permissão → service worker → inscrição → função no
  // servidor → chaves VAPID → aparelhos cadastrados → teste de envio.
  async function verificar() {
    const box = $('#checagem');
    box.innerHTML = '<div class="esqueleto" style="height:120px"></div>';
    const itens = [];
    const add = (ok, txt, dica) => itens.push(`<div class="item"><i class="bi ${ok ? 'bi-check-circle-fill' : 'bi-x-circle-fill'}" style="font-size:1.2rem;color:${ok ? 'var(--ok)' : 'var(--bad)'}"></i>
      <div class="corpo"><div class="t" style="white-space:normal">${txt}</div>${!ok && dica ? `<div class="s" style="white-space:normal">${dica}</div>` : ''}</div></div>`);

    add(suporta(), 'Navegador aceita avisos', ehIOS() ? 'No iPhone: adicione à Tela de Início (iOS 16.4 ou mais novo) e abra pelo ícone.' : 'Use o Google Chrome.');
    const perm = 'Notification' in window ? Notification.permission : 'indisponivel';
    add(perm === 'granted', `Permissão do navegador: ${{ granted: 'liberada', denied: 'BLOQUEADA', default: 'ainda não pedida' }[perm] || perm}`,
      'Toque no cadeado 🔒 ao lado do endereço → Permissões → Notificações → Permitir. Depois toque em Ligar avisos.');
    const reg = suporta() ? await navigator.serviceWorker.getRegistration('/').catch(() => null) : null;
    add(!!reg, 'App instalado no navegador', 'Feche e abra o sistema de novo.');
    const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    add(!!sub, 'Este aparelho está inscrito', 'Toque em Ligar avisos. Se aparecer erro de "serviço de notificações", siga as dicas abaixo.');
    // Se o aparelho não conseguiu se inscrever (e não é iPhone), mostramos as
    // dicas mais comuns de quando o serviço do Google não responde.
    if (!sub && !ehIOS()) itens.push(`<div class="item"><i class="bi bi-lightbulb" style="font-size:1.2rem;color:var(--gold)"></i><div class="corpo"><div class="t" style="white-space:normal">Se der erro ao ligar os avisos</div>
      <div class="s" style="white-space:normal">
        ${brave() ? '<b>Você está no Brave:</b> ele bloqueia avisos. Use o <b>Google Chrome</b> ou, no Brave, ative Configurações → Privacidade → "Usar serviços do Google para mensagens push".<br>' : ''}
        1. Use o <b>Google Chrome</b> (não o navegador do Instagram, Samsung Internet ou modo anônimo).<br>
        2. Desligue VPN, bloqueador de anúncios ou "DNS privado" e o modo economia de bateria/dados.<br>
        3. Atualize o Chrome e o <b>Google Play Services</b> na Play Store.<br>
        4. Confira se a data e a hora do celular estão automáticas.<br>
        5. Tente de novo. Se continuar, no Chrome: cadeado 🔒 → Configurações do site → <b>Limpar e redefinir</b>, entre de novo e toque em Ligar avisos.<br>
        Celulares sem os serviços do Google (alguns Huawei/Honor) não recebem avisos: deixe o sistema aberto que ele toca o som.</div></div></div>`);
    // Agora as checagens do lado do servidor (Edge Function "notificar").
    // Se a função não existir, cai no catch e explica como criar.
    try {
      const v = await funcao('notificar', { acao: 'verificar' });
      add(true, 'Função "notificar" encontrada');
      add(v.chaves, 'Chaves VAPID nos Secrets da função', 'Cadastre VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (LOTE-3.md, passo 3).');
      add(v.celulares > 0, `Aparelhos cadastrados na sua conta: ${v.celulares}`, 'Toque em Ligar avisos neste aparelho.');
      if (sub && v.chaves) {
        const r = await funcao('notificar', { acao: 'teste' });
        add(r.ok > 0, `Teste enviado (${r.ok} de ${r.total})`, esc((r.erros || []).join(' · ')) + ' — toque em Desligar e depois Ligar de novo.');
      }
    } catch (e) {
      add(false, 'Função "notificar"', /not found|404|Failed to send/i.test(e.message)
        ? 'Não foi encontrada: crie a função com o nome exato notificar (LOTE-3.md, passo 2).'
        : esc(e.message) + ' — confira se "Verify JWT" está DESLIGADO na função.');
    }
    // Por fim, troca o "carregando" pela lista pronta (join junta tudo num texto só).
    box.innerHTML = itens.join('');
  }
})();
