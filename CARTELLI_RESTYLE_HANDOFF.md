# Restyling ARDESIA — Handoff per Codex (tema app-wide)

> Obiettivo: applicare il restyling proposto da Claude Design (direzione **ARDESIA**) a
> **TUTTA l'app Open CoDesign** (non solo la sezione Cartelli), tramite i token condivisi.
> Default richiesto: **ARDESIA scuro** (la direzione consigliata dal designer). Mantenere
> anche la variante chiara e il toggle tema esistente. Questo file è auto-contenuto:
> i valori dei token sono qui sotto verbatim.

## 0. Fonte del design
- Bundle Claude Design: `https://api.anthropic.com/v1/design/h/dMpCjYYtBzUsK8sZGu2KUA?open_file=Cartelli+-+Restyling.html`
  (è un `.tar.gz`: gunzip → tar. Contiene `project/cartelli-restyle.css` con i token, `Cartelli - Restyling.html`, `chats/chat1.md`).
- Estratto in locale (potrebbe non persistere): `…\Temp\design_extract\opencode-cartelli\`.
- Direzioni proposte: **ARDESIA** (slate + teal, font Geist) e **CARTA** (carta calda, Figtree).
  **Scelta: ARDESIA.** Variante consigliata: **scuro**.

## 1. File da modificare (principale)
`packages/ui/src/tokens.css` — ha `:root` (tema chiaro, oggi crema+terracotta da sostituire) e
`.dark` (tema scuro). I valori sono in `oklch`; **sostituiscili con i valori ARDESIA (hex/rgba) qui sotto**.
Lascia invariati TUTTI i token non-colore (spacing `--space-*`, `--text-*`, `--size-*`, motion,
type-scale, ecc.). Aggiorna anche il commento d'intestazione del file (oggi descrive "warm cream/terracotta").

### Mappatura `:root` (= ARDESIA **light**)
```
--color-background:#f5f7f8;
--color-surface:#ffffff;
--color-surface-elevated:#ffffff;
--color-surface-hover:#eef1f3;
--color-surface-muted:#e9edf0;
--color-surface-raised:#fbfcfd;            /* AGGIUNGI: oggi non esiste in tokens.css */
--color-border:#d7dde3;
--color-text-primary:#16202a;
--color-text-secondary:#4c5965;
--color-text-muted:#7b8894;
--color-accent:#0d9488;
--color-accent-hover:#0f766e;
--color-accent-soft:rgba(13,148,136,.12);
--color-accent-tint:rgba(13,148,136,.06);
--color-text-on-accent:#ffffff;            /* AGGIUNGI + tieni anche --color-on-accent uguale */
--color-success:#047857;
--color-warning:#b45309;
--color-error:#dc2626;
--color-focus-ring:#14b8a6;
--radius-sm:4px; --radius-md:6px; --radius-lg:10px;
--shadow-soft:0 1px 2px rgba(15,23,32,.06), 0 1px 3px rgba(15,23,32,.10);
--shadow-medium:0 8px 24px rgba(15,23,32,.12);   /* AGGIUNGI: usato dai canvas Cartelli, oggi mancante */
```

### Mappatura `.dark` (= ARDESIA **dark**, DEFAULT consigliato)
```
--color-background:#0f141a;
--color-surface:#161d25;
--color-surface-elevated:#1b232c;
--color-surface-hover:#212b35;
--color-surface-muted:#121821;
--color-surface-raised:#202a34;
--color-border:#2a343f;
--color-text-primary:#e7edf3;
--color-text-secondary:#a6b2bf;
--color-text-muted:#6f7d8b;
--color-accent:#14b8a6;
--color-accent-hover:#2dd4bf;
--color-accent-soft:rgba(20,184,166,.16);
--color-accent-tint:rgba(20,184,166,.09);
--color-text-on-accent:#04221e;
--color-success:#34d399;
--color-warning:#fbbf24;
--color-error:#f87171;
--color-focus-ring:#2dd4bf;
--shadow-soft:0 1px 2px rgba(0,0,0,.30), 0 1px 3px rgba(0,0,0,.36);
--shadow-medium:0 12px 32px rgba(0,0,0,.45);
```

### Token extra del fork (non nel design) — ricolorali coerenti ad ARDESIA, non lasciarli terracotta
In `:root` e `.dark` esistono anche: `--color-background-secondary`, `--color-surface-active`,
`--color-accent-muted`, `--color-border-muted/subtle/strong`, `--color-on-accent`, `--color-overlay`,
`--color-mcp`, `--color-toast-*`, `--color-phone-body`, `--color-phone-island`, `--shadow-card`,
`--shadow-elevated`. Assegna valori derivati dalla palette ARDESIA (slate/teal):
- `background-secondary` ≈ tra background e surface; `surface-active` ≈ un gradino oltre `surface-hover`;
- `accent-muted` ≈ teal desaturato per lo scuro / tinta chiara per il chiaro;
- `border-muted/subtle` più tenui di `border`, `border-strong` più marcato;
- `on-accent` = stesso valore di `text-on-accent`;
- `overlay` = nero translucido; `toast-success/error` = success/error; `mcp` = un blu slate.
- `phone-body`/`phone-island` = grigi-slate scuri (resta un oggetto distinto dallo sfondo).
- `shadow-card`/`shadow-elevated` = versioni a 2 livelli coerenti con `shadow-soft/medium` ARDESIA.

### Radii e font
- Radii: applica `--radius-sm:4 / --radius-md:6 / --radius-lg:10` (ARDESIA è più "tecnica"/compatta).
  Lascia `--radius-xl/2xl/full/phone` come sono.
- Font: `--font-sans` resta **"Geist Variable"** (già bundlato, coincide con ARDESIA). Mono: il design
  vuole "Geist Mono"; il fork ha "JetBrains Mono Variable". Opzioni: (a) lasciare JetBrains (accettabile),
  oppure (b) aggiungere `@fontsource-variable/geist-mono` (MIT) e impostare `--font-mono:"Geist Mono Variable", ui-monospace, monospace` + importarlo dove sono importati gli altri font (cerca `@fontsource` in `packages/ui`). Scelta minore.

## 2. Colori-stato dell'editor (maniglie) + GOTCHA Konva (IMPORTANTE)
Il design definisce 3 colori-maniglia condivisi tra i temi:
`--cartelli-handle-zone:#3b82f6` · `--cartelli-handle-element:#f59e0b` · `--cartelli-handle-selected:#ec4899`.

