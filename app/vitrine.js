// =====================================================================
//  Vitrine do link — Galeria (antes e depois) · Avaliações · Horário relâmpago   (Lote 5)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, linkWa, dataBR } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.vitrine = { titulo: 'Vitrine do link', fn: pagina };

  let APP, aba = 'galeria';
  const pn = (n) => (n || '').split(' ')[0];

  // modal simples reaproveitável (Bootstrap)
  function modal(id, titulo, corpo, rodape) {
    let el = document.getElementById(id);
    if (el) { bootstrap.Modal.getInstance(el)?.dispose(); el.remove(); }
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title">${titulo}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">${corpo}</div>
        ${rodape ? `<div class="modal-footer">${rodape}</div>` : ''}
      </div></div></div>`);
    el = document.getElementById(id);
    const m = new bootstrap.Modal(el); m.show();
    return m;
  }

  async function pagina(box, app) {
    APP = app;
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    aba = q.get('aba') || aba;
    box.innerHTML = `
      <div class="abas" id="vtAbas">
        <button data-a="galeria"><i class="bi bi-images me-1"></i>Galeria</button>
        <button data-a="avaliacoes"><i class="bi bi-star me-1"></i>Avaliações</button>
        <button data-a="relampago"><i class="bi bi-lightning-charge me-1"></i>Relâmpago</button>
      </div>
      <div id="vtConteudo"></div>`;
    $('#vtAbas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.a; history.replaceState(null, '', '#vitrine?aba=' + aba); abrir(); } };
    await abrir();
  }

  async function abrir() {
    $$('#vtAbas button').forEach(b => b.classList.toggle('ativo', b.dataset.a === aba));
    const c = $('#vtConteudo');
    c.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
    try { await ({ galeria, avaliacoes, relampago }[aba])(c); }
    catch (e) { c.innerHTML = `<div class="card-db vazio"><i class="bi bi-wifi-off"></i>${esc(erroPt(e))}</div>`; }
  }

  // =================================================================
  //  GALERIA
  // =================================================================
  async function galeria(c) {
    const [rg, rs] = await Promise.all([
      sb.from('galeria').select('*').eq('empresa_id', APP.empresa.id).order('ordem').order('criado_em', { ascending: false }),
      sb.from('servicos').select('id, nome').eq('empresa_id', APP.empresa.id).eq('ativo', true).order('nome'),
    ]);
    if (rg.error) throw rg.error;
    const fotos = rg.data || [], servs = rs.data || [];
    c.innerHTML = `
      <div class="faixa"><i class="bi bi-images ic"></i><div class="txt">As fotos aparecem no seu link em <b>"Nossos trabalhos"</b>.
        Com a foto do <b>antes</b>, a cliente vê a transformação. Ligue a foto a um serviço e aparece o botão <b>Agendar</b>.</div>
        <button class="btn btn-rose btn-sm" id="gNova"><i class="bi bi-plus-lg me-1"></i>Foto</button></div>
      ${fotos.length ? `<div class="gal-painel">${fotos.map(f => `
        <div class="gal-card">
          <div class="gal-foto" style="background-image:${D.cssUrl(f.foto_url)}">${f.antes_url ? '<span class="gal-tag">antes e depois</span>' : ''}</div>
          <div class="gal-info"><div class="small text-truncate">${esc(f.legenda || '')}${f.servico_id ? `<span class="muted"> · ${esc(servs.find(s => s.id === f.servico_id)?.nome || '')}</span>` : ''}</div>
            <div class="d-flex gap-1">
              <button class="btn btn-ghost btn-icon btn-sm" title="Primeira da lista" data-topo="${f.id}"><i class="bi bi-arrow-up-circle"></i></button>
              <button class="btn btn-ghost btn-icon btn-sm" title="Editar" data-edit="${f.id}"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-ghost btn-icon btn-sm text-danger" title="Apagar" data-del="${f.id}"><i class="bi bi-trash"></i></button>
            </div></div>
        </div>`).join('')}</div>`
      : '<div class="card-db vazio"><i class="bi bi-camera"></i>Nenhuma foto ainda. Mostre seus melhores trabalhos! ✨</div>'}`;
    $('#gNova').onclick = () => editarFoto(null, servs);
    $$('[data-edit]', c).forEach(b => b.onclick = () => editarFoto(fotos.find(f => f.id === b.dataset.edit), servs));
    $$('[data-del]', c).forEach(b => b.onclick = async () => {
      if (!confirm('Apagar esta foto da galeria?')) return;
      const { error } = await sb.from('galeria').delete().eq('id', b.dataset.del);
      if (error) return toast(erroPt(error), 'erro');
      toast('Foto apagada.', 'ok'); abrir();
    });
    $$('[data-topo]', c).forEach(b => b.onclick = async () => {
      const menor = Math.min(0, ...fotos.map(f => f.ordem || 0)) - 1;
      const { error } = await sb.from('galeria').update({ ordem: menor }).eq('id', b.dataset.topo);
      if (error) return toast(erroPt(error), 'erro');
      abrir();
    });
  }

  function editarFoto(f, servs) {
    let depois = null, antes = null, tirarAntes = false;
    const m = modal('mGal', f ? 'Editar foto' : 'Nova foto', `
      <div class="row g-2 mb-3">
        <div class="col-6"><label class="form-label">Depois (resultado) *</label>
          <label class="gal-up" id="upDepois" style="${f ? `background-image:${D.cssUrl(f.foto_url)}` : ''}"><input type="file" accept="image/*" hidden id="fDepois"><span>${f ? '' : '<i class="bi bi-camera"></i>Escolher'}</span></label>
          <a href="#" class="small ${f ? '' : 'd-none'}" id="ajDepois"><i class="bi bi-crop me-1"></i>Ajustar foto</a></div>
        <div class="col-6"><label class="form-label">Antes (opcional)</label>
          <label class="gal-up" id="upAntes" style="${f?.antes_url ? `background-image:${D.cssUrl(f.antes_url)}` : ''}"><input type="file" accept="image/*" hidden id="fAntes"><span>${f?.antes_url ? '' : '<i class="bi bi-camera"></i>Escolher'}</span></label>
          <a href="#" class="small ${f?.antes_url ? '' : 'd-none'}" id="ajAntes"><i class="bi bi-crop me-1"></i>Ajustar foto</a>
          ${f?.antes_url ? '<a href="#" class="small text-danger d-block" id="tirarAntes">tirar o antes</a>' : ''}</div>
      </div>
      <label class="form-label">Legenda (opcional)</label>
      <input class="form-control mb-3" id="gLeg" maxlength="120" value="${esc(f?.legenda || '')}" placeholder="Ex.: Brow lamination + henna">
      <label class="form-label">Serviço (mostra o botão Agendar)</label>
      <select class="form-select" id="gServ"><option value="">— nenhum —</option>${servs.map(s => `<option value="${s.id}" ${f?.servico_id === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
      <div class="muted small mt-2"><i class="bi bi-shield-check me-1"></i>Use só fotos com autorização da cliente.</div>`,
      '<button class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-rose" id="gSalvar">Salvar</button>');
    // 1.38: toda foto passa pelo enquadrar (quadrado, igual aparece na vitrine do link)
    const slot = (inp, lab, aj, titulo, atual, set) => {
      let fonte = atual;   // arquivo novo ou foto que já está salva
      const enquadrar = async (orig) => {
        const b = await window.RECORTE.abrir(orig, { titulo, tamanho: 1200 });
        if (!b) return;
        const arq = new File([b], 'galeria.webp', { type: 'image/webp' });
        fonte = arq; set(arq);
        $(lab).style.backgroundImage = `${D.cssUrl(URL.createObjectURL(arq))}`; $(lab + ' span').innerHTML = '';
        $(aj).classList.remove('d-none');
      };
      $(inp).onchange = (ev) => { const a = ev.target.files[0]; ev.target.value = ''; if (a) { fonte = a; enquadrar(a); } };
      $(aj).onclick = (ev) => { ev.preventDefault(); if (fonte) enquadrar(fonte); };
    };
    slot('#fDepois', '#upDepois', '#ajDepois', 'Enquadrar a foto do resultado', f?.foto_url || null, (a) => { depois = a; });
    slot('#fAntes', '#upAntes', '#ajAntes', 'Enquadrar a foto do antes', f?.antes_url || null, (a) => { antes = a; tirarAntes = false; });
    const ta = $('#tirarAntes'); if (ta) ta.onclick = (ev) => { ev.preventDefault(); tirarAntes = true; antes = null; $('#upAntes').style.backgroundImage = ''; $('#upAntes span').innerHTML = '<i class="bi bi-camera"></i>Escolher'; $('#ajAntes').classList.add('d-none'); ta.remove(); };
    $('#gSalvar').onclick = async () => {
      if (!f && !depois) return toast('Escolha a foto do resultado.', 'erro');
      const b = $('#gSalvar'); carregando(b, true, 'Enviando...');
      try {
        const dados = { empresa_id: APP.empresa.id, legenda: $('#gLeg').value.trim() || null, servico_id: $('#gServ').value || null };
        if (depois) dados.foto_url = await APP.enviarImagem(depois, 'galeria', { max: 1200 });
        if (antes) dados.antes_url = await APP.enviarImagem(antes, 'galeria-antes', { max: 1200 });
        if (tirarAntes) dados.antes_url = null;
        const r = f ? await sb.from('galeria').update(dados).eq('id', f.id) : await sb.from('galeria').insert(dados);
        if (r.error) throw r.error;
        toast('Foto salva! ✨', 'ok'); m.hide(); abrir();
      } catch (e) { toast(erroPt(e), 'erro'); carregando(b, false); }
    };
  }

  // =================================================================
  //  AVALIAÇÕES
  // =================================================================
  async function avaliacoes(c) {
    const { data, error } = await sb.from('avaliacoes').select('*').eq('empresa_id', APP.empresa.id).order('criado_em', { ascending: false }).limit(200);
    if (error) throw error;
    const l = data || [];
    const media = l.length ? l.reduce((s, a) => s + a.nota, 0) / l.length : 0;
    const dist = [5, 4, 3, 2, 1].map(n => [n, l.filter(a => a.nota === n).length]);
    const e = APP.empresa;
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-4">
          <div class="card-db text-center">
            <div class="nota-grande">${l.length ? media.toFixed(1).replace('.', ',') : '—'}</div>
            <div style="color:var(--gold);font-size:1.3rem;letter-spacing:.1em">${'★'.repeat(Math.round(media))}${'☆'.repeat(5 - Math.round(media))}</div>
            <div class="muted small mb-3">${l.length} avaliação(ões)</div>
            ${dist.map(([n, q]) => `<div class="d-flex align-items-center gap-2 small mb-1"><span style="width:14px">${n}</span><i class="bi bi-star-fill" style="color:var(--gold)"></i>
              <div class="barra-h flex-grow-1 m-0"><span style="width:${l.length ? q / l.length * 100 : 0}%"></span></div><span class="muted" style="width:22px">${q}</span></div>`).join('')}
          </div>
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-google me-1" style="color:var(--rose)"></i> Avaliação no Google</h3></div>
            <p class="small muted">Quem dá 4 ou 5 estrelas é convidada a avaliar você no Google também.</p>
            <label class="form-label">Seu link de avaliação do Google</label>
            <input class="form-control mb-2" id="avGoogle" value="${esc(e.google_avaliacao_url || '')}" placeholder="https://g.page/r/.../review">
            <details class="small mb-3"><summary style="color:var(--rose)">Como pegar esse link?</summary>
              <ol class="mt-2 ps-3 mb-0"><li>Abra o <b>Perfil da Empresa no Google</b> (pesquise o nome do studio logada na sua conta Google).</li>
                <li>Toque em <b>Pedir avaliações</b> (ou "Ler avaliações" → "Receber mais avaliações").</li><li>Copie o link e cole aqui.</li></ol></details>
            <div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" id="avNoLink" ${e.avaliacoes_no_link ? 'checked' : ''}>
              <label class="form-check-label" for="avNoLink">Mostrar nota e comentários no meu link</label></div>
            <button class="btn btn-rose w-100" id="avSalvar">Salvar</button>
          </div>
        </div>
        <div class="col-lg-8"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-chat-heart me-1" style="color:var(--rose)"></i> O que as clientes disseram</h3></div>
          <p class="small muted">Ao concluir um atendimento, toque em <b>Pedir avaliação</b>: a cliente recebe um link no WhatsApp e avalia em 1 toque, sem entrar na conta. Também dá para pedir depois: abra o horário concluído na Agenda.</p>
          <div class="lista">${l.map(a => `
            <div class="item align-items-start">
              <div class="corpo"><div class="t"><span style="color:var(--gold)">${'★'.repeat(a.nota)}${'☆'.repeat(5 - a.nota)}</span> · ${esc(a.nome || 'Cliente')}</div>
                ${a.comentario ? `<div class="small my-1">“${esc(a.comentario)}”</div>` : ''}
                <div class="s">${esc(a.servico || '')} · ${dataBR(a.criado_em)}${a.publica ? '' : ' · <b>oculta no link</b>'}</div></div>
              <button class="btn btn-ghost btn-sm" data-pub="${a.id}" data-v="${a.publica ? 0 : 1}" title="${a.publica ? 'Ocultar do link' : 'Mostrar no link'}">
                <i class="bi ${a.publica ? 'bi-eye' : 'bi-eye-slash'}"></i></button>
            </div>`).join('') || '<div class="vazio py-3"><i class="bi bi-star"></i>Ainda sem avaliações. Elas chegam depois dos atendimentos concluídos.</div>'}</div>
        </div></div>
      </div>`;
    $('#avSalvar').onclick = async () => {
      const url = $('#avGoogle').value.trim();
      if (url && !/^https?:\/\//i.test(url)) return toast('O link precisa começar com https://', 'erro');
      await APP.salvarEmpresa({ google_avaliacao_url: url || null, avaliacoes_no_link: $('#avNoLink').checked });
    };
    $$('[data-pub]', c).forEach(b => b.onclick = async () => {
      const { error } = await sb.from('avaliacoes').update({ publica: b.dataset.v === '1' }).eq('id', b.dataset.pub);
      if (error) return toast(erroPt(error), 'erro');
      abrir();
    });
  }

  // =================================================================
  //  HORÁRIO RELÂMPAGO
  // =================================================================
  async function relampago(c) {
    const e = APP.empresa;
    const [rs, rr] = await Promise.all([
      sb.from('servicos').select('id, nome, preco, duracao_min').eq('empresa_id', e.id).eq('ativo', true).eq('aparece_no_link', true).order('ordem').order('nome'),
      sb.from('relampago').select('*, servicos(nome, preco), agendamentos(clientes(nome))').eq('empresa_id', e.id)
        .gte('inicio', new Date(Date.now() - 86400000).toISOString()).order('inicio'),
    ]);
    if (rs.error) throw rs.error;
    const servs = rs.data || [], lista = (rr.data || []).filter(r => r.ativo);
    const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return D.isoLocal(d); });
    const nomeDia = (d, i) => i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }).replace('.', '');
    let sel = new Set();
    c.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-lightning-charge-fill me-1" style="color:var(--gold)"></i> Criar horário relâmpago</h3></div>
          <p class="small muted">Sobrou horário vago? Avise que vagou (com ou sem desconto) e divulgue no status do WhatsApp e no Instagram. Aparece em destaque no topo do seu link até alguém pegar.</p>
          ${!e.link_ativo ? '<div class="faixa bad py-2"><i class="bi bi-exclamation-triangle ic"></i><div class="txt">Seu link está desligado (Serviços e horários → Horários).</div></div>' : ''}
          <label class="form-label">Dia</label>
          <div class="filtros flex-wrap mb-3" id="rlDias">${dias.map((d, i) => `<button data-d="${d}" class="${i === 1 ? 'ativo' : ''}">${nomeDia(d, i)}</button>`).join('')}</div>
          <div class="row g-2 mb-3">
            <div class="col-8"><label class="form-label">Serviço</label><select class="form-select" id="rlServ">${servs.map(s => `<option value="${s.id}">${esc(s.nome)} · ${moeda(s.preco)}</option>`).join('')}</select></div>
            <div class="col-4"><label class="form-label">Desconto</label><select class="form-select" id="rlDesc">${[0, 10, 15, 20, 25, 30, 40, 50].map(p => `<option value="${p}" ${p === 0 ? 'selected' : ''}>${p ? p + '%' : 'Sem desconto'}</option>`).join('')}</select></div>
          </div>
          <label class="form-label">Horários livres <span class="muted small">(toque para escolher)</span></label>
          <div id="rlHoras" class="rl-horas"></div>
          <button class="btn btn-rose w-100 mt-3" id="rlCriar" disabled><i class="bi bi-lightning-charge me-1"></i>Criar relâmpago</button>
        </div></div>
        <div class="col-lg-6"><div class="card-db">
          <div class="card-titulo"><h3><i class="bi bi-megaphone me-1" style="color:var(--rose)"></i> No ar agora</h3>
            ${lista.some(r => !r.agendamento_id && new Date(r.inicio) > new Date()) ? '<button class="btn btn-soft btn-sm" id="rlDivulgar"><i class="bi bi-share me-1"></i>Divulgar</button>' : ''}</div>
          <div class="lista">${lista.map(r => {
            const pego = !!r.agendamento_id, passou = new Date(r.inicio) < new Date();
            const final = Number(r.servicos?.preco || 0) * (100 - r.desconto_pct) / 100;
            return `<div class="item">
              <div class="hora" style="color:var(--gold)"><i class="bi bi-lightning-charge-fill"></i></div>
              <div class="corpo"><div class="t">${new Date(r.inicio).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })} às ${D.horaBR(r.inicio)} · ${esc(r.servicos?.nome || '')}</div>
                <div class="s">${r.desconto_pct > 0 ? `-${r.desconto_pct}%` : 'sem desconto'} · ${moeda(final)} ${pego ? `· <b style="color:var(--ok)">pego por ${esc(pn(r.agendamentos?.clientes?.nome || 'cliente'))}</b>` : passou ? '· passou' : '· disponível'}</div></div>
              ${!pego ? `<button class="btn btn-ghost btn-sm text-danger" data-tirar="${r.id}" title="Tirar do ar"><i class="bi bi-x-lg"></i></button>` : ''}
            </div>`; }).join('') || '<div class="vazio py-3"><i class="bi bi-lightning"></i>Nenhum horário relâmpago no ar.</div>'}</div>
        </div></div>
      </div>`;

    let dia = dias[1];
    const carregarHoras = async () => {
      sel = new Set(); $('#rlCriar').disabled = true;
      const box = $('#rlHoras'); box.innerHTML = '<div class="esqueleto" style="height:60px"></div>';
      if (!servs.length) { box.innerHTML = '<div class="muted small">Cadastre serviços que aparecem no link.</div>'; return; }
      const { data, error } = await sb.rpc('link_horarios', { p_slug: e.slug, p_servico: $('#rlServ').value, p_data: dia, p_ignorar: null });
      if (error) { box.innerHTML = `<div class="muted small">${esc(erroPt(error))}</div>`; return; }
      const ja = new Set(lista.filter(r => r.servico_id === $('#rlServ').value).map(r => new Date(r.inicio).getTime()));
      const horas = (data || []).filter(t => !ja.has(new Date(t).getTime()));
      box.innerHTML = horas.length ? horas.map(t => `<button type="button" class="hora-rl" data-t="${t}">${D.horaBR(t)}</button>`).join('')
        : '<div class="muted small">Sem horários livres para esse serviço nesse dia.</div>';
      $$('[data-t]', box).forEach(b => b.onclick = () => {
        b.classList.toggle('ativo'); b.classList.contains('ativo') ? sel.add(b.dataset.t) : sel.delete(b.dataset.t);
        $('#rlCriar').disabled = !sel.size;
        $('#rlCriar').innerHTML = `<i class="bi bi-lightning-charge me-1"></i>Criar ${sel.size || ''} relâmpago${sel.size > 1 ? 's' : ''}`;
      });
    };
    $('#rlDias').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; dia = b.dataset.d; $$('#rlDias button').forEach(x => x.classList.toggle('ativo', x === b)); carregarHoras(); };
    $('#rlServ').onchange = carregarHoras;
    carregarHoras();
    $('#rlCriar').onclick = async () => {
      const b = $('#rlCriar'); carregando(b, true, 'Criando...');
      const linhas = [...sel].map(t => ({ empresa_id: e.id, servico_id: $('#rlServ').value, inicio: t, desconto_pct: Number($('#rlDesc').value) }));
      const { error } = await sb.from('relampago').insert(linhas);
      if (error) { carregando(b, false); return toast(erroPt(error), 'erro'); }
      toast('Relâmpago no ar! ⚡ Agora divulgue.', 'ok'); await abrir();
      const d = $('#rlDivulgar'); if (d) d.click();
    };
    $$('[data-tirar]', c).forEach(b => b.onclick = async () => {
      const { error } = await sb.from('relampago').update({ ativo: false }).eq('id', b.dataset.tirar);
      if (error) return toast(erroPt(error), 'erro');
      toast('Tirado do ar.', 'ok'); abrir();
    });
    const dv = $('#rlDivulgar'); if (dv) dv.onclick = () => divulgar(lista.filter(r => !r.agendamento_id && new Date(r.inicio) > new Date()));
  }

  function divulgar(lista) {
    const link = APP.linkAgendamento();
    const linhas = lista.map(r => {
      const d = new Date(r.inicio); const hoje = new Date();
      const amanha = new Date(); amanha.setDate(hoje.getDate() + 1);
      const quando = d.toDateString() === hoje.toDateString() ? 'Hoje' : d.toDateString() === amanha.toDateString() ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
      const final = Number(r.servicos?.preco || 0) * (100 - r.desconto_pct) / 100;
      return r.desconto_pct > 0 ? `⚡ ${quando} ${D.horaBR(r.inicio)} · ${r.servicos?.nome} por ${moeda(final)} (-${r.desconto_pct}%)`
        : `✨ ${quando} ${D.horaBR(r.inicio)} · ${r.servicos?.nome}`;
    });
    const comDesc = lista.some(r => r.desconto_pct > 0);
    const texto = comDesc ? `⚡ HORÁRIO RELÂMPAGO ⚡\n\nVagou horário aqui no ${APP.empresa.nome}, com desconto:\n\n${linhas.join('\n')}\n\nQuem pegar primeiro leva 💖 Agende em: ${link}`
      : `✨ VAGOU HORÁRIO ✨\n\nAbriu vaga aqui no ${APP.empresa.nome}:\n\n${linhas.join('\n')}\n\nQuem pegar primeiro leva 💖 Agende em: ${link}`;
    const m = modal('mDiv', 'Divulgar relâmpago', `
      <textarea class="form-control mb-3" id="dvTxt" rows="9">${esc(texto)}</textarea>
      <div class="d-grid gap-2">
        <button class="btn btn-soft" id="dvCopiar"><i class="bi bi-clipboard me-1"></i>Copiar texto (status, Instagram, grupos)</button>
        <a class="btn btn-wa" id="dvWa" target="_blank" rel="noopener"><i class="bi bi-whatsapp me-1"></i>Enviar no WhatsApp</a>
        ${navigator.share ? '<button class="btn btn-rose" id="dvShare"><i class="bi bi-share me-1"></i>Compartilhar</button>' : ''}
      </div>
      <p class="small muted mt-3 mb-0"><b>Dica:</b> cole no <b>status do WhatsApp</b> e nos stories com o link. Relâmpago de hoje à tarde anunciado de manhã costuma voar.</p>`);
    const txt = () => $('#dvTxt').value;
    $('#dvWa').onclick = () => { $('#dvWa').href = 'https://wa.me/?text=' + encodeURIComponent(txt()); };
    $('#dvCopiar').onclick = async () => { try { await navigator.clipboard.writeText(txt()); toast('Texto copiado!', 'ok'); } catch (e) { toast('Selecione e copie o texto.', 'info'); } };
    const sh = $('#dvShare'); if (sh) sh.onclick = () => navigator.share({ text: txt() }).catch(() => {});
    return m;
  }
})();
