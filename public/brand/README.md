# Marca Plan.ia — logos separados da arte enviada

- `logo-claro.png` — logo completo (ícone + "Plan.ia") em azul-marinho, para tema claro.
- `logo-escuro.png` — logo completo em branco, para tema escuro.
- `icone-claro.png` — só o ícone em azul-marinho.
- `icone-escuro.png` — só o ícone em branco.
- `app-icon.png` — ícone do app (quadrado branco arredondado com o ícone azul-marinho).
- `favicon.ico` e `apple-touch-icon.png` — derivados do `app-icon.png`.

Todos têm fundo transparente (exceto o `apple-touch-icon.png`, que tem fundo
azul-marinho, como a Apple pede).

## Por que existem arquivos `.b64`

Os PNGs/ICO são gerados na instalação pelo script `scripts/brand-decode.mjs`
(rodado pelo `postinstall` do `package.json`) a partir dos arquivos `.b64`
versionados aqui — que são o conteúdo exato de cada imagem em base64. O
fluxo de publicação usado para este repositório só aceita arquivos de texto,
então o binário viaja codificado e é decodificado de volta no `npm install`
(antes do build, inclusive na Vercel).

Se um dia os PNGs forem commitados diretamente no repositório, apague os
`.b64`, o `scripts/brand-decode.mjs` e o `postinstall` do `package.json`, e
remova as linhas de `public/brand` do `.gitignore`.

A imagem original enviada (com os 4 quadrantes juntos) **não** está no
repositório e não é usada em nenhuma tela.
