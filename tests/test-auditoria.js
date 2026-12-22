// A auditoria responde: o que espera assinatura (com idade em dias) e o
// que não foi salvo direito. Cada tipo de pendência tem um caso aqui — e
// os casos que NÃO são pendência (assinado ok, importado sem PDF, pago,
// cancelado) provam que a lista não grita à toa.
// Rodar da raiz: node tests/test-auditoria.js
const fs = require('fs'), vm = require('vm'), path = require('path')
const SRC = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8')

let falhas = 0
const check = (n, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b)
  if (!ok) falhas++
  console.log(`${ok ? '✅' : '❌'} ${n} — ${JSON.stringify(a)}${ok ? '' : ' esperado ' + JSON.stringify(b)}`)
}

function makeSheet(h, r) {
  const g = [h.slice(), ...r.map(x => x.slice())]
  return { _grid: g,
    getDataRange: () => ({ getValues: () => g.map(x => x.slice()) }),
    getLastColumn: () => Math.max(...g.map(x => x.length), 1), getLastRow: () => g.length,
    getRange: () => ({ getValues: () => [[]], setValue: () => {} }),
    appendRow: v => g.push(v.slice()), setFrozenRows: () => {} }
}

// Datas relativas a hoje, para a idade em dias ser determinística.
const d = n => {
  const x = new Date(Date.now() - n * 86400000)
  return String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0') + '/' + x.getFullYear()
}

const HDR_FOLHA = ['ID FUNC.', 'FUNCIONÁRIO', 'COMPETÊNCIA', 'DATA ENVIO', 'STATUS',
  'DATA ASSINATURA', 'ZAPSIGN_DOC', 'LINK PDF ORIGINAL', 'LINK DOC ASSINADO',
  'OBSERVAÇÕES', 'VALOR_LIQUIDO', 'TIPO']
const HDR_EPI = ['Nº REGISTRO', 'DATA ENTREGA', 'ID FUNC.', 'FUNCIONÁRIO', 'CÓD. EPI',
  'DESCRIÇÃO DO EPI', 'Nº CA', 'QUANTIDADE', 'MOTIVO ENTREGA', 'ASSINADO?',
  'DATA ASSINATURA', 'ZAPSIGN_DOC', 'LINK DOC ASSINADO', 'OBSERVAÇÕES', 'LINK PDF ORIGINAL']

const sheets = {
  FOLHA_PAGAMENTO: makeSheet(HDR_FOLHA, [
    // pendente ZapSign há 21 dias — tem que aparecer, com idade
    ['1', 'Divo Lopes', 'Outubro/2026', d(21), 'Pendente', '', 'TOK1', 'http://d/1', '', '', 1800, 'Folha'],
    // aguardando assinatura própria há 3 dias
    ['2', 'Watila Sena', 'Novembro/2026', d(3), 'Aguardando Assinatura', '', '', 'http://d/2', '', '', 1700, 'Ferias'],
    // recusado
    ['3', 'Rafael Antonio', 'Setembro/2026', d(40), 'Recusado', d(39), 'TOK3', 'http://d/3', '', '', 2500, 'Folha'],
    // assinado SEM o doc assinado salvo → mal salvo
    ['4', 'Larissa Taywanne', 'Outubro/2026', d(30), 'Assinado', d(25), 'TOK4', 'http://d/4', '', '', 2000, 'Folha'],
    // assinado completo → não aparece
    ['5', 'Marcos Araujo', 'Outubro/2026', d(30), 'Assinado', d(25), 'TOK5', 'http://d/5', 'http://d/5a', '', 2000, 'Folha'],
    // sem PDF original (Drive falhou no envio) → mal salvo
    ['6', 'Felipe Soares', 'Novembro/2026', d(10), 'Pendente', '', 'TOK6', '', '', '', 1650, 'Folha'],
    // importado da planilha do escritório: sem PDF é normal → não aparece
    ['7', 'Aldiney Pereira', 'Janeiro/2026', d(100), 'Importado', '', '', '', '', '', 2011, 'Folha'],
  ]),
  EPI_ENTREGAS: makeSheet(HDR_EPI, [
    // um recibo ZapSign com 2 itens pendentes → UMA pendência com 2 itens
    ['0001', d(69), '6', 'Rafael Antonio', 'EPI-01', 'Bota', '32.106', 1, 'Admissional', 'Pendente', '', 'ZEPI1', '', '', 'http://d/e1'],
    ['0002', d(69), '6', 'Rafael Antonio', 'EPI-04', 'Luva', '11.287', 2, 'Admissional', 'Pendente', '', 'ZEPI1', '', '', 'http://d/e1'],
    // acumulado sem fechar o mês
    ['0003', d(15), '2', 'Watila Sena', 'EPI-07', 'Protetor', '', 1, 'Substituição', 'Acumulado', '', '', '', 'Acumulado no mês', ''],
    ['0004', d(12), '2', 'Watila Sena', 'EPI-09', 'Chapéu', '', 1, 'Substituição', 'Acumulado', '', '', '', 'Acumulado no mês', ''],
    // assinado ok → não aparece
    ['0005', d(80), '1', 'Divo Lopes', 'EPI-01', 'Bota', '32.106', 1, 'Admissional', 'Sim', d(78), 'ZEPI2', 'http://d/e5', '', 'http://d/e5o'],
  ]),
  FERIAS: makeSheet(['ID_FUNC', 'NOME_FUNC', 'INICIO', 'FIM', 'COMPETENCIA', 'DATA_ENVIO', 'STATUS', 'REF_TOKEN', 'EVENTO_ID'], [
    ['2', 'Watila Sena', '2026-12-28', '2027-01-26', 'Dezembro/2026', d(5), 'Pendente', 'TOKF', ''],
    ['1', 'Divo Lopes', '2026-07-01', '2026-07-30', 'Julho/2026', d(170), 'Assinado', 'TOKG', 'EVT'],
  ]),
  PAGAMENTOS: makeSheet(['ID', 'ID_FUNC', 'NOME_FUNC', 'COMPETENCIA', 'VALOR_LIQUIDO', 'DATA_GERACAO',
    'STATUS', 'WA_LINK_EMPREGADOR', 'MSG_EMPREGADOR', 'DATA_CONFIRMACAO', 'CANCELADO',
    'DATA_PAGAMENTO', 'COMPROVANTE_FILEID', 'COMPROVANTE_LINK', 'LINK_HOLERITE',
    'TOKEN_CONFIRMACAO', 'ORIGEM', 'REF_DOC'], [
    ['1', '1', 'Divo Lopes', 'Outubro/2026', 1800, d(20), 'Aguardando Pagamento', '', '', '', '', '', '', '', '', 'T1', 'Folha', 'D1'],
    ['2', '5', 'Marcos Araujo', 'Outubro/2026', 2000, d(20), 'Pago', '', '', '', '', d(18), '', '', '', 'T2', 'Folha', 'D2'],
    ['3', '3', 'Rafael Antonio', 'Setembro/2026', 2500, d(50), 'Aguardando Pagamento', '', '', '', 'Sim', '', '', '', '', 'T3', 'Folha', 'D3'],
  ]),
  FUNCIONARIOS: makeSheet(['ID', 'STATUS', 'NOME_COMPLETO', 'LINK_DRIVE'], [
    ['1', 'Ativo', 'Divo Lopes', 'http://drive/1'],
    ['2', 'Ativo', 'Watila Sena', ''],          // sem pasta!
    ['9', 'Inativo', 'Ex Funcionario', ''],     // inativo não conta
  ]),
  LOG_ACOES: makeSheet(['DATA', 'USUARIO', 'ACAO', 'DETALHE'], []),
}

