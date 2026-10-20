/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É o "cérebro" da tela de LOGIN (endereço /entrar). O desenho da tela
 * (campos e botões) está em entrar/index.html; aqui fica o que acontece
 * quando a pessoa digita e toca nos botões.
 *
 * A tela tem 3 formulários, e só um aparece por vez:
 *   #formEntrar  -> e-mail + senha (o normal)
 *   #formEsqueci -> "esqueci a senha": pede o e-mail para mandar o link
 *   #formNova    -> criar a senha nova (quando a pessoa volta pelo link do e-mail)
 *
 * Quem usa: as profissionais (vão para /app) e você, Vitória (vai para /super).
 * Usa do js/base.js: sb (conexão Supabase), $, toast, erroPt, carregando,
 * meuPerfil e linkWa (veja js/base.js para cada uma).
 * Não lê tabelas direto: tudo de login passa por sb.auth (o "porteiro" do
 * Supabase). Só o meuPerfil() lê a tabela de perfis para saber o tipo.
 *
 * Mapa: 1) atalhos e suporte · 2) irParaPainel · 3) volta do e-mail de
 * recuperação · 4) olhinho da senha · 5) Entrar · 6) Esqueci · 7) Nova senha.
 *
 * Conceitos novos aqui:
 * - sb.auth.signInWithPassword: confere e-mail e senha e cria a SESSÃO
 *   (o "crachá" que fica guardado no navegador para não pedir senha toda hora).
 * - sb.auth.getSession: "já existe um crachá válido guardado?"
 * - sb.auth.onAuthStateChange: "me avise quando o login mudar" (entrou, saiu,
 *   voltou pelo link de recuperar senha...).
 * - onsubmit + e.preventDefault(): quando o formulário é enviado, o navegador
 *   recarregaria a página; preventDefault() cancela isso para o nosso código
 *   cuidar do envio sem recarregar.
 */
// Tela de login
// A função abaixo é "async" (pode usar await) e roda sozinha na hora,
// porque termina com "()" (é uma IIFE; veja js/base.js).
(async function () {
  // Pegamos só as ferramentas que esta tela usa de dentro do window.DB.
  const { sb, $, toast, erroPt, carregando, meuPerfil, linkWa, C } = window.DB;

  // 1) Liga o link "Falar com o suporte" ao WhatsApp da DuoTech, já com
  // uma mensagem pronta (C.SUPORTE_WHATSAPP vem do js/config.js).
  $('#linkSuporte').href = linkWa(C.SUPORTE_WHATSAPP, 'Olá! Preciso de ajuda com o DuoTech Beauty.');

  // mostrar('#formNova'): deixa visível SÓ o formulário pedido e esconde os
  // outros dois. A classe "d-none" do Bootstrap significa "não mostrar";
  // toggle(classe, verdadeiro/falso) coloca ou tira a classe.
  const mostrar = (id) => ['#formEntrar', '#formEsqueci', '#formNova']
    .forEach(f => $(f).classList.toggle('d-none', f !== id));

  // 2) irParaPainel(): depois que o login deu certo, decide para onde ir.
  // - Busca o perfil (meuPerfil, em js/base.js). Se o acesso foi desativado
  //   (ativo = false), desloga na hora e avisa. Por quê? A senha pode estar
  //   certa, mas a DuoTech pode ter desligado aquela conta.
  // - Se for "super" (você), vai para /super/; senão, para o painel /app/.
  async function irParaPainel() {
    const p = await meuPerfil();
    if (!p || !p.ativo) {
      await sb.auth.signOut();
      toast('Seu acesso está desativado. Fale com a DuoTech.', 'erro');
      return;
    }
    location.href = p.tipo === 'super' ? '/super/' : '/app/';
  }

  // 3) A pessoa clicou no link "recuperar senha" que chegou no e-mail?
  // Esse link volta para cá com "type=recovery" no endereço (no hash ou na
  // search). O teste /type=recovery/.test(texto) é uma "expressão regular":
  // responde true se o texto contém esse pedaço.
  // veio do link "recuperar senha" do e-mail?
  let recuperando = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
  // onAuthStateChange: o Supabase avisa quando lê o link do e-mail e dispara
  // o evento PASSWORD_RECOVERY. Aí mostramos o formulário de senha nova.
  sb.auth.onAuthStateChange((evento) => {
    if (evento === 'PASSWORD_RECOVERY') { recuperando = true; mostrar('#formNova'); }
  });

  // Se não é recuperação, vê se a pessoa já está logada (sessão guardada):
  // se estiver, nem mostra o login e já manda para o painel.
  // O .catch(() => {}) ignora erro aqui, para a tela de login continuar normal.
  if (recuperando) {
    mostrar('#formNova');
  } else {
    const { data } = await sb.auth.getSession();
    if (data.session) irParaPainel().catch(() => {});
  }

  // 4) Olhinho: troca o campo entre "password" (bolinhas) e "text" (letras
  // visíveis) e troca o ícone do botão (olho aberto / olho riscado).
  $('#verSenha').onclick = () => {
    const i = $('#senha'); const ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    $('#verSenha i').className = ver ? 'bi bi-eye-slash' : 'bi bi-eye';
  };

  // 5) Botão ENTRAR. Passo a passo:
  // - impede a página de recarregar (preventDefault);
  // - carregando(btn, true, ...) mostra "Entrando..." e trava o botão para não
  //   clicar duas vezes;
  // - o e-mail vai com trim() (tira espaços) e toLowerCase() (minúsculas),
  //   porque no celular é comum sair "Ana@..." ou um espaço no fim;
  // - se der erro, erroPt traduz a mensagem do Supabase para português.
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

  // 6) Link "Esqueci a senha": já copia o e-mail digitado para o outro
  // formulário (menos trabalho para a pessoa) e troca de formulário.
  $('#linkEsqueci').onclick = (e) => { e.preventDefault(); $('#emailRec').value = $('#email').value; mostrar('#formEsqueci'); };
  $('#voltarEntrar').onclick = () => mostrar('#formEntrar');

  // resetPasswordForEmail: o Supabase manda o e-mail com o link de troca.
  // redirectTo diz para onde o link deve voltar: esta mesma tela /entrar/,
  // que vai cair no passo 3 lá em cima.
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

  // 7) Salvar a SENHA NOVA. updateUser troca a senha de quem está logado
  // (o link do e-mail já deixou a pessoa logada temporariamente).
  $('#formNova').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#btnNova'); carregando(btn, true, 'Salvando...');
    const { error } = await sb.auth.updateUser({ password: $('#novaSenha').value });
    carregando(btn, false);
    if (error) return toast(erroPt(error), 'erro');
    toast('Senha alterada!', 'ok');
    // history.replaceState limpa o endereço (tira o "type=recovery" e o código
    // do link), sem recarregar, para não cair de novo na recuperação.
    history.replaceState(null, '', '/entrar/');
    irParaPainel();
  };
})();
