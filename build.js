/**
 * build.js — Gera a versão estática do dashboard para publicar no Netlify.
 *
 * O que faz:
 *  1. Lê todos os .xlsx da pasta DATA_DIR
 *  2. Processa e consolida os dados de todos os anos
 *  3. Grava public/dados.json
 *  4. Copia index.html, style.css e app-static.js para public/
 *
 * Rode com: node build.js  (ou npm run build)
 */

const XLSX = require('xlsx');
const fs   = require('fs');
const path = require('path');

// ─── CONFIGURE AQUI a pasta onde estão os arquivos Excel ─────────────────────
const DATA_DIR = 'C:\\Users\\rafae_did91di\\OneDrive\\Área de Trabalho\\Ressonância\\Relatórios Fluxo de Caixa';
// Para usar direto do OneDrive sem copiar, troque pela linha abaixo:
// const DATA_DIR = 'C:\\Users\\rafae_did91di\\OneDrive\\Área de Trabalho\\Ressonância\\Relatórios Fluxo de Caixa';
// ─────────────────────────────────────────────────────────────────────────────

const PUBLIC_DIR = path.join(__dirname, 'public');

// ─── CLASSIFICAÇÃO: lida do arquivo classificacao.json ────────────────────────
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'classificacao.json'), 'utf8'));
const DEPARA                     = cfg.depara || {};
const PALAVRAS_TRANSFERENCIA_CFG = cfg.transferencias_ignorar || [];

const ORDEM_LINHAS = [
  // Fluxo Operacional
  'Recebido Líquido','Receitas Totais',
  'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
  'Diesel / Grupo Gerador','Impostos e Taxas','Tributos / Depósito Judicial',
  'Manutenção Ressonância','Contratos Fixos','Materiais Médicos','Gás Hélio',
  'Demais Despesas','Despesas Operacionais','Resultado Operacional',
  // Fluxo de Financiamento
  'Receita Financeira','Distribuição de Lucros','Total Financiamento',
  // Fluxo de Investimento
  'Aquisição de Patrimônio','Total Investimento',
  // Resultado
  'Resultado do Período','Saldo Acumulado',
];

// ─── Funções de parse (idênticas ao server.js) ────────────────────────────────
function parsearData(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val) ? null : val;
  const s = String(val).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const n = parseFloat(s);
  if (!isNaN(n) && n > 1000) {
    const d = XLSX.SSF.parse_date_code(n);
    if (d) return new Date(d.y, d.m - 1, d.d);
  }
  return null;
}

function parsearValor(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return val;
  const s = String(val).trim().replace(/\s/g, '');
  const num = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return isNaN(num) ? null : num;
}

