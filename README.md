# Dashboard FP&A — Fluxo de Caixa Gerencial

Dashboard executivo de Fluxo de Caixa Gerencial com visão CFO, leitura automática de arquivos Excel.

## Como rodar

### 1. Pré-requisitos
- [Node.js](https://nodejs.org) versão 18 ou superior

### 2. Instalar dependências
```bash
cd dashboard
npm install
```

### 3. Colocar os arquivos Excel na pasta /data
Copie ou crie um atalho/symlink dos arquivos `.xlsx` para a pasta `dashboard/data/`:
```
dashboard/data/354_2021.xlsx
dashboard/data/354_2022.xlsx
...
```

**Atalho rápido:** Você pode configurar o servidor para ler diretamente da pasta do OneDrive
sem copiar os arquivos. Veja a seção abaixo.

### 4. Iniciar o servidor
```bash
npm start
```

Acesse: **http://localhost:3000**

---

## Configurar o caminho da pasta de dados

Abra `server.js` e edite a constante `DATA_DIR` no topo do arquivo:

```js
// Opção 1 — pasta /data dentro do projeto (padrão)
const DATA_DIR = path.join(__dirname, 'data');

// Opção 2 — pasta do OneDrive diretamente (sem precisar copiar os arquivos)
const DATA_DIR = 'C:\\Users\\rafae_did91di\\OneDrive\\Área de Trabalho\\Ressonância\\Relatórios Fluxo de Caixa';
```

Salve e reinicie o servidor (`npm start`).

---

## Atualizar os dados

- Clique no botão **"↻ Atualizar dados"** na barra de filtros.
- O servidor também monitora a pasta automaticamente com `fs.watch`: quando um arquivo `.xlsx`
  for modificado, o cache é invalidado e o próximo acesso relê o arquivo.

---

## Padrão esperado dos arquivos Excel

| Campo | Valor esperado |
|---|---|
| Nome do arquivo | `354_AAAA.xlsx` (qualquer nome com 4 dígitos de ano funciona) |
| Nome da aba | Qualquer (usa a primeira aba) |
| Linha de cabeçalho | Detectada automaticamente (busca por "Venc") |
| Data principal | Dt. Comp. → Dt. Lanc. → Dt. Venc. (fallback automático) |
| Valor | Coluna V.Real → Pago (fallback) |
| Seção | Marcadores "ENTRADA" / "SAIDA" na coluna A |

---

## Estrutura do projeto

```
dashboard/
├── server.js      Backend Express: lê /data, processa xlsx, expõe API REST
├── index.html     Interface do dashboard
├── style.css      Estilos (layout executivo azul escuro)
├── app.js         Lógica frontend (fetch, gráficos, tabela)
├── package.json
├── data/          Coloque os arquivos .xlsx aqui (ou configure DATA_DIR)
└── README.md
```

## API

| Endpoint | Descrição |
|---|---|
| `GET /api/fluxo-caixa?ano=2024` | Retorna dados consolidados do ano |
| `POST /api/refresh` | Limpa o cache (force reload) |

---

## Classificação gerencial

As regras de classificação estão no topo de `server.js` na constante `GRUPOS_DESPESA`.
Edite as palavras-chave para ajustar a classificação sem alterar o restante do código.
