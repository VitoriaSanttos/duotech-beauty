// Tela de login
(async function () {
  const { sb, $, toast, erroPt, carregando, meuPerfil, linkWa, C } = window.DB;

  $('#linkSuporte').href = linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.');

  const mostrar = (id) => ['#formEntrar', '#formEsqueci', '#formNova']
    .forEach(f => $(f).classList.toggle('d-none', f !== id));

  async function irParaPainel() {
    const p = await meuPerfil();
    if (!p || !p.ativo) {
      await sb.auth.signOut();
      toast('Seu acesso está desativado. Fale com a DuoTech.', 'erro');
      return;
    }
    location.href = p.tipo === 'super' ? '/super/' : '/app/';
  }

  // veio do link "recuperar senha" do e-mail?
  let recuperando = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
  sb.auth.onAuthStateChange((evento) => {
    if (evento === 'PASSWORD_RECOVERY') { recuperando = true; mostrar('#formNova'); }
  });

  if (recuperando) {
    mostrar('#formNova');
  } else {
    const { data } = await sb.auth.getSession();
    if (data.session) irParaPainel().catch(() => {});
  }

  $('#verSenha').onclick = () => {
    const i = $('#senha'); const ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    $('#verSenha i').className = ver ? 'bi bi-eye-slash' : 'bi bi-eye';
  };

  $('#formEntrar').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btnEntrar'); carregando(btn, true, 'Entrando...');
    const { error } = await sb.auth.signInWithPassword({
      email: $('#email').value.trim().toLowerCase(), password: $('#senha').value
    });
    if (error) { carregando(btn, false); return toast(erroPt(error), 'erro'); }
    try { await irParaPainel(); } catch (err) { toast(erroPt(err), 'erro'); }
    carregando(btn, false);
  };

  $('#linkEsqueci').onclick = (e) => { e.preventDefault(); $('#emailRec').value = $('#email').value; mostrar('#formEsqueci'); };
  $('#voltarEntrar').onclick = () => mostrar('#formEntrar');

  $('#formEsqueci').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btnEnviarRec'); carregando(btn, true, 'Enviando...');
    const { error } = await sb.auth.resetPasswordForEmail($('#emailRec').value.trim().toLowerCase(),
      { redirectTo: location.origin + '/entrar/' });
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Pronto! Confira seu e-mail (e a caixa de spam).', 'ok');
    mostrar('#formEntrar');
  };

  $('#formNova').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btnNova'); carregando(btn, true, 'Salvando...');
    const { error } = await sb.auth.updateUser({ password: $('#novaSenha').value });
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Senha alterada!', 'ok');
    history.replaceState(null, '', '/entrar/');
    irParaPainel();
  };
})();
