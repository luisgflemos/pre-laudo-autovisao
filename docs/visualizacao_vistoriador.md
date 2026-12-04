# Visualização do vistoriador no celular

`vistoriador_mobile.css` é carregado apenas pelo
`Pre_Laudo_Versao_Vistoriador.html`. As adaptações são aplicadas em larguras
de até 960 px, incluindo a orientação horizontal de celulares. A administração
mantém seus próprios estilos e o desktop amplo mantém o layout existente.

A referência é o padrão visual aprovado da Auto Visão, com princípios de
legibilidade e toque do Material Design:

- https://m3.material.io/styles/typography/applying-type
- https://support.google.com/accessibility/android/answer/7101858

## Critérios

- Campos com fonte de 16 px e altura de 52 px.
- Ações principais com altura de 52–56 px e controles de remoção com ao menos
  48 px de largura. Espaçamento entre ações independentes.
- Formulários em uma coluna. Seletores binários e ações de câmera/anexo em
  duas colunas, com textos completos e largura mínima disponível.
- Títulos e valores com hierarquia clara, usando as fontes e cores da marca.
- Etapas em uma grade 2 × 2 para manter os nomes legíveis.
- Rodapé no fluxo da página para não cobrir campos e totais.
- Diálogos com altura limitada à tela e conteúdo rolável.
- O zoom do navegador permanece disponível. Não há alteração de regras,
  obrigatoriedades, preços ou processamento de documentos.

## Validação em 04/12/2026

Login, início, quatro etapas da OS e diálogo de pendências foram conferidos
em Chrome isolado nas larguras 320, 360, 390 e 412 px, em 844 × 390 px e
em desktop 1365 × 950 px. As 42 combinações foram verificadas sem rolagem
lateral, sem arquivos visuais ausentes, com controles de toque e fontes de
preenchimento adequados. Houve inspeção visual dos screenshots das telas.
O teste não representa uma execução em aparelho Android físico.

Execute `node tests/test_estilos.cjs` para verificar a inclusão da folha
de estilos e de todas as dependências locais antes de publicar.
