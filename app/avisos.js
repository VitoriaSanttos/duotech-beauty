// =====================================================================
//  Avisos no celular (Web Push)  — Lote 3
//  O celular toca a cada agendamento, remarcação ou cancelamento feito pelo link.
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, esc, toast, erroPt, carregando, funcao } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.avisos = { titulo: 'Avisos no celular', fn: pagina };

  let APP;

  const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ehIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function base64ParaBytes(b64) {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...s].map(c => c.charCodeAt(0)));
  }

  async function inscricaoAtual() {
    if (!suporta()) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg ? reg.pushManager.getSubscription() : null;
  }

  // inscreve no serviço de avisos do celular; se o serviço falhar, tenta de novo uma vez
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
  const brave = () => !!(navigator.brave);
  const MSG_SERVICO = 'O celular não conseguiu ligar os avisos (o serviço de notificações do Google não respondeu). Veja as dicas em "Não está tocando?" logo abaixo.';

  async function ativar() {
    if (!suporta()) throw new Error(ehIOS() ? 'No iPhone, primeiro adicione o sistema à Tela de Início e abra por lá.' : 'Este navegador não aceita avisos. Use o Google Chrome.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Você não permitiu os avisos. Libere nas configurações do navegador.');
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const { chave } = await funcao('notificar', { acao: 'chave' });
    let sub = await reg.pushManager.getSubscription();
    // se a chave mudou, refaz a inscrição
    if (sub && sub.options && sub.options.applicationServerKey) {
      const atual = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (atual !== chave) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) sub = await inscrever(reg, chave);
    const j = sub.toJSON();
    const { error } = await sb.rpc('registrar_push', { p_empresa: APP.empresa.id, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    return funcao('notificar', { acao: 'teste' });
  }

  async function desativar() {
    const sub = await inscricaoAtual();
    if (sub) { await sb.rpc('remover_push', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  }

  async function pagina(box, app) {
    APP = app;
    const sub = await inscricaoAtual().catch(() => null);
    const perm = 'Notification' in window ? Notification.permission : 'indisponivel';
    const ligado = !!sub && perm === 'granted';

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

    const recarregar = () => APP.recarregarPagina();
    const bl = $('#btnLigar');
    if (bl) bl.onclick = async () => {
      carregando(bl, true, 'Ligando...');
      try { const r = await ativar(); toast(r && r.ok ? 'Avisos ligados! Chegou o teste? 🔔' : 'Ligado, mas o teste não chegou. Toque em Verificar.', r && r.ok ? 'ok' : 'info'); }
      catch (e) { toast(erroPt(e), 'erro'); }
      carregando(bl, false); recarregar();
    };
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
    box.querySelectorAll('[data-som]').forEach(b => b.onclick = () => window.tocarSom && window.tocarSom(b.dataset.som));
  }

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
    if (!sub && !ehIOS()) itens.push(`<div class="item"><i class="bi bi-lightbulb" style="font-size:1.2rem;color:var(--gold)"></i><div class="corpo"><div class="t" style="white-space:normal">Se der erro ao ligar os avisos</div>
      <div class="s" style="white-space:normal">
        ${brave() ? '<b>Você está no Brave:</b> ele bloqueia avisos. Use o <b>Google Chrome</b> ou, no Brave, ative Configurações → Privacidade → "Usar serviços do Google para mensagens push".<br>' : ''}
        1. Use o <b>Google Chrome</b> (não o navegador do Instagram, Samsung Internet ou modo anônimo).<br>
        2. Desligue VPN, bloqueador de anúncios ou "DNS privado" e o modo economia de bateria/dados.<br>
        3. Atualize o Chrome e o <b>Google Play Services</b> na Play Store.<br>
        4. Confira se a data e a hora do celular estão automáticas.<br>
        5. Tente de novo. Se continuar, no Chrome: cadeado 🔒 → Configurações do site → <b>Limpar e redefinir</b>, entre de novo e toque em Ligar avisos.<br>
        Celulares sem os serviços do Google (alguns Huawei/Honor) não recebem avisos: deixe o sistema aberto que ele toca o som.</div></div></div>`);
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
    box.innerHTML = itens.join('');
  }
})();
