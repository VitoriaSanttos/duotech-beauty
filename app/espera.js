// =====================================================================
//  Lista de espera — clientes que querem um horário num dia lotado.
//  Elas entram pelo link; quando alguém desmarca, a profissional chama
//  a primeira da fila no WhatsApp com 1 toque.                    (1.13)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, linkWa } = D;
  const pn = (n) => (n || '').split(' ')[0];
  const PER = { qualquer: 'qualquer hora', manha: 'manhã', tarde: 'tarde', noite: 'noite' };
  const diaLongo = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const diaCurto = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

  async function listar(app, dia) {
    let q = sb.from('lista_espera').select('id, data_desejada, periodo, status, servico_nome, avisada_em, criado_em, clientes(id, nome, whatsapp)')
      .eq('empresa_id', app.empresa.id).in('status', ['aguardando', 'avisada']).gte('data_desejada', D.hojeISO())
      .order('data_desejada').order('criado_em');
    if (dia) q = q.eq('data_desejada', dia);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  async function contar(app, dia) {
    let q = sb.from('lista_espera').select('id', { count: 'exact', head: true })
      .eq('empresa_id', app.empresa.id).in('status', ['aguardando', 'avisada']).gte('data_desejada', D.hojeISO());
    if (dia) q = q.eq('data_desejada', dia);
    const { count } = await q;
    return count || 0;
  }

  async function abrir(app, dia) {
    if (!$('#mEspera')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mEspera" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    const m = bootstrap.Modal.getOrCreateInstance('#mEspera');
    const desenhar = async () => {
      let lista;
      try { lista = await listar(app, dia); } catch (e) { return toast(erroPt(e), 'erro'); }
      const grupos = {};
      lista.forEach(l => (grupos[l.data_desejada] = grupos[l.data_desejada] || []).push(l));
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
      const achar = (id) => lista.find(l => l.id === id);
      $$('[data-chamar]').forEach(b => b.onclick = async () => {
        const l = achar(b.dataset.chamar), c = l.clientes;
        const txt = `Oi, ${pn(c.nome)}! 💖 Abriu um horário ${diaLongo(l.data_desejada)} para *${l.servico_nome}*, que você estava esperando. Quer? Me responde aqui ou garante pelo link: ${location.origin}/${app.empresa.slug}`;
        window.open(linkWa(c.whatsapp, txt), '_blank');
        await sb.from('lista_espera').update({ status: 'avisada', avisada_em: new Date().toISOString() }).eq('id', l.id);
        desenhar();
      });
      $$('[data-agendar]').forEach(b => b.onclick = () => {
        const c = achar(b.dataset.agendar).clientes;
        try { sessionStorage.setItem('duo_agendar_cliente', JSON.stringify({ id: c.id, nome: c.nome, whatsapp: c.whatsapp })); } catch (e) {}
        m.hide(); location.hash = '#agenda?novo=1';
      });
      $$('[data-tirar]').forEach(b => b.onclick = async () => {
        if (!confirm('Tirar essa cliente da lista de espera?')) return;
        const { error } = await sb.from('lista_espera').update({ status: 'cancelada' }).eq('id', b.dataset.tirar);
        if (error) return toast(erroPt(error), 'erro');
        desenhar();
      });
      const t = $('#espTodas'); if (t) t.onclick = () => { dia = null; desenhar(); };
    };
    await desenhar();
    m.show();
  }

  window.ESPERA = { abrir, contar };
})();
