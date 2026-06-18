// app-static.js — Versão para deploy estático (Netlify)
// Lê public/dados.json gerado pelo build.js

// Registrar plugin datalabels apenas para o gráfico de composição
// (evita que apareça em todos os outros gráficos)
if (typeof ChartDataLabels !== 'undefined') {
  Chart.register(ChartDataLabels);
}

const MESES_NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

const LINHAS_CONFIG = {
  // Fluxo Operacional
  'Recebido Líquido':              { tipo: 'receita',  negrito: false },
  'Receitas Totais':               { tipo: 'subtotal', negrito: true  },
  'Honorários Médicos':            { tipo: 'despesa',  negrito: false },
  'Despesas com Pessoal':          { tipo: 'despesa',  negrito: false },
  'Prestadores':                   { tipo: 'despesa',  negrito: false },
  'Energia / Luz':                 { tipo: 'despesa',  negrito: false },
  'Diesel / Grupo Gerador':        { tipo: 'despesa',  negrito: false },
  'Impostos e Taxas':              { tipo: 'despesa',  negrito: false },
  'Tributos / Depósito Judicial':  { tipo: 'despesa',  negrito: false },
  'Manutenção Ressonância':        { tipo: 'despesa',  negrito: false },
  'Contratos Fixos':               { tipo: 'despesa',  negrito: false },
  'Materiais Médicos':             { tipo: 'despesa',  negrito: false },
  'Gás Hélio':                     { tipo: 'despesa',  negrito: false },
  'Demais Despesas':               { tipo: 'despesa',  negrito: false },
  'Despesas Operacionais':         { tipo: 'total',    negrito: true  },
  'Resultado Operacional':         { tipo: 'saldo',    negrito: true  },
  // Fluxo de Financiamento
  'Receita Financeira':            { tipo: 'receita',  negrito: false },
  'Distribuição de Lucros':        { tipo: 'despesa',  negrito: false },
  'Total Financiamento':           { tipo: 'total',    negrito: true  },
  // Fluxo de Investimento
  'Aquisição de Patrimônio':       { tipo: 'despesa',  negrito: false },
  'Total Investimento':            { tipo: 'total',    negrito: true  },
  // Resultado
  'Resultado do Período':          { tipo: 'saldo',    negrito: true  },
  'Saldo Acumulado':               { tipo: 'acum',     negrito: true  },
};

// Seções da tabela (inseridas como separadores visuais)
const SECOES_TABELA = [
  { antes: 'Recebido Líquido',     titulo: 'FLUXO OPERACIONAL',      cor: '#1a3a6b' },
  { antes: 'Receita Financeira',   titulo: 'FLUXO DE FINANCIAMENTO', cor: '#15803d' },
  { antes: 'Aquisição de Patrimônio', titulo: 'FLUXO DE INVESTIMENTO', cor: '#b45309' },
  { antes: 'Resultado do Período', titulo: 'RESULTADO DO PERÍODO',   cor: '#0d2444' },
];

let dadosGlobais = null; // dados.json completo
let charts = {};

// ── Formatadores ─────────────────────────────────────────────────────────────
const fmtBRL = v => {
  if (v === null || v === undefined) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
};
const fmtPct = v => {
  if (v === null || v === undefined) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
};
const fmtAH = v => {
  if (v === null || v === undefined) return '—';
  return (v >= 0 ? '+' : '') + new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
};

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-atualizar').addEventListener('click', () => {
    // No modo estático, "atualizar" recarrega o dados.json com cache-bust
    dadosGlobais = null;
    carregarDados();
  });
  document.getElementById('sel-ano').addEventListener('change', () => renderizar());
  document.getElementById('sel-mes').addEventListener('change', () => renderizar());
  carregarDados();
});

