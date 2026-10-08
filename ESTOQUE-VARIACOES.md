# DuoTech Beauty · Estoque com marca e variação (1.29)

08/10/2026 · banco: `sql/atualizacao-1.29.sql` (já aplicado no Supabase)

## O que mudou
Agora dá para detalhar cada produto:

| Campo | Exemplo |
|---|---|
| **Nome** | Coloração, Shampoo, Henna |
| **Marca / linha** | Igora, Wella, Keune |
| **Variação** | 7.0 Louro médio · 8.1 Louro claro cinza · Fusion 1L · Lavanda |
| **Código / referência** (opcional) | código de barras ou referência do fornecedor |

Cada tom, cor ou fragrância é uma **variação** com a **própria quantidade**, aviso de mínimo e histórico.
Na lista, as variações do mesmo produto (mesmo nome + marca) aparecem **juntas**, com o total e quantas estão para repor:

```
Coloração · Igora        3 variações · total 9 un · 1 para repor   [+ Variação]
   3  7.0 Louro médio
   1  8.1 Louro claro cinza   repor
   5  10.0 Louro claríssimo
```

## Como cadastrar
1. **Novo produto** → Nome "Coloração", Marca "Igora", Variação "7.0 Louro médio", quanto tem hoje (ex.: 3 un) → **Salvar**.
2. Para o próximo tom: no grupo, toque em **+ Variação** (ou, dentro do produto, em **Cadastrar outra variação deste produto**).
   Já vem com nome, marca, medida, embalagem, aviso e preços preenchidos: é só escrever o tom e a quantidade.
3. A **busca** encontra por nome, marca, variação, código ou categoria (ex.: digite "8.1").

No rodapé do menu deve aparecer **1.29.0** (feche e abra o app, ou Ctrl+Shift+R).
