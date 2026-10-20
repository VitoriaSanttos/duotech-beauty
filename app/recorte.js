// =====================================================================
//  DuoTech Beauty — enquadrar foto antes de enviar
//  RECORTE.abrir(arquivoOuUrl, { titulo, redondo, tamanho }) → Promise<Blob | null>
//  Arrastar para mover · pinça, rodinha do mouse ou barra para zoom · girar 90°
//  Sai uma foto quadrada (o formato das capas de serviço e da sua foto).
// =====================================================================
/*
 * ---------------------------------------------------------------------
 *  PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------------------------------------------------
 *  É o "enquadrador de fotos". Antes de enviar uma foto (a capa de um
 *  serviço, a foto da profissional, a logo...), abre uma janela onde ela
 *  pode ARRASTAR a foto, dar ZOOM (pinça com dois dedos, rodinha do mouse
 *  ou a barrinha) e GIRAR 90°. No fim, sai uma foto QUADRADA, leve e
 *  bem enquadrada, que é o formato que o sistema usa nas capas.
 *
 *  Onde aparece na tela: na janela "Enquadrar a foto", que surge logo
 *  depois de escolher uma imagem nos cadastros (serviços, perfil...).
 *
 *  Tabelas do banco: NENHUMA. Ele só prepara a imagem; quem chamou é que
 *  envia o arquivo final para o Supabase.
 *
 *  Arquivos que ele usa: window.DB (js/base.js) só para $ (achar elemento)
 *  e toast (aviso rápido). E a biblioteca Bootstrap para a janela (modal).
 *
 *  O que ele oferece: window.RECORTE = { abrir }.
 *  Exemplo de uso: const foto = await RECORTE.abrir(arquivo, { redondo: true });
 *  -> "foto" é a imagem recortada, ou null se ela clicar em Cancelar.
 *
 *  MAPA DO ARQUIVO
 *    1. carregar()  -> abre a foto escolhida (arquivo ou endereço da internet)
 *    2. abrir()     -> cria a janela e controla tudo:
 *         a) cálculos de zoom, posição e rotação (prender, escala)
 *         b) fundo desfocado e desenho na tela (fundo, pintar, desenhar)
 *         c) arrastar, pinça e rodinha do mouse (eventos "pointer")
 *         d) botões girar / foto inteira / voltar ao início
 *         e) "Usar esta foto" -> gera o arquivo final e fecha
 * ---------------------------------------------------------------------
 */
