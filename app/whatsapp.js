// =====================================================================
//  WhatsApp — mensagens do dia (1 toque), modelos e automático (Diamante)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, carregando, linkWa, foneBonito, funcao, MODELOS } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.whatsapp = { titulo: 'WhatsApp', fn: pagina };

  const TIPOS = {
    confirmacao: ['Confirmação', 'bi-check2-circle', '#6B8F71', 'Assim que a cliente agenda'],
    lembrete: ['Lembrete (véspera)', 'bi-alarm', '#D9922E', 'No dia anterior ao horário'],
    lembrete_dia: ['Lembrete do dia', 'bi-clock', '#C07B5E', '1 a 3 horas antes (só no automático)'],
    pos: ['Pós-atendimento', 'bi-heart', '#B76E79', 'Depois do atendimento concluído'],
    aniversario: ['Aniversário', 'bi-balloon-heart', '#C9A45C', 'No dia do aniversário (com vale, se ligado)'],
    retorno: ['Hora de voltar', 'bi-arrow-repeat', '#8E6C8A', 'Quando passa o prazo de retorno do serviço'],
  };
  const VARS = ['{nome}', '{servico}', '{dia}', '{data}', '{hora}', '{studio}', '{link}', '{instagram}', '{endereco}', '{vale}'];

  let APP, aba = 'hoje', poll = null;

  async function pagina(box, app) {
    APP = app;
    box.innerHTML = `
      <div class="abas" id="waAbas">
        <button data-a="hoje"><i class="bi bi-send me-1"></i>Para enviar hoje</button>
        <button data-a="modelos"><i class="bi bi-chat-text me-1"></i>Modelos</button>
        <button data-a="auto"><i class="bi bi-robot me-1"></i>Automático${APP.temRecurso('whatsapp_auto') ? '' : ' <span class="selo diamante ms-1">Diamante</span>'}</button>
        <button data-a="ia"><i class="bi bi-stars me-1"></i>Assistente IA${APP.temRecurso('whatsapp_auto') ? '' : ' <span class="selo diamante ms-1">Diamante</span>'}</button>
      </div>
      <div id="waConteudo"></div>`;
    $('#waAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; abrir(); } };
    await abrir();
    return () => clearInterval(poll);
  }

  async function abrir() {
    clearInterval(poll);
    $$('#waAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    const c = $('#waConteudo');
    c.innerHTML = '<div class="esqueleto" style="height:240px"></div>';
    try { await ({ hoje, modelos, auto, ia }[aba])(c); }
    catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  PARA ENVIAR HOJE (1 toque)
  // =================================================================
  async function hoje(c) {
    const { data: fila, error } = await sb.rpc('mensagens_pendentes', { eid: APP.empresa.id, p_auto: false, p_link: APP.linkAgendamento() });
    if (error) throw error;
    const autoLigado = APP.empresa.whatsapp_auto && APP.temRecurso('whatsapp_auto');
    const va = APP.empresa.vale_aniversario || {};
    c.innerHTML = `
      ${autoLigado ? `<div class="faixa"><i class="bi bi-robot ic"></i><div class="txt"><b>O automático está ligado.</b> Estas mensagens saem sozinhas entre 8h e 20h.
        Se quiser, pode mandar antes por aqui.</div></div>` : `<div class="faixa"><i class="bi bi-hand-index ic"></i><div class="txt">Toque em <b>Enviar</b>: o WhatsApp abre com a mensagem pronta,
        é só apertar a setinha. ${APP.temRecurso('whatsapp_auto') ? '' : 'No plano <b>Diamante</b> elas saem sozinhas.'}</div></div>`}
      <div class="row g-3" id="waFila">${(fila || []).map((m, i) => {
        const [nome, ic, cor] = TIPOS[m.tipo] || [m.tipo, 'bi-chat', '#7E8A97'];
        const txt = m.tipo === 'aniversario' ? m.texto.replace('{vale}', va.ativo !== false ? '\n\n🎁 (vale-presente gerado ao enviar)' : '') : m.texto;
        return `<div class="col-md-6 col-xxl-4" data-i="${i}"><div class="msg-item h-100 d-flex flex-column">
          <div class="d-flex align-items-center gap-2">
            <span class="tipo-msg" style="background:${cor}22;color:${cor}"><i class="bi ${ic} me-1"></i>${nome}</span>
            <span class="ms-auto muted small">${m.quando ? new Date(m.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
          </div>
          <div class="fw-600 mt-2" style="color:var(--plum)"><a href="#" class="text-decoration-none" data-cli="${m.cliente_id}">${esc(m.nome)}</a> <span class="muted small fw-normal">${foneBonito(m.telefone)}</span></div>
          <div class="bolha" contenteditable="true" spellcheck="false" title="Toque para editar antes de enviar">${esc(txt)}</div>
          <div class="d-flex gap-2 mt-auto">
            <button class="btn btn-wa flex-fill" data-env="${i}"><i class="bi bi-whatsapp me-1"></i>Enviar</button>
            <button class="btn btn-ghost" data-ign="${i}" title="Já enviei / não enviar">Pular</button>
          </div></div></div>`; }).join('') || `<div class="col-12"><div class="card-db vazio"><i class="bi bi-check2-all"></i>Nada para enviar agora. 🎉<br><span class="small">Aparecem aqui: lembretes de amanhã, pós-atendimento de hoje, aniversariantes, clientes na hora de voltar e quem agendou pelo link.</span></div></div>`}</div>`;

    const tirar = (i) => { const el = $(`[data-i="${i}"]`); el.style.transition = '.3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); };
    $$('[data-cli]', c).forEach(a => a.onclick = (e) => { e.preventDefault(); window.CLIENTES.abrirFicha(a.dataset.cli); });
    $$('[data-env]', c).forEach(b => b.onclick = async () => {
      const i = b.dataset.env, m = fila[i];
      let texto = $(`[data-i="${i}"] .bolha`).innerText;
      try {
        if (m.tipo === 'aniversario') {
          texto = texto.replace(/\n*🎁 \(vale-presente gerado ao enviar\)/, '');
          if (va.ativo !== false) {
            const { data: v, error: e } = await sb.rpc('criar_vale', { p_cliente: m.cliente_id, p_titulo: va.titulo || 'Presente de aniversário',
              p_tipo: va.tipo || 'mimo', p_valor: va.valor ?? null, p_validade_dias: va.validade ?? 30, p_motivo: 'aniversario' });
            if (e) throw e;
            texto += D.textoVale(v);
          }
        }
        window.open(linkWa(m.telefone, texto), '_blank');
        await sb.rpc('registrar_envio', { eid: APP.empresa.id, p_chave: m.chave, p_tipo: m.tipo, p_telefone: m.telefone, p_ok: true, p_modo: 'manual', p_erro: null });
        tirar(i);
      } catch (e) { toast(erroPt(e), 'erro'); }
    });
    $$('[data-ign]', c).forEach(b => b.onclick = async () => {
      const m = fila[b.dataset.ign];
      await sb.rpc('registrar_envio', { eid: APP.empresa.id, p_chave: m.chave, p_tipo: m.tipo, p_telefone: m.telefone, p_ok: true, p_modo: 'ignorado', p_erro: null });
      tirar(b.dataset.ign);
    });
  }

  // =================================================================
  //  MODELOS
  // =================================================================
  function modelos(c) {
    const msgs = APP.empresa.mensagens || {};
    c.innerHTML = `
      <div class="faixa"><i class="bi bi-magic ic"></i><div class="txt">Escreva do seu jeito. As palavras entre chaves são trocadas sozinhas:
        ${VARS.map(v => `<code class="small">${v}</code>`).join(' ')}</div></div>
      <div class="row g-3">${Object.entries(TIPOS).map(([k, [nome, ic, cor, quando]]) => `
        <div class="col-lg-6"><div class="card-db h-100">
          <div class="card-titulo"><h3><i class="bi ${ic} me-1" style="color:${cor}"></i> ${nome}</h3>
            <button class="btn btn-link btn-sm p-0" data-pad="${k}">Voltar ao padrão</button></div>
          <div class="muted small mb-2">${quando}</div>
          <textarea class="form-control" rows="5" data-mod="${k}">${esc(msgs[k] || MODELOS[k])}</textarea>
        </div></div>`).join('')}</div>
      <button class="btn btn-rose w-100 mt-3 py-3" id="waSalvarMod"><i class="bi bi-check2 me-1"></i>Salvar modelos</button>`;
    $$('[data-pad]', c).forEach(b => b.onclick = () => { $(`[data-mod="${b.dataset.pad}"]`).value = MODELOS[b.dataset.pad]; });
    $('#waSalvarMod').onclick = async () => {
      const novo = {};
      $$('[data-mod]', c).forEach(t => { const v = t.value.trim(); if (v && v !== MODELOS[t.dataset.mod]) novo[t.dataset.mod] = v; });
      const b = $('#waSalvarMod'); carregando(b, true, 'Salvando...');
      await APP.salvarEmpresa({ mensagens: novo });
      carregando(b, false);
    };
  }

  // =================================================================
  //  AUTOMÁTICO (Diamante) — Evolution API
  // =================================================================
  async function auto(c) {
    const { data: cfgAuto } = await sb.from('plataforma_config').select('pro_liberado').eq('id', 1).maybeSingle();
    if (!APP.temRecurso('whatsapp_auto') || !cfgAuto || !cfgAuto.pro_liberado) {
      const cfg = cfgAuto;
      if (!cfg || !cfg.pro_liberado) {
        c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-robot"></i></div>
          <h3 class="h5">WhatsApp automático: em breve</h3>
          <p class="muted mx-auto" style="max-width:460px">Confirmação, lembretes, parabéns com vale-presente, pós-atendimento e aviso de retorno
            saindo sozinhos do <b>seu</b> WhatsApp. Estamos preparando e a DuoTech te avisa quando lançar.<br><br>
            Enquanto isso, use a aba <b>Para enviar hoje</b>: as mensagens já vêm prontas, é só tocar em Enviar.</p>
        </div>`;
        return;
      }
      c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-robot"></i></div>
          <h3 class="h5">WhatsApp automático é do plano Diamante</h3>
          <p class="muted mx-auto" style="max-width:460px">Confirmação na hora do agendamento, lembrete na véspera e no dia, parabéns com vale-presente,
            pós-atendimento e aviso de retorno — tudo saindo sozinho do <b>seu</b> WhatsApp, sem você tocar em nada.</p>
          <a href="#assinatura" class="btn btn-rose"><i class="bi bi-gem me-1"></i>Conhecer o Diamante</a>
        </div>`;
      return;
    }
    let st;
    try { st = await funcao('whatsapp', { acao: 'status', empresa_id: APP.empresa.id }); } catch (e) { st = { estado: 'erro', erro: e.message }; }
    const on = st.estado === 'open';
    const { data: log } = await sb.from('whatsapp_log').select('*').eq('empresa_id', APP.empresa.id).in('modo', ['auto']).order('criado_em', { ascending: false }).limit(20);

    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-phone me-1" style="color:#25D366"></i> Conexão</h3>
            <span class="status-wa ${on ? 'on' : ''}"><span class="pt"></span>${{ open: 'Conectado', close: 'Desconectado', connecting: 'Conectando…', nao_criada: 'Não conectado', sem_servidor: 'Servidor não configurado', erro: 'Erro' }[st.estado] || st.estado}</span></div>
          ${st.estado === 'sem_servidor' ? '<div class="aviso-linha aviso">A DuoTech ainda está ativando o servidor de WhatsApp. Fale com o suporte.</div>' : ''}
          ${st.estado === 'erro' ? `<div class="aviso-linha erro">${esc(st.erro || '')}</div>` : ''}
          <div id="waQr" class="text-center"></div>
          <div class="d-flex flex-wrap gap-2 mt-2">
            ${on ? `<button class="btn btn-soft" id="waTeste"><i class="bi bi-send me-1"></i>Mandar teste</button>
                    <button class="btn btn-ghost" id="waDesc">Desconectar</button>`
                 : st.estado !== 'sem_servidor' ? '<button class="btn btn-wa" id="waConectar"><i class="bi bi-qr-code me-1"></i>Conectar meu WhatsApp</button>' : ''}
          </div>
          <hr>
          <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="waAuto" ${APP.empresa.whatsapp_auto ? 'checked' : ''} ${on ? '' : 'disabled'}>
            <label class="form-check-label fw-600" for="waAuto">Envio automático ligado</label></div>
          <div class="muted small mt-1">Envia entre 8h e 20h, com intervalo entre as mensagens. Confira os textos na aba Modelos.</div>
        </div></div>
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-shield-check me-1" style="color:var(--rose)"></i> Para não ter o número bloqueado</h3></div>
          <ul class="small mb-0 ps-3">
            <li>Use o WhatsApp do studio (de preferência <b>WhatsApp Business</b>).</li>
            <li>O sistema só manda mensagens para <b>suas clientes</b>, sobre <b>horários marcados</b> — nunca propaganda em massa.</li>
            <li>Peça para as clientes salvarem seu número (quem salva quase nunca denuncia).</li>
            <li>O celular precisa ficar com internet; se desconectar, é só ler o QR de novo.</li>
          </ul>
        </div>
        <div class="card-db"><div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Últimos envios automáticos</h3></div>
          <div class="lista">${(log || []).map(l => `<div class="item"><i class="bi ${l.ok ? 'bi-check-circle-fill' : 'bi-x-circle-fill'}" style="color:${l.ok ? 'var(--ok)' : 'var(--bad)'}"></i>
            <div class="corpo"><div class="t">${(TIPOS[l.tipo] || [l.tipo])[0]} · ${foneBonito(l.telefone)}</div><div class="s">${new Date(l.criado_em).toLocaleString('pt-BR')}${l.erro ? ' · ' + esc(l.erro) : ''}</div></div></div>`).join('') || '<div class="vazio py-2">Nenhum envio ainda.</div>'}</div>
        </div></div>
      </div>`;

    const bc = $('#waConectar');
    if (bc) bc.onclick = async () => {
      carregando(bc, true, 'Gerando QR...');
      try {
        const r = await funcao('whatsapp', { acao: 'conectar', empresa_id: APP.empresa.id });
        if (r.estado === 'open') return abrir();
        $('#waQr').innerHTML = r.qr ? `<img src="${r.qr.startsWith('data:') ? r.qr : 'data:image/png;base64,' + r.qr}" style="width:240px;max-width:100%;border-radius:16px;box-shadow:var(--shadow)" alt="QR Code">
          <p class="small muted mt-2">No celular do studio: WhatsApp → <b>⋮</b> ou <b>Configurações</b> → <b>Aparelhos conectados</b> → <b>Conectar aparelho</b> → leia o QR.</p>`
          : '<div class="aviso-linha aviso">Não veio o QR. Toque em Conectar de novo.</div>';
        clearInterval(poll);
        let n = 0;
        poll = setInterval(async () => {
          n++;
          const s = await funcao('whatsapp', { acao: 'status', empresa_id: APP.empresa.id }).catch(() => ({}));
          if (s.estado === 'open') { clearInterval(poll); toast('WhatsApp conectado! ✅', 'ok'); abrir(); }
          if (n > 60) clearInterval(poll);
        }, 3000);
      } catch (e) { toast(erroPt(e), 'erro'); }
      carregando(bc, false);
    };
    const bt = $('#waTeste');
    if (bt) bt.onclick = async () => { carregando(bt, true, 'Enviando...'); try { await funcao('whatsapp', { acao: 'teste', empresa_id: APP.empresa.id }); toast('Teste enviado para o WhatsApp do studio!', 'ok'); } catch (e) { toast(erroPt(e), 'erro'); } carregando(bt, false); };
    const bd = $('#waDesc');
    if (bd) bd.onclick = async () => { if (!confirm('Desconectar o WhatsApp do sistema? O envio automático para.')) return; await funcao('whatsapp', { acao: 'desconectar', empresa_id: APP.empresa.id }).catch(() => {}); await APP.recarregarEmpresa(); abrir(); };
    $('#waAuto').onchange = async (e) => { await APP.salvarEmpresa({ whatsapp_auto: e.target.checked }); };
  }

  // =================================================================
  //  ASSISTENTE IA (Diamante) — responde as clientes no WhatsApp do studio
  // =================================================================
  async function ia(c) {
    const { data: cfg } = await sb.from('plataforma_config').select('pro_liberado').eq('id', 1).maybeSingle();
    const liberado = cfg && cfg.pro_liberado;
    if (!APP.temRecurso('whatsapp_auto') || !liberado) {
      c.innerHTML = `
        <div class="card-db em-breve">
          <div class="bola"><i class="bi bi-stars"></i></div>
          <h3 class="h5">Assistente IA no WhatsApp${liberado ? ' é do plano Diamante' : ': em breve'}</h3>
          <p class="muted mx-auto" style="max-width:480px">Uma assistente que responde suas clientes no WhatsApp 24 horas: preços, duração dos serviços,
            horários livres, endereço e o link para agendar. Quando a cliente pede para falar com você, ela avisa e sai da conversa.</p>
          ${liberado ? '<a href="#assinatura" class="btn btn-rose"><i class="bi bi-gem me-1"></i>Conhecer o Diamante</a>' : '<p class="small muted mb-0">A DuoTech te avisa quando lançar. 💖</p>'}
        </div>`;
      return;
    }
    const e = APP.empresa;
    const { data: conv } = await sb.from('ia_conversas').select('*').eq('empresa_id', e.id).neq('telefone', 'simulador').order('criado_em', { ascending: false }).limit(120);
    const porTel = {};
    (conv || []).forEach(m => { (porTel[m.telefone] = porTel[m.telefone] || []).push(m); });
    const tels = Object.keys(porTel);
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-5">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-stars me-1" style="color:var(--rose)"></i> Assistente IA</h3></div>
            <p class="small muted">Responde dúvidas das clientes no seu WhatsApp (o mesmo conectado na aba <b>Automático</b>). Ela <b>não marca</b> horário sozinha:
              mostra os horários livres e manda o seu link para a cliente confirmar. Se você responder a conversa, ela fica quietinha por 3 horas.</p>
            <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="iaAtivo" ${e.ia_ativo ? 'checked' : ''}>
              <label class="form-check-label" for="iaAtivo"><b>Assistente ligada</b></label></div>
            <label class="form-label">Quando responder</label>
            <select class="form-select mb-3" id="iaModo">
              <option value="sempre" ${e.ia_modo === 'sempre' ? 'selected' : ''}>Sempre (24 horas)</option>
              <option value="fora_horario" ${e.ia_modo === 'fora_horario' ? 'selected' : ''}>Só fora do meu horário de atendimento</option></select>
            <label class="form-label">O que ela precisa saber (opcional)</label>
            <textarea class="form-control mb-1" id="iaInstr" rows="5" maxlength="1500" placeholder="Ex.: Não atendo gestantes no laser. Tenho estacionamento na frente. Aceito cartão em até 3x. Falo de um jeito bem carinhoso.">${esc(e.ia_instrucoes || '')}</textarea>
            <div class="muted small mb-3">Serviços, preços, horários, endereço e regras do sinal ela já sabe sozinha.</div>
            <button class="btn btn-rose w-100" id="iaSalvar">Salvar</button>
          </div>
        </div>
        <div class="col-lg-7">
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-chat-dots me-1" style="color:var(--rose)"></i> Testar como cliente</h3>
              <button class="btn btn-ghost btn-sm" id="iaLimpar">Limpar</button></div>
            <div class="ia-chat" id="iaChat"><div class="muted small text-center">Escreva como se fosse uma cliente. Ex.: "quanto custa a henna? tem horário sábado?"</div></div>
            <div class="input-group mt-2"><input class="form-control" id="iaTxt" placeholder="Mensagem da cliente..." maxlength="500">
              <button class="btn btn-rose" id="iaEnviar"><i class="bi bi-send"></i></button></div>
            <div class="muted small mt-1">O teste não envia nada no WhatsApp. Cada resposta usa a IA (custo baixo por mensagem, pago pela DuoTech).</div>
          </div>
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-clock-history me-1" style="color:var(--rose)"></i> Conversas recentes</h3></div>
            ${tels.length ? tels.slice(0, 12).map(t => { const ms = porTel[t]; const u = ms[0];
              return `<details class="mb-2"><summary><b>${esc(u.nome || D.foneBonito(t))}</b> <span class="muted small">· ${D.dataBR(u.criado_em)} ${D.horaBR(u.criado_em)} · ${ms.length} msg</span></summary>
                <div class="ia-chat mt-2">${ms.slice().reverse().map(m => `<div class="ia-msg ${m.papel}">${esc(m.texto)}</div>`).join('')}</div>
                <a class="btn btn-wa btn-sm mt-2" target="_blank" rel="noopener" href="${D.linkWa(t)}"><i class="bi bi-whatsapp me-1"></i>Abrir conversa</a></details>`; }).join('')
              : '<div class="vazio py-3"><i class="bi bi-chat-heart"></i>Nenhuma conversa ainda.</div>'}
          </div>
        </div>
      </div>`;
    $('#iaSalvar').onclick = async () => {
      await APP.salvarEmpresa({ ia_ativo: $('#iaAtivo').checked, ia_modo: $('#iaModo').value, ia_instrucoes: $('#iaInstr').value.trim() || null });
      if ($('#iaAtivo').checked) funcao('whatsapp', { acao: 'ia_webhook', empresa_id: e.id }).catch(() => {});   // liga o aviso de mensagens na Evolution
    };
    let hist = [];
    const chat = $('#iaChat');
    const add = (papel, texto) => { if (!hist.length) chat.innerHTML = ''; chat.insertAdjacentHTML('beforeend', `<div class="ia-msg ${papel}">${esc(texto)}</div>`); chat.scrollTop = chat.scrollHeight; };
    const enviar = async () => {
      const t = $('#iaTxt').value.trim(); if (!t) return;
      add('cliente', t); hist.push({ papel: 'cliente', texto: t }); $('#iaTxt').value = '';
      const b = $('#iaEnviar'); carregando(b, true, '');
      try {
        const r = await funcao('whatsapp-ia', { acao: 'simular', empresa_id: e.id, historico: hist.slice(-10), instrucoes: $('#iaInstr').value.trim() || null });
        if (r.erro) throw new Error(r.erro);
        add('ia', r.resposta); hist.push({ papel: 'ia', texto: r.resposta });
      } catch (err) { add('studio', '⚠️ ' + (err.message || 'Não consegui responder agora.')); }
      carregando(b, false);
    };
    $('#iaEnviar').onclick = enviar;
    $('#iaTxt').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); enviar(); } };
    $('#iaLimpar').onclick = () => { hist = []; chat.innerHTML = '<div class="muted small text-center">Conversa limpa.</div>'; };
  }
})();