async function carregarDados() {
  mostrarLoading(true);
  esconderAlerta();

  try {
    const url = `dados.json?v=${Date.now()}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    dadosGlobais = await resp.json();

    popularFiltroAno(dadosGlobais.anos);
    renderizar();

    document.getElementById('ultima-atualizacao').textContent =
      'Dados de: ' + dadosGlobais.geradoEm;
  } catch (err) {
    mostrarAlerta('Não foi possível carregar os dados. Verifique se o arquivo dados.json existe na pasta public/.');
    console.error(err);
  } finally {
    mostrarLoading(false);
  }
}

function popularFiltroAno(anos) {
  const sel = document.getElementById('sel-ano');
  const valorAtual = sel.value;
  sel.innerHTML = '';
  [...anos].reverse().forEach(a => {
    const opt = document.createElement('option');
    opt.value = a;
    opt.textContent = a;
    if (!valorAtual && a === Math.max(...anos)) opt.selected = true;
    if (valorAtual && a == valorAtual) opt.selected = true;
    sel.appendChild(opt);
  });
}

// ── Render ────────────────────────────────────────────────────────────────────
function renderizar() {
  if (!dadosGlobais) return;

  const anoSel = parseInt(document.getElementById('sel-ano').value);
  const mesFiltro = parseInt(document.getElementById('sel-mes').value);

  const anoData = dadosGlobais.dados[anoSel];
  if (!anoData) return;

  const { linhas, anoAtual, anoAnterior } = anoData;

  // Filtrar por mês — acum = soma de Jan até o mês selecionado (YTD real)
  const linhasFiltradas = linhas.map(l => {
    if (mesFiltro === 0) return l;
    // Saldo Acumulado já é cumulativo por construção: o valor do mês N já contém Jan..N.
    // Somar slice(0,N) duplicaria. Usar apenas o valor do mês filtrado.
    const ehSaldoAcum = l.grupo === 'Saldo Acumulado';
    const acum    = ehSaldoAcum ? (l.meses[mesFiltro - 1] || 0)
                                : l.meses.slice(0, mesFiltro).reduce((s, v) => s + v, 0);
    const acumAnt = ehSaldoAcum ? (l.mesesAnt[mesFiltro - 1] || 0)
                                : l.mesesAnt.slice(0, mesFiltro).reduce((s, v) => s + v, 0);
    const recFilt    = linhas.find(x => x.grupo === 'Receitas Totais');
    const recFiltV   = recFilt ? recFilt.meses.slice(0, mesFiltro).reduce((s,v) => s+v, 0) : 0;
    const recFiltAnt = recFilt ? recFilt.mesesAnt.slice(0, mesFiltro).reduce((s,v) => s+v, 0) : 0;
    return { ...l, acum, acumAnt,
      av: recFiltV !== 0 ? acum / recFiltV : null,
      avAnt: recFiltAnt !== 0 ? acumAnt / recFiltAnt : null,
      ah: acumAnt !== 0 ? (acum / acumAnt) - 1 : null };
  });

  renderizarCards(linhasFiltradas, linhas, mesFiltro);
  renderizarTabela(linhasFiltradas, anoAtual, anoAnterior, mesFiltro);
  renderizarGraficos(linhas, anoAtual, anoAnterior);
  renderizarAnaliseCFO(linhasFiltradas, anoAtual, anoAnterior);

  document.getElementById('conteudo').style.display = 'block';
}

// ── Cards ─────────────────────────────────────────────────────────────────────
function renderizarCards(linhas, linhasRaw, mesFiltro) {
  const get = (arr, n) => arr.find(l => l.grupo === n);

  // ── YTD (acumulado Jan → mês filtrado) ────────────────────────────────────
  // Receitas totais = todas as entradas (Recebido Líquido + Receita Financeira)
  const acumSoma = (arr, grupos) =>
    grupos.reduce((s, g) => s + (get(arr, g)?.acum ?? 0), 0);
  const acumAntSoma = (arr, grupos) =>
    grupos.reduce((s, g) => s + (get(arr, g)?.acumAnt ?? 0), 0);

  const GRUPOS_RECEITA = ['Recebido Líquido', 'Receita Financeira'];
  const GRUPOS_DESPESA = ['Despesas Operacionais', 'Distribuição de Lucros', 'Aquisição de Patrimônio'];

  const recV  = acumSoma(linhas, GRUPOS_RECEITA),    recAnt  = acumAntSoma(linhas, GRUPOS_RECEITA);
  const despV = acumSoma(linhas, GRUPOS_DESPESA),    despAnt = acumAntSoma(linhas, GRUPOS_DESPESA);
  const saldV = get(linhas, 'Resultado do Período')?.acum    ?? 0;
  const saldAnt = get(linhas, 'Resultado do Período')?.acumAnt ?? 0;
  const margem    = recV   !== 0 ? saldV   / recV   : null;
  const margemAnt = recAnt !== 0 ? saldAnt / recAnt : null;

  setKPI('kpi-receitas', recV, 'pos');
  setVariacao('kpi-receitas-ah', recAnt !== 0 ? (recV/recAnt)-1 : null);
  setKPI('kpi-despesas', despV, despV < 0 ? 'neg' : null);
  setVariacao('kpi-despesas-ah', despAnt !== 0 ? (despV/despAnt)-1 : null, true);
  setKPI('kpi-saldo', saldV, saldV >= 0 ? 'pos' : 'neg');
  setVariacao('kpi-saldo-ah', saldAnt !== 0 ? (saldV/saldAnt)-1 : null);

  const kpiMarg = document.getElementById('kpi-margem');
  kpiMarg.textContent = margem !== null ? fmtPct(margem) : '—';
  kpiMarg.className = 'card-valor ' + (margem >= 0 ? 'pos' : 'neg');
  document.getElementById('kpi-margem-ant').textContent =
    margemAnt !== null ? `Ant: ${fmtPct(margemAnt)}` : '';

  // ── Mês selecionado ───────────────────────────────────────────────────────
  const cardsMes  = document.getElementById('cards-mes');
  const tituloYTD = document.getElementById('titulo-ytd');
  const tituloMes = document.getElementById('titulo-mes');

  if (!mesFiltro || mesFiltro === 0) {
    // Sem filtro de mês: oculta fileira do mês e títulos
    cardsMes.style.display  = 'none';
    tituloYTD.style.display = 'none';
    tituloMes.style.display = 'none';
    return;
  }

  // Exibe títulos das duas fileiras
  tituloYTD.style.display = 'block';
  tituloMes.style.display = 'block';
  cardsMes.style.display  = 'grid';

  const mesNome = MESES_NOMES[mesFiltro - 1];
  document.getElementById('titulo-mes-label').textContent = `▼ ${mesNome}`;

  const idx = mesFiltro - 1;
  const getM = n => get(linhasRaw, n);

  // Mês: soma de todas as entradas e saídas
  const mesSoma    = (grupos) => grupos.reduce((s, g) => s + (getM(g)?.meses[idx]    ?? 0), 0);
  const mesAntSoma = (grupos) => grupos.reduce((s, g) => s + (getM(g)?.mesesAnt[idx] ?? 0), 0);

  const mRecV  = mesSoma(GRUPOS_RECEITA),     mRecAnt  = mesAntSoma(GRUPOS_RECEITA);
  const mDespV = mesSoma(GRUPOS_DESPESA),     mDespAnt = mesAntSoma(GRUPOS_DESPESA);
  const mSaldV = getM('Resultado do Período')?.meses[idx]    ?? 0;
  const mSaldAnt = getM('Resultado do Período')?.mesesAnt[idx] ?? 0;
  const mMarg    = mRecV   !== 0 ? mSaldV   / mRecV   : null;
  const mMargAnt = mRecAnt !== 0 ? mSaldAnt / mRecAnt : null;

  setKPI('kpi-mes-receitas', mRecV, 'pos');
  setVariacao('kpi-mes-receitas-ah', mRecAnt !== 0 ? (mRecV/mRecAnt)-1 : null);
  setKPI('kpi-mes-despesas', mDespV, mDespV < 0 ? 'neg' : null);
  setVariacao('kpi-mes-despesas-ah', mDespAnt !== 0 ? (mDespV/mDespAnt)-1 : null, true);
  setKPI('kpi-mes-saldo', mSaldV, mSaldV >= 0 ? 'pos' : 'neg');
  setVariacao('kpi-mes-saldo-ah', mSaldAnt !== 0 ? (mSaldV/mSaldAnt)-1 : null);

  const kpiMesMarg = document.getElementById('kpi-mes-margem');
  kpiMesMarg.textContent = mMarg !== null ? fmtPct(mMarg) : '—';
  kpiMesMarg.className = 'card-valor ' + (mMarg >= 0 ? 'pos' : 'neg');
  document.getElementById('kpi-mes-margem-ant').textContent =
    mMargAnt !== null ? `Ant: ${fmtPct(mMargAnt)}` : '';
}

function setKPI(id, valor, classe) {
  const el = document.getElementById(id);
  el.textContent = fmtBRL(valor);
  el.className = 'card-valor' + (classe ? ' ' + classe : '');
}
function setVariacao(id, ah, invertido = false) {
  const el = document.getElementById(id);
  if (ah === null) { el.textContent = ''; el.className = 'card-variacao'; return; }
  const positivo = invertido ? ah <= 0 : ah >= 0;
  el.textContent = fmtAH(ah) + ' vs ano anterior';
  el.className = 'card-variacao ' + (positivo ? 'pos' : 'neg');
}

// ── Tabela ────────────────────────────────────────────────────────────────────
function renderizarTabela(linhas, anoAtual, anoAnterior, mesFiltro) {
  const mesesExibir = mesFiltro === 0 ? [0,1,2,3,4,5,6,7,8,9,10,11] : [mesFiltro - 1];

  const thead = document.getElementById('tabela-header');
  let row1 = '<tr>';
  row1 += `<th rowspan="2" style="text-align:left;min-width:220px">Grupo Gerencial</th>`;
  mesesExibir.forEach(m => row1 += `<th>${MESES_NOMES[m]}</th>`);
  row1 += `<th>Acum. ${anoAtual}</th><th>Acum. ${anoAnterior}</th><th>AV% ${anoAtual}</th><th>AV% ${anoAnterior}</th><th>AH%</th></tr>`;
  thead.innerHTML = row1;

  const tbody = document.getElementById('tabela-body');
  tbody.innerHTML = '';
  const totalCols = mesesExibir.length + 5; // meses + acum atual + acum ant + av + avant + ah

  linhas.forEach(l => {
    // Inserir separador de seção se esta linha é o início de uma seção
    const secao = SECOES_TABELA.find(s => s.antes === l.grupo);
    if (secao) {
      tbody.innerHTML += `<tr>
        <td colspan="${totalCols + 1}" style="background:${secao.cor};color:#fff;font-size:11px;font-weight:700;
          text-transform:uppercase;letter-spacing:1px;padding:7px 14px;">
          ${secao.titulo}
        </td>
      </tr>`;
    }

    const cfg = LINHAS_CONFIG[l.grupo] || { tipo: 'normal', negrito: false };
    let cls = '';
    if (cfg.tipo === 'subtotal') cls = 'linha-subtotal';
    else if (cfg.tipo === 'total') cls = 'linha-total';
    else if (cfg.tipo === 'saldo') cls = 'linha-saldo' + (l.acum < 0 ? ' neg' : '');
    else if (cfg.tipo === 'acum')  cls = 'linha-acum';

    const est = cfg.negrito ? 'style="font-weight:700"' : '';
    let tr = `<tr class="${cls}"><td ${est}>${l.grupo}</td>`;

    mesesExibir.forEach(m => {
      const v = l.meses[m];
      tr += `<td ${est} class="${corValor(v, cfg.tipo)}">${fmtBRL(v)}</td>`;
    });

    tr += `<td ${est} class="${corValor(l.acum, cfg.tipo)}">${fmtBRL(l.acum)}</td>`;
    tr += `<td ${est} class="${corValor(l.acumAnt, cfg.tipo)}">${fmtBRL(l.acumAnt)}</td>`;
    tr += `<td ${est}>${l.av !== null ? fmtPct(l.av) : '—'}</td>`;
    tr += `<td ${est}>${l.avAnt !== null ? fmtPct(l.avAnt) : '—'}</td>`;

    if (l.ah !== null) {
      const positivo = cfg.tipo === 'despesa' ? l.ah <= 0 : l.ah >= 0;
      tr += `<td class="${positivo ? 'ah-pos' : 'ah-neg'}" ${est}>${fmtAH(l.ah)}</td>`;
    } else { tr += `<td>—</td>`; }

    tr += '</tr>';
    tbody.innerHTML += tr;
  });
}

function corValor(v, tipo) {
  if (v === 0) return 'v-zero';
  if (tipo === 'despesa' || tipo === 'total') return v < 0 ? 'v-neg' : '';
  if (tipo === 'saldo' || tipo === 'acum') return v < 0 ? 'v-neg' : 'v-pos';
  return '';
}

// ── Gráficos ──────────────────────────────────────────────────────────────────
function renderizarGraficos(linhas, anoAtual, anoAnterior) {
  const get = n => linhas.find(l => l.grupo === n);
  const rec    = get('Receitas Totais')?.meses      ?? Array(12).fill(0);
  const desp   = get('Despesas Operacionais')?.meses ?? Array(12).fill(0);
  const saldo  = get('Resultado do Período')?.meses  ?? Array(12).fill(0);
  const recAnt  = get('Receitas Totais')?.mesesAnt       ?? Array(12).fill(0);
  const despAnt = get('Despesas Operacionais')?.mesesAnt ?? Array(12).fill(0);

  renderChart('chart-evolucao', 'bar', {
    labels: MESES_NOMES,
    datasets: [
      { label: 'Receitas', data: rec, backgroundColor: 'rgba(37,99,235,.75)', borderRadius: 4, order: 2 },
      { label: 'Despesas', data: desp.map(Math.abs), backgroundColor: 'rgba(185,28,28,.65)', borderRadius: 4, order: 2 },
      { label: 'Saldo Op.', data: saldo, type: 'line', borderColor: '#15803d', backgroundColor: 'rgba(21,128,61,.15)', fill: true, tension: .3, pointRadius: 3, order: 1 },
    ]
  }, {
    plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } }, datalabels: { display: false } },
    scales: {
      y: { ticks: { callback: v => fmtBRL(v), font: { size: 10 } }, grid: { color: '#e2e8f0' } },
      x: { ticks: { font: { size: 11 } }, grid: { display: false } }
    }
  });

  const gruposDespesa = [
    'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
    'Diesel / Grupo Gerador','Impostos e Taxas','Tributos / Depósito Judicial',
    'Manutenção Ressonância','Contratos Fixos','Materiais Médicos','Gás Hélio',
    'Distribuição de Lucros','Aquisição de Patrimônio','Demais Despesas',
  ];
  const labelsDesp = [], valsDesp = [];
  gruposDespesa.forEach(g => {
    const v = Math.abs(get(g)?.acum ?? 0);
    if (v > 0) { labelsDesp.push(g); valsDesp.push(v); }
  });
  const totalDesp = valsDesp.reduce((s, v) => s + v, 0);
  const coresPie = ['#1a3a6b','#2563eb','#3b82f6','#60a5fa','#93c5fd','#b91c1c','#ef4444','#f87171','#fca5a5','#15803d','#22c55e','#86efac','#b45309','#fbbf24'];
  renderChart('chart-composicao', 'doughnut', {
    labels: labelsDesp,
    datasets: [{ data: valsDesp, backgroundColor: coresPie.slice(0, labelsDesp.length), borderWidth: 1 }]
  }, {
    plugins: {
      legend: { position: 'bottom', labels: { font: { size: 10 }, boxWidth: 10 } },
      tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${fmtBRL(ctx.raw)} (${totalDesp > 0 ? (ctx.raw/totalDesp*100).toFixed(1) : 0}%)` } },
      datalabels: {
        display: ctx => totalDesp > 0 && ctx.dataset.data[ctx.dataIndex] / totalDesp >= 0.04,
        formatter: (value) => totalDesp > 0 ? (value / totalDesp * 100).toFixed(1) + '%' : '',
        color: '#fff',
        font: { size: 10, weight: 'bold' },
        textShadowBlur: 4,
        textShadowColor: 'rgba(0,0,0,0.5)',
      },
    },
    cutout: '50%',
  });

  renderChart('chart-comparativo', 'line', {
    labels: MESES_NOMES,
    datasets: [
      { label: `Receitas ${anoAtual}`,    data: rec,              borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.1)', fill: true, tension: .3, pointRadius: 3 },
      { label: `Receitas ${anoAnterior}`, data: recAnt,           borderColor: '#93c5fd', borderDash: [4,3], tension: .3, pointRadius: 2 },
      { label: `Despesas ${anoAtual}`,    data: desp.map(Math.abs), borderColor: '#b91c1c', tension: .3, pointRadius: 3 },
      { label: `Despesas ${anoAnterior}`, data: despAnt.map(Math.abs), borderColor: '#fca5a5', borderDash: [4,3], tension: .3, pointRadius: 2 },
    ]
  }, {
    plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } }, datalabels: { display: false } },
    scales: {
      y: { ticks: { callback: v => fmtBRL(v), font: { size: 10 } }, grid: { color: '#e2e8f0' } },
      x: { ticks: { font: { size: 11 } }, grid: { display: false } }
    }
  });
}

