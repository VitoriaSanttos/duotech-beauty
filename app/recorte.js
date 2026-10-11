// =====================================================================
//  DuoTech Beauty — enquadrar foto antes de enviar
//  RECORTE.abrir(arquivoOuUrl, { titulo, redondo, tamanho }) → Promise<Blob | null>
//  Arrastar para mover · pinça, rodinha do mouse ou barra para zoom · girar 90°
//  Sai uma foto quadrada (o formato das capas de serviço e da sua foto).
// =====================================================================
(function () {
  const { $, toast } = window.DB;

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
        const img = new Image();
        img.onload = () => { if (temp) setTimeout(() => URL.revokeObjectURL(url), 1000); ok(img); };
        img.onerror = () => erro(new Error('Não consegui abrir essa imagem. Tente outra foto (JPG ou PNG).'));
        img.src = url;
      } catch (e) { erro(new Error('Não consegui abrir essa imagem. Tente outra foto.')); }
    });
  }

  async function abrir(fonte, opc = {}) {
    let img;
    try { img = await carregar(fonte); } catch (e) { toast(e.message, 'erro'); return null; }
    const TAM = opc.tamanho || 900;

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

    const tela = $('#rcTela'), area = $('#rcArea');
    let V = 320, zoom = 1, rot = 0, ox = 0, oy = 0;
    // zoom 1 = a foto cobre o quadro; menor que 1 = foto menor (aparece inteira, sobra com fundo desfocado)
    const INTEIRA = Math.min(img.width, img.height) / Math.max(img.width, img.height);   // zoom que mostra a foto toda
    const ZMIN = Math.max(0.3, Math.min(1, INTEIRA) * 0.75);
    $('#rcZoom').min = ZMIN.toFixed(2);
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
    area.addEventListener('wheel', (e) => { e.preventDefault(); const [cx, cy] = centroLocal(e.clientX, e.clientY); mudarZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), cx, cy); }, { passive: false });
    $('#rcZoom').oninput = (e) => mudarZoom(Number(e.target.value));
    $('#rcGirar').onclick = () => { rot = (rot + 90) % 360; ox = oy = 0; desenhar(); };
    $('#rcCentro').onclick = () => { rot = 0; zoom = 1; ox = oy = 0; $('#rcZoom').value = 1; desenhar(); };
    $('#rcInteira').onclick = () => { ox = oy = 0; zoom = Math.max(ZMIN, Math.min(1, INTEIRA)); $('#rcZoom').value = zoom; desenhar(); };

    const el = document.getElementById('mRecorte');
    const modal = bootstrap.Modal.getOrCreateInstance(el);
    return new Promise((ok) => {
      let resultado = null;
      el.addEventListener('shown.bs.modal', medir, { once: true });
      const aoRedimensionar = () => medir();
      window.addEventListener('resize', aoRedimensionar);
      $('#rcUsar').onclick = () => {
        const cv = document.createElement('canvas'); cv.width = cv.height = TAM;
        pintar(cv.getContext('2d'), TAM);
        cv.toBlob((b) => { resultado = b; modal.hide(); }, 'image/webp', 0.9);
      };
      el.addEventListener('hidden.bs.modal', () => {
        window.removeEventListener('resize', aoRedimensionar);
        modal.dispose(); el.remove();
        if (document.querySelector('.modal.show')) document.body.classList.add('modal-open');   // a janela do serviço continua aberta
        ok(resultado);
      }, { once: true });
      modal.show();
    });
  }

  window.RECORTE = { abrir };
})();
