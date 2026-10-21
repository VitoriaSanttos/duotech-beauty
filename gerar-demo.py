# Gera demo/index.html a partir de app/index.html (rodar de novo sempre que app/index.html mudar).
# A demo é o painel de verdade, só que com o "banco de mentirinha" de demo/demo.js no lugar
# do Supabase: nada é salvo, nada sai do navegador.
import os, re, sys
REPO = sys.argv[1] if len(sys.argv) > 1 else '.'
s = open(os.path.join(REPO, 'app', 'index.html'), encoding='utf-8').read()

def troca(velho, novo, regex=False):
    global s
    s2 = re.sub(velho, novo, s, count=1, flags=re.S) if regex else s.replace(velho, novo, 1)
    if s2 == s:
        sys.exit(f'gerar-demo: não achei {velho[:60]!r} em app/index.html')
    s = s2

# 1) biblioteca do Supabase sai; entra o banco de mentirinha
troca(r'<script src="https://cdn\.jsdelivr\.net/npm/@supabase/supabase-js[^"]*"[^>]*></script>', '<script src="/demo/demo.js"></script>', regex=True)
# 2) "Sair" volta para a página de vendas
troca('<script src="/js/base.js"></script>', '<script src="/js/base.js"></script>\n<script>DB.sair = () => { location.href = "/"; };</script>')
# 3) título, sem instalar como app e sem aparecer no Google
troca(r'<title>[^<]*</title>', '<title>Demonstração · DuoTech Beauty</title>\n  <meta name="robots" content="noindex">', regex=True)
troca(r'\s*<link rel="manifest"[^>]*>', '', regex=True)
troca('<link href="/css/beauty.css" rel="stylesheet">', '<link href="/css/beauty.css" rel="stylesheet">\n  <link href="/demo/demo.css" rel="stylesheet">')
# 4) faixa no topo: é uma demonstração + botão para testar de verdade
troca('<body>', '''<body class="modo-demo">
<!-- PÁGINA GERADA por gerar-demo.py a partir de app/index.html: edite o gerador, não este arquivo. -->
<div class="faixa-demo">
  <span><i class="bi bi-stars"></i> <b>Demonstração</b> · mexa à vontade</span>
  <a href="/#quero" class="btn btn-sm">Testar grátis</a>
</div>''')
os.makedirs(os.path.join(REPO, 'demo'), exist_ok=True)
open(os.path.join(REPO, 'demo', 'index.html'), 'w', encoding='utf-8').write(s)
print('ok demo', len(s))