function renderChart(id, tipo, data, options) {
  if (charts[id]) { charts[id].destroy(); }
  const ctx = document.getElementById(id).getContext('2d');
  charts[id] = new Chart(ctx, {
    type: tipo, data,
    options: { responsive: true, maintainAspectRatio: false, ...options }
  });
}

// ── Análise CFO ───────────────────────────────────────────────────────────────
function renderizarAnaliseCFO(linhas, anoAtual, anoAnterior) {
  const get = n => linhas.find(l => l.grupo === n);
  const rec  = get('Receitas Totais');
  const desp = get('Despesas Operacionais');
  const sald = get('Resultado do Período');

  const recV  = rec?.acum  ?? 0;
  const despV = desp?.acum ?? 0;
  const saldV = sald?.acum ?? 0;
  const recAnt = rec?.acumAnt ?? 0;
  const margem    = recV  !== 0 ? saldV / recV  : null;
  const margemAnt = recAnt !== 0 ? (sald?.acumAnt ?? 0) / recAnt : null;

  const variacoes = linhas
    .filter(l => l.ah !== null && !['Receitas Totais','Despesas Operacionais','Resultado Operacional','Total Financiamento','Total Investimento','Resultado do Período','Saldo Acumulado'].includes(l.grupo))
    .map(l => ({ grupo: l.grupo, ah: l.ah, acum: l.acum }))
    .sort((a,b) => Math.abs(b.ah) - Math.abs(a.ah))
    .slice(0, 5);

  const alertas = [];
  if (saldV < 0) alertas.push(`Resultado do período negativo: ${fmtBRL(saldV)}`);
  if (margem !== null && margem < 0.05) alertas.push(`Margem de caixa abaixo de 5%: ${fmtPct(margem)}`);
  const helio = get('Gás Hélio');
  if (helio?.ah > 0.2) alertas.push(`Gás Hélio com alta expressiva: ${fmtAH(helio.ah)}`);
  const pessoal = get('Despesas com Pessoal');
  if (pessoal && recV !== 0 && Math.abs(pessoal.acum) / recV > 0.35)
    alertas.push(`Pessoal representa mais de 35% da receita: ${fmtPct(Math.abs(pessoal.acum) / recV)}`);

  const grid = document.getElementById('cfo-grid');

  let html = `<div class="cfo-bloco">
    <h4>Resumo Executivo</h4><ul>
    <li>Receitas ${anoAtual}: <span class="destaque">${fmtBRL(recV)}</span>${recAnt ? ' (ant: '+fmtBRL(recAnt)+')' : ''}</li>
    <li>Despesas ${anoAtual}: <span class="destaque">${fmtBRL(despV)}</span></li>
    <li>Saldo Operacional: <span class="destaque" style="color:${saldV>=0?'var(--verde)':'var(--vermelho)'}">${fmtBRL(saldV)}</span></li>
    <li>Margem de Caixa: <span class="destaque">${margem !== null ? fmtPct(margem) : '—'}</span></li>
    </ul></div>`;

  html += `<div class="cfo-bloco"><h4>Maiores Variações AH% vs ${anoAnterior}</h4><ul>`;
  if (!variacoes.length) html += `<li>Sem dados de comparativo.</li>`;
  else variacoes.forEach(v => {
    const cor = v.ah >= 0 ? 'var(--verde)' : 'var(--vermelho)';
    html += `<li>${v.grupo}: <span class="destaque" style="color:${cor}">${fmtAH(v.ah)}</span> (${fmtBRL(v.acum)})</li>`;
  });
  html += `</ul></div>`;

  html += `<div class="cfo-bloco ${alertas.length ? 'alerta' : 'ok'}">
    <h4>${alertas.length ? '⚠ Alertas' : '✓ Saúde Financeira'}</h4><ul>`;
  if (!alertas.length) html += `<li>Nenhum alerta identificado no período.</li>`;
  else alertas.forEach(a => html += `<li>${a}</li>`);
  html += `</ul></div>`;

  const gruposDespesaRank = [
    'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
    'Diesel / Grupo Gerador','Impostos e Taxas','Manutenção Ressonância',
    'Contratos Fixos','Materiais Médicos','Gás Hélio','Demais Despesas'
  ].map(g => ({ grupo: g, v: Math.abs(get(g)?.acum ?? 0) }))
   .filter(x => x.v > 0).sort((a,b) => b.v - a.v).slice(0,5);

  html += `<div class="cfo-bloco"><h4>Top Despesas Operacionais</h4><ul>`;
  gruposDespesaRank.forEach((x,i) => {
    const pct = recV !== 0 ? fmtPct(x.v/recV) : '—';
    html += `<li>${i+1}. ${x.grupo}: <span class="destaque">${fmtBRL(x.v)}</span> <small>(${pct} da receita)</small></li>`;
  });
  html += `</ul></div>`;

  grid.innerHTML = html;
}

