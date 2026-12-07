# Continuidade do preenchimento e acompanhamento

## Sessão e recuperação

- Acesso do vistoriador com validade de 12 horas, validado no servidor.
  O SQLite guarda somente o hash do token; nenhuma senha é gravada pelo mecanismo de recuperação.
  O token permanece no navegador para recuperar a sessão após recarga.
- Reiniciar o servidor não elimina sessões criadas a partir desta atualização.
  A implantação inicial exige um novo login, pois tokens antigos estavam apenas
  na memória do processo anterior.
- Rascunho por login, unidade e vistoriador, com retenção local de 24 horas.
  Texto tem cópia imediata em localStorage; estado e arquivos ficam em IndexedDB.
  Há salvamento antes das leituras e recuperação após autenticação do mesmo perfil.
  Senhas, configurações de API e dados de outro operador não são recuperados.
- Sair do acesso revoga o token. Reabrir o mesmo usuário pode recuperar seu
  rascunho. Começar outra OS pede confirmação antes de descartar o rascunho.
- Um identificador único acompanha o envio. O servidor devolve o registro
  existente ao receber novamente a mesma solicitação do mesmo usuário.
  Resposta perdida é reconciliada pela consulta do acompanhamento.
- Se o navegador bloquear armazenamento, a tela informa a limitação; não promete
  recuperação dos anexos nessa situação. Rascunhos não sincronizam entre aparelhos.

## Acompanhamento

`GET /api/minhas-os` exige sessão ativa, usa a unidade autenticada e o ID do
vistoriador gravado na OS. Não recebe outro usuário como parâmetro.

Retorna até 200 ordens mais recentes do próprio operador. Não é histórico do
navegador: funciona no celular, no desktop e após novo login. O resumo inclui
cliente, placa, veículo, unidade, vistoriador, data, serviços, valores,
formas de pagamento e situação. Não expõe CPF, documentos ou identificadores
dos comprovantes no resumo.

Os cartões priorizam cliente, placa, veículo, serviços e preço. O número da OS
fica como referência discreta no resumo. Os badges usam `status_os.css`,
compartilhado com a administração. O ícone do cabeçalho atualiza somente o
acompanhamento, sem recarregar a página. A recuperação do rascunho é automática;
não há botão de retomar ocupando a tela inicial.

## Imagens e OCR

Fotos JPEG/PNG são dimensionadas antes da decodificação para OCR e preview.
Limite de lado: 1600 px em aparelhos com pouca memória, 1800 px nos demais;
até 2,6 milhões de pixels. Originais de CNH/CRLV/requisição continuam nos anexos.
Comprovantes passam por uma imagem legível de tamanho limitado antes do Vision.
PDF nativo tem prioridade; renderizações, recortes e bitmaps são limitados e
liberados após o uso. Leituras de documentos são serializadas.

CRLV fotografado considera orientação e campos à esquerda. Caracteres ambíguos
de placa podem exigir releitura de uma área pequena. Não se aceita uma placa
encontrada solta no texto nem a placa anterior como se fosse a atual.

Nos três exemplos reais fornecidos em 07/12/2026, os dois CRLVs deitados foram
lidos no navegador de teste. A autorização de transferência (ATPV-e) fotografada
não teve leitura segura: a tela identifica esse tipo e orienta preenchimento
manual, sem insistir em leituras pesadas ou inventar dados. Essa limitação
permanece para tratamento específico. O comportamento no celular real ainda
precisa ser validado em operação após a publicação.

## Verificação

- `tests/test_continuidade_operador.py`: validade, logout, hash e isolamento.
- `tests/test_http_continuidade.py`: rotas reais em SQLite temporário, sessão
  recuperada após limpar memória, repetição do envio sem duplicar OS.
- `tests/test_imagens_limitadas.cjs`: foto de 48 MP, EXIF e decodificação limitada.
- `tests/test_document_ocr.cjs`: PDF, campos, rejeição de CPF/placa incorretos,
  reuso do worker e substituição de documento durante uma leitura.
- Teste de navegador isolado: recarga com dados/anexos, perda de resposta,
  outro navegador, outro operador e abertura do resumo.

Publicar em pausa da operação. Fazer backup do banco pelo mecanismo SQLite antes
da migração. Não criar OS de teste no ERP. Após a publicação inicial, entrar de
novo e validar primeiro um preenchimento recuperado no celular da unidade.
