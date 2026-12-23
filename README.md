# GeneVenn 2.0

**GeneVenn 2.0** is a client-side bioinformatics tool for gene set overlap analysis. **Vijayaraj Nagarajan** and **Rachel R. Caspi** developed it at the Laboratory of Immunology, National Eye Institute, National Institutes of Health, Bethesda, MD, USA, as an update to the 2007 GeneVenn web application. All parsing, set algebra, statistical testing, clustering, figure rendering, and file export run locally with no backend server.

Live deployment: [https://genevenn.github.io/](https://genevenn.github.io/)

## System Architecture

![GeneVenn 2.0 System Architecture](public/images/genevenn2-architecture.svg)

The browser app, command line and local MCP server share the same four-step analysis engine.<br>
Each runs on your device and compares 2 to 8 gene sets without a hosted analysis service.

## Scope and Capabilities

- **Input & DEG Table Importer:** Compare 2 to 8 gene lists via pasted text or drag-and-drop (`.txt`, `.csv`, `.tsv`, `.xlsx`). Pasted text and an uploaded file on the same card merge into one deduplicated set. Multi-column differential expression tables (`DESeq2`, `edgeR`, `limma`) open an interactive importer with `padj`/`FDR` and `|log2FC|` cutoffs and optional `Up & Down` splitting.
- **Visualizations:**
  - **Classic Venn** (2–6 sets) with draggable set labels, Okabe-Ito colorblind-safe default colors, and optional SVG hatch patterns.
  - **Area-Proportional Euler** (2–3 sets) fitted analytically (2 sets) or by Nelder–Mead optimization (3 sets), with explicit fallback notice when circle geometry cannot represent the overlap accurately.
  - **UpSet Plot** for multi-set intersection counts and set sizes without Venn region clutter.
  - **Pairwise Similarity Heatmap** showing Jaccard Index, Overlap Coefficient, or Shared Count with optional UPGMA hierarchical clustering and dendrogram ordering.
- **Log-Space Exact Overlap Statistics:** Pairwise exact hypergeometric (one-sided Fisher's exact) upper-tail p-values, SuperExactTest-style exact multi-set intersection probabilities, expected counts, fold enrichment, and Benjamini–Hochberg FDR. Each test sums the full feasible upper tail in log-space. Exclusive tests use the complements of excluded sets for both expectation and probability. BH adjusts all pairs, all inclusive subsets of at least two sets, and all exclusive subsets of at least two sets separately, including zero overlaps as `p = 1`. Enrichment requires a positive integer background size at least as large as the union or a nonempty background list containing every observed identifier.
- **Explorer & Exports:** Click any region count to inspect matching genes, open passive outbound links (NCBI Gene, NCBI Nucleotide, Ensembl, UniProt, GeneCards, HGNC across 6 organisms), copy lists for external enrichment tools, export SVG, 300/600 DPI PNG, Print/PDF, Binary Presence/Absence Matrices (`.csv`/`.xlsx`), Statistics `.csv`, and reproducible **R (`ggVennDiagram` / `UpSetR`)** and **Python (`matplotlib-venn` / `upsetplot`)** scripts.
- **Pure Overlap Scope:** Over-Representation Analysis (ORA), pathway databases, and `.gmt` enrichment are intentionally out of scope.

## Privacy and Zero-Network Design

- **Local execution:** All computation runs in the browser (or locally via the CLI / `stdio` MCP server). Gene lists and files are never uploaded.
- **No external requests or tracking:** No `fetch()`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, cookies, external font CDNs, or analytics scripts.
- **Strict Content-Security-Policy (CSP):** `default-src 'self'; connect-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self';`.
- **Shareable `#hash` links:** Small and medium workspaces compress into the `#gv2=` URL fragment via `lz-string`; browsers do not send URL fragments to servers.
- **Impact measurement:** Adoption is tracked externally via citations, GitHub stars/forks, and Zenodo archive DOIs rather than in-app telemetry.

## Accessibility and Section 508 Compliance

- Colorblind-safe **Okabe-Ito** default palette paired with set letters, numeric counts, and optional SVG hatch patterns.
- WCAG 2.1 AA contrast ratios across Light, Soft Paper, and Dark UI themes and White / Transparent / Dark Slide figure backgrounds, with luminance-aware label ink inside overlapping regions.
- Keyboard navigation (`Tab`, `ArrowLeft`/`ArrowRight`, `Enter`, `Space`, `Escape`), Skip-to-Main-Content link, semantic landmarks, `aria-live="polite"` status announcements, accessible SVG `<title>`/`<desc>`, and tabular equivalents.
- Respects `prefers-reduced-motion: reduce` and reflows cleanly at 200% browser zoom.

## Local / Offline Personal Installation Guide

You can run **GeneVenn 2.0** offline on a laptop, workstation, or air-gapped machine. All commands below bind to **`127.0.0.1` (loopback)** rather than a wildcard interface so the local static server is reachable only from your own machine.

> **Why not double-click `index.html` directly?**
> Browsers restrict ES module scripts (`<script type="module">`) loaded over `file://` URLs. Serving the built folder over `http://127.0.0.1` satisfies browser module rules while keeping all traffic strictly local and offline.

### Interactive Step-by-Step Offline Guides (Methods 1–5)

The built app links to these self-contained guides via `./guides/...`; in the source tree they live in `public/guides/`:

- Method 1: Pre-built genevenn2-dist.zip + Python (No Node, No Admin) — [`./guides/genevenn2-offline-python-guide-method1.html`](https://genevenn.github.io/guides/genevenn2-offline-python-guide-method1.html)
- Method 2: Source + Conda/Mamba + Node 24 LTS — [`./guides/genevenn2-offline-conda-guide-method2.html`](https://genevenn.github.io/guides/genevenn2-offline-conda-guide-method2.html)
- Method 3: Source + nvm / Portable Node ZIP — [`./guides/genevenn2-offline-nvm-guide-method3.html`](https://genevenn.github.io/guides/genevenn2-offline-nvm-guide-method3.html)
- Method 4: Podman / Docker Container (with HTTP CSP check) — [`./guides/genevenn2-offline-container-guide-method4.html`](https://genevenn.github.io/guides/genevenn2-offline-container-guide-method4.html)
- Method 5: CLI & Local stdio MCP Server (ChatGPT Desktop, Codex, Claude, Cursor, VS Code) — [`./guides/genevenn2-offline-cli-mcp-guide-method5.html`](https://genevenn.github.io/guides/genevenn2-offline-cli-mcp-guide-method5.html)

### Comparison of Local Methods

| Method | Admin Rights Needed? | Best For | Setup Time | Offline / Air-Gapped | Customizable |
| --- | --- | --- | --- | --- | --- |
| **Method 1: Pre-Built ZIP + Python** | **No** | Quick offline use without Node.js or Docker | ~1 min | Yes (copy ZIP) | No |
| **Methods 2–3: Build from Source (Conda / `nvm`)** | **No** | Running tests, using CLI/MCP, modifying source | ~3–5 min | Yes (after build) | Yes |
| **Method 4: Docker or Rootless Podman** | **No** (rootless Podman) / Docker group | Isolated static container with HTTP CSP headers | ~2–4 min | Yes (`save` / `load` tar) | Yes (rebuild) |

---

### Method 1 — Pre-Built Release + Python *(No Admin Rights, No Node, No Docker)*

**Prerequisite:** Python 3.

1. Download **`genevenn2-dist.zip`** from **Releases → Assets**, NOT **`Source code (zip)`** or **`Code → Download ZIP`**, at [`https://github.com/genevenn/genevenn.github.io/releases`](https://github.com/genevenn/genevenn.github.io/releases) (or copy a built `dist/` folder) and unzip it into `genevenn2-dist`.
2. Start a loopback static server:

**macOS / Linux:**
```bash
cd genevenn2-dist
python3 -m http.server 8000 --bind 127.0.0.1
```

**Windows (PowerShell or Command Prompt):**
```powershell
cd genevenn2-dist
py -3 -m http.server 8000 --bind 127.0.0.1
```

3. Open **[http://127.0.0.1:8000](http://127.0.0.1:8000)** in a browser.
4. **Stop / Update / Remove:** Press `Ctrl+C` to stop; replace the unzipped folder to update; delete `genevenn2-dist` to remove.

---

### Methods 2–3 — Build from Source with Node.js *(No Admin Rights via Conda or `nvm`)*

**Prerequisites:** Git and Node.js 22.22+ / **Node 24 LTS** (recommended).

Use Node 22.22+ / **Node 24 LTS** to avoid the Node 20 `undici` error in `jsdom@31`. Run `npm run build` **before** `npx vitest run`: tests inspect built artifacts.

**Option A — Conda / Mamba (user-level):**
```bash
conda create -n genevenn -c conda-forge nodejs=24 git -y
conda activate genevenn
```

**Option B — `nvm` (macOS/Linux) or portable Windows Node zip:**
- **macOS/Linux:** `nvm install 24 && nvm use 24`.
- **Windows:** Unzip the official Node.js 24 LTS portable `.zip` to a user folder (e.g., `%USERPROFILE%\tools\node`) and prepend it to your user `PATH`.

**Clone, build, test, and preview on `127.0.0.1`:**
```bash
git clone https://github.com/genevenn/genevenn.github.io.git
cd genevenn.github.io
npm ci
npm run build
npx vitest run
npx vite preview --host 127.0.0.1 --port 4173
```

Open **[http://127.0.0.1:4173](http://127.0.0.1:4173)**.
- For active development, run `npm run dev -- --host 127.0.0.1` and check changes with `npm run lint && npm run build && npx vitest run`.
- **Stop / Update / Remove:** Press `Ctrl+C` to stop; run `git pull && npm ci && npm run build` to update; delete the repository folder (and optionally `conda env remove -n genevenn`) to remove.

Because `vite.config.ts` sets `base: './'`, the static files in `dist/` work identically at [https://genevenn.github.io/](https://genevenn.github.io/), under a subpath such as `https://<org>.github.io/genevenn2/`, or on any local static server.

---

### Method 4 — Docker or Rootless Podman *(Isolated Container)*

The included `Dockerfile` uses a multi-stage build and serves `dist/` via **`nginxinc/nginx-unprivileged:alpine`** (non-root **UID 101**, port `8080`) with HTTP security headers (`Content-Security-Policy` with `connect-src 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`).

**Docker:**
```bash
git clone https://github.com/genevenn/genevenn.github.io.git
cd genevenn.github.io
docker build -t genevenn2:local .
docker run --rm -p 127.0.0.1:8080:8080 genevenn2:local
```

**Rootless Podman:**
```bash
podman build -t genevenn2:local .
podman run --rm -p 127.0.0.1:8080:8080 genevenn2:local
```

Open **[http://127.0.0.1:8080](http://127.0.0.1:8080)**. Verify the actual HTTP CSP headers:
```bash
curl -I http://127.0.0.1:8080/
curl -I http://127.0.0.1:8080/guides/genevenn2-offline-container-guide-method4.html
```

The main app retains strict `script-src 'self'`. Only Nginx's `location ^~ /guides/` allows `script-src 'self' 'unsafe-inline'` for the guides' OS switchers, copy buttons, and checklists; both retain `connect-src 'none'` and the other security headers.

**Air-gapped transfer:**
```bash
# On a connected machine:
docker save -o genevenn2-local.tar genevenn2:local
# (or: podman save -o genevenn2-local.tar genevenn2:local)

# On the air-gapped machine:
docker load -i genevenn2-local.tar
docker run --rm -p 127.0.0.1:8080:8080 genevenn2:local
```

- **Stop / Update / Remove:** Press `Ctrl+C` to stop (`--rm` removes the container); run `git pull` and rebuild to update; remove the image via `docker rmi genevenn2:local` (or `podman rmi genevenn2:local`).

---

### Troubleshooting and Verification

- **Port already in use:** Select another port, e.g. `python3 -m http.server 8001 --bind 127.0.0.1` or `-p 127.0.0.1:8090:8080`, and open the matching `http://127.0.0.1:<port>` URL.
- **Windows `python3` opens Microsoft Store:** Use `py -3 -m http.server 8000 --bind 127.0.0.1`.
- **Verify zero network traffic:** Disconnect from the network or open DevTools (`F12` / `Cmd+Opt+I`) -> **Network** -> **Clear**, then paste lists, switch plots, and export files to confirm 0 requests and 0 cookies.

## CLI, MCP Server & LLM Integration (Local, Zero-Server)

GeneVenn 2.0 provides three local programmatic interfaces sharing the same core TypeScript modules (`parser.ts`, `stats.ts`, `clustering.ts`, `shareLink.ts`, `svgRenderer.ts`):

1. **Static `llms.txt` + `#gv2=` Deep Links** ([https://genevenn.github.io/llms.txt](https://genevenn.github.io/llms.txt))
2. **Local CLI (`cli/dist/index.js`)** for shell scripts, Snakemake, and Nextflow
3. **Local `stdio` MCP Server (`mcp/dist/server.js`)** for Claude Desktop, Cursor, Gemini CLI, and VS Code

### Why No Hosted Public REST API?
- **Long-term sustainability:** Static GitHub Pages hosting costs $0 and avoids backend downtime or link rot after publication.
- **Data privacy:** Pre-publication gene lists and clinical cohort data stay on the user's workstation.
- **Direct pipeline integration:** A local CLI works inside HPC workflows (Snakemake, Nextflow), and a local `stdio` MCP server lets AI assistants read local files without uploading them.

---

### Local CLI Quick Start and Pipeline Workflows

Build once using Node 22.22+ / **Node 24 LTS** (e.g., via Conda or `nvm`, no admin rights):
```bash
git clone https://github.com/genevenn/genevenn.github.io.git
cd genevenn.github.io
npm ci
npm run build:cli
```

Invoke directly via `node cli/dist/index.js`, or link `genevenn` into your user `PATH`:
```bash
cd cli && npm link
```

#### 1. Compare 3 DEG Files -> JSON, CSV Tables, Okabe-Ito Venn SVG, and `#hash` Link
```bash
node cli/dist/index.js compare breast.txt lung.txt colon.txt \
  --names Breast_DEGs,Lung_DEGs,Colon_DEGs \
  --bg 20000 \
  --format json \
  --out overlap-summary.json \
  --pairwise-csv pairwise.csv \
  --multiset-csv multiset.csv \
  --matrix-csv binary-matrix.csv \
  --svg venn-okabe-ito.svg \
  --chart venn \
  --palette okabe-ito \
  --share-link
```

#### 2. Extract Region Gene Lists for Shell Piping
```bash
# Core genes shared by all sets (one symbol per line)
node cli/dist/index.js region breast.txt lung.txt colon.txt --core | wc -l

# Exclusive intersection A & B (excluding C); use --mode inclusive for A & B regardless of C
node cli/dist/index.js region breast.txt lung.txt colon.txt \
  --expr "A&B" --mode exclusive --format txt > breast_lung_only.txt

# Emit a local browser deep link from files
node cli/dist/index.js link breast.txt lung.txt colon.txt --names Breast,Lung,Colon
```

#### 3. Snakemake Rule Example
```python
rule genevenn_overlap:
    input:
        a="results/breast_degs.csv",
        b="results/lung_degs.csv",
        c="results/colon_degs.csv"
    output:
        json="results/overlap/summary.json",
        svg="results/overlap/upset.svg",
        core="results/overlap/core_genes.txt"
    shell:
        """
        node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js compare \
          {input.a} {input.b} {input.c} --bg 20000 --format json \
          --out {output.json} --svg {output.svg} --chart upset --palette okabe-ito
        node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js region \
          {input.a} {input.b} {input.c} --core --out {output.core}
        """
```

#### 4. Nextflow Process Example
```groovy
process GENEVENN_COMPARE {
    input:
    path set_a
    path set_b
    path set_c

    output:
    path "overlap.json"
    path "venn.svg"

    script:
    """
    node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js compare \
      ${set_a} ${set_b} ${set_c} \
      --bg 20000 --format json --out overlap.json \
      --svg venn.svg --chart venn --palette okabe-ito
    """
}
```

---

### Method 5 — CLI & Local `stdio` MCP Server Setup (ChatGPT Desktop, Codex, Claude Desktop, Cursor, Gemini CLI, VS Code)

Build once locally:
```bash
npm ci
npm run build:mcp
```

**Registered MCP tools:** `genevenn_compare_sets` (pairwise and multi-set statistics), `genevenn_get_region_genes` (core/union/only/expression gene lists), `genevenn_render_svg` (accessible Okabe-Ito SVGs), `genevenn_build_share_link` (local `#gv2=` URLs), and `genevenn_cite` (2007 + 2.0 citations and statistical formulas).

Replace `/ABSOLUTE/PATH/TO/genevenn.github.io` with the full local path to your clone.

**ChatGPT Desktop GUI (local STDIO):**

Open **Settings → MCP servers → Add server** (some versions use **Plugins / MCPs → Connect to a custom MCP**). Name: `genevenn2`; type: **STDIO**. Replace these examples with your real plain absolute paths; use no `$` variables, no quotes, and no `[ ]` brackets in the GUI fields:

| Field | Example value |
| --- | --- |
| Command to launch | `/Users/alex/.nvm/versions/node/v24.12.0/bin/node` |
| Arguments | `/Users/alex/genevenn.github.io/mcp/dist/server.js` |
| Environment variables | Leave blank |

Use full drive paths on Windows. Save and restart. An absolute Node executable path lets GUI clients work even when Conda or `nvm` is absent from their `PATH`.

**OpenAI Codex CLI** (replace the example absolute paths):
```bash
codex mcp add genevenn -- /Users/alex/.nvm/versions/node/v24.12.0/bin/node /Users/alex/genevenn.github.io/mcp/dist/server.js
codex mcp list
```

Alternatively, add to `~/.codex/config.toml` (TOML syntax requires quotes and brackets):
```toml
[mcp_servers.genevenn]
command = "/Users/alex/.nvm/versions/node/v24.12.0/bin/node"
args = ["/Users/alex/genevenn.github.io/mcp/dist/server.js"]
```

See [official OpenAI MCP setup documentation](https://learn.chatgpt.com/docs/extend/mcp).

**Claude Desktop (`claude_desktop_config.json`):**
```json
{
  "mcpServers": {
    "genevenn": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]
    }
  }
}
```

**Cursor (`.cursor/mcp.json`):**
```json
{
  "mcpServers": {
    "genevenn": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]
    }
  }
}
```

**Gemini CLI (`~/.gemini/settings.json`) / VS Code (`.vscode/mcp.json`):**
```json
{
  "mcpServers": {
    "genevenn": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]
    }
  }
}
```

#### Example Prompts
1. *"Compare my 3 local DEG files `breast.csv`, `lung.csv`, and `colon.csv` against a background of 18,500 expressed genes and report the exact 3-way p-value and BH-FDR."*
2. *"Extract the core genes shared across all three cohorts, plus the genes exclusive to Breast ∩ Lung."*
3. *"Render a colorblind-safe Okabe-Ito UpSet SVG of these 5 immune gene sets and save it to `./figures/immune-upset.svg`."*
4. *"Generate a GeneVenn 2.0 `#hash` link so I can inspect these sets interactively in my browser."*
5. *"Return the BibTeX citation and exact log-space formulas used by GeneVenn 2.0 for my methods section."*

---

### Using `llms.txt` and `#hash` Deep Links Without Installing Anything

- Reference **[https://genevenn.github.io/llms.txt](https://genevenn.github.io/llms.txt)** to provide an LLM with the exact `#gv2=` schema, statistical formulas, and CLI/MCP reference.
- Generate browser deep links directly from **Python** (`pip install lzstring`) or **JavaScript** (`lz-string`):

**Python (`lzstring`):**
```python
import json, lzstring

payload = {
    "v": 2,
    "vizMode": "venn",
    "sets": [
        {"name": "Breast_DEGs", "color": "#0072B2", "text": "\n".join(["TP53", "MYC", "EGFR"])},
        {"name": "Lung_DEGs", "color": "#E69F00", "text": "\n".join(["TP53", "KRAS", "EGFR"])},
    ],
    "hygiene": {"caseInsensitive": True, "stripEnsemblVersion": True, "trimQuotesWhitespace": True},
    "style": {
        "title": "DEG Overlap", "fontFamily": "sans", "titleFontSize": 18, "labelFontSize": 13,
        "strokeWidth": 2, "fillOpacity": 0.32, "palette": "okabe-ito", "usePatterns": False,
        "showCounts": True, "showPercentages": False, "showSetTotals": True, "showSetNames": True,
        "background": "white",
    },
    "background": {"mode": "size", "universeSize": 20000},
    "database": "ncbi-gene",
    "species": "human",
}
url = "https://genevenn.github.io/#gv2=" + lzstring.LZString().compressToEncodedURIComponent(json.dumps(payload, separators=(",", ":")))
print(url)
```

**JavaScript (`lz-string`):**
```js
import LZString from 'lz-string';

const payload = {
  v: 2,
  vizMode: 'venn',
  sets: [
    { name: 'Breast_DEGs', color: '#0072B2', text: ['TP53', 'MYC', 'EGFR'].join('\n') },
    { name: 'Lung_DEGs', color: '#E69F00', text: ['TP53', 'KRAS', 'EGFR'].join('\n') },
  ],
  hygiene: { caseInsensitive: true, stripEnsemblVersion: true, trimQuotesWhitespace: true },
  style: {
    title: 'DEG Overlap', fontFamily: 'sans', titleFontSize: 18, labelFontSize: 13,
    strokeWidth: 2, fillOpacity: 0.32, palette: 'okabe-ito', usePatterns: false,
    showCounts: true, showPercentages: false, showSetTotals: true, showSetNames: true,
    background: 'white',
  },
  background: { mode: 'size', universeSize: 20000 },
  database: 'ncbi-gene',
  species: 'human',
};
const url = 'https://genevenn.github.io/#gv2=' + LZString.compressToEncodedURIComponent(JSON.stringify(payload));
```

---

### Security, Bundle Isolation, and Cleanup
- **Strict `stdio` framing:** `mcp/dist/server.js` emits only MCP JSON-RPC frames on `stdout` (zero `console.log()` calls).
- **Remote URL rejection:** Both CLI and MCP reject `http://`, `https://`, `ftp://`, `sftp://`, `file://`, and `data://` paths.
- **Static bundle isolation:** `.dockerignore` excludes `test-artifacts/`, `cli/node_modules`, and `mcp/node_modules`. GitHub Pages and the non-root Nginx container serve only `dist/` (including `dist/llms.txt` as `text/plain`, with zero `cli/` or `mcp/` runtime code).
- **Stopping and removing:** MCP servers exit when the host client closes; delete the clone and remove the config entry to uninstall.

## Attribution and Citation

GeneVenn 2.0 — Vijayaraj Nagarajan and Rachel R. Caspi. Laboratory of Immunology, National Eye Institute, National Institutes of Health, Bethesda, MD, USA. [Software citation](./CITATION.cff) · [GeneVenn 2.0](https://genevenn.github.io/)

Original GeneVenn: Pirooznia M, Nagarajan V, Deng Y. Bioinformation. 2007;1(10):420–422. [doi:10.6026/97320630001420](https://doi.org/10.6026/97320630001420) ([PMID: 17597932](https://pubmed.ncbi.nlm.nih.gov/17597932/)).

License: CC0 1.0 Universal / U.S. Public Domain (17 U.S.C. § 105) — free for academic, non-commercial, and public use (original 2007 USM release: GNU GPL). [Full license](./LICENSE)
