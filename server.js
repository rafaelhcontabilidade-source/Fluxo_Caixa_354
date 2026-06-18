const express = require('express');
const cors = require('cors');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

// ─── CONFIGURAÇÃO ────────────────────────────────────────────────────────────
// Aponte DATA_DIR para a pasta onde estão os arquivos .xlsx.
// Por padrão usa a subpasta /data do projeto.
// Para usar direto o OneDrive, comente a linha abaixo e descomente a seguinte:
const DATA_DIR = path.join(__dirname, 'data');
// const DATA_DIR = 'C:\\Users\\rafae_did91di\\OneDrive\\Área de Trabalho\\Ressonância\\Relatórios Fluxo de Caixa';

const PORT = 3000;
// ─────────────────────────────────────────────────────────────────────────────

// ─── MAPA DE CLASSIFICAÇÃO GERENCIAL ────────────────────────────────────────
// Edite aqui para ajustar ou adicionar grupos.
// A chave é o nome do grupo; o valor é array de palavras-chave (lowercase, sem acento).
const GRUPOS_DESPESA = {
  'Honorários Médicos':           ['honorario', 'corpo clinico', 'medico(a)', 'dr.', 'dra.'],
  'Despesas com Pessoal':         ['salario', 'salários', 'folha', 'fgts', 'inss', 'ferias', 'rescisao', 'vale transporte', 'vale alimentacao', 'adiantamento', 'horas extras', 'pessoal'],
  'Prestadores':                  ['prestador', 'terceiro', 'exame', 'enfermagem', 'pgt ', 'suporte', 'assessoria'],
  'Energia / Luz':                ['energia', 'enel', 'celg', 'luz ', 'eletricidade'],
  'Diesel / Grupo Gerador':       ['diesel', 'gerador', 'combustivel', 'combustível'],
  'Impostos e Taxas':             ['imposto', 'taxa ', 'darf', ' das ', 'iss ', 'pis ', 'cofins', 'csll', 'irpj', 'irrf', 'simples nacional', 'tributo', 'contribuicao', 'contribuição'],
  'Tributos / Depósito Judicial': ['deposito judicial', 'depósito judicial', 'tributo judicial', 'acordo judicial', 'penhora'],
  'Manutenção Ressonância':       ['manutencao', 'manutenção', 'ressonancia', 'ressonância', 'maquina', 'máquina', 'reparo', 'revisao', 'revisão', 'tecnico', 'técnico'],
  'Contratos Fixos':              ['aluguel', 'locacao', 'locação', 'contrato', 'mensalidade', 'licenca', 'licença', 'sistema ', 'software', 'assinatura', 'plano '],
  'Materiais Médicos':            ['material medico', 'material médico', 'mat med', 'medicamento', 'insumo', 'luva', 'seringa', 'cateter', 'descartavel'],
  'Gás Hélio':                    ['helio', 'hélio', 'gas helio', 'gás hélio', 'gas crio'],
  'Distribuição de Lucros':       ['distribuicao', 'distribuição', 'lucro', 'dividendo', 'pro labore', 'pró-labore'],
  'Aquisição de Patrimônio':      ['equipamento', 'aquisicao', 'aquisição', 'patrimonio', 'patrimônio', 'imobilizado', 'bem ', 'maquinario'],
};

const GRUPOS_RECEITA = {
  'Receita Financeira':           ['rendimento', 'aplicacao', 'aplicação', 'juros recebido', 'receita financeira', 'cdb', 'rdb', 'poupanca', 'fundo '],
};
// ─────────────────────────────────────────────────────────────────────────────

const app = express();
app.use(cors());
app.use(express.static(__dirname));

// Cache em memória: { [ano]: { mtime, dados } }
const cache = {};

function parsearData(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val) ? null : val;
  const s = String(val).trim();
  // DD/MM/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  // Número serial do Excel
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
  // Remove pontos de milhar e troca vírgula decimal
  const num = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return isNaN(num) ? null : num;
}

