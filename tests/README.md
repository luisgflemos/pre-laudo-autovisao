# Leitura local de documentos

Execute `node tests/test_document_ocr.cjs` com Node.js. Os testes usam apenas
documentos sintéticos, sem API, banco de dados ou imagens pessoais.

Cobertura: leitura dos campos da CNH, CPF inválido, tentativas adicionais na
CNH completa e na página inteira, extração direta de PDF digital, dados do
CRLV, reaproveitamento do motor, limpeza da restrição de caracteres do CPF,
recuperação após falha e troca de arquivo durante uma leitura.

## Validação em navegador — 04/12/2026

Teste isolado em Chrome, com o mesmo PDF de CNH antes e depois da mudança:

| Cenário | Tempo observado |
| --- | --- |
| Código anterior, primeira / segunda leitura | 33,1 s / 24,9 s |
| Otimizado, primeira / segunda leitura | 5,7 s / 3,2 s |
| Otimizado, formulário completo desktop / viewport móvel | 4,6 s / 4,9 s |
| CNH como imagem, viewport móvel, primeira / segunda leitura | 8,4 s / 6,9 s |

Nome e CPF conferiram na versão final. O CRLV sintético preencheu placa e
marca/modelo reutilizando o motor da CNH. Os tempos dependem do equipamento,
do download inicial do motor e da qualidade do arquivo. A viewport móvel
não representa o desempenho de um celular físico.

O teste por imagem também identificou dois problemas anteriores: o recorte
inicial podia cortar a primeira letra do nome, e juntar todos os números
do texto podia produzir um CPF aparente a partir de datas. A leitura agora
começa pela imagem completa e a busca de CPF preserva os limites dos campos.

As métricas em `window.documentOcrTimings` registram apenas tempos, quantidade
de passagens e reutilização do motor, sem dados extraídos ou imagens.
O motor é encerrado após 90 segundos de inatividade ou ao sair da página.

## Preenchimento automático de perfil

Execute também `node tests/test_condutor_preenchimento.cjs` para verificar que
uma sugestão de e-mail não substitui a identidade da CNH ou os outros contatos.
A proteção preserva a edição manual e a colagem no campo em foco, restaura
mudanças automáticas nos demais campos e limpa os dados ao iniciar outra OS.
O login mantém seu próprio preenchimento automático de usuário e senha.

A conferência em Chrome isolado incluiu `Autofill.trigger` com um perfil
sintético, nos tamanhos desktop e móvel. O e-mail selecionado foi preenchido
e nome, CPF e telefone existentes foram preservados. A montagem dos dados
da OS também foi conferida, sem gravar registros no servidor.

## CRLV digital com texto fora de ordem

Alguns PDFs gravam todos os rótulos antes de todos os valores. A extração usa
as posições do texto para localizar placa e marca/modelo abaixo de seus
rótulos, preservando o OCR como alternativa para PDFs sem texto ou incompletos.
Os testes sintéticos cobrem campos fora de ordem, coluna vizinha, placa
anterior, valor dividido em itens e extração parcial com retorno ao OCR.

Com o CRLV digital fornecido para validação em 04/12/2026, a leitura anterior
levou 16,8–17,1 segundos no navegador isolado. A leitura direta levou
0,25–0,35 segundo. No formulário completo, os tempos foram 0,17–0,18 segundo
nas viewports desktop e móvel, com placa e marca/modelo corretos e zero
passagens pelo OCR. Isso não representa uma medição em celular físico.
Fotos e PDFs digitalizados continuam dependendo do OCR local.

## Arquivos de estilo e fechamento financeiro

Execute `node tests/test_estilos.cjs` antes de publicar. O teste percorre as
importações de CSS e fontes locais para detectar arquivos esquecidos no pacote.
A cadeia do vistoriador depende de `vistoriador_compacto.css` e
`vistoriador_interface.css`, além dos ajustes e do padrão visual final.

A tela de pagamento foi conferida em Chrome com larguras de 1365, 390 e 360 px:
sem sobreposição de rótulos, valores, botões de comprovante ou ações finais,
sem dependências locais ausentes e com os estados de falta, sobra e valores
fechados preservados. Os cenários foram montados em ambiente isolado, sem OS.

## CNH fotografada em resolução alta

A primeira tentativa em fotos grandes usa a imagem completa limitada a
1600 px no maior lado. A imagem de maior resolução continua como alternativa.
O nome na prévia exige a confiança e a posição esperadas abaixo do rótulo.
Uma prévia incerta não dispara um recorte presumido nem encerra a leitura.
Os testes sintéticos cobrem o sucesso na prévia e o retorno à imagem maior.

Na validação de 04/12/2026, a foto enviada já foi lida corretamente no tamanho
recebido. Uma ampliação controlada da mesma foto reproduziu demora de 23,3 s
e erro no nome. Com o limite inicial, nome e CPF conferiram em 4,7 s no mesmo
ambiente. Os dois inputs reais, câmera e anexo, também foram conferidos com
um JPEG ampliado: 5,0 s e 4,2 s, com os dois campos corretos.
Os tempos foram medidos em Chrome no computador, sem representar uma
medição de desempenho em celular físico. Não há novas chamadas ao Vision.