⚠️ **Konva NON risolve `var(--…)` nei colori** (disegna su canvas). Oggi i canvas Cartelli passano stringhe
a Konva, e in alcuni punti passano `var(--color-accent)`/hex fissi → vanno gestiti con valori risolti, non CSS var.
Quindi:
- In `apps/desktop/src/renderer/src/views/cartelli/FreeEditor.tsx` sostituisci i fissi:
  zona `#60a5fa` → `#3b82f6`; elemento resta `#f59e0b`; selezione `#2dd4bf` (stroke/label/Transformer/`t-handle`)
  → `#ec4899`; il fill selezione `rgba(45,212,191,.12)` → `rgba(236,72,153,.12)`.
  (Usali come costanti, oppure risolvili via `getComputedStyle` da `--cartelli-handle-*` definiti in tokens.css.)
- In `apps/desktop/src/renderer/src/views/cartelli/BlockCanvas.tsx` il selezionato/Transformer usano
  `var(--color-accent)` dentro Konva → **non si risolve**. Usa il pattern `readToken('--color-accent', '#14b8a6')`
  (vedi `TemplateCanvas.tsx`, funzione `readToken`/`useCanvasPalette`) per ottenere il valore reale, oppure
  una costante. Stessa cosa per `--color-surface-muted` usato come `style background` (lì è DOM, ok).
- `TemplateCanvas.tsx` già usa `readToken` → erediterà i nuovi colori automaticamente (nessuna modifica colore necessaria).
- Definisci i 3 `--cartelli-handle-*` in `tokens.css` (in `:root` e `.dark`, stessi valori) per coerenza/futuro.

## 3. Tema di default e toggle
- Lo slice tema è `apps/desktop/src/renderer/src/store/slices/theme.ts`; la classe `.dark` attiva il blocco scuro.
- Richiesta utente: **default scuro**. Imposta il default su `dark` mantenendo il toggle (chiaro/scuro/sistema)
  funzionante. Verifica come viene applicata la classe `.dark` (su `<html>`/root) e che il default iniziale sia dark.

## 4. Validazione + chiusura
- `pnpm --filter @open-codesign/desktop typecheck` pulito; `pnpm exec biome check` senza errori sui file toccati.
- `pnpm exec electron-vite build` (in `apps/desktop`) pulita.
- **Verifica visiva** (l'utente la farà): avvia `pnpm dev` dentro `open-codesign`, controlla che TUTTA l'app
  (TopBar, Hub, Settings, e le 5 schede Cartelli + FreeEditor) sia nel tono ARDESIA scuro, e che le maniglie
  dell'editor siano ben leggibili sul PDF (blu/arancio/rosa).
- Changeset (`@open-codesign/ui` + `@open-codesign/desktop`: minor) con descrizione del restyling.
- **Aggiorna il vault** `C:\Users\s.vidal\Desktop\Vault\OpenCoDesign + Cartelli\` (Log Lavorazioni + nuova nota
  "Restyling ARDESIA"); collega da `00 - Indice`.
- Vincoli fork invariati: niente colori/font hardcoded fuori dai token (eccetto i colori-maniglia Konva,
  che sono valori risolti per forza), Biome/TS strict, no `console.*` in main/packages.

## 5. Note
- I mockup del designer (`Cartelli - Restyling.html`) mostrano top-bar, Editor (canvas A4 + pannello proprietà),
  Genera (griglia + card anteprime), FreeEditor (PDF + maniglie con legenda). Usa quei mockup come riferimento
  visivo di densità/spaziature, ma il lavoro è quasi tutto a livello di **token** (i componenti già li consumano).
- Dopo l'applicazione dei token, gran parte dell'app cambia tono "gratis"; restano da sistemare solo i punti
  con colori risolti in canvas (§2) ed eventuali colori hardcoded sparsi (cerca `#`, `rgb(`, `oklch(` nei
  componenti renderer e spostali su token dove sensato).
```