function normalizar(str) {
  if (!str) return '';
  return String(str).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function ehTransferencia(fornecedor, planoContas, observacao) {
  const texto = normalizar([fornecedor, planoContas, observacao].join(' '));
  return PALAVRAS_TRANSFERENCIA_CFG.some(p => texto.includes(normalizar(p)));
}

// Normaliza para comparação: minúsculo, sem acento, sem espaço duplo
function norm(str) {
  return normalizar(str).replace(/\s+/g, ' ').trim();
}

// De-Para pré-processado (chaves normalizadas para busca rápida)
const DEPARA_NORM = {};
for (const [chave, grupo] of Object.entries(DEPARA)) {
  DEPARA_NORM[norm(chave)] = grupo;
}

function classificarGrupo(fornecedor, planoContas, observacao, ehEntrada) {
  // 1. Busca exata pelo Plano de Contas no De-Para
  const planaNorm = norm(planoContas);
  if (DEPARA_NORM[planaNorm]) return DEPARA_NORM[planaNorm];

  // 2. Busca exata pelo Fornecedor no De-Para
  const fornNorm = norm(fornecedor);
  if (DEPARA_NORM[fornNorm]) return DEPARA_NORM[fornNorm];

  // 3. Fallback: entrada não classificada → Recebido Líquido, saída → Demais Despesas
  return ehEntrada ? 'Recebido Líquido' : 'Demais Despesas';
}

function lerPlanilha(filePath) {
  const workbook = XLSX.readFile(filePath, { cellDates: false, cellNF: false });
  const ws = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  let headerRow = 4;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if (rows[i].some(c => String(c).toLowerCase().includes('venc'))) { headerRow = i; break; }
  }

  const headers = rows[headerRow].map(h => normalizar(String(h)));
  const idx = {
    venc:   headers.findIndex(h => h.includes('venc')),
    comp:   headers.findIndex(h => h.includes('comp')),
    lanc:   headers.findIndex(h => h.includes('lanc')),
    fornec: headers.findIndex(h => h.includes('fornec')),
    plano:  headers.findIndex(h => h.includes('plano')),
    obs:    headers.findIndex(h => h.includes('obs') || h.includes('historico') || h.includes('descricao')),
    valor:  headers.findIndex(h => h.includes('real') || h.includes('valor')),
    pago:   headers.findIndex(h => h.includes('pago')),
  };
  if (idx.venc < 0) idx.venc = 0;
  if (idx.comp < 0) idx.comp = 1;
  if (idx.lanc < 0) idx.lanc = 3;
  if (idx.fornec < 0) idx.fornec = 6;
  if (idx.plano < 0) idx.plano = 7;
  if (idx.obs < 0) idx.obs = 9;
  if (idx.valor < 0) idx.valor = 10;
  if (idx.pago < 0) idx.pago = 13;

  const transacoes = [];
  let secaoAtual = null;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(c => c === '')) continue;
    const colA = normalizar(String(row[0]));
    if (colA === 'entrada' || colA.startsWith('total entrada')) { secaoAtual = 'ENTRADA'; continue; }
    if (colA === 'saida' || colA === 'saída' || colA.startsWith('total saida') || colA.startsWith('total saída')) { secaoAtual = 'SAIDA'; continue; }
    if (colA.startsWith('total geral') || colA.startsWith('relatorio')) continue;

    let valor = parsearValor(row[idx.valor]);
    if (valor === null) valor = parsearValor(row[idx.pago]);
    if (valor === null || valor === 0) continue;

    let ehEntrada;
    if (secaoAtual === 'ENTRADA') ehEntrada = true;
    else if (secaoAtual === 'SAIDA') ehEntrada = false;
    else ehEntrada = valor > 0;

    const data = parsearData(row[idx.comp]) || parsearData(row[idx.lanc]) || parsearData(row[idx.venc]);
    if (!data) continue;

    const fornecedor = String(row[idx.fornec] || '').trim();
    const planoContas = String(row[idx.plano] || '').trim();
    const observacao  = String(row[idx.obs]   || '').slice(0, 200);

    // Ignorar transferências internas (entrada + saída que se anulam)
    if (ehTransferencia(fornecedor, planoContas, observacao)) continue;

    transacoes.push({
      data,
      mes: data.getMonth() + 1,
      ano: data.getFullYear(),
      valor: ehEntrada ? Math.abs(valor) : -Math.abs(valor),
      grupo: classificarGrupo(fornecedor, planoContas, observacao, ehEntrada),
    });
  }
  return transacoes;
}

function consolidar(transacoes, anoAtual, anoAnterior) {
  const meses = [1,2,3,4,5,6,7,8,9,10,11,12];
  const dados = {};

  transacoes.forEach(t => {
    if (t.ano !== anoAtual && t.ano !== anoAnterior) return;
    const suf = t.ano === anoAtual ? '' : '_ant';
    const k = t.grupo + suf;
    if (!dados[k]) dados[k] = {};
    dados[k][t.mes] = (dados[k][t.mes] || 0) + t.valor;
  });

  const gruposOperacionais = [
    'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
    'Diesel / Grupo Gerador','Impostos e Taxas','Tributos / Depósito Judicial',
    'Manutenção Ressonância','Contratos Fixos','Materiais Médicos','Gás Hélio',
    'Demais Despesas',
  ];

  ['', '_ant'].forEach(suf => {
    meses.forEach(m => {
      const recLiq = (dados['Recebido Líquido'+suf]||{})[m]||0;
      const recFin = (dados['Receita Financeira'+suf]||{})[m]||0;

      // Receitas Totais = apenas Recebido Líquido (operacional)
      if (!dados['Receitas Totais'+suf]) dados['Receitas Totais'+suf] = {};
      dados['Receitas Totais'+suf][m] = recLiq;

      const despOp = gruposOperacionais.reduce((s,g) => s + ((dados[g+suf]||{})[m]||0), 0);
      if (!dados['Despesas Operacionais'+suf]) dados['Despesas Operacionais'+suf] = {};
      dados['Despesas Operacionais'+suf][m] = despOp;

      if (!dados['Resultado Operacional'+suf]) dados['Resultado Operacional'+suf] = {};
      dados['Resultado Operacional'+suf][m] = recLiq + despOp;

      // Financiamento = Receita Financeira + Distribuição de Lucros
      const distLucros = (dados['Distribuição de Lucros'+suf]||{})[m]||0;
      if (!dados['Total Financiamento'+suf]) dados['Total Financiamento'+suf] = {};
      dados['Total Financiamento'+suf][m] = recFin + distLucros;

      const aquiPatr = (dados['Aquisição de Patrimônio'+suf]||{})[m]||0;
      if (!dados['Total Investimento'+suf]) dados['Total Investimento'+suf] = {};
      dados['Total Investimento'+suf][m] = aquiPatr;

      if (!dados['Resultado do Período'+suf]) dados['Resultado do Período'+suf] = {};
      dados['Resultado do Período'+suf][m] = dados['Resultado Operacional'+suf][m] + dados['Total Financiamento'+suf][m] + aquiPatr;
    });

    let acum = 0;
    if (!dados['Saldo Acumulado'+suf]) dados['Saldo Acumulado'+suf] = {};
    meses.forEach(m => {
      acum += (dados['Resultado do Período'+suf]||{})[m]||0;
      dados['Saldo Acumulado'+suf][m] = acum;
    });
  });

  return ORDEM_LINHAS.map(grupo => {
    const vm = meses.map(m => (dados[grupo]||{})[m]||0);
    const va = meses.map(m => (dados[grupo+'_ant']||{})[m]||0);
    const acum = vm.reduce((s,v) => s+v, 0);
    const acumAnt = va.reduce((s,v) => s+v, 0);
    const recT  = meses.reduce((s,m) => s + ((dados['Receitas Totais']||{})[m]||0), 0);
    const recTA = meses.reduce((s,m) => s + ((dados['Receitas Totais_ant']||{})[m]||0), 0);
    return {
      grupo,
      meses: vm,
      mesesAnt: va,
      acum,
      acumAnt,
      av:    recT  !== 0 ? acum    / recT  : null,
      avAnt: recTA !== 0 ? acumAnt / recTA : null,
      ah:    acumAnt !== 0 ? (acum / acumAnt) - 1 : null,
    };
  });
}