// Função que se executa sozinha: funciona como uma "caixa" para as
// variáveis deste arquivo não se misturarem com as dos outros.
(function () {
  const { $, toast } = window.DB;

  // carregar(fonte): transforma a foto escolhida numa imagem pronta para desenhar.
  //   Recebe: um ARQUIVO (a foto que ela acabou de escolher no celular) ou
  //   uma STRING com o endereço de uma foto que já está no sistema.
  //   Devolve: uma Promise com a imagem carregada (ou um erro com mensagem amigável).
  //   Por que baixar a foto que já está no sistema? Porque o navegador só
  //   deixa "recortar" imagens que ele considera locais; baixando como arquivo,
  //   evitamos esse bloqueio de segurança.
  function carregar(fonte) {
    return new Promise(async (ok, erro) => {
      try {
        let url = fonte, temp = false;
        if (typeof fonte !== 'string') { url = URL.createObjectURL(fonte); temp = true; }
        else {
          // foto que já está no sistema: baixa como arquivo para poder recortar
          const r = await fetch(fonte); if (!r.ok) throw new Error('baixar');
          url = URL.createObjectURL(await r.blob()); temp = true;
        }
        // onload = "quando terminar de carregar". Depois de 1 segundo
        // liberamos o endereço temporário (revokeObjectURL) para não gastar memória.
        const img = new Image();
        img.onload = () => { if (temp) setTimeout(() => URL.revokeObjectURL(url), 1000); ok(img); };
        img.onerror = () => erro(new Error('Não consegui abrir essa imagem. Tente outra foto (JPG ou PNG).'));
        img.src = url;
      } catch (e) { erro(new Error('Não consegui abrir essa imagem. Tente outra foto.')); }
    });
  }

  // abrir(fonte, opc): a função principal, chamada pelos outros arquivos.
  //   Recebe: a foto (arquivo ou endereço) e opções:
  //     titulo  -> texto do topo da janela
  //     redondo -> true mostra uma máscara redonda (para foto de perfil)
  //     tamanho -> lado da foto final em pixels (padrão 900)
  //   Devolve: Promise com o arquivo final (Blob) ou null se cancelar.
  //   "async" + "await": a função consegue ESPERAR coisas demoradas (como
  //   abrir a foto) sem travar a tela.
  async function abrir(fonte, opc = {}) {
    let img;
    // Se a foto não abrir, mostra o aviso e devolve null (nada foi recortado).
    try { img = await carregar(fonte); } catch (e) { toast(e.message, 'erro'); return null; }
    const TAM = opc.tamanho || 900;

    // Se sobrou uma janela de recorte antiga, ela é destruída antes de criar
    // a nova. Depois inserimos o HTML da janela no fim da página.
    const velho = document.getElementById('mRecorte');
    if (velho) { bootstrap.Modal.getInstance(velho)?.dispose(); velho.remove(); }
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal fade" id="mRecorte" tabindex="-1" data-bs-backdrop="static">
      <div class="modal-dialog modal-dialog-centered"><div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-crop me-1" style="color:var(--rose)"></i>${opc.titulo || 'Enquadrar a foto'}</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cancelar"></button></div>
        <div class="modal-body">
          <div class="recorte-area ${opc.redondo ? 'redondo' : ''}" id="rcArea">
            <canvas id="rcTela"></canvas>
            <div class="recorte-grade" aria-hidden="true"></div>
          </div>
          <div class="muted small text-center mt-2"><i class="bi bi-arrows-move me-1"></i>Arraste para posicionar · dois dedos ou a barra para aproximar ou afastar</div>
          <div class="recorte-ctrl mt-2">
            <i class="bi bi-zoom-out"></i>
            <input type="range" class="form-range" id="rcZoom" min="0.3" max="4" step="0.01" value="1" aria-label="Zoom">
            <i class="bi bi-zoom-in"></i>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" id="rcGirar" title="Girar"><i class="bi bi-arrow-clockwise"></i></button>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" id="rcInteira" title="Mostrar a foto inteira"><i class="bi bi-fullscreen-exit"></i></button>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" id="rcCentro" title="Voltar ao início"><i class="bi bi-bullseye"></i></button>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button type="button" class="btn btn-rose" id="rcUsar"><i class="bi bi-check2 me-1"></i>Usar esta foto</button>
        </div>
      </div></div>
    </div>`);

    // O "estado" do recorte, ou seja, as variáveis que mudam enquanto ela mexe:
    //   V    = tamanho do quadro na tela (em pixels)
    //   zoom = quanto a foto está ampliada
    //   rot  = rotação em graus (0, 90, 180 ou 270)
    //   ox, oy = quanto a foto foi arrastada para os lados / para cima e baixo
    const tela = $('#rcTela'), area = $('#rcArea');
    let V = 320, zoom = 1, rot = 0, ox = 0, oy = 0;
    // zoom 1 = a foto cobre o quadro; menor que 1 = foto menor (aparece inteira, sobra com fundo desfocado)
    const INTEIRA = Math.min(img.width, img.height) / Math.max(img.width, img.height);   // zoom que mostra a foto toda
    const ZMIN = Math.max(0.3, Math.min(1, INTEIRA) * 0.75);
    $('#rcZoom').min = ZMIN.toFixed(2);
    // dims(): largura e altura da foto JÁ considerando o giro
    // (girada 90°, a largura vira altura e vice-versa).
    // escala(): quantos pixels da tela vale cada pixel da foto.
    const dims = () => (rot % 180 ? [img.height, img.width] : [img.width, img.height]);
    const escala = () => { const [w, h] = dims(); return (V / Math.min(w, h)) * zoom; };
    function prender() {   // maior que o quadro: não deixa sobrar borda; menor: não deixa sair do quadro
      const [w, h] = dims(), s = escala();
      const mx = Math.abs(w * s - V) / 2, my = Math.abs(h * s - V) / 2;
      ox = Math.min(mx, Math.max(-mx, ox)); oy = Math.min(my, Math.max(-my, oy));
    }
    // fundo: a própria foto bem desfocada (desenha pequena e amplia; funciona em qualquer celular)
    const fundos = {};
    function fundo() {
      if (fundos[rot]) return fundos[rot];
      const mini = document.createElement('canvas'); mini.width = mini.height = 24;
      const c = mini.getContext('2d'), [w, h] = dims(), s = 24 / Math.min(w, h);
      c.translate(12, 12); c.rotate(rot * Math.PI / 180);
      c.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s);
      return (fundos[rot] = mini);
    }
    // pintar(ctx, lado): desenha a foto num quadrado de "lado" pixels.
    //   É usada DUAS vezes: para a prévia na tela e para gerar o arquivo
    //   final (em 900px). Por isso o que ela vê é exatamente o que vai sair.
    //   Ordem: fundo branco -> (se zoom < 1) fundo desfocado -> move para o
    //   centro + arraste -> gira -> desenha a foto.
    function pintar(ctx, lado) {
      const k = lado / V, s = escala() * k;
      ctx.save();
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, lado, lado);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      if (zoom < 1) {
        ctx.drawImage(fundo(), 0, 0, lado, lado);
        ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, 0, lado, lado);
      }
      ctx.translate(lado / 2 + ox * k, lado / 2 + oy * k);
      ctx.rotate(rot * Math.PI / 180);
      ctx.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s);
      ctx.restore();
    }
    // desenhar(): atualiza a prévia na tela. devicePixelRatio é a
    // "densidade" da tela do celular (telas nítidas têm 2 ou 3 pixels por
    // ponto); usamos isso para a prévia não ficar borrada.
    // medir(): descobre o tamanho do quadro na tela (muda ao girar o celular).
    function desenhar() {
      prender();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (tela.width !== Math.round(V * dpr)) { tela.width = tela.height = Math.round(V * dpr); }
      pintar(tela.getContext('2d'), tela.width);
    }
    function medir() { V = Math.round(area.getBoundingClientRect().width) || 320; tela.style.width = tela.style.height = V + 'px'; desenhar(); }
    function mudarZoom(z, cx = 0, cy = 0) {   // aproxima mantendo o ponto (cx, cy) no lugar
      const novo = Math.min(4, Math.max(ZMIN, z)), f = novo / zoom;
      ox = cx + (ox - cx) * f; oy = cy + (oy - cy) * f; zoom = novo;
      $('#rcZoom').value = zoom; desenhar();
    }

    // arrastar e pinça
    // Eventos "pointer" funcionam igual para dedo, caneta e mouse.
    // "dedos" guarda onde cada dedo está tocando agora:
    //   - 1 dedo  -> arrastar: soma o quanto o dedo andou em ox/oy;
    //   - 2 dedos -> pinça: compara a distância entre os dedos com a do
    //     começo do gesto ("ini") e aumenta/diminui o zoom na mesma proporção.
    const dedos = new Map(); let ini = null;
    const centroLocal = (x, y) => { const r = area.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
    area.addEventListener('pointerdown', (e) => { area.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); ini = null; });
    area.addEventListener('pointermove', (e) => {
      if (!dedos.has(e.pointerId)) return;
      const ant = dedos.get(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (dedos.size === 1) { ox += e.clientX - ant[0]; oy += e.clientY - ant[1]; desenhar(); return; }
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (!ini) { ini = { dist, zoom }; return; }
      const [cx, cy] = centroLocal((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      mudarZoom(ini.zoom * dist / ini.dist, cx, cy);
    });
    const soltar = (e) => { dedos.delete(e.pointerId); ini = null; };
    area.addEventListener('pointerup', soltar); area.addEventListener('pointercancel', soltar);
    // Rodinha do mouse (no computador): cada "clique" da rodinha aproxima ou afasta 8%.
    area.addEventListener('wheel', (e) => { e.preventDefault(); const [cx, cy] = centroLocal(e.clientX, e.clientY); mudarZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), cx, cy); }, { passive: false });
    // Barrinha de zoom e os três botões: Girar 90°, Voltar ao início e Mostrar a foto inteira.
    $('#rcZoom').oninput = (e) => mudarZoom(Number(e.target.value));
    $('#rcGirar').onclick = () => { rot = (rot + 90) % 360; ox = oy = 0; desenhar(); };
    $('#rcCentro').onclick = () => { rot = 0; zoom = 1; ox = oy = 0; $('#rcZoom').value = 1; desenhar(); };
    $('#rcInteira').onclick = () => { ox = oy = 0; zoom = Math.max(ZMIN, Math.min(1, INTEIRA)); $('#rcZoom').value = zoom; desenhar(); };

    // Aqui está o "truque" da Promise: abrir() só RESPONDE quando a janela
    // fechar. Quem chamou fica esperando (await) até ela clicar em
    // "Usar esta foto" (resposta = o arquivo) ou Cancelar (resposta = null).
    const el = document.getElementById('mRecorte');
    const modal = bootstrap.Modal.getOrCreateInstance(el);
    return new Promise((ok) => {
      let resultado = null;
      el.addEventListener('shown.bs.modal', medir, { once: true });
      const aoRedimensionar = () => medir();
      window.addEventListener('resize', aoRedimensionar);
      // "Usar esta foto": pinta numa tela invisível do tamanho final (TAM) e
      // salva em formato WEBP com qualidade 0,9 (90%), que deixa o arquivo
      // bem mais leve que JPG/PNG sem perder qualidade visível.
      $('#rcUsar').onclick = () => {
        const cv = document.createElement('canvas'); cv.width = cv.height = TAM;
        pintar(cv.getContext('2d'), TAM);
        cv.toBlob((b) => { resultado = b; modal.hide(); }, 'image/webp', 0.9);
      };
      // Quando a janela termina de fechar (por qualquer motivo): limpa tudo,
      // apaga a janela da página e entrega a resposta com ok(resultado).
      el.addEventListener('hidden.bs.modal', () => {
        window.removeEventListener('resize', aoRedimensionar);
        modal.dispose(); el.remove();
        if (document.querySelector('.modal.show')) document.body.classList.add('modal-open');   // a janela do serviço continua aberta
        ok(resultado);
      }, { once: true });
      modal.show();
    });
  }

  // Deixa a função disponível para os outros arquivos como RECORTE.abrir(...).
  window.RECORTE = { abrir };
})();