function normalizar(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function classificarGrupo(fornecedor, planoContas, observacao, ehEntrada) {
  const texto = normalizar([fornecedor, planoContas, observacao].join(' '));

  if (ehEntrada) {
    for (const [grupo, palavras] of Object.entries(GRUPOS_RECEITA)) {
      if (palavras.some(p => texto.includes(p))) return grupo;
    }
    return 'Recebido Líquido';
  }

  for (const [grupo, palavras] of Object.entries(GRUPOS_DESPESA)) {
    if (palavras.some(p => texto.includes(p))) return grupo;
  }
  return 'Demais Despesas';
}

function lerPlanilha(filePath) {
  const workbook = XLSX.readFile(filePath, { cellDates: false, cellNF: false });
  const sheetName = workbook.SheetNames[0];
  const ws = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // Localizar linha de cabeçalho: procura pela palavra "Venc" entre linhas 0-8
  let headerRow = 4;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i];
    if (r.some(c => String(c).toLowerCase().includes('venc'))) {
      headerRow = i;
      break;
    }
  }

  // Mapear índices de colunas pelos cabeçalhos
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

  // Fallback por posição se não encontrou pelo nome (estrutura conhecida: A=venc B=comp D=lanc G=fornec H=plano J=obs K=valor N=pago)
  if (idx.venc < 0) idx.venc = 0;
  if (idx.comp < 0) idx.comp = 1;
  if (idx.lanc < 0) idx.lanc = 3;
  if (idx.fornec < 0) idx.fornec = 6;
  if (idx.plano < 0) idx.plano = 7;
  if (idx.obs < 0) idx.obs = 9;
  if (idx.valor < 0) idx.valor = 10;
  if (idx.pago < 0) idx.pago = 13;

  const transacoes = [];
  let secaoAtual = null; // 'ENTRADA' | 'SAIDA'

  for (let i = headerRow + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(c => c === '')) continue;

    const colA = normalizar(String(row[0]));

    // Detectar marcadores de seção
    if (colA === 'entrada' || colA.startsWith('total entrada')) { secaoAtual = 'ENTRADA'; continue; }
    if (colA === 'saida' || colA === 'saída' || colA.startsWith('total saida') || colA.startsWith('total saída')) { secaoAtual = 'SAIDA'; continue; }
    if (colA.startsWith('total geral') || colA.startsWith('relatorio')) continue;

    // Obter valor
    let valor = parsearValor(row[idx.valor]);
    if (valor === null) valor = parsearValor(row[idx.pago]);
    if (valor === null || valor === 0) continue;

    // Determinar se é entrada ou saída
    let ehEntrada;
    if (secaoAtual === 'ENTRADA') ehEntrada = true;
    else if (secaoAtual === 'SAIDA') ehEntrada = false;
    else ehEntrada = valor > 0;

    // Obter data (prioridade: comp → lanc → venc)
    const data =
      parsearData(row[idx.comp]) ||
      parsearData(row[idx.lanc]) ||
      parsearData(row[idx.venc]);
    if (!data) continue;

    const fornecedor = String(row[idx.fornec] || '').trim();
    const planoContas = String(row[idx.plano] || '').trim();
    const observacao = String(row[idx.obs] || '').trim().slice(0, 200);

    transacoes.push({
      data,
      mes: data.getMonth() + 1,
      ano: data.getFullYear(),
      valor: ehEntrada ? Math.abs(valor) : -Math.abs(valor),
      grupo: classificarGrupo(fornecedor, planoContas, observacao, ehEntrada),
      ehEntrada,
    });
  }

  return transacoes;
}

