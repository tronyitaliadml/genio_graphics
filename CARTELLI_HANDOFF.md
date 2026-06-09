# CARTELLI — Handoff completo per la continuazione

> Documento di passaggio di consegne per chi prosegue l'integrazione del **generatore di cartelli prodotto** dentro il fork Electron **Open CoDesign**. Leggi **tutto** questo file prima di scrivere codice. Le decisioni qui elencate sono vincolanti: non re-litigarle, applicale.

---

## 1. Obiettivo del progetto

Unificare l'app Python *PDF Generator* (cartelli prodotto PDF A4 in batch, ~10.000 righe PyQt6/ReportLab) dentro il fork Electron *Open CoDesign*, per ottenere **un solo eseguibile cross-platform** (Windows + Mac Intel) per un team di **max 3 utenti contemporanei**.

- Le funzioni AI native di Open CoDesign **restano**; i Cartelli diventano una **nuova sezione** affiancata.
- Si lavora su **copie**; gli originali non si toccano (`C:\Users\s.vidal\open-codesign`, `C:\Users\s.vidal\Desktop\pdf_generator`).

## 2. Dove trovare le informazioni (NON sbagliare le fonti)

| Cosa | Percorso | Uso |
|---|---|---|
| **Repo target** (cwd di lavoro) | `open-codesign/` | Qui si scrive il codice nuovo. Monorepo pnpm+turbo. |
| **Convenzioni fork (VINCOLANTI)** | `open-codesign/CLAUDE.md` + `open-codesign/AGENTS.md` | Regole hard: no SQLite, LLM solo via pi-ai, Biome, TS strict, no `console.*` nel main/packages, no I/O sync nel main, `schemaVersion` su disco, lazy-load. |
| **Config TS strict** | `open-codesign/tsconfig.base.json` | `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `noPropertyAccessFromIndexSignature`. Usa accesso `obj['key']` per index signature, `import type` per i tipi. |
| **Pattern IPC (esempi reali)** | `open-codesign/apps/desktop/src/main/preferences-ipc.ts`, `connection-ipc.ts`, `src/main/ipc/register.ts`, `src/preload/index.ts` | Canali versionati `domain:v1:azione`; handler `ipcMain.handle`; registrazione centrale; preload espone `window.codesign.*` con validazione `assertKnownFields`. |
| **Navigazione/stato renderer** | `open-codesign/apps/desktop/src/renderer/src/store.ts` (union `AppView`), `App.tsx`, `views/HubView.tsx`, `store/slices/*.ts` | Routing con `useState`/`AppView` (no router finché < 5 viste). Stato con Zustand a slice. |
| **Design system** | `open-codesign/packages/ui` (`Button`, `Card`, `IconButton`, `Tooltip`, `Wordmark`, tokens.css) | Niente colori/font hardcoded: usa i token. Icone solo `lucide-react`. |
| **Build/distribuzione** | `open-codesign/apps/desktop/electron-builder.yml`, `.github/workflows/release.yml`, `packaging-smoke.yml` | Mac `dmg` arm64+x64 **non firmato** (`notarize:false`), Win `nsis`+`zip`. Build Mac **solo via CI macOS** (non da Windows). |
| **Motore PDF di riferimento (logica provata)** | `../phase1-poc/engine.mjs` (+ `io-node.mjs`) | Port JS fedele a ReportLab (≤0,03% pixel diff). **Già portato in TS** → vedi §4. |
| **Layer dati + import + immagini (da portare)** | `../phase2-poc/db.mjs`, `importer.mjs`, `images.mjs`, `batch.mjs` | `normalizeZone`, `buildShared`, `importRows`, `classifyColumns`, `fetchImageCached`, `removeBg`. |
| **App standalone completa (UI + endpoint = comportamento atteso)** | `../phase3-poc/server.mjs` (backend, 18 endpoint) + `../phase3-poc/src/*.jsx` (UI React) | **Fonte di verità del comportamento.** Ogni endpoint → un canale IPC; ogni `.jsx` → un componente della sezione. |
| **Sorgente Python originale (riferimento concettuale, sola lettura)** | `../_reference-pdf_generator/` e, in produzione, `\\192.168.0.58\shares\...\PDF_GENERATOR\` (`database.py`, `core/pdf_generator.py`) | Per dubbi di fedeltà (es. blocco prezzo inline). |
| **Vault Obsidian (storia, decisioni, piano)** | `C:\Users\s.vidal\Desktop\Vault\OpenCoDesign + Cartelli\` (`Architettura e Decisioni`, `Fase 5 - Integrazione in Open CoDesign`, `Log Lavorazioni`) | Contesto completo e cronologia. **Va aggiornato ad ogni intervento** (regola di `../CLAUDE.md`). |

## 3. Decisioni bloccate (NON cambiare senza accordo)

1. **Niente SQLite nell'app integrata.** Persistenza **a file** (file-per-record) sulla cartella condivisa — già implementata in `@open-codesign/cartelli-store`. Risolve insieme il vincolo del fork e i 3 utenti concorrenti (scrittura atomica + optimistic locking). I 17k `master_products` stanno in **un unico** `master.json`, non file-per-record.
2. **Tutte le chiamate LLM via `@mariozechner/pi-ai`** (BYOK). **Vietato** importare `@google/genai`/SDK provider nel codice app. La chiave Gemini diventa un provider in `config.toml`.
3. **UI**: React 19 + Tailwind v4 + token `packages/ui` + Radix + `lucide-react` + Zustand. Canvas editor con **`react-konva`/`konva`** (MIT, OK), anteprime PDF con **`pdfjs-dist`** (OK).
4. **Integrazione = port pulito a IPC** (no sidecar Express): endpoint → handler IPC `cartelli:v1:*`, UI come sezione.
5. **Cartella output PDF**: `\\192.168.0.58\shares\sede\marketing\CARTELLI PRODOTTI FORTI\OUTPUT` (default; resta configurabile dalle Impostazioni).
6. **Mac**: build **non firmato**, target **x64** (iMac Intel), via **GitHub Actions** (runner macOS). Sblocco Gatekeeper manuale una-tantum. Account Apple Developer rinviato.
7. **AI-layout**: la versione di produzione **lavorava male → NON portarla as-is.** Riprogettare: vision mirata sull'immagine renderizzata + geometria zone → l'AI propone correzioni **solo** sulle zone problematiche; **i vincoli (margini, non-sovrapposizione, allineamento) li applica/valida il NOSTRO codice**, non l'AI; **anteprima prima/dopo con conferma**, mai auto-apply. Traccia separata, non bloccante.
8. **Percorsi cross-platform**: mai hardcoded. Su Windows UNC `\\192.168.0.58\...`, su Mac SMB `/Volumes/...`. Tenere i path **configurabili per macchina** (in `config.toml`/Impostazioni).

## 4. Cosa è GIÀ fatto (in `open-codesign/packages/`)

Due package nuovi, conformi al fork (typecheck + Biome + Vitest verdi):

### `@open-codesign/cartelli-engine` (motore PDF) — ✅
- `src/numeric.ts` (numeri/prezzi/geometria italiani: `normalizeNum`, `splitPrice`, `discountValue`, `discountPercentFloor`, `formatPriceDecimal`, `piecesNumber`, `fitImageInRect`, `clamp01`).
- `src/dates.ts` (`parseDateValue`, `formatDateValue`, `applyDateCase`, `pad2`).
- `src/engine.ts` → `generate(template, article, shared): Promise<Uint8Array>`. Tutti i 13 tipi di zona; `console.log`→`shared.logger?.warn`.
- `src/types.ts` (`Template`, `Zone`, `Article`, `Bollino`, `PriceBlock`, `RateBlock`, `SharedContext`, `EngineIO`, `CartelliLogger`).
- `src/ipc.ts` (**contratto IPC**: `CARTELLI_CHANNELS` con 21 canali `cartelli:v1:*`, `CARTELLI_IPC_VERSION`, tipi richiesta/risposta con `schemaVersion`, record `TemplateRecord`/`PriceBlockRecord`/`RateBlockRecord`/`BollinoRecord`).
- 24 test Vitest.
- ⚠️ **Manca** `normalizeZone` (vedi §6, gotcha #1): il motore assume zone già normalizzate.

### `@open-codesign/cartelli-store` (persistenza) — ✅ core
- `src/store.ts` → `FileStore` (scrittura **atomica** temp+rename, **optimistic locking** `writeRecordGuarded`+`ConflictError` su hash sha256, read/write cataloghi + `master.json` + `settings.json`), `CARTELLI_STORE_SCHEMA_VERSION`.
- `src/migrate.ts` → `migrateDbToStore(dbPath, storeRoot)` (convertitore `pdf_generator.db` → file store, via `node:sqlite` built-in). **Provato sul DB di produzione reale** (8 template, 17k master) → OK.
- 5 test Vitest.
- ⚠️ **Manca**: rigenerazione `master.json` da `Prodotti.xlsx` (serve l'importer), radice store da `config.toml`, far affiorare `ConflictError` nella UI.

**Comandi di validazione (eseguire SEMPRE prima di considerare fatto un task):**
```
pnpm --filter @open-codesign/cartelli-engine typecheck && pnpm --filter @open-codesign/cartelli-engine test
pnpm --filter @open-codesign/cartelli-store  typecheck && pnpm --filter @open-codesign/cartelli-store  test
npx biome check packages/cartelli-engine/src packages/cartelli-store/src
```
(Node: il fork pinna **22 LTS** via `.nvmrc`; sulla macchina dev c'è Node 24 — per coerenza usare 22 a runtime.)

## 5. Prossimi passi (work package, in ordine)

### WP-A — Normalizzazione zone (piccolo, sblocca tutto)
Portare `normalizeZone` + `ZONE_DEFAULTS` da `../phase2-poc/db.mjs` (righe ~44–66) in `packages/cartelli-engine/src/normalize.ts`, esportarlo da `index.ts`, con test. Il motore `generate()` va chiamato su template **normalizzato**.

### WP-B — Package `@open-codesign/cartelli-io` (import + immagini)
Portare in TS:
- `importRows`, `classifyColumns`, `REQUIRED_COLUMNS`, `OPTIONAL_COLUMNS` da `../phase2-poc/importer.mjs` (usa `papaparse` + `xlsx`/SheetJS).
- `fetchImageCached`, `removeBg`, `prefetchImages` da `../phase2-poc/images.mjs` (usa `fetch` nativo + cache su disco; `console.log`→logger iniettato).
Test su CSV/Excel di esempio (`../phase2-poc/test_import.csv`, `../_reference-pdf_generator/esempio_import.csv`).

### WP-C — Adapter store→engine (`shared`) e batch
Portare la logica di `../phase3-poc/server.mjs`: `sharedFor()` (costruisce `SharedContext` da FileStore + font map + `findLogo`/`findProductImage`), `prepareArticle()` (download URL immagine + remove.bg), `genPdf()`, e l'override-da-memoria del batch (`generate-batch`). Riusa `buildShared` (`db.mjs`) come riferimento, ma legge dal **FileStore**, non da SQLite. Cache font (evita di riscansionare le ~1042 font di rete ad ogni generazione: era IL collo di bottiglia).

### WP-D — Handler IPC (WP3 step 2)
In `apps/desktop/src/main/cartelli/` creare gli handler per i 21 canali di `CARTELLI_CHANNELS` (vedi `cartelli-engine/src/ipc.ts`), mappando 1:1 gli endpoint di `server.mjs`. Registrarli in `apps/desktop/src/main/ipc/register.ts`. Esporli nel `apps/desktop/src/preload/index.ts` come `window.codesign.cartelli.*` con validazione payload + `schemaVersion`. Operazioni fs/PDF/font/immagini **async** (no I/O sync nel main), logger non `console`.

### WP-E — Sezione renderer "Cartelli" (il pezzo più grande)
- Aggiungere `'cartelli'` all'union `AppView` in `store.ts` + branch in `App.tsx` + voce di navigazione (Hub). Le funzioni AI di OCD restano.
- `CartelliView.tsx` con tab interni; ricostruire i componenti di `../phase3-poc/src/` (`Editor.jsx`, `Genera.jsx`, `Bollini.jsx`, `Blocchi.jsx`, `BlockCanvas.jsx`, `Impostazioni.jsx`, `FreeEditor.jsx`, `Properties.jsx`, `Canvas.jsx`, `PdfView.jsx`) in **TSX con Tailwind + token `packages/ui`**, canvas con `react-konva`, anteprime con `pdfjs-dist`. Sostituire le `fetch` (`src/api.js`) con `window.codesign.cartelli.*`.
- Slice Zustand `store/slices/cartelli.ts`. Mostrare il `ConflictError` ("modificato da altro utente, ricarico").

### WP-F — Descrizioni AI all'import (port da `programma_menabo`)
Sorgente: `C:\Users\s.vidal\Desktop\SCRIPT PYTHON\programma_menabo\backend\app\services\ai_description.py` (+ `api/ai.py`). Flusso: per ogni riga importata con **bullet E flash entrambi vuoti** → `codice → master(EAN/link Icecat) → scarica XML Icecat (HTTP) → estrae feature → LLM`. Riusa il `DEFAULT_SYSTEM_PROMPT` + `DEFAULT_CATEGORY_GUIDELINES` del file Python. **La chiamata LLM va fatta via pi-ai**, NON via REST Gemini diretto. Icecat resta `fetch` HTTP + parser XML (`fast-xml-parser`, MIT).

### WP-G — Build & distribuzione
Far entrare i package cartelli + asset nel bundle `electron-builder`. Gestire i path asset cross-platform (configurabili). Verificare i target non firmati `.exe` (Win) + `.dmg` x64 (Mac) via `release.yml`. Documentare lo sblocco Gatekeeper. Eseguire la migrazione reale dei dati di produzione (`migrateDbToStore`) e popolare `master.json` da `Prodotti.xlsx`.

### WP-H — AI-layout (ripensata, opzionale/finale)
Vedi decisione §3.7. Solo dopo che il resto funziona.

### WP-I — QA
Test Vitest per ogni package, smoke Playwright sulla sezione, e **reintegro del confronto pixel 1:1** vs i PDF di riferimento (`../phase1-poc/ref_*.pdf`, `../phase2-poc/ref_*.pdf`, `compare.py`).

## 6. Gotcha / trappole da conoscere

1. **`normalizeZone` obbligatorio** prima di `generate()`: il DB/store salva zone "grezze" (a volte con `x/y/width/height` in px invece di `*_mm`); il motore vuole `x_mm/y_mm/w_mm/h_mm` + tutti i default di `ZONE_DEFAULTS`. Vedi `db.mjs`.
2. **Blocco prezzo inline da verificare**: nei template reali esistono chiavi zona `price_bg_png` / `price_elements` (config inline) oltre al lookup per keyword (`blocco_prezzo` → tabella `price_blocks`). Il motore portato gestisce il lookup per keyword; **verificare contro `core/pdf_generator.py` di produzione** se va supportata anche la config inline, altrimenti alcuni template renderizzano male. Possibile gap di fedeltà.
3. **Lookup blocchi case-insensitive** (`COLLATE NOCASE` nel Python / `getPriceBlockByKeyword`): mantenerlo nel FileStore (match keyword case-insensitive).
4. **Cache font**: scansionare le ~1042 font di rete ad ogni generazione rende tutto lentissimo. Cache in memoria, invalidata al cambio di `fonts_folder`.
5. **Parsing numeri italiani** già risolto in `engine/numeric.ts` (`normalizeNum`): "1.700"→1700, "1.700,50"→1700.5. Non reintrodurre bug qui.
6. **`findLogo`** cerca per categoria (suffisso `-CATEGORIA` maiuscolo nel nome file); **`findProductImage`** per codice (estensioni multiple). Vedi `server.mjs`.
7. **Segreti**: nel DB di produzione (tabella `settings`) ci sono una **chiave Gemini** (`ai_api_key`) e chiavi **remove.bg** (`removebg_api_keys`). NON committarle nel repo; vanno in `config.toml` locale (mode 0600) come da convenzione BYOK del fork.
8. **`exactOptionalPropertyTypes`**: passare `?? 0`/`?? ''` dove pdf-lib/opzioni vogliono valori definiti.

## 7. Dati di produzione (per WP-C/D/F/G)

- Cartella condivisa (Windows): `\\192.168.0.58\shares\sede\marketing\`
  - font: `…\font` · loghi: `…\FOTO PRODOTTI\LOGO` · foto: `…\FOTO PRODOTTI`
  - DB: `…\CARTELLI PRODOTTI FORTI\PDF_GENERATOR\data\pdf_generator.db` · master Excel: `…\PDF_GENERATOR\Prodotti.xlsx`
  - output: `…\CARTELLI PRODOTTI FORTI\OUTPUT`
- Schema DB e contenuti (7 tabelle): vedi `Fase 5 - Integrazione in Open CoDesign` nel vault, §WP0. Contenuti reali: 8 template, 7 price_blocks, 1 rate_block, 10 bollini, **17.196 master_products**, 19 settings.

## 8. Definition of Done per ogni WP
- `pnpm --filter <pkg> typecheck` pulito, `pnpm --filter <pkg> test` verde (almeno 1 test nuovo), `npx biome check` senza errori.
- Nessun `console.*` in `main`/`packages`; nessun I/O sync nel main; `schemaVersion` su tutto ciò che va su disco.
- Commit Convenzionali + `pnpm changeset` per modifiche rilasciabili.
- **Aggiornare il vault** (`Log Lavorazioni` + nota di fase) ad ogni intervento.

## 9. Distribuzione (Fase 6) — build installer e prima messa in uso

**Build degli installer (non firmati).** `apps/desktop/electron-builder.yml` produce già i target:
Mac `dmg` (arm64 + x64, `notarize: false`), Windows `nsis` + `zip` (x64/arm64). Il `.dmg`
**non si costruisce da Windows**: usa la CI.
- **GitHub Actions** (`.github/workflows/release.yml`): build su runner `macos-latest`/`windows-latest`
  con `--publish never`. È la via consigliata per produrre `.exe` (Win) e `.dmg` x64 (Mac Intel).
- In locale: `pnpm build` dentro `apps/desktop` produce l'installer per la piattaforma corrente
  (su Windows → `.exe`/`.zip`; su Mac → `.dmg`).
- I package `@open-codesign/cartelli-*` sono in `WORKSPACE_PACKAGES` di `electron.vite.config.ts`
  → vengono bundlati nel main; la sezione Cartelli è lazy-loaded nel renderer.

**Sblocco Gatekeeper sul Mac Intel (build non firmato), una-tantum.** Al primo avvio macOS blocca
l'app ("sviluppatore non identificato"). Sbloccare in uno di questi modi:
1. Finder → tasto destro sull'app in `/Applications` → **Apri** → **Apri** nel dialog; oppure
2. **Impostazioni di Sistema → Privacy e sicurezza → "Apri comunque"**; oppure
3. Terminale: `xattr -cr "/Applications/Open CoDesign.app"`.
Importante: copiare l'app in `/Applications` (non avviarla dal `.dmg` montato — vedi `install-check.ts`).
La firma/notarizzazione Apple ($99/anno) si potrà aggiungere dopo senza rifare nulla.

**Prima messa in uso (dati di produzione).**
1. In **Impostazioni** imposta lo **store root** sulla cartella di rete condivisa (UNC su Windows,
   `/Volumes/...` su Mac) → è il punto di condivisione per i 3 utenti.
2. Esegui la **migrazione una-tantum**: Impostazioni → "Migrazione iniziale dati" → percorso del
   `pdf_generator.db` di produzione → "Migra nello store" (porta template/blocchi/bollini/master/settings).
3. Imposta le cartelle **font/loghi/foto/output** (o lasciale come migrate dai settings).
4. Verifica Editor (anteprima PDF), Genera (batch su un CSV reale), e il "Modifica" (FreeEditor).
