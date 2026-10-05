// =====================================================================
//  Importar clientes — planilha (CSV), contatos do celular (.vcf) ou
//  lista colada. Mostra a prévia, não repete WhatsApp já cadastrado.  (1.15)
// =====================================================================
(function () {
  const D = window.DB;
  const { sb, $, esc, toast, erroPt, carregando, foneBonito } = D;

  const LIMITE = 3000;
  const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  // ---------- leitura ----------
  function separador(linha) {
    const c = { ';': 0, ',': 0, '\t': 0 };
    for (const ch of linha) if (ch in c) c[ch]++;
    return Object.entries(c).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : null;
  }
  // divide uma linha CSV respeitando aspas
  function campos(linha, sep) {
    if (!sep) return [linha];
    const out = []; let cur = '', q = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') { if (q && linha[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(x => x.trim());
  }
  function data(t) {
    t = String(t || '').trim();
    let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) return valida(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return valida(`${m[1]}-${m[2]}-${m[3]}`);
    return null;
  }
  function valida(iso) {
    const d = new Date(iso + 'T12:00:00');
    // confere se o dia existe (31/02 não vira 03/03) e se já passou
    return !isNaN(d) && D.isoLocal(d) === iso && d.getFullYear() > 1900 && d < new Date() ? iso : null;
  }
  const pareceFone = (t) => D.soNumeros(t).length >= 8 && /^[\d\s()+.-]+$/.test(String(t).trim());

  // planilha ou lista colada → [{nome, whatsapp, nascimento, email, observacoes}]
  function lerTabela(texto) {
    const linhas = texto.replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (!linhas.length) return [];
    const sep = separador(linhas[0]) || separador(linhas[1] || '');
    const cab = campos(linhas[0], sep).map(semAcento);
    const idx = (...nomes) => cab.findIndex(c => nomes.some(n => c.includes(n)));
    const col = { nome: idx('nome', 'cliente', 'name'), fone: idx('whats', 'telefone', 'celular', 'fone', 'phone', 'contato'),
      nasc: idx('nasc', 'aniver', 'birth'), email: idx('email', 'e-mail'), obs: idx('obs', 'anota', 'nota') };
    const temCab = col.nome >= 0 || col.fone >= 0;
    return linhas.slice(temCab ? 1 : 0).map(l => {
      const f = campos(l, temCab ? sep : (separador(l) || sep));   // lista colada: cada linha pode usar um separador
      if (temCab) return { nome: f[col.nome] || '', whatsapp: f[col.fone] || '', nascimento: f[col.nasc] || '', email: f[col.email] || '', observacoes: f[col.obs] || '' };
      // sem cabeçalho: adivinha pelo jeito de cada campo
      const r = { nome: '', whatsapp: '', nascimento: '', email: '', observacoes: '' };
      f.forEach(v => {
        if (!r.whatsapp && pareceFone(v)) r.whatsapp = v;
        else if (!r.nascimento && data(v)) r.nascimento = v;
        else if (!r.email && /@/.test(v)) r.email = v;
        else if (!r.nome && v) r.nome = v;
      });
      return r;
    });
  }
  // contatos do celular (.vcf)
  function lerVcf(texto) {
    return texto.replace(/\r/g, '').replace(/\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).map(bloco => {
      const linha = (re) => (bloco.match(re) || [])[1] || '';
      return { nome: linha(/\nFN[^:\n]*:(.+)/i) || linha(/\nN[^:\n]*:(.+)/i).split(';').filter(Boolean).reverse().join(' '),
        whatsapp: linha(/\nTEL[^:\n]*:(.+)/i), nascimento: linha(/\nBDAY[^:\n]*:(.+)/i), email: linha(/\nEMAIL[^:\n]*:(.+)/i), observacoes: '' };
    });
  }

  // limpa e confere cada linha
  function preparar(brutas, ddd, existentes) {
    const vistos = new Set(), ok = [], erros = [];
    let repetidas = 0, jaTem = 0;
    brutas.slice(0, LIMITE).forEach((r, i) => {
      const nome = String(r.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      let wa = D.foneLimpo(r.whatsapp || '');
      if (wa && (wa.length === 8 || wa.length === 9) && ddd) wa = ddd + wa;
      if (!nome && !wa) return;
      if (!nome) return erros.push({ linha: i + 1, motivo: 'sem nome', r });
      if (wa && !(wa.length === 10 || wa.length === 11)) return erros.push({ linha: i + 1, motivo: 'WhatsApp inválido', r });
      if (wa && vistos.has(wa)) { repetidas++; return; }
      if (wa && existentes.has(wa)) { jaTem++; return; }
      if (wa) vistos.add(wa);
      ok.push({ nome, whatsapp: wa || null, nascimento: data(r.nascimento), email: /@/.test(r.email || '') ? String(r.email).trim().slice(0, 120) : null,
        observacoes: String(r.observacoes || '').trim().slice(0, 500) || null });
    });
    return { ok, erros, repetidas, jaTem, cortadas: Math.max(0, brutas.length - LIMITE) };
  }

  // ---------- tela ----------
  async function abrir(app, depois) {
    if (!$('#mImportar')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mImportar" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable modal-lg"></div></div>');
    $('#mImportar .modal-dialog').innerHTML = `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-upload me-1" style="color:var(--rose)"></i>Importar clientes</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <p class="muted small">Traga as clientes que você já tem, de uma vez. Quem já está cadastrada (mesmo WhatsApp) não é repetida.</p>
          <div class="imp-opcoes">
            <label class="imp-op"><i class="bi bi-file-earmark-spreadsheet"></i><b>Planilha</b><span>Excel ou Google Planilhas salvos como <b>CSV</b></span><input type="file" id="impArq" accept=".csv,.txt,text/csv,text/plain" hidden></label>
            <label class="imp-op"><i class="bi bi-person-lines-fill"></i><b>Contatos do celular</b><span>Arquivo <b>.vcf</b> exportado da agenda</span><input type="file" id="impVcf" accept=".vcf,text/vcard,text/x-vcard" hidden></label>
          </div>
          <details class="mt-3"><summary class="small fw-600" style="color:var(--plum);cursor:pointer">Ou cole uma lista</summary>
            <textarea class="form-control mt-2" id="impTexto" rows="5" placeholder="Uma cliente por linha. Ex.:&#10;Juliana Martins; (16) 99999-1234; 12/05/1992&#10;Priscila Souza, 16 98888-5678"></textarea>
            <button type="button" class="btn btn-soft btn-sm mt-2" id="impLer">Ler lista</button></details>
          <div class="row g-2 mt-2 align-items-end">
            <div class="col-auto"><label class="form-label mb-1" for="impDdd">DDD para números sem DDD</label>
              <input class="form-control" id="impDdd" maxlength="2" inputmode="numeric" style="width:90px" value="${esc(D.foneLimpo(app.empresa.whatsapp || '').slice(0, 2))}"></div>
            <div class="col small muted">Dica do Excel: <b>Arquivo → Salvar como → CSV</b>. No Google Planilhas: <b>Arquivo → Fazer download → CSV</b>. A 1ª linha pode ter os títulos (Nome, WhatsApp, Aniversário, E-mail, Observações).</div>
          </div>
          <div id="impPrevia" class="mt-3"></div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button type="button" class="btn btn-rose" id="impSalvar" disabled><i class="bi bi-check2 me-1"></i>Importar</button></div>
      </div>`;
    const m = bootstrap.Modal.getOrCreateInstance('#mImportar');
    let brutas = [], pronto = null;

    const { data: ja } = await sb.from('clientes').select('whatsapp').eq('empresa_id', app.empresa.id).not('whatsapp', 'is', null);
    const existentes = new Set((ja || []).map(c => c.whatsapp));

    const previa = () => {
      const ddd = D.soNumeros($('#impDdd').value).slice(0, 2);
      pronto = preparar(brutas, ddd.length === 2 ? ddd : '', existentes);
      const { ok, erros, repetidas, jaTem, cortadas } = pronto;
      $('#impSalvar').disabled = !ok.length;
      $('#impSalvar').innerHTML = `<i class="bi bi-check2 me-1"></i>Importar ${ok.length} cliente(s)`;
      $('#impPrevia').innerHTML = !brutas.length ? '' : `
        <div class="imp-resumo">
          <span class="ok"><b>${ok.length}</b> para importar</span>
          ${jaTem ? `<span><b>${jaTem}</b> já cadastradas</span>` : ''}
          ${repetidas ? `<span><b>${repetidas}</b> repetidas no arquivo</span>` : ''}
          ${erros.length ? `<span class="bad"><b>${erros.length}</b> com problema</span>` : ''}
          ${cortadas ? `<span class="bad">só as ${LIMITE} primeiras</span>` : ''}
        </div>
        ${ok.length ? `<div class="table-responsive mt-2" style="max-height:260px"><table class="table table-sm small mb-0"><thead><tr><th>Nome</th><th>WhatsApp</th><th>Aniversário</th></tr></thead><tbody>
          ${ok.slice(0, 50).map(c => `<tr><td>${esc(c.nome)}</td><td>${c.whatsapp ? esc(foneBonito(c.whatsapp)) : '<span class="muted">sem WhatsApp</span>'}</td><td>${c.nascimento ? D.dataBR(c.nascimento) : ''}</td></tr>`).join('')}
          ${ok.length > 50 ? `<tr><td colspan="3" class="muted">e mais ${ok.length - 50}…</td></tr>` : ''}</tbody></table></div>` : ''}
        ${erros.length ? `<details class="mt-2"><summary class="small text-danger">Ver as ${erros.length} linha(s) com problema</summary><ul class="small mt-1">
          ${erros.slice(0, 30).map(e => `<li>Linha ${e.linha}: ${esc(e.motivo)} (${esc(e.r.nome || '')} ${esc(e.r.whatsapp || '')})</li>`).join('')}</ul></details>` : ''}`;
    };
    const lerArquivo = async (input, vcf) => {
      const f = input.files[0]; input.value = '';
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) return toast('Arquivo muito grande (máx. 5 MB).', 'erro');
      let texto = await f.text();
      if (texto.includes('�')) texto = new TextDecoder('windows-1252').decode(await f.arrayBuffer());   // CSV do Excel antigo
      brutas = vcf || /BEGIN:VCARD/i.test(texto) ? lerVcf(texto) : lerTabela(texto);
      if (!brutas.length) toast('Não achei clientes nesse arquivo.', 'erro');
      previa();
    };
    $('#impArq').onchange = (e) => lerArquivo(e.target, false);
    $('#impVcf').onchange = (e) => lerArquivo(e.target, true);
    $('#impLer').onclick = () => { brutas = lerTabela($('#impTexto').value); if (!brutas.length) toast('Cole pelo menos uma cliente.', 'info'); previa(); };
    $('#impDdd').oninput = () => { if (brutas.length) previa(); };
    $('#impSalvar').onclick = async () => {
      if (!pronto || !pronto.ok.length) return;
      const btn = $('#impSalvar'); carregando(btn, true, 'Importando...');
      let feitas = 0;
      try {
        for (let i = 0; i < pronto.ok.length; i += 200) {
          const lote = pronto.ok.slice(i, i + 200).map(c => ({ ...c, empresa_id: app.empresa.id, origem: 'importado' }));
          const { error } = await sb.from('clientes').upsert(lote, { onConflict: 'empresa_id,whatsapp', ignoreDuplicates: true });
          if (error) throw error;
          feitas += lote.length;
        }
        m.hide(); toast(`${feitas} cliente(s) importada(s)! 💖`, 'ok'); depois && depois();
      } catch (e) { toast((feitas ? `${feitas} importadas, mas parou: ` : '') + erroPt(e), 'erro'); }
      carregando(btn, false);
    };
    m.show();
  }

  window.IMPORTAR = { abrir, _lerTabela: lerTabela, _lerVcf: lerVcf, _preparar: preparar };
})();
