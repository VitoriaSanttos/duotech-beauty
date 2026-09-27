// =====================================================================
//  Painel da plataforma (DuoTech) — studios, acessos, planos
// =====================================================================
(async function () {
  const D = window.DB;
  const { sb, $, $$, esc, moeda, toast, erroPt, carregando, dataBR, diasAte, slugify, gerarSenha,
    linkWa, foneBonito, funcao, C } = D;

  const eu = await D.exigirLogin(['super']);
  if (!eu) return;

  $('#versao').textContent = D.VERSAO;
  $('#avatar').textContent = (eu.nome || 'D')[0].toUpperCase();
  $('#nBase').textContent = location.host + '/';

  const mNovo = new bootstrap.Modal('#mNovo');
  const mAcessos = new bootstrap.Modal('#mAcessos');
  const mEditar = new bootstrap.Modal('#mEditar');

  let studios = [];
  let planos = {};
  let filtro = 'todos';
  let editando = null;

  const NOME_SIT = { teste: 'Em teste', ativa: 'Pagando', atrasada: 'Atrasada', bloqueada: 'Bloqueada', cancelada: 'Cancelada' };

  // ---------- carregar ----------
  async function carregar() {
    const [r1, r2, r3] = await Promise.all([
      sb.from('empresas').select('*').order('criado_em', { ascending: false }),
      sb.from('planos').select('*'),
      sb.rpc('resumo_plataforma'),
    ]);
    if (r1.error) return toast(erroPt(r1.error), 'erro');
    studios = r1.data || [];
    (r2.data || []).forEach(p => planos[p.id] = p);
    const k = r3.data || {};
    $('#kAtivas').textContent = k.ativas ?? 0;
    $('#kTeste').textContent = k.teste ?? 0;
    $('#kAtrasadas').textContent = (k.atrasadas ?? 0) + (k.bloqueadas ?? 0);
    $('#kMrr').textContent = moeda(k.mrr);
    render();
  }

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

  function render() {
    const q = $('#busca').value.trim().toLowerCase();
    const lista = studios.filter(e => {
      if (filtro === 'bloqueada' && !['bloqueada', 'cancelada'].includes(e.situacao)) return false;
      if (!['todos', 'bloqueada'].includes(filtro) && e.situacao !== filtro) return false;
      if (!q) return true;
      return [e.nome, e.profissional, e.cidade, e.email, e.slug].some(v => (v || '').toLowerCase().includes(q));
    });

    const box = $('#listaStudios');
    if (!lista.length) {
      box.innerHTML = `<div class="col-12"><div class="card-db vazio"><i class="bi bi-shop"></i>
        ${studios.length ? 'Nenhum studio neste filtro.' : 'Nenhum studio ainda. Crie o primeiro!'}
        ${studios.length ? '' : '<div class="mt-3"><button class="btn btn-rose" data-novo><i class="bi bi-plus-lg me-1"></i> Novo studio</button></div>'}
      </div></div>`;
      return;
    }

    box.innerHTML = lista.map(e => {
      const ini = esc((e.nome || '?').trim()[0].toUpperCase());
      const img = e.logo_url || e.foto_url;
      const logo = img
        ? `style="background-image:url('${esc(img)}');background-color:#fff;background-size:${e.logo_url ? 'contain' : 'cover'};background-repeat:no-repeat;${e.logo_url ? '' : 'border-radius:50%'}"`
        : `style="background:linear-gradient(135deg, ${esc(e.cor_principal)}, ${esc(e.cor_destaque)})"`;
      return `
      <div class="col-md-6 col-xl-4">
        <div class="studio">
          <div class="cab">
            <div class="logo" ${logo}>${img ? '' : ini}</div>
            <div class="flex-grow-1 min-w-0">
              <div class="nome">${esc(e.nome)}</div>
              <div class="link">/${esc(e.slug)}</div>
            </div>
            <span class="selo ${esc(e.situacao)}">${NOME_SIT[e.situacao] || e.situacao}</span>
          </div>
          <div class="info">
            <span><i class="bi bi-gem me-1"></i>${esc(planos[e.plano_id]?.nome || e.plano_id)}</span>
            <span><i class="bi bi-calendar-event me-1"></i>${vencimentoTexto(e)}</span>
            ${e.cidade ? `<span><i class="bi bi-geo-alt me-1"></i>${esc(e.cidade)}</span>` : ''}
            ${e.whatsapp ? `<span><i class="bi bi-whatsapp me-1"></i>${esc(foneBonito(e.whatsapp))}</span>` : ''}
          </div>
          <div class="acoes">
            <button class="btn btn-rose" data-entrar="${e.id}"><i class="bi bi-box-arrow-in-right me-1"></i>Entrar</button>
            <button class="btn btn-soft" data-editar="${e.id}"><i class="bi bi-pencil me-1"></i>Editar</button>
            ${e.whatsapp ? `<a class="btn btn-wa btn-icon" style="flex:0 0 40px" href="${linkWa(e.whatsapp)}" target="_blank" rel="noopener" title="WhatsApp"><i class="bi bi-whatsapp"></i></a>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- ações da tela ----------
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

  $('#busca').oninput = render;
  $('#filtros').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    $$('#filtros button').forEach(x => x.classList.toggle('ativo', x === b));
    filtro = b.dataset.f; render();
  };

  function entrarNoPainel(id) {
    try { localStorage.setItem('duo_empresa', id); } catch (e) {}
    location.href = '/app/?empresa=' + id;
  }

  // ---------- novo studio ----------
  let slugManual = false;
  function abrirNovo() {
    $('#formNovo').reset();
    $('#nSenha').value = gerarSenha();
    $('#nDias').value = 7;
    slugManual = false;
    mNovo.show();
  }
  $('#nNome').oninput = () => { if (!slugManual) $('#nSlug').value = slugify($('#nNome').value); };
  $('#nSlug').oninput = () => { slugManual = true; $('#nSlug').value = slugify($('#nSlug').value).replace(/-$/, ''); };
  $('#nGerar').onclick = () => $('#nSenha').value = gerarSenha();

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
    try {
      const r = await funcao('plataforma', dados);
      mNovo.hide();
      toast('Studio criado! 🎉', 'ok');
      await carregar();
      mostrarAcessos(r.empresa, dados.email, dados.senha);
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  };

  function mostrarAcessos(emp, email, senha) {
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
    $('#txtAcessos').textContent = texto;
    $('#btnWaAcessos').href = linkWa(emp.whatsapp || '', texto);
    $('#btnCopiarAcessos').onclick = async () => {
      try { await navigator.clipboard.writeText(texto); toast('Copiado!', 'ok'); } catch (e) { toast('Não consegui copiar.', 'erro'); }
    };
    mAcessos.show();
  }

  // ---------- editar ----------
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
    $('#ePago').value = e.pago_ate || '';
    $('#eObs').value = e.obs_duotech || '';
    $('#eSenha').value = '';
    mEditar.show();
  }

  const somaDias = (iso, n) => {
    const d = new Date((iso || D.hojeISO()) + 'T12:00:00'); d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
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
      pago_ate: $('#ePago').value || null,
      obs_duotech: $('#eObs').value.trim() || null,
    }).eq('id', editando.id);
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Studio atualizado!', 'ok');
    mEditar.hide();
    carregar();
  };

  $('#btnTrocarSenha').onclick = async () => {
    const senha = $('#eSenha').value.trim();
    if (senha.length < 6) return toast('Digite ou gere uma senha com pelo menos 6 caracteres.', 'erro');
    const btn = $('#btnTrocarSenha'); carregando(btn, true, 'Trocando...');
    try {
      const r = await funcao('plataforma', { acao: 'trocar_senha', empresa_id: editando.id, senha });
      mEditar.hide();
      mostrarAcessos(editando, r.email, senha);
    } catch (e) { toast(erroPt(e), 'erro'); }
    carregando(btn, false);
  };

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

  carregar();
})();
