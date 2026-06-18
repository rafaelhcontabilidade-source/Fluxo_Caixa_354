// ── Constantes ─────────────────────────────────────────────────────────────
const API = 'http://localhost:3000/api/fluxo-caixa';
const MESES_NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

const LINHAS_CONFIG = {
  'Recebido Líquido':              { tipo: 'receita',  negrito: false },
  'Receita Financeira':            { tipo: 'receita',  negrito: false },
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
  'Distribuição de Lucros':        { tipo: 'despesa',  negrito: false },
  'Aquisição de Patrimônio':       { tipo: 'despesa',  negrito: false },
  'Demais Despesas':               { tipo: 'despesa',  negrito: false },
  'Despesas Totais':               { tipo: 'total',    negrito: true  },
  'Saldo Operacional':             { tipo: 'saldo',    negrito: true  },
  'Saldo Acumulado':               { tipo: 'acum',     negrito: true  },
};

// ── Estado global ──────────────────────────────────────────────────────────
let dadosGlobais = null;
let charts = {};

// ── Formatadores ────────────────────────────────────────────────────────────
const fmtBRL = v => {
  if (v === null || v === undefined) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
};
const fmtPct = v => {
  if (v === null || v === undefined) return '—';
  return (v >= 0 ? '' : '') + new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
};
const fmtAH = v => {
  if (v === null || v === undefined) return '—';
  const s = (v >= 0 ? '+' : '') + new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
  return s;
};

// ── Inicialização ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-atualizar').addEventListener('click', () => {
    invalidarCache().then(() => carregarDados());
  });
  document.getElementById('sel-ano').addEventListener('change', () => carregarDados());
  document.getElementById('sel-mes').addEventListener('change', () => renderizar());
  carregarDados();
});

async function invalidarCache() {
  try { await fetch('http://localhost:3000/api/refresh', { method: 'POST' }); } catch (_) {}
}

async function carregarDados() {
  const anoSel = document.getElementById('sel-ano').value;
  const url = anoSel ? `${API}?ano=${anoSel}` : API;

  mostrarLoading(true);
  esconderAlerta();

  try {
    const resp = await fetch(url);
    const json = await resp.json();

    if (json.erro) {
      mostrarAlerta(json.erro);
      mostrarLoading(false);
      return;
    }

    dadosGlobais = json;
    popularFiltroAno(json.anos, json.anoAtual);
    renderizar();
    document.getElementById('ultima-atualizacao').textContent =
      'Atualizado em ' + new Date().toLocaleString('pt-BR');
  } catch (err) {
    mostrarAlerta('Não foi possível conectar ao servidor. Verifique se o Node.js está rodando (npm start).');
    console.error(err);
  } finally {
    mostrarLoading(false);
  }
}

function popularFiltroAno(anos, anoAtual) {
  const sel = document.getElementById('sel-ano');
  const valorAtual = sel.value;
  sel.innerHTML = '';
  anos.forEach(a => {
    const opt = document.createElement('option');
    opt.value = a;
    opt.textContent = a;
    if (a == anoAtual || a == valorAtual) opt.selected = true;
    sel.appendChild(opt);
  });
}

// ── Render principal ───────────────────────────────────────────────────────
function renderizar() {
  if (!dadosGlobais) return;

  const mesFiltro = parseInt(document.getElementById('sel-mes').value);
  const { linhas, anoAtual, anoAnterior } = dadosGlobais;

  // Filtrar por mês se selecionado
  const linhasFiltradas = linhas.map(l => {
    if (mesFiltro === 0) return l;
    // Quando mês específico: usar apenas o mês selecionado como "acumulado"
    const v = l.meses[mesFiltro - 1];
    const vAnt = l.mesesAnt[mesFiltro - 1];
    const receitasFilt = linhas.find(x => x.grupo === 'Receitas Totais');
    const recFiltV = receitasFilt ? receitasFilt.meses[mesFiltro - 1] : 0;
    const recFiltAnt = receitasFilt ? receitasFilt.mesesAnt[mesFiltro - 1] : 0;
    return {
      ...l,
      acum: v,
      acumAnt: vAnt,
      av: recFiltV !== 0 ? v / recFiltV : null,
      avAnt: recFiltAnt !== 0 ? vAnt / recFiltAnt : null,
      ah: vAnt !== 0 ? (v / vAnt) - 1 : null,
    };
  });

  renderizarCards(linhasFiltradas, mesFiltro);
  renderizarTabela(linhas, anoAtual, anoAnterior, mesFiltro);
  renderizarGraficos(linhas, anoAtual, anoAnterior);
  renderizarAnaliseCFO(linhasFiltradas, anoAtual, anoAnterior);

  document.getElementById('conteudo').style.display = 'block';
}

