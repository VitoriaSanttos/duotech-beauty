// =====================================================================
//  Personalizar — logo, foto da profissional e cores do studio
//  Com prévia ao vivo de como a cliente vê o link de agendamento.
// =====================================================================
(function () {
  const D = window.DB;
  const { $, $$, esc, moeda, toast, erroPt, carregando } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.aparencia = { titulo: 'Personalizar', fn: pagina };

  const PALETAS = [
    ['#B76E79', '#C9A45C', 'Rosé'], ['#8E6C8A', '#D4AF7A', 'Lavanda'], ['#C07B5E', '#E0B48A', 'Terracota'],
    ['#4A2530', '#C9A45C', 'Vinho'], ['#6B8F71', '#D8B26E', 'Sálvia'], ['#2F3E46', '#CBA35C', 'Grafite'],
    ['#D46A92', '#F2C14E', 'Pink'], ['#9C6B53', '#E8C39E', 'Nude'], ['#1F1F1F', '#C9A45C', 'Preto e ouro'],
    ['#3E6E8E', '#E4B363', 'Azul'], ['#A0526D', '#F0B6C4', 'Rosa chá'], ['#5B4B8A', '#9ADBD0', 'Uva'],
  ];

  // estilos do link de agendamento (1.14)
  const TEMAS = [
    ['classico', 'Clássico', 'Claro, com a cor do studio na capa', ['#FBF6F3', '#FFFFFF', 'var(--rose)']],
    ['luxo', 'Luxo', 'Preto e dourado, letra elegante', ['#141112', '#1E1A1B', '#D4AF6A']],
    ['rosa', 'Rosa delicado', 'Fofo, arredondado, serviços com foto', ['#FFF4F6', '#FBE3EB', 'var(--rose)']],
  ];
  let APP, cor1, cor2, original, tema;

  async function pagina(box, app) {
    APP = app;
    const e = APP.empresa;
    cor1 = e.cor_principal; cor2 = e.cor_destaque; tema = e.tema_link || 'classico';
    original = [cor1, cor2];

    box.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-7">
          <!-- IMAGENS -->
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-image me-1" style="color:var(--rose)"></i> Logo e foto</h3></div>
            <div class="row g-3">
              <div class="col-6">
                <div class="upload-box" id="boxLogo">
                  <div class="upload-prev quadrado" id="prevLogo"></div>
                  <div class="fw-600" style="color:var(--plum)">Logo do studio</div>
                  <div class="muted small mb-2">PNG com fundo transparente fica lindo</div>
                  <div class="d-flex gap-2 justify-content-center">
                    <label class="btn btn-soft btn-sm"><i class="bi bi-upload me-1"></i><span id="txtLogo">Enviar</span><input type="file" id="fLogo" accept="image/*" hidden></label>
                    <button class="btn btn-ghost btn-sm d-none" id="tirarLogo" title="Remover"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
              <div class="col-6">
                <div class="upload-box" id="boxFoto">
                  <div class="upload-prev redondo" id="prevFoto"></div>
                  <div class="fw-600" style="color:var(--plum)">Sua foto</div>
                  <div class="muted small mb-2">Rosto bem iluminado, de frente</div>
                  <div class="d-flex gap-2 justify-content-center">
                    <label class="btn btn-soft btn-sm"><i class="bi bi-camera me-1"></i><span id="txtFoto">Enviar</span><input type="file" id="fFoto" accept="image/*" hidden></label>
                    <button class="btn btn-ghost btn-sm d-none" id="tirarFoto" title="Remover"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
            </div>
            <p class="muted small mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>Com as duas, o link mostra a logo com a sua foto no cantinho. Só com uma, mostra a que tiver.</p>
          </div>

          <!-- CORES -->
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-palette me-1" style="color:var(--rose)"></i> Cores</h3>
              <button class="btn btn-soft btn-sm d-none" id="btnCoresLogo"><i class="bi bi-magic me-1"></i>Usar as cores da logo</button></div>
            <div class="paletas" id="paletas">
              ${PALETAS.map(([a, b, n]) => `<button type="button" class="paleta" data-a="${a}" data-b="${b}">
                <span class="bolas"><span style="background:${a}"></span><span style="background:${b}"></span></span><span class="n">${n}</span></button>`).join('')}
            </div>
            <div id="sugestoesLogo" class="d-none mt-3">
              <div class="form-label">Tiradas da sua logo</div>
              <div class="paletas" id="paletasLogo"></div>
            </div>
            <div class="row g-3 mt-1">
              <div class="col-6">
                <label class="form-label" for="c1">Cor principal</label>
                <div class="cor-campo"><input type="color" id="c1"><input class="form-control" id="c1t" maxlength="7"></div>
                <div class="muted small mt-1">Capa, botões e destaques</div>
              </div>
              <div class="col-6">
                <label class="form-label" for="c2">Cor de detalhe</label>
                <div class="cor-campo"><input type="color" id="c2"><input class="form-control" id="c2t" maxlength="7"></div>
                <div class="muted small mt-1">Brilhos e enfeites</div>
              </div>
            </div>
            <div id="avisoContraste" class="aviso-linha aviso mt-3 d-none"></div>
            <div class="d-flex gap-2 justify-content-end mt-3">
              <button class="btn btn-ghost" id="btnDesfazer" disabled>Desfazer</button>
              <button class="btn btn-rose" id="btnSalvarCores"><i class="bi bi-check2 me-1"></i>Salvar cores</button>
            </div>
          </div>

          <!-- ESTILO DO LINK -->
          <div class="card-db">
            <div class="card-titulo"><h3><i class="bi bi-brush me-1" style="color:var(--rose)"></i> Estilo do link</h3></div>
            <div class="temas" id="temas">${TEMAS.map(([k, n, d, c]) => `<button type="button" class="tema-op" data-t="${k}">
              <span class="tema-mini" style="background:${c[0]}"><i style="background:${c[2]}"></i><b style="background:${c[1]}"></b><b style="background:${c[1]}"></b></span>
              <span class="n">${n}</span><span class="d">${d}</span></button>`).join('')}</div>
            <a class="small d-inline-block mt-2" id="verTema" target="_blank" rel="noopener" href="#"><i class="bi bi-box-arrow-up-right me-1"></i>Ver este estilo no meu link</a>
            <hr class="my-3">
            <div class="fw-600 mb-1" style="color:var(--plum)">Sobre mim <span class="muted small fw-normal">(aparece no topo do link)</span></div>
            <textarea class="form-control mb-2" id="sobreTxt" rows="2" maxlength="300" placeholder="Ex.: Designer de sobrancelhas há 6 anos, apaixonada por realçar a beleza natural de cada cliente."></textarea>
            <label class="form-label" for="sobreSelos">Destaques (até 3, separados por vírgula)</label>
            <input class="form-control" id="sobreSelos" maxlength="80" placeholder="Ex.: 6 anos de experiência, Certificada, Atendo com hora marcada">
            <div class="d-flex justify-content-end mt-3"><button class="btn btn-rose" id="btnSalvarEstilo"><i class="bi bi-check2 me-1"></i>Salvar estilo</button></div>
          </div>
        </div>

        <!-- PRÉVIA -->
        <div class="col-lg-5"><div class="previa-col">
          <div class="previa-titulo"><i class="bi bi-phone me-1"></i> Como a cliente vê</div>
          <div class="celular"><div class="tela" id="previa"></div></div>
          <a class="btn btn-ghost w-100 mt-3" href="${esc(APP.linkAgendamento())}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right me-1"></i>Abrir meu link de verdade</a>
        </div></div>
      </div>`;

    $('#c1').value = cor1; $('#c2').value = cor2;
    $('#c1t').value = cor1.toUpperCase(); $('#c2t').value = cor2.toUpperCase();
    desenharImagens();
    aplicar();

    // paletas
    const escolher = (a, b) => { cor1 = a; cor2 = b; sincronizar(); aplicar(); };
    $('#paletas').onclick = (ev) => { const p = ev.target.closest('.paleta'); if (p) escolher(p.dataset.a, p.dataset.b); };
    $('#paletasLogo').onclick = (ev) => { const p = ev.target.closest('.paleta'); if (p) escolher(p.dataset.a, p.dataset.b); };
    // seletores
    $('#c1').oninput = () => { cor1 = $('#c1').value; sincronizar(); aplicar(); };
    $('#c2').oninput = () => { cor2 = $('#c2').value; sincronizar(); aplicar(); };
    const digitou = (campo, qual) => {
      let v = campo.value.trim(); if (!v.startsWith('#')) v = '#' + v;
      if (/^#[0-9a-f]{6}$/i.test(v)) { if (qual === 1) cor1 = v; else cor2 = v; sincronizar(campo); aplicar(); }
    };
    $('#c1t').oninput = (ev) => digitou(ev.target, 1);
    $('#c2t').oninput = (ev) => digitou(ev.target, 2);

    $('#btnDesfazer').onclick = () => { [cor1, cor2] = original; sincronizar(); aplicar(); };
    $('#btnSalvarCores').onclick = async () => {
      const btn = $('#btnSalvarCores'); carregando(btn, true, 'Salvando...');
      const ok = await APP.salvarEmpresa({ cor_principal: cor1, cor_destaque: cor2 });
      if (ok) original = [cor1, cor2];
      carregando(btn, false); aplicar();
    };

    // imagens
    $('#fLogo').onchange = (ev) => enviar(ev.target, 'logo');
    $('#fFoto').onchange = (ev) => enviar(ev.target, 'foto');
    $('#tirarLogo').onclick = async () => { if (confirm('Remover a logo?')) { await APP.salvarEmpresa({ logo_url: null }); desenharImagens(); aplicar(); } };
    $('#tirarFoto').onclick = async () => { if (confirm('Remover sua foto?')) { await APP.salvarEmpresa({ foto_url: null }); desenharImagens(); aplicar(); } };
    $('#btnCoresLogo').onclick = sugerirDaLogo;

    // estilo do link + sobre mim
    $('#sobreTxt').value = APP.empresa.sobre_texto || '';
    $('#sobreSelos').value = (APP.empresa.sobre_selos || []).join(', ');
    $('#temas').onclick = (ev) => { const b = ev.target.closest('.tema-op'); if (b) { tema = b.dataset.t; aplicar(); } };
    $('#btnSalvarEstilo').onclick = async () => {
      const selos = $('#sobreSelos').value.split(',').map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 30));
      if (selos.length > 3) return toast('Coloque no máximo 3 destaques.', 'erro');
      const btn = $('#btnSalvarEstilo'); carregando(btn, true, 'Salvando...');
      await APP.salvarEmpresa({ tema_link: tema, sobre_texto: $('#sobreTxt').value.trim() || null, sobre_selos: selos.length ? selos : null });
      carregando(btn, false); aplicar();
    };

    // saiu sem salvar? volta as cores salvas
    return () => { const e2 = APP.empresa; D.aplicarCores(e2.cor_principal, e2.cor_destaque); };
  }

  function sincronizar(exceto) {
    $('#c1').value = cor1; $('#c2').value = cor2;
    if (exceto !== $('#c1t')) $('#c1t').value = cor1.toUpperCase();
    if (exceto !== $('#c2t')) $('#c2t').value = cor2.toUpperCase();
  }

  // ---------------------------------------------------------------
  function desenharImagens() {
    const e = APP.empresa;
    const pl = $('#prevLogo'), pf = $('#prevFoto');
    pl.style.backgroundImage = e.logo_url ? `${D.cssUrl(e.logo_url)}` : '';
    pl.innerHTML = e.logo_url ? '' : '<i class="bi bi-shop"></i>';
    pf.style.backgroundImage = e.foto_url ? `${D.cssUrl(e.foto_url)}` : '';
    pf.innerHTML = e.foto_url ? '' : '<i class="bi bi-person"></i>';
    $('#txtLogo').textContent = e.logo_url ? 'Trocar' : 'Enviar';
    $('#txtFoto').textContent = e.foto_url ? 'Trocar' : 'Enviar';
    $('#tirarLogo').classList.toggle('d-none', !e.logo_url);
    $('#tirarFoto').classList.toggle('d-none', !e.foto_url);
    $('#btnCoresLogo').classList.toggle('d-none', !e.logo_url);
  }

  async function enviar(input, tipo) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type)) return toast('Escolha uma imagem (JPG, PNG ou WEBP).', 'erro');
    if (f.size > 15 * 1024 * 1024) return toast('Imagem muito grande (máx. 15 MB).', 'erro');
    // sua foto: você escolhe o enquadramento (aparece redonda no link)
    let arquivo = f;
    if (tipo === 'foto' && window.RECORTE) {
      const b = await window.RECORTE.abrir(f, { titulo: 'Enquadrar sua foto', redondo: true, tamanho: 600 });
      if (!b) return;
      arquivo = new File([b], 'foto.webp', { type: 'image/webp' });
    }
    const box = tipo === 'logo' ? $('#boxLogo') : $('#boxFoto');
    box.classList.add('enviando');
    try {
      const url = await APP.enviarImagem(arquivo, tipo, tipo === 'foto' ? { quadrado: 600 } : { max: 600 });
      await APP.salvarEmpresa(tipo === 'logo' ? { logo_url: url } : { foto_url: url });
      desenharImagens(); aplicar();
      if (tipo === 'logo') { toast('Logo salva! Quer usar as cores dela? ✨', 'ok'); sugerirDaLogo(); }
    } catch (e) { toast(erroPt(e), 'erro'); }
    box.classList.remove('enviando');
  }

  // ---------------------------------------------------------------
  //  cores da logo: pega as cores mais marcantes da imagem
  // ---------------------------------------------------------------
  async function sugerirDaLogo() {
    const url = APP.empresa.logo_url; if (!url) return;
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = erro; i.src = url + (url.includes('?') ? '&' : '?') + 'c=' + Date.now(); });
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, 64, 64);
      const px = cx.getImageData(0, 0, 64, 64).data;
      const baldes = {};
      for (let i = 0; i < px.length; i += 4) {
        const [r, g, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
        if (a < 200) continue;
        const [h, s, l] = hsl(r, g, b);
        if (l > 0.93 || l < 0.06) continue;               // ignora branco e preto quase puros
        const k = `${Math.round(h / 20)}-${Math.round(s * 4)}-${Math.round(l * 5)}`;
        const bk = baldes[k] || (baldes[k] = { n: 0, r: 0, g: 0, b: 0, s });
        bk.n++; bk.r += r; bk.g += g; bk.b += b;
      }
      const cores = Object.values(baldes).map(b => ({ n: b.n * (0.4 + b.s), hex: hex(b.r / b.n, b.g / b.n, b.b / b.n) }))
        .sort((a, b) => b.n - a.n).map(c => c.hex);
      const unicas = [];
      cores.forEach(c => { if (unicas.every(u => distancia(u, c) > 60)) unicas.push(c); });
      if (!unicas.length) return toast('Não achei cores marcantes na logo (ela é preto e branco?). Escolha uma combinação pronta.', 'info');
      const principal = legivel(unicas[0]);
      const combos = [[principal, unicas[1] || '#C9A45C'], [legivel(unicas[1] || unicas[0]), unicas[0]], [principal, '#C9A45C']]
        .filter((c, i, arr) => arr.findIndex(x => x[0] === c[0] && x[1] === c[1]) === i);
      $('#paletasLogo').innerHTML = combos.map(([a, b], i) => `<button type="button" class="paleta" data-a="${a}" data-b="${b}">
        <span class="bolas"><span style="background:${a}"></span><span style="background:${b}"></span></span><span class="n">Da logo ${i + 1}</span></button>`).join('');
      $('#sugestoesLogo').classList.remove('d-none');
    } catch (e) { toast('Não consegui ler as cores da logo.', 'erro'); }
  }

  // ---------------------------------------------------------------
  //  cores: contas
  // ---------------------------------------------------------------
  const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
    }
    return [h, s, l];
  }
  const distancia = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  function luminancia(h) {
    return rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  const contrasteBranco = (h) => 1.05 / (luminancia(h) + 0.05);
  // escurece até o texto branco ficar legível
  function legivel(h) {
    let [r, g, b] = rgb(h), n = 0;
    while (contrasteBranco(hex(r, g, b)) < 3 && n < 30) { r *= 0.93; g *= 0.93; b *= 0.93; n++; }
    return hex(r, g, b);
  }

  // ---------------------------------------------------------------
  //  aplica no painel + prévia
  // ---------------------------------------------------------------
  function aplicar() {
    D.aplicarCores(cor1, cor2);
    $$('.paleta').forEach(p => p.classList.toggle('ativo', p.dataset.a.toLowerCase() === cor1.toLowerCase() && p.dataset.b.toLowerCase() === cor2.toLowerCase()));
    $('#btnDesfazer').disabled = cor1 === original[0] && cor2 === original[1];

    const c = contrasteBranco(cor1);
    const av = $('#avisoContraste');
    if (c < 3) {
      av.classList.remove('d-none');
      av.innerHTML = `<i class="bi bi-exclamation-triangle me-1"></i>Essa cor principal é clara demais: o texto branco da capa e dos botões fica difícil de ler.
        <button type="button" class="btn btn-link btn-sm p-0 ms-1 align-baseline" id="corrigir">Escurecer um pouco</button>`;
      $('#corrigir').onclick = () => { cor1 = legivel(cor1); sincronizar(); aplicar(); };
    } else av.classList.add('d-none');

    desenharPrevia();
  }

  function desenharPrevia() {
    const e = APP.empresa;
    $$('.tema-op').forEach(b => b.classList.toggle('ativo', b.dataset.t === tema));
    $('#verTema').href = `${APP.linkAgendamento()}?tema=${tema}`;
    $('#previa').className = 'tela pv-tema-' + tema;
    const servs = [['Design de sobrancelha', '40 min', 50], ['Brow lamination', '1h', 150]];
    const logo = e.logo_url
      ? `<div class="pv-logo" style="background-image:${D.cssUrl(e.logo_url)}">${e.foto_url ? `<span class="pv-foto" style="background-image:${D.cssUrl(e.foto_url)}"></span>` : ''}</div>`
      : e.foto_url ? `<div class="pv-logo pv-redondo" style="background-image:${D.cssUrl(e.foto_url)}"></div>`
      : `<div class="pv-logo" style="color:${cor1}">${esc((e.nome || '?')[0].toUpperCase())}</div>`;
    $('#previa').innerHTML = `
      <div class="pv-capa" style="background:radial-gradient(260px 130px at 90% 0%, color-mix(in srgb, ${cor2} 45%, transparent), transparent 60%), linear-gradient(160deg, ${cor1}, color-mix(in srgb, ${cor1} 55%, #4A2530))">
        ${logo}
        <div class="pv-nome">${esc(e.nome)}</div>
        <div class="pv-sub">${esc(e.profissional || '')}</div>
        <div class="pv-chips"><span><i class="bi bi-whatsapp"></i> WhatsApp</span><span><i class="bi bi-instagram"></i> Instagram</span></div>
      </div>
      <div class="pv-miolo">
        <div class="pv-etapas"><span style="background:${cor1}">1</span> Serviço <i></i><span>2</span><i></i><span>3</span></div>
        ${servs.map(([n, d, p]) => `<div class="pv-serv"><div class="pv-cap" style="background:linear-gradient(135deg, ${cor1}, color-mix(in srgb, ${cor1} 45%, white))"><i class="bi bi-stars"></i></div>
          <div class="flex-grow-1"><div class="t">${n}</div><div class="m"><span>${d}</span><b style="color:${cor1}">${moeda(p)}</b></div></div></div>`).join('')}
        <div class="pv-horas">${['09:00', '09:30', '10:30', '14:00'].map((h, i) => `<span style="${i === 1 ? `background:${cor1};color:#fff;border-color:${cor1}` : ''}">${h}</span>`).join('')}</div>
        <div class="pv-botao" style="background:${cor1};box-shadow:0 8px 18px -8px ${cor1}">Confirmar agendamento</div>
      </div>`;
  }
})();