// ── Modal Classificação ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-classificacao').addEventListener('click', abrirModalClassificacao);
});

async function abrirModalClassificacao() {
  const modal = document.getElementById('modal-class');
  const conteudo = document.getElementById('modal-class-conteudo');
  modal.style.display = 'block';

  try {
    const resp = await fetch(`classificacao.json?v=${Date.now()}`);
    const cfg = await resp.json();
    const depara = cfg.depara || {};

    // Agrupar por grupo gerencial para exibição
    const porGrupo = {};
    for (const [plano, grupo] of Object.entries(depara)) {
      if (!porGrupo[grupo]) porGrupo[grupo] = [];
      porGrupo[grupo].push(plano);
    }

    const COR_GRUPO = {
      'Recebido Líquido':           '#dcfce7',
      'Receita Financeira':         '#bbf7d0',
      'Honorários Médicos':         '#fee2e2',
      'Despesas com Pessoal':       '#fecaca',
      'Prestadores':                '#fed7aa',
      'Energia / Luz':              '#fef9c3',
      'Diesel / Grupo Gerador':     '#fef3c7',
      'Impostos e Taxas':           '#e0e7ff',
      'Tributos / Depósito Judicial':'#ede9fe',
      'Manutenção Ressonância':     '#cffafe',
      'Contratos Fixos':            '#dbeafe',
      'Materiais Médicos':          '#fce7f3',
      'Gás Hélio':                  '#d1fae5',
      'Distribuição de Lucros':     '#f3e8ff',
      'Aquisição de Patrimônio':    '#ffedd5',
      'Demais Despesas':            '#f1f5f9',
    };

    let html = '';

    // Transferências ignoradas
    html += `<div style="margin-bottom:16px;background:#fef9c3;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;">
      <div style="font-size:11px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">🚫 Ignorados (transferências internas — zeradas)</div>
      <div style="font-size:12px;color:#78350f;">${(cfg.transferencias_ignorar||[]).map(t=>`<span style="background:#fef3c7;padding:2px 8px;border-radius:4px;margin:2px;display:inline-block;">${t}</span>`).join('')}</div>
    </div>`;

    // Tabela De-Para
    html += `<table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead>
        <tr style="background:#0d2444;color:#fff;">
          <th style="padding:8px 12px;text-align:left;width:50%;">Plano de Contas (valor exato no Excel)</th>
          <th style="padding:8px 12px;text-align:left;">Grupo Gerencial</th>
        </tr>
      </thead>
      <tbody>`;

    // Ordenar por grupo para facilitar leitura
    const entradas = Object.entries(depara).sort((a,b) => a[1].localeCompare(b[1]));
    entradas.forEach(([plano, grupo], i) => {
      const bg = i % 2 === 0 ? '#fff' : '#f8fafc';
      const badge = COR_GRUPO[grupo] || '#e2e8f0';
      html += `<tr style="background:${bg};">
        <td style="padding:6px 12px;border-bottom:1px solid #e2e8f0;">${plano}</td>
        <td style="padding:6px 12px;border-bottom:1px solid #e2e8f0;">
          <span style="background:${badge};padding:2px 10px;border-radius:10px;font-size:11px;font-weight:600;">${grupo}</span>
        </td>
      </tr>`;
    });

    html += `<tr style="background:#f8fafc;">
      <td style="padding:6px 12px;font-style:italic;color:#64748b;">Qualquer outro (não listado acima)</td>
      <td style="padding:6px 12px;"><span style="background:#f1f5f9;padding:2px 10px;border-radius:10px;font-size:11px;font-weight:600;">Demais Despesas / Recebido Líquido</span></td>
    </tr>`;

    html += `</tbody></table>`;

    // Instrução
    html += `<div style="margin-top:16px;background:#e8f0fe;border-radius:8px;padding:14px 16px;font-size:12px;color:#1a3a6b;">
      <strong>Como ajustar:</strong><br>
      1. Abra <code style="background:#c7d9f7;padding:1px 5px;border-radius:3px;">classificacao.json</code> na pasta do projeto (pode usar Notepad ou Excel)<br>
      2. Em <code>"depara"</code>, adicione: <code>"Nome exato do Plano de Contas": "Grupo Gerencial"</code><br>
      3. Salve e rode <code style="background:#c7d9f7;padding:1px 5px;border-radius:3px;">npm run publicar</code> no terminal
    </div>`;

    conteudo.innerHTML = html;
  } catch (e) {
    conteudo.innerHTML = `<p style="color:red">Erro ao carregar classificacao.json: ${e.message}</p>`;
  }
}

// ── UI helpers ────────────────────────────────────────────────────────────────
function mostrarLoading(v) {
  document.getElementById('loading').className = v ? 'visivel' : '';
  if (v) document.getElementById('conteudo').style.display = 'none';
}
function mostrarAlerta(msg) {
  const el = document.getElementById('alerta');
  el.textContent = msg;
  el.className = 'visivel';
}
function esconderAlerta() { document.getElementById('alerta').className = ''; }