// ── Cards KPI ───────────────────────────────────────────────────────────────
function renderizarCards(linhas, mesFiltro) {
  const get = nome => linhas.find(l => l.grupo === nome);
  const rec = get('Receitas Totais');
  const desp = get('Despesas Totais');
  const saldo = get('Saldo Operacional');
  const acum = get('Saldo Acumulado');

  const recV = rec?.acum ?? 0;
  const despV = desp?.acum ?? 0;
  const saldoV = saldo?.acum ?? 0;
  const acumV = acum?.acum ?? 0;
  const recAnt = rec?.acumAnt ?? 0;
  const despAnt = desp?.acumAnt ?? 0;
  const saldoAnt = saldo?.acumAnt ?? 0;
  const acumAnt = acum?.acumAnt ?? 0;

  const margem = recV !== 0 ? saldoV / recV : null;
  const margemAnt = recAnt !== 0 ? saldoAnt / recAnt : null;

  setKPI('kpi-receitas', recV, 'pos');
  setVariacao('kpi-receitas-ah', recAnt !== 0 ? (recV / recAnt) - 1 : null);

  setKPI('kpi-despesas', despV, despV < 0 ? 'neg' : null);
  setVariacao('kpi-despesas-ah', despAnt !== 0 ? (despV / despAnt) - 1 : null, true);

  setKPI('kpi-saldo', saldoV, saldoV >= 0 ? 'pos' : 'neg');
  setVariacao('kpi-saldo-ah', saldoAnt !== 0 ? (saldoV / saldoAnt) - 1 : null);

  const kpiMarg = document.getElementById('kpi-margem');
  kpiMarg.textContent = margem !== null ? fmtPct(margem) : '—';
  kpiMarg.className = 'card-valor ' + (margem >= 0 ? 'pos' : 'neg');
  document.getElementById('kpi-margem-ant').textContent =
    margemAnt !== null ? `Ant: ${fmtPct(margemAnt)}` : '';

  setKPI('kpi-acum', acumV, acumV >= 0 ? 'pos' : 'neg');
  document.getElementById('kpi-acum-ant').textContent =
    acumAnt !== 0 ? `Ant: ${fmtBRL(acumAnt)}` : '';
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

// ── Tabela executiva ────────────────────────────────────────────────────────
function renderizarTabela(linhas, anoAtual, anoAnterior, mesFiltro) {
  const mesesExibir = mesFiltro === 0
    ? [0,1,2,3,4,5,6,7,8,9,10,11]
    : [mesFiltro - 1];

  // Cabeçalho
  const thead = document.getElementById('tabela-header');
  thead.innerHTML = '';
  let row1 = '<tr>';
  row1 += `<th rowspan="2" style="text-align:left;min-width:220px">Grupo Gerencial</th>`;
  mesesExibir.forEach(m => row1 += `<th>${MESES_NOMES[m]}</th>`);
  row1 += `<th>Acum. ${anoAtual}</th><th>Acum. ${anoAnterior}</th><th>AV% ${anoAtual}</th><th>AV% ${anoAnterior}</th><th>AH%</th></tr>`;
  thead.innerHTML = row1;

  // Corpo
  const tbody = document.getElementById('tabela-body');
  tbody.innerHTML = '';

  linhas.forEach(l => {
    const cfg = LINHAS_CONFIG[l.grupo] || { tipo: 'normal', negrito: false };
    let cls = '';
    if (cfg.tipo === 'subtotal') cls = 'linha-subtotal';
    else if (cfg.tipo === 'total')    cls = 'linha-total';
    else if (cfg.tipo === 'saldo')    cls = 'linha-saldo' + (l.acum < 0 ? ' neg' : '');
    else if (cfg.tipo === 'acum')     cls = 'linha-acum';

    let tr = `<tr class="${cls}">`;
    const estilo = cfg.negrito ? 'style="font-weight:700"' : '';
    tr += `<td ${estilo}>${l.grupo}</td>`;

    mesesExibir.forEach(m => {
      const v = l.meses[m];
      tr += `<td ${estilo} class="${corValor(v, cfg.tipo)}">${fmtBRL(v)}</td>`;
    });

    tr += `<td ${estilo} class="${corValor(l.acum, cfg.tipo)}">${fmtBRL(l.acum)}</td>`;
    tr += `<td ${estilo} class="${corValor(l.acumAnt, cfg.tipo)}">${fmtBRL(l.acumAnt)}</td>`;
    tr += `<td ${estilo}>${l.av !== null ? fmtPct(l.av) : '—'}</td>`;
    tr += `<td ${estilo}>${l.avAnt !== null ? fmtPct(l.avAnt) : '—'}</td>`;

    if (l.ah !== null) {
      const positivo = cfg.tipo === 'despesa' ? l.ah <= 0 : l.ah >= 0;
      tr += `<td class="${positivo ? 'ah-pos' : 'ah-neg'}" ${estilo}>${fmtAH(l.ah)}</td>`;
    } else {
      tr += `<td>—</td>`;
    }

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

// ── Gráficos ────────────────────────────────────────────────────────────────
function renderizarGraficos(linhas, anoAtual, anoAnterior) {
  const get = nome => linhas.find(l => l.grupo === nome);

  const rec   = get('Receitas Totais')?.meses ?? Array(12).fill(0);
  const desp  = get('Despesas Totais')?.meses ?? Array(12).fill(0);
  const saldo = get('Saldo Operacional')?.meses ?? Array(12).fill(0);
  const recAnt  = get('Receitas Totais')?.mesesAnt ?? Array(12).fill(0);
  const despAnt = get('Despesas Totais')?.mesesAnt ?? Array(12).fill(0);

  // Gráfico 1: Evolução mensal
  renderChart('chart-evolucao', 'bar', {
    labels: MESES_NOMES,
    datasets: [
      { label: 'Receitas', data: rec, backgroundColor: 'rgba(37,99,235,.75)', borderRadius: 4, order: 2 },
      { label: 'Despesas', data: desp.map(Math.abs), backgroundColor: 'rgba(185,28,28,.65)', borderRadius: 4, order: 2 },
      { label: 'Saldo Op.', data: saldo, type: 'line', borderColor: '#15803d', backgroundColor: 'rgba(21,128,61,.15)', fill: true, tension: .3, pointRadius: 3, order: 1 },
    ]
  }, {
    plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } },
    scales: {
      y: { ticks: { callback: v => fmtBRL(v), font: { size: 10 } }, grid: { color: '#e2e8f0' } },
      x: { ticks: { font: { size: 11 } }, grid: { display: false } }
    }
  });

  // Gráfico 2: Composição das despesas (donut)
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
  const coresPie = ['#1a3a6b','#2563eb','#3b82f6','#60a5fa','#93c5fd','#b91c1c','#ef4444','#f87171','#fca5a5','#15803d','#22c55e','#86efac','#b45309','#fbbf24'];
  renderChart('chart-composicao', 'doughnut', {
    labels: labelsDesp,
    datasets: [{ data: valsDesp, backgroundColor: coresPie.slice(0, labelsDesp.length), borderWidth: 1 }]
  }, {
    plugins: {
      legend: { position: 'bottom', labels: { font: { size: 10 }, boxWidth: 10 } },
      tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${fmtBRL(ctx.raw)}` } }
    },
    cutout: '55%',
  });

  // Gráfico 3: Comparativo mensal
  renderChart('chart-comparativo', 'line', {
    labels: MESES_NOMES,
    datasets: [
      { label: `Receitas ${anoAtual}`,    data: rec,    borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.1)', fill: true, tension: .3, pointRadius: 3 },
      { label: `Receitas ${anoAnterior}`, data: recAnt, borderColor: '#93c5fd', borderDash: [4,3], tension: .3, pointRadius: 2 },
      { label: `Despesas ${anoAtual}`,    data: desp.map(Math.abs), borderColor: '#b91c1c', tension: .3, pointRadius: 3 },
      { label: `Despesas ${anoAnterior}`, data: despAnt.map(Math.abs), borderColor: '#fca5a5', borderDash: [4,3], tension: .3, pointRadius: 2 },
    ]
  }, {
    plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } },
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
    type: tipo,
    data,
    options: { responsive: true, maintainAspectRatio: false, ...options }
  });
}

// ── Análise CFO ─────────────────────────────────────────────────────────────
function renderizarAnaliseCFO(linhas, anoAtual, anoAnterior) {
  const get = nome => linhas.find(l => l.grupo === nome);
  const rec  = get('Receitas Totais');
  const desp = get('Despesas Totais');
  const sald = get('Saldo Operacional');

  const recV  = rec?.acum ?? 0;
  const despV = desp?.acum ?? 0;
  const saldV = sald?.acum ?? 0;
  const recAnt  = rec?.acumAnt ?? 0;
  const margem = recV !== 0 ? saldV / recV : null;

  // Top variações AH%
  const variacoes = linhas
    .filter(l => l.ah !== null && !['Receitas Totais','Despesas Totais','Saldo Operacional','Saldo Acumulado'].includes(l.grupo))
    .map(l => ({ grupo: l.grupo, ah: l.ah, acum: l.acum }))
    .sort((a, b) => Math.abs(b.ah) - Math.abs(a.ah))
    .slice(0, 5);

  // Alertas
  const alertas = [];
  if (saldV < 0) alertas.push(`Saldo operacional negativo: ${fmtBRL(saldV)}`);
  if (margem !== null && margem < 0.05) alertas.push(`Margem de caixa abaixo de 5%: ${fmtPct(margem)}`);
  const helio = get('Gás Hélio');
  if (helio && helio.ah !== null && helio.ah > 0.2) alertas.push(`Gás Hélio com alta expressiva: ${fmtAH(helio.ah)}`);
  const pessoal = get('Despesas com Pessoal');
  if (pessoal && recV !== 0 && Math.abs(pessoal.acum) / recV > 0.35) alertas.push(`Pessoal representa mais de 35% da receita: ${fmtPct(Math.abs(pessoal.acum) / recV)}`);

  const grid = document.getElementById('cfo-grid');
  grid.innerHTML = '';

  // Bloco de destaques
  let html = `<div class="cfo-bloco">
    <h4>Resumo Executivo</h4>
    <ul>
      <li>Receitas ${anoAtual}: <span class="destaque">${fmtBRL(recV)}</span>${recAnt ? ' (ant: ' + fmtBRL(recAnt) + ')' : ''}</li>
      <li>Despesas ${anoAtual}: <span class="destaque">${fmtBRL(despV)}</span></li>
      <li>Saldo Operacional: <span class="destaque" style="color:${saldV >= 0 ? 'var(--verde)' : 'var(--vermelho)'}">${fmtBRL(saldV)}</span></li>
      <li>Margem de Caixa: <span class="destaque">${margem !== null ? fmtPct(margem) : '—'}</span></li>
    </ul>
  </div>`;

  // Bloco maiores variações
  html += `<div class="cfo-bloco">
    <h4>Maiores Variações AH% vs ${anoAnterior}</h4>
    <ul>`;
  if (variacoes.length === 0) {
    html += `<li>Sem dados de comparativo disponíveis.</li>`;
  } else {
    variacoes.forEach(v => {
      const cor = v.ah >= 0 ? 'var(--verde)' : 'var(--vermelho)';
      html += `<li>${v.grupo}: <span class="destaque" style="color:${cor}">${fmtAH(v.ah)}</span> (${fmtBRL(v.acum)})</li>`;
    });
  }
  html += `</ul></div>`;

  // Bloco alertas
  html += `<div class="cfo-bloco ${alertas.length > 0 ? 'alerta' : 'ok'}">
    <h4>${alertas.length > 0 ? '⚠ Alertas' : '✓ Saúde Financeira'}</h4>
    <ul>`;
  if (alertas.length === 0) {
    html += `<li>Nenhum alerta identificado no período.</li>`;
  } else {
    alertas.forEach(a => html += `<li>${a}</li>`);
  }
  html += `</ul></div>`;

  // Bloco top despesas
  const gruposDespesaRank = [
    'Honorários Médicos','Despesas com Pessoal','Prestadores','Energia / Luz',
    'Diesel / Grupo Gerador','Impostos e Taxas','Manutenção Ressonância',
    'Contratos Fixos','Materiais Médicos','Gás Hélio','Demais Despesas'
  ].map(g => ({ grupo: g, v: Math.abs(get(g)?.acum ?? 0) }))
   .filter(x => x.v > 0)
   .sort((a, b) => b.v - a.v)
   .slice(0, 5);

  html += `<div class="cfo-bloco">
    <h4>Top Despesas por Volume</h4>
    <ul>`;
  gruposDespesaRank.forEach((x, i) => {
    const pct = recV !== 0 ? fmtPct(x.v / recV) : '—';
    html += `<li>${i + 1}. ${x.grupo}: <span class="destaque">${fmtBRL(x.v)}</span> <small>(${pct} da receita)</small></li>`;
  });
  html += `</ul></div>`;

  grid.innerHTML = html;
}

// ── Utilitários de UI ───────────────────────────────────────────────────────
function mostrarLoading(visivel) {
  document.getElementById('loading').className = visivel ? 'visivel' : '';
  if (visivel) document.getElementById('conteudo').style.display = 'none';
}
function mostrarAlerta(msg) {
  const el = document.getElementById('alerta');
  el.textContent = msg;
  el.className = 'visivel';
}
function esconderAlerta() {
  document.getElementById('alerta').className = '';
}
