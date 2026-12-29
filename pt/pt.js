/*
 * Página /pt: lista de espera de Portugal (português de Portugal).
 * Guarda a interessada em "Interessadas" (/super) com origem "portugal",
 * pela mesma função registrar_lead da página do Brasil. O telemóvel vai
 * com 351 na frente, para o botão do WhatsApp no /super abrir certo.
 */
(function () {
  const { sb, $, toast, linkWa, C } = window.DB;
  const soNum = (s) => String(s || '').replace(/\D/g, '');
  $('#ano').textContent = new Date().getFullYear();
  const q = new URLSearchParams(location.search);
  const extra = (q.get('origem') || q.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_.:-]/g, '').slice(0, 40);
  const origem = 'portugal' + (extra ? ':' + extra : '');
  // "Ver um exemplo": abre o studio de demonstração de Portugal, se estiver escolhido em /super
  sb.rpc('pagina_publica').then(({ data }) => {
    const slug = data && data.demo_slug_pt;
    if (!slug || !/^[a-z0-9-]+$/.test(slug)) return;
    const b = $('#ptExemplo'); b.href = '/' + slug; b.classList.remove('d-none');
  }).catch(() => {});
  // 912 345 678
  $('#pTel').addEventListener('input', (e) => {
    let n = soNum(e.target.value); if (n.startsWith('351') && n.length > 9) n = n.slice(3); n = n.slice(0, 9);
    e.target.value = [n.slice(0, 3), n.slice(3, 6), n.slice(6)].filter(Boolean).join(' ');
  });
  $('#formPt').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#pSite').value) return;                       // robô
    const nome = $('#pNome').value.trim(), tel = soNum($('#pTel').value);
    const areas = [...document.querySelectorAll('#pAreas input:checked')].map(i => i.value);
    $('#pNome').classList.toggle('is-invalid', nome.length < 2);
    $('#pTel').classList.toggle('is-invalid', !/^[29]\d{8}$/.test(tel));
    if (nome.length < 2) return toast('Escreva o seu nome, por favor.', 'erro');
    if (!/^[29]\d{8}$/.test(tel)) return toast('Indique o seu telemóvel com 9 dígitos.', 'erro');
    if (!$('#pAceite').checked) return toast('Para continuar, aceite que guardemos o seu contacto.', 'erro');
    const b = $('#pEnviar'); b.disabled = true; b.textContent = 'A enviar...';
    try {
      const { data, error } = await sb.rpc('registrar_lead', { p_nome: nome, p_whatsapp: '351' + tel, p_instagram: $('#pInsta').value || null,
        p_cidade: $('#pCidade').value || null, p_area: areas.join(', ') || null, p_como_agenda: null,
        p_mensagem: 'Lista de espera Portugal', p_origem: origem });
      if (error) throw error;
      if (data && data.erro) throw new Error(data.erro);
      $('#formPt').classList.add('d-none'); $('#pOk').classList.remove('d-none');
      if (C.SUPORTE_WHATSAPP) { const a = $('#pWa'); a.classList.remove('d-none'); a.href = linkWa(C.SUPORTE_WHATSAPP, `Olá! Sou a ${nome.split(' ')[0]}, de Portugal, e entrei na lista de espera do DuoTech Beauty.`); }
      if (window.fbq) try { window.fbq('track', 'Lead'); } catch (e) {}
    } catch (e) {
      toast(/fetch|network/i.test(e.message || '') ? 'Sem ligação à internet. Tente novamente.' : (e.message || 'Não foi possível enviar. Tente novamente.'), 'erro');
      b.disabled = false; b.innerHTML = '<i class="bi bi-stars"></i> Quero entrar na lista';
    }
  });
})();
