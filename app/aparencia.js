/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a tela "Personalizar" do painel (/app, endereço #aparencia). Nela a
 * profissional deixa o link de agendamento com a cara do studio:
 * - envia a LOGO do studio e a SUA FOTO (upload de imagem);
 * - escolhe as CORES (paletas prontas, seletor de cor, código #RRGGBB ou
 *   cores tiradas automaticamente da logo);
 * - escolhe o ESTILO do link (Clássico, Luxo, Rosa delicado) e escreve o
 *   "Sobre mim" com até 3 destaques.
 * À direita fica uma PRÉVIA: um celular desenhado mostrando como a cliente
 * vai ver o link, que muda na hora a cada escolha.
 *
 * O que ele usa:
 * - Colunas do studio (tabela empresas): cor_principal, cor_destaque,
 *   logo_url, foto_url, tema_link, sobre_texto, sobre_selos. Tudo é gravado
 *   com APP.salvarEmpresa (app/app.js).
 * - APP.enviarImagem (app/app.js): diminui a imagem, converte para WEBP e
 *   faz o UPLOAD para o "Storage" do Supabase (pasta de arquivos "fotos"),
 *   devolvendo o endereço público da imagem.
 * - window.RECORTE (app/recorte.js): janela para enquadrar a foto redonda.
 * - D.aplicarCores (js/base.js): troca as cores do painel inteiro. Lá dentro
 *   ela usa corSegura, que só aceita cor no formato #RRGGBB; qualquer coisa
 *   estranha volta para a cor padrão. Isso protege a tela (e a página da
 *   cliente) de um valor errado ou malicioso gravado no banco.
 * - D.cssUrl (js/base.js): coloca o endereço da imagem num url("...") seguro
 *   para usar como fundo.
 *
 * Como se registra: window.PAGINAS_APP.aparencia = { titulo, fn: pagina }.
 * O app/app.js chama pagina(caixa, APP) quando o endereço vira #aparencia.
 *
 * Mapa das seções:
 * - PALETAS e TEMAS ........... combinações prontas e estilos do link
 * - pagina() .................. desenha a tela e liga todos os botões
 * - sincronizar() ............. deixa os campos de cor iguais às variáveis
 * - desenharImagens() / enviar()  logo e foto (upload)
 * - sugerirDaLogo() ........... descobre as cores marcantes da logo
 * - contas de cor ............. rgb, hex, hsl, contraste, legivel
 * - aplicar() / desenharPrevia()  aplica as cores e redesenha a prévia
 */
// =====================================================================
//  Personalizar — logo, foto da profissional e cores do studio
//  Com prévia ao vivo de como a cliente vê o link de agendamento.
// =====================================================================
// IIFE: tudo aqui dentro fica fechado neste arquivo (veja js/base.js).
(function () {
  const D = window.DB;
  const { $, $$, esc, moeda, toast, erroPt, carregando } = D;

  // Registra a tela: endereço #aparencia, título "Personalizar".
  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.aparencia = { titulo: 'Personalizar', fn: pagina };

  // PALETAS: combinações prontas, cada uma [cor principal, cor de detalhe, nome].
  // As cores estão em "hexadecimal": # + 2 letras de vermelho + 2 de verde +
  // 2 de azul, de 00 (nada) a FF (máximo). Ex.: #B76E79 é o rosé padrão.
  const PALETAS = [
    ['#B76E79', '#C9A45C', 'Rosé'], ['#8E6C8A', '#D4AF7A', 'Lavanda'], ['#C07B5E', '#E0B48A', 'Terracota'],
    ['#4A2530', '#C9A45C', 'Vinho'], ['#6B8F71', '#D8B26E', 'Sálvia'], ['#2F3E46', '#CBA35C', 'Grafite'],
    ['#D46A92', '#F2C14E', 'Pink'], ['#9C6B53', '#E8C39E', 'Nude'], ['#1F1F1F', '#C9A45C', 'Preto e ouro'],
    ['#3E6E8E', '#E4B363', 'Azul'], ['#A0526D', '#F0B6C4', 'Rosa chá'], ['#5B4B8A', '#9ADBD0', 'Uva'],
  ];

  // TEMAS: cada estilo é [chave gravada no banco, nome, descrição,
  // [fundo, cartão, destaque]]; as 3 cores do fim só desenham a miniatura.
  // estilos do link de agendamento (1.14)
  const TEMAS = [
    ['classico', 'Clássico', 'Claro, com a cor do studio na capa', ['#FBF6F3', '#FFFFFF', 'var(--rose)']],
    ['luxo', 'Luxo', 'Preto e dourado, letra elegante', ['#141112', '#1E1A1B', '#D4AF6A']],
    ['rosa', 'Rosa delicado', 'Fofo, arredondado, serviços com foto', ['#FFF4F6', '#FBE3EB', 'var(--rose)']],
  ];
  // Variáveis da tela: cor1/cor2 = cores que estão sendo escolhidas agora;
  // original = as cores salvas (para o botão Desfazer); tema = estilo escolhido.
  let APP, cor1, cor2, original, tema;

  // pagina(box, app): desenha a tela inteira e liga os botões.
  // Recebe a caixa da tela e o APP. Devolve uma função de limpeza (no fim).
  async function pagina(box, app) {
    APP = app;
    const e = APP.empresa;
    // Começa com o que está salvo no studio. "|| 'classico'": se não tiver
    // estilo salvo, usa o Clássico.
    cor1 = e.cor_principal; cor2 = e.cor_destaque; tema = e.tema_link || 'classico';
    original = [cor1, cor2];

    // Desenha a tela: cartão Logo e foto (com os botões de enviar escondidos
    // dentro de <label>, que é o jeito de deixar o "escolher arquivo" bonito),
    // cartão Cores (paletas prontas, sugestões da logo, os dois seletores e o
    // aviso de contraste), cartão Estilo do link + Sobre mim e, à direita, a
    // prévia do celular com o botão para abrir o link de verdade.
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

    // Preenche os seletores de cor e as caixinhas de texto com as cores atuais,
    // desenha logo/foto e aplica as cores (que também desenha a prévia).
    $('#c1').value = cor1; $('#c2').value = cor2;
    $('#c1t').value = cor1.toUpperCase(); $('#c2t').value = cor2.toUpperCase();
    desenharImagens();
    aplicar();

    // paletas
    // escolher(a, b): troca as duas cores de uma vez (ao tocar numa paleta).
    // Repare no padrão que se repete na tela toda: muda a variável ->
    // sincronizar() arruma os campos -> aplicar() redesenha. Nada é gravado
    // até tocar em "Salvar cores".
    const escolher = (a, b) => { cor1 = a; cor2 = b; sincronizar(); aplicar(); };
    $('#paletas').onclick = (ev) => { const p = ev.target.closest('.paleta'); if (p) escolher(p.dataset.a, p.dataset.b); };
    $('#paletasLogo').onclick = (ev) => { const p = ev.target.closest('.paleta'); if (p) escolher(p.dataset.a, p.dataset.b); };
    // seletores
    // Os seletores de cor (a bolinha colorida): mudou, troca na hora.
    $('#c1').oninput = () => { cor1 = $('#c1').value; sincronizar(); aplicar(); };
    $('#c2').oninput = () => { cor2 = $('#c2').value; sincronizar(); aplicar(); };
    // digitou(campo, qual): quando a pessoa digita o código da cor.
    // Põe o # se faltar e só aceita quando o código estiver completo (#RRGGBB,
    // 6 letras de 0-9 ou a-f). Enquanto ainda está digitando, não faz nada.
    // Passa o próprio campo para sincronizar(), para não reescrever o que a
    // pessoa está digitando.
    const digitou = (campo, qual) => {
      let v = campo.value.trim(); if (!v.startsWith('#')) v = '#' + v;
      if (/^#[0-9a-f]{6}$/i.test(v)) { if (qual === 1) cor1 = v; else cor2 = v; sincronizar(campo); aplicar(); }
    };
    $('#c1t').oninput = (ev) => digitou(ev.target, 1);
    $('#c2t').oninput = (ev) => digitou(ev.target, 2);

    // Desfazer: volta às cores salvas. [cor1, cor2] = original copia os dois
    // valores da lista de uma vez.
    $('#btnDesfazer').onclick = () => { [cor1, cor2] = original; sincronizar(); aplicar(); };
    // Salvar cores: grava no studio. Se deu certo, as novas viram as "originais".
    $('#btnSalvarCores').onclick = async () => {
      const btn = $('#btnSalvarCores'); carregando(btn, true, 'Salvando...');
      const ok = await APP.salvarEmpresa({ cor_principal: cor1, cor_destaque: cor2 });
      if (ok) original = [cor1, cor2];
      carregando(btn, false); aplicar();
    };

    // imagens
    // Imagens: escolher arquivo chama enviar(); a lixeira apaga o endereço salvo
    // (logo_url/foto_url = null) depois de confirmar.
    $('#fLogo').onchange = (ev) => enviar(ev.target, 'logo');
    $('#fFoto').onchange = (ev) => enviar(ev.target, 'foto');
    $('#tirarLogo').onclick = async () => { if (confirm('Remover a logo?')) { await APP.salvarEmpresa({ logo_url: null }); desenharImagens(); aplicar(); } };
    $('#tirarFoto').onclick = async () => { if (confirm('Remover sua foto?')) { await APP.salvarEmpresa({ foto_url: null }); desenharImagens(); aplicar(); } };
    // "Usar as cores da logo" chama sugerirDaLogo (mais abaixo).
    $('#btnCoresLogo').onclick = sugerirDaLogo;

    // estilo do link + sobre mim
    // Sobre mim: preenche com o que está salvo; os destaques ficam numa lista
    // no banco e aqui aparecem separados por vírgula.
    $('#sobreTxt').value = APP.empresa.sobre_texto || '';
    $('#sobreSelos').value = (APP.empresa.sobre_selos || []).join(', ');
    // Tocar num estilo só muda a prévia; grava em "Salvar estilo".
    $('#temas').onclick = (ev) => { const b = ev.target.closest('.tema-op'); if (b) { tema = b.dataset.t; aplicar(); } };
    // Salvar estilo: separa os destaques pela vírgula, tira espaços, descarta
    // vazios e corta cada um em 30 letras. Mais de 3: avisa e não grava.
    // Texto vazio vira null (sem texto).
    $('#btnSalvarEstilo').onclick = async () => {
      const selos = $('#sobreSelos').value.split(',').map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 30));
      if (selos.length > 3) return toast('Coloque no máximo 3 destaques.', 'erro');
      const btn = $('#btnSalvarEstilo'); carregando(btn, true, 'Salvando...');
      await APP.salvarEmpresa({ tema_link: tema, sobre_texto: $('#sobreTxt').value.trim() || null, sobre_selos: selos.length ? selos : null });
      carregando(btn, false); aplicar();
    };

    // A função devolvida roda quando a pessoa sai da tela. Se ela brincou com
    // as cores e não salvou, o painel volta para as cores salvas.
    // saiu sem salvar? volta as cores salvas
    return () => { const e2 = APP.empresa; D.aplicarCores(e2.cor_principal, e2.cor_destaque); };
  }

  // sincronizar(exceto): copia cor1/cor2 para os seletores e caixas de texto.
  // "exceto" é a caixa que a pessoa está digitando (essa não é tocada).
  function sincronizar(exceto) {
    $('#c1').value = cor1; $('#c2').value = cor2;
    if (exceto !== $('#c1t')) $('#c1t').value = cor1.toUpperCase();
    if (exceto !== $('#c2t')) $('#c2t').value = cor2.toUpperCase();
  }

  // ---------------------------------------------------------------
  // desenharImagens(): mostra a logo e a foto salvas (ou um ícone), troca o
  // texto do botão para "Trocar" e mostra/esconde a lixeira e o botão
  // "Usar as cores da logo" conforme tenha imagem ou não.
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

  // enviar(input, tipo): faz o UPLOAD de uma imagem.
  // Recebe o campo de arquivo e o tipo ('logo' ou 'foto').
  // Caminho: conferir o arquivo -> (foto) enquadrar -> diminuir e enviar
  // para o Storage -> gravar o endereço no studio -> redesenhar.
  async function enviar(input, tipo) {
    // Pega o arquivo e limpa o campo (assim escolher a MESMA imagem de novo
    // também funciona). Sem arquivo (cancelou), não faz nada.
    const f = input.files[0]; input.value = '';
    if (!f) return;
    // Confere: tem que ser imagem e ter no máximo 15 MB
    // (15 * 1024 * 1024 = 15 megabytes contados em bytes).
    if (!/^image\//.test(f.type)) return toast('Escolha uma imagem (JPG, PNG ou WEBP).', 'erro');
    if (f.size > 15 * 1024 * 1024) return toast('Imagem muito grande (máx. 15 MB).', 'erro');
    // sua foto: você escolhe o enquadramento (aparece redonda no link)
    // Na foto, abre a janela de recorte (app/recorte.js) para a pessoa
    // enquadrar o rosto num círculo. Se cancelar (!b), para. O resultado (b)
    // vira um arquivo novo em WEBP, um formato de imagem leve.
    let arquivo = f;
    if (tipo === 'foto' && window.RECORTE) {
      const b = await window.RECORTE.abrir(f, { titulo: 'Enquadrar sua foto', redondo: true, tamanho: 600 });
      if (!b) return;
      arquivo = new File([b], 'foto.webp', { type: 'image/webp' });
    }
    // Enquanto envia, a caixa ganha a classe 'enviando' (aparece carregando).
    const box = tipo === 'logo' ? $('#boxLogo') : $('#boxFoto');
    box.classList.add('enviando');
    try {
      // Envia: a foto vira um quadrado de 600 px; a logo fica com no máximo 600 px.
      // Imagem menor = link abre mais rápido no celular da cliente.
      // Depois grava o endereço recebido no studio. Se for logo, já oferece as
      // cores dela.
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
  // sugerirDaLogo(): descobre as cores marcantes da logo e mostra até 3
  // combinações "Da logo 1, 2, 3".
  // Ideia: diminuir a logo para 64x64 pontinhos (pixels), juntar os pontinhos
  // de cor parecida em "baldes", e ficar com os baldes mais cheios.
  async function sugerirDaLogo() {
    const url = APP.empresa.logo_url; if (!url) return;
    try {
      // Carrega a imagem. crossOrigin = 'anonymous' é necessário para poder LER
      // os pixels de uma imagem que vem de outro endereço (o Storage). O "c=" com
      // a hora no fim do endereço evita pegar uma cópia velha guardada.
      const img = await new Promise((ok, erro) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = erro; i.src = url + (url.includes('?') ? '&' : '?') + 'c=' + Date.now(); });
      // canvas = uma "folha de desenho" invisível. Desenhamos a logo nela em
      // 64x64 e lemos as cores: px é uma lista enorme [R, G, B, A, R, G, B, A...]
      // (4 números por pixel; A = transparência).
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, 64, 64);
      const px = cx.getImageData(0, 0, 64, 64).data;
      // Para cada pixel (de 4 em 4 números): pula os transparentes e os quase
      // branco/preto (não são "a cor" da marca). Converte para HSL (matiz,
      // saturação, luminosidade) e arredonda, para cores parecidas caírem no
      // mesmo balde. Cada balde soma quantos pixels tem e a soma das cores.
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
      // Cor média de cada balde. Os mais cheios vêm primeiro; cores mais vivas
      // (saturação s maior) ganham um empurrãozinho no peso.
      const cores = Object.values(baldes).map(b => ({ n: b.n * (0.4 + b.s), hex: hex(b.r / b.n, b.g / b.n, b.b / b.n) }))
        .sort((a, b) => b.n - a.n).map(c => c.hex);
      // Fica só com cores bem diferentes entre si (distância maior que 60).
      const unicas = [];
      cores.forEach(c => { if (unicas.every(u => distancia(u, c) > 60)) unicas.push(c); });
      if (!unicas.length) return toast('Não achei cores marcantes na logo (ela é preto e branco?). Escolha uma combinação pronta.', 'info');
      // Monta até 3 combinações. A principal passa por legivel(), que escurece a
      // cor até o texto branco dos botões ficar legível. O filter tira
      // combinações repetidas. Depois desenha os botões e mostra a seção.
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
  // rgb('#B76E79') -> [183, 110, 121]: lê os pares de letras do código
  // como números de 0 a 255 (parseInt com base 16).
  const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  // hex(183, 110, 121) -> '#B76E79': o caminho de volta. Math.max/min seguram
  // o valor entre 0 e 255; padStart garante 2 letras (5 vira '05').
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  // hsl(r, g, b): converte para matiz (h, a "cor" no círculo de 0 a 360),
  // saturação (s, de cinza 0 a viva 1) e luminosidade (l, de preto 0 a branco 1).
  // É uma fórmula padrão; não precisa decorar.
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
    }
    return [h, s, l];
  }
  // distancia: quão diferentes são duas cores (distância entre os 3 números).
  const distancia = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  // luminancia: quanto a cor "brilha" para o olho humano (fórmula oficial de
  // acessibilidade WCAG). O verde pesa mais (0.7152) porque o olho é mais
  // sensível a ele.
  function luminancia(h) {
    return rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  // contrasteBranco: quanto o texto BRANCO se destaca sobre a cor.
  // Abaixo de 3, fica difícil de ler (regra de acessibilidade).
  const contrasteBranco = (h) => 1.05 / (luminancia(h) + 0.05);
  // legivel(h): devolve a cor escurecida 7% de cada vez até o contraste chegar
  // a 3 (no máximo 30 vezes, para nunca ficar rodando para sempre).
  // escurece até o texto branco ficar legível
  function legivel(h) {
    let [r, g, b] = rgb(h), n = 0;
    while (contrasteBranco(hex(r, g, b)) < 3 && n < 30) { r *= 0.93; g *= 0.93; b *= 0.93; n++; }
    return hex(r, g, b);
  }

  // ---------------------------------------------------------------
  //  aplica no painel + prévia
  // ---------------------------------------------------------------
  // aplicar(): coloca cor1/cor2 no painel todo (D.aplicarCores, que usa
  // corSegura), marca a paleta escolhida, liga o Desfazer só se mudou algo,
  // mostra o aviso de contraste e redesenha a prévia.
  function aplicar() {
    D.aplicarCores(cor1, cor2);
    $$('.paleta').forEach(p => p.classList.toggle('ativo', p.dataset.a.toLowerCase() === cor1.toLowerCase() && p.dataset.b.toLowerCase() === cor2.toLowerCase()));
    $('#btnDesfazer').disabled = cor1 === original[0] && cor2 === original[1];

    // Se a cor principal é clara demais para texto branco, mostra o aviso com
    // o botão "Escurecer um pouco" (que usa legivel). Senão esconde o aviso.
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

  // desenharPrevia(): desenha o celular de mentirinha com o link da cliente:
  // capa com as cores e a logo, nome do studio, dois serviços de exemplo,
  // horários e o botão "Confirmar agendamento" na cor principal.
  function desenharPrevia() {
    const e = APP.empresa;
    $$('.tema-op').forEach(b => b.classList.toggle('ativo', b.dataset.t === tema));
    // O link "Ver este estilo no meu link" abre o link real com ?tema=... para
    // ver o estilo antes de salvar. A classe pv-tema-... muda o visual da prévia.
    $('#verTema').href = `${APP.linkAgendamento()}?tema=${tema}`;
    $('#previa').className = 'tela pv-tema-' + tema;
    // Serviços de exemplo só para a prévia: [nome, duração, preço].
    const servs = [['Design de sobrancelha', '40 min', 50], ['Brow lamination', '1h', 150]];
    // A "bolinha" do topo: logo (com a foto no cantinho, se tiver as duas),
    // só a foto redonda, ou a primeira letra do nome do studio.
    const logo = e.logo_url
      ? `<div class="pv-logo" style="background-image:${D.cssUrl(e.logo_url)}">${e.foto_url ? `<span class="pv-foto" style="background-image:${D.cssUrl(e.foto_url)}"></span>` : ''}</div>`
      : e.foto_url ? `<div class="pv-logo pv-redondo" style="background-image:${D.cssUrl(e.foto_url)}"></div>`
      : `<div class="pv-logo" style="color:${cor1}">${esc((e.nome || '?')[0].toUpperCase())}</div>`;
    // Monta a prévia. color-mix mistura cores direto no CSS (ex.: a cor
    // principal com um pouco de vinho para o degradê da capa).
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