// ─── Build principal ──────────────────────────────────────────────────────────
function main() {
  console.log('\n🔨  Iniciando build...\n');

  if (!fs.existsSync(DATA_DIR)) {
    console.error(`❌  Pasta de dados não encontrada: ${DATA_DIR}`);
    console.error('   Configure DATA_DIR no topo do build.js');
    process.exit(1);
  }

  // Ler e processar todos os xlsx
  const arquivos = fs.readdirSync(DATA_DIR)
    .filter(f => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~'));

  if (arquivos.length === 0) {
    console.error('❌  Nenhum arquivo .xlsx encontrado em:', DATA_DIR);
    process.exit(1);
  }

  const todasTransacoes = [];
  const anosSet = new Set();

  for (const arquivo of arquivos) {
    const fullPath = path.join(DATA_DIR, arquivo);
    try {
      const trans = lerPlanilha(fullPath);
      todasTransacoes.push(...trans);
      trans.forEach(t => anosSet.add(t.ano));
      console.log(`✅  ${arquivo}: ${trans.length} transações`);
    } catch (err) {
      console.warn(`⚠️   ${arquivo}: ${err.message}`);
    }
  }

  const anos = [...anosSet].sort();
  console.log(`\n📅  Anos encontrados: ${anos.join(', ')}`);

  // Consolidar por ano
  const dadosPorAno = {};
  anos.forEach((ano, i) => {
    const anoAnterior = i > 0 ? anos[i - 1] : ano - 1;
    dadosPorAno[ano] = {
      anoAtual: ano,
      anoAnterior,
      linhas: consolidar(todasTransacoes, ano, anoAnterior),
    };
  });

  // Criar pasta public/
  if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  // Gravar dados.json
  const payload = {
    geradoEm: new Date().toLocaleString('pt-BR'),
    anos,
    dados: dadosPorAno,
  };
  fs.writeFileSync(path.join(PUBLIC_DIR, 'dados.json'), JSON.stringify(payload));
  console.log(`\n💾  public/dados.json gerado (${(JSON.stringify(payload).length / 1024).toFixed(0)} KB)`);

  // Copiar arquivos estáticos
  ['index.html', 'style.css', 'classificacao.json'].forEach(f => {
    fs.copyFileSync(path.join(__dirname, f), path.join(PUBLIC_DIR, f));
    console.log(`📄  ${f} copiado`);
  });

  // Copiar app-static.js como app.js
  const appStaticSrc = path.join(__dirname, 'app-static.js');
  if (!fs.existsSync(appStaticSrc)) {
    console.error('❌  app-static.js não encontrado na raiz do projeto');
    process.exit(1);
  }
  fs.copyFileSync(appStaticSrc, path.join(PUBLIC_DIR, 'app.js'));
  console.log('📄  app-static.js → public/app.js copiado');

  console.log('\n✅  Build concluído! Pasta public/ pronta para deploy.\n');
}

main();