function carregarTodos() {
  if (!fs.existsSync(DATA_DIR)) return { anos: [], transacoes: [] };

  const arquivos = fs.readdirSync(DATA_DIR)
    .filter(f => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~'));

  const transacoesTodas = [];
  const anosSet = new Set();

  for (const arquivo of arquivos) {
    const fullPath = path.join(DATA_DIR, arquivo);
    const mtime = fs.statSync(fullPath).mtimeMs;

    // Extrair ano do nome
    const matchAno = arquivo.match(/(\d{4})/);
    const anoArquivo = matchAno ? parseInt(matchAno[1]) : null;

    // Cache por arquivo
    const chave = arquivo;
    if (cache[chave] && cache[chave].mtime === mtime) {
      transacoesTodas.push(...cache[chave].transacoes);
      if (anoArquivo) anosSet.add(anoArquivo);
      continue;
    }

    try {
      const trans = lerPlanilha(fullPath);
      cache[chave] = { mtime, transacoes: trans };
      transacoesTodas.push(...trans);
      trans.forEach(t => anosSet.add(t.ano));
      console.log(`[OK] ${arquivo}: ${trans.length} transações`);
    } catch (err) {
      console.error(`[ERRO] ${arquivo}:`, err.message);
    }
  }

  return { anos: [...anosSet].sort(), transacoes: transacoesTodas };
}

const ORDEM_LINHAS = [
  'Recebido Líquido',
  'Receita Financeira',
  'Receitas Totais',
  'Honorários Médicos',
  'Despesas com Pessoal',
  'Prestadores',
  'Energia / Luz',
  'Diesel / Grupo Gerador',
  'Impostos e Taxas',
  'Tributos / Depósito Judicial',
  'Manutenção Ressonância',
  'Contratos Fixos',
  'Materiais Médicos',
  'Gás Hélio',
  'Distribuição de Lucros',
  'Aquisição de Patrimônio',
  'Demais Despesas',
  'Despesas Totais',
  'Saldo Operacional',
  'Saldo Acumulado',
];

function consolidar(transacoes, anoAtual, anoAnterior) {
  // Inicializar estrutura: grupo → mes → valor
  const meses = [1,2,3,4,5,6,7,8,9,10,11,12];
  const dados = {};
  ORDEM_LINHAS.forEach(g => { dados[g] = {}; meses.forEach(m => dados[g][m] = 0); });

  function somar(ano, mes, grupo, valor) {
    if (!dados[grupo]) dados[grupo] = {};
    if (!dados[grupo][mes]) dados[grupo][mes] = 0;
    dados[grupo][mes] += valor;
  }

  // Acumular transações do ano atual e anterior
  transacoes.forEach(t => {
    if (t.ano !== anoAtual && t.ano !== anoAnterior) return;
    const sufixo = t.ano === anoAtual ? '' : '_ant';
    const grupoKey = t.grupo + sufixo;
    if (!dados[grupoKey]) dados[grupoKey] = {};
    if (!dados[grupoKey][t.mes]) dados[grupoKey][t.mes] = 0;
    dados[grupoKey][t.mes] += t.valor;
  });

  // Calcular totais derivados para cada mês e cada sufixo
  ['', '_ant'].forEach(suf => {
    meses.forEach(m => {
      // Receitas Totais
      const recLiq = (dados['Recebido Líquido' + suf] || {})[m] || 0;
      const recFin = (dados['Receita Financeira' + suf] || {})[m] || 0;
      if (!dados['Receitas Totais' + suf]) dados['Receitas Totais' + suf] = {};
      dados['Receitas Totais' + suf][m] = recLiq + recFin;

      // Despesas Totais = soma de todas as linhas de despesa
      const gruposDespesa = [
        'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
        'Diesel / Grupo Gerador','Impostos e Taxas','Tributos / Depósito Judicial',
        'Manutenção Ressonância','Contratos Fixos','Materiais Médicos','Gás Hélio',
        'Distribuição de Lucros','Aquisição de Patrimônio','Demais Despesas'
      ];
      const totalDesp = gruposDespesa.reduce((s, g) => s + ((dados[g + suf] || {})[m] || 0), 0);
      if (!dados['Despesas Totais' + suf]) dados['Despesas Totais' + suf] = {};
      dados['Despesas Totais' + suf][m] = totalDesp;

      // Saldo Operacional
      if (!dados['Saldo Operacional' + suf]) dados['Saldo Operacional' + suf] = {};
      dados['Saldo Operacional' + suf][m] = dados['Receitas Totais' + suf][m] + totalDesp;
    });

    // Saldo Acumulado
    let acum = 0;
    if (!dados['Saldo Acumulado' + suf]) dados['Saldo Acumulado' + suf] = {};
    meses.forEach(m => {
      acum += (dados['Saldo Operacional' + suf] || {})[m] || 0;
      dados['Saldo Acumulado' + suf][m] = acum;
    });
  });

  // Montar linhas de resposta
  const linhas = ORDEM_LINHAS.map(grupo => {
    const valoresMeses = meses.map(m => (dados[grupo] || {})[m] || 0);
    const valoresMesesAnt = meses.map(m => (dados[grupo + '_ant'] || {})[m] || 0);
    const acum = valoresMeses.reduce((s, v) => s + v, 0);
    const acumAnt = valoresMesesAnt.reduce((s, v) => s + v, 0);
    const receitasAcum = meses.reduce((s, m) => s + ((dados['Receitas Totais'] || {})[m] || 0), 0);
    const receitasAcumAnt = meses.reduce((s, m) => s + ((dados['Receitas Totais_ant'] || {})[m] || 0), 0);

    return {
      grupo,
      meses: valoresMeses,
      mesesAnt: valoresMesesAnt,
      acum,
      acumAnt,
      av: receitasAcum !== 0 ? acum / receitasAcum : null,
      avAnt: receitasAcumAnt !== 0 ? acumAnt / receitasAcumAnt : null,
      ah: acumAnt !== 0 ? (acum / acumAnt) - 1 : null,
    };
  });

  return linhas;
}

// ─── ROTAS ───────────────────────────────────────────────────────────────────

app.get('/api/fluxo-caixa', (req, res) => {
  try {
    const { transacoes, anos } = carregarTodos();

    if (anos.length === 0) {
      return res.json({ erro: `Nenhum arquivo .xlsx encontrado em: ${DATA_DIR}`, anos: [] });
    }

    const anoAtual = req.query.ano ? parseInt(req.query.ano) : Math.max(...anos);
    const idxAtual = anos.indexOf(anoAtual);
    const anoAnterior = idxAtual > 0 ? anos[idxAtual - 1] : anoAtual - 1;

    const linhas = consolidar(transacoes, anoAtual, anoAnterior);

    res.json({
      anos,
      anoAtual,
      anoAnterior,
      linhas,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ erro: err.message });
  }
});

// Limpar cache (força releitura)
app.post('/api/refresh', (req, res) => {
  Object.keys(cache).forEach(k => delete cache[k]);
  res.json({ ok: true });
});

// Monitorar pasta para invalidar cache automaticamente
try {
  if (fs.existsSync(DATA_DIR)) {
    fs.watch(DATA_DIR, (event, filename) => {
      if (filename && filename.toLowerCase().endsWith('.xlsx')) {
        delete cache[filename];
        console.log(`[WATCH] Alteração detectada: ${filename} — cache invalidado`);
      }
    });
    console.log(`[WATCH] Monitorando pasta: ${DATA_DIR}`);
  }
} catch (e) {
  console.warn('[WATCH] fs.watch não disponível:', e.message);
}

app.listen(PORT, () => {
  console.log(`\n Dashboard FP&A rodando em http://localhost:${PORT}`);
  console.log(` Pasta de dados: ${DATA_DIR}`);
  if (!fs.existsSync(DATA_DIR)) {
    console.warn(` ATENÇÃO: pasta /data não encontrada. Crie-a e coloque os arquivos .xlsx.`);
  } else {
    const xlsxFiles = fs.readdirSync(DATA_DIR).filter(f => f.toLowerCase().endsWith('.xlsx'));
    console.log(` Arquivos encontrados: ${xlsxFiles.length > 0 ? xlsxFiles.join(', ') : 'nenhum'}`);
  }
});