const ctx = { console, Logger: { log: () => {} },
  SpreadsheetApp: { openById: () => ({ getSheetByName: n => sheets[n] || null,
    insertSheet: n => { const s = makeSheet([], []); s._grid.length = 0; return (sheets[n] = s) } }) },
  Utilities: { formatDate: () => '22/12/2026 10:00', getUuid: () => 'T', base64Encode: x => x },
  HtmlService: { createHtmlOutput: h => ({ getAs: () => ({ setName: () => ({ getBytes: () => h }) }) }) },
  DriveApp: { Access: {}, Permission: {} }, CalendarApp: {}, UrlFetchApp: {},
  DocumentApp: {}, Drive: {}, ContentService: {},
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => '' }) } }
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx)

const a = ctx.auditoria()

// ── Pendentes de assinatura ────────────────────────────────────────
// O Felipe conta aqui E em "mal salvos": está esperando assinatura e o
// PDF original dele não foi salvo — são dois problemas de verdade.
check('três folhas aguardando assinatura', a.pendentes.length, 3)
check('a mais velha vem primeiro', a.pendentes[0].func, 'Divo Lopes')
check('com a idade em dias', a.pendentes[0].dias, 21)
check('e o canal', a.pendentes[0].via, 'ZapSign')
check('a própria também, com o tipo', [a.pendentes[2].via, a.pendentes[2].tipo],
  ['assinatura própria', 'Ferias'])

check('EPI: um recibo pendente (não duas linhas)', a.epi_pendentes.length, 1)
check('com os 2 itens somados e 69 dias', [a.epi_pendentes[0].itens, a.epi_pendentes[0].dias], [2, 69])
check('férias pendentes: só a pendente', a.ferias_pendentes.length, 1)
check('recusados: o Rafael', [a.recusados.length, a.recusados[0].func], [1, 'Rafael Antonio'])
check('EPI acumulado: Watila com 2 itens', a.epi_acumulados, [{ func: 'Watila Sena', itens: 2 }])

// ── Não salvo corretamente ─────────────────────────────────────────
const problemas = a.mal_salvos.map(m => m.func + ': ' + m.problema).sort()
check('dois achados de arquivo', a.mal_salvos.length, 2)
check('assinado sem doc salvo + envio sem PDF original', problemas, [
  'Felipe Soares: sem o PDF original no Drive (o Drive falhou na hora do envio)',
  'Larissa Taywanne: assinado, mas o PDF assinado não está salvo no Drive',
].sort())

// ── Pagamentos e pastas ────────────────────────────────────────────
check('uma ordem em aberto (pago e cancelado ficam fora)',
  [a.pagamentos_abertos.length, a.pagamentos_abertos[0].func], [1, 'Divo Lopes'])
check('funcionário ativo sem pasta', a.sem_pasta, ['Watila Sena'])
check('total de apontamentos', a.total_problemas, 3 + 1 + 1 + 1 + 1 + 1 + 2 + 1)
check('carimbo de quando foi gerada', a.gerada_em, '22/12/2026 10:00')

console.log(falhas ? `\n❌ ${falhas} falha(s)` : '\n✅ tudo verde')
process.exit(falhas ? 1 : 0)
