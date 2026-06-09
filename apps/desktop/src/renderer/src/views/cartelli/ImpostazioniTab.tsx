import type { Article } from '@open-codesign/cartelli-engine';
import { FileUp, FolderTree, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fileToBase64 } from './browser-io';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, LABEL } from './styles';

interface ImpostazioniTabProps {
  settings: Record<string, string>;
  storeRoot: string | null;
  previewArticles: Article[];
  aiPromptDefaults: { systemPrompt: string; categoryGuidelines: string };
  onReload: () => Promise<void>;
}

interface PromptValues {
  systemPrompt: string;
  categoryGuidelines: string;
}

// The saved override lives in settings['ai_prompt'] as JSON; fall back to the
// engine defaults (passed from the bootstrap) for any missing/blank field.
function seedPrompt(settings: Record<string, string>, defaults: PromptValues): PromptValues {
  try {
    const parsed = JSON.parse(settings['ai_prompt'] ?? '') as Record<string, unknown>;
    const system = typeof parsed['systemPrompt'] === 'string' ? parsed['systemPrompt'] : '';
    const category =
      typeof parsed['categoryGuidelines'] === 'string' ? parsed['categoryGuidelines'] : '';
    return {
      systemPrompt: system.trim().length > 0 ? system : defaults.systemPrompt,
      categoryGuidelines: category.trim().length > 0 ? category : defaults.categoryGuidelines,
    };
  } catch {
    return { ...defaults };
  }
}

// Sample article fields for the editor preview — intentionally NO layout/template:
// preview articles adapt to whatever template is being edited.
const PREVIEW_COLUMNS = [
  'codice_prodotto',
  'titolo',
  'prezzo_iniziale',
  'prezzo_scontato',
  'blocco_prezzo',
  'bullet_point',
  'flash',
  'rata',
  'data',
  'pezzi',
];

function seedPreview(articles: Article[]): Record<string, string>[] {
  return articles.map((article) => {
    const row: Record<string, string> = {};
    for (const column of PREVIEW_COLUMNS) {
      const value = article[column];
      row[column] = value == null ? '' : String(value);
    }
    return row;
  });
}

const FOLDER_KEYS: { key: string; label: string }[] = [
  { key: 'logos_folder', label: 'Cartella loghi' },
  { key: 'images_folder', label: 'Cartella foto prodotti' },
  { key: 'fonts_folder', label: 'Cartella font' },
  { key: 'output_folder', label: 'Cartella output' },
  { key: 'master_file_path', label: 'File master (Excel)' },
];
const MAP_KEYS: { key: string; label: string }[] = [
  { key: 'master_map_codice', label: 'Colonna codice' },
  { key: 'master_map_categoria', label: 'Colonna categoria' },
  { key: 'master_map_image_url', label: 'Colonna image_url' },
  { key: 'master_map_ean', label: 'Colonna EAN (descrizioni)' },
  { key: 'master_map_icecat', label: 'Colonna Icecat/ECAT (descrizioni)' },
];
const MARGIN_KEYS: { key: string; label: string }[] = [
  { key: 'margin_top_mm', label: 'Alto' },
  { key: 'margin_bottom_mm', label: 'Basso' },
  { key: 'margin_left_mm', label: 'Sinistra' },
  { key: 'margin_right_mm', label: 'Destra' },
];
const TEXT_KEYS = [
  ...FOLDER_KEYS.map((entry) => entry.key),
  ...MAP_KEYS.map((entry) => entry.key),
  ...MARGIN_KEYS.map((entry) => entry.key),
  'removebg_api_keys',
  'icecat_username',
  'icecat_password',
  'ai_model',
];

function seedValues(settings: Record<string, string>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of TEXT_KEYS) values[key] = settings[key] ?? '';
  return values;
}

export function ImpostazioniTab({
  settings,
  storeRoot,
  previewArticles,
  aiPromptDefaults,
  onReload,
}: ImpostazioniTabProps) {
  const [values, setValues] = useState<Record<string, string>>(() => seedValues(settings));
  const [removebgEnabled, setRemovebgEnabled] = useState(settings['removebg_enabled'] === '1');
  const [root, setRoot] = useState(storeRoot ?? '');
  const [migratePath, setMigratePath] = useState('');
  const [previewRows, setPreviewRows] = useState<Record<string, string>[]>(() =>
    seedPreview(previewArticles),
  );
  const [prompt, setPrompt] = useState<PromptValues>(() => seedPrompt(settings, aiPromptDefaults));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const api = window.codesign?.cartelli;

  useEffect(() => {
    setValues(seedValues(settings));
    setRemovebgEnabled(settings['removebg_enabled'] === '1');
  }, [settings]);
  useEffect(() => {
    setRoot(storeRoot ?? '');
  }, [storeRoot]);
  useEffect(() => {
    setPreviewRows(seedPreview(previewArticles));
  }, [previewArticles]);
  useEffect(() => {
    setPrompt(seedPrompt(settings, aiPromptDefaults));
  }, [settings, aiPromptDefaults]);

  function setPreviewCell(rowIndex: number, column: string, value: string): void {
    setPreviewRows((rows) =>
      rows.map((row, index) => (index === rowIndex ? { ...row, [column]: value } : row)),
    );
  }
  function addPreviewRow(): void {
    setPreviewRows((rows) => [...rows, Object.fromEntries(PREVIEW_COLUMNS.map((c) => [c, '']))]);
  }
  function removePreviewRow(rowIndex: number): void {
    setPreviewRows((rows) => rows.filter((_, index) => index !== rowIndex));
  }

  function fail(err: unknown): void {
    setError(err instanceof Error ? err.message : String(err));
  }

  function setValue(key: string, value: string): void {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function onSaveSettings(): Promise<void> {
    if (!api) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleanPreview = previewRows.filter((row) =>
        Object.values(row).some((value) => value.trim().length > 0),
      );
      const promptIsDefault =
        prompt.systemPrompt.trim() === aiPromptDefaults.systemPrompt.trim() &&
        prompt.categoryGuidelines.trim() === aiPromptDefaults.categoryGuidelines.trim();
      await api.setSettingsBatch({
        ...values,
        removebg_enabled: removebgEnabled ? '1' : '0',
        preview_articles_json: JSON.stringify(cleanPreview),
        ai_prompt: promptIsDefault ? '' : JSON.stringify(prompt),
      });
      setNotice('Impostazioni salvate.');
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onApplyRoot(): Promise<void> {
    if (!api) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.setStoreRoot(root.trim());
      setNotice('Cartella dati aggiornata.');
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onMigrate(): Promise<void> {
    if (!api || migratePath.trim().length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { counts } = await api.migrateDb(migratePath.trim());
      setNotice(
        `Migrazione OK: ${counts.templates} template, ${counts.priceBlocks} blocchi prezzo, ${counts.rateBlocks} rata, ${counts.bollini} bollini, ${counts.masterProducts} master.`,
      );
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onImportMaster(file: File): Promise<void> {
    if (!api) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.masterImport(file.name, await fileToBase64(file));
      setNotice(`Master importato: ${result.count} prodotti.`);
      await onReload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-4)] overflow-auto">
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <button
          type="button"
          className={BTN_PRIMARY}
          disabled={busy}
          onClick={() => void onSaveSettings()}
        >
          <Save className="h-4 w-4" aria-hidden />
          Salva impostazioni
        </button>
        {notice ? (
          <span className="text-[var(--text-sm)] text-[var(--color-text-secondary)]">{notice}</span>
        ) : null}
        {error ? (
          <span className="text-[var(--text-sm)] text-[var(--color-error)]">{error}</span>
        ) : null}
      </div>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] flex items-center gap-[var(--space-2)] text-[var(--text-sm)] font-semibold">
          <FolderTree className="h-4 w-4" aria-hidden />
          Cartella dati condivisa (3 utenti)
        </div>
        <div className="flex flex-wrap items-end gap-[var(--space-2)]">
          <label className={`${LABEL} flex-1`}>
            Percorso store (UNC su Windows, /Volumes su Mac)
            <input
              className={INPUT}
              value={root}
              onChange={(event) => setRoot(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy}
            onClick={() => void onApplyRoot()}
          >
            Applica
          </button>
        </div>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] text-[var(--text-sm)] font-semibold">
          Migrazione iniziale dati (una tantum)
        </div>
        <div className="flex flex-wrap items-end gap-[var(--space-2)]">
          <label className={`${LABEL} flex-1`}>
            Percorso del vecchio database (pdf_generator.db)
            <input
              className={INPUT}
              value={migratePath}
              placeholder="\\192.168.0.58\shares\...\PDF_GENERATOR\data\pdf_generator.db"
              onChange={(event) => setMigratePath(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy || migratePath.trim().length === 0}
            onClick={() => void onMigrate()}
          >
            Migra nello store
          </button>
        </div>
        <div className="mt-[var(--space-2)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          Copia template, blocchi, bollini, master e impostazioni dal vecchio SQLite alla cartella
          dati configurata sopra. Per i prodotti master puoi anche usare «Importa master» qui sotto.
        </div>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] text-[var(--text-sm)] font-semibold">
          Cartelle e master
        </div>
        <div className="grid gap-[var(--space-3)] md:grid-cols-2">
          {FOLDER_KEYS.map((entry) => (
            <label key={entry.key} className={LABEL}>
              {entry.label}
              <input
                className={INPUT}
                value={values[entry.key] ?? ''}
                onChange={(event) => setValue(entry.key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="mt-[var(--space-3)] flex items-center gap-[var(--space-2)]">
          <label className={`${BTN_GHOST} cursor-pointer`}>
            <FileUp className="h-4 w-4" aria-hidden />
            Importa master
            <input
              type="file"
              accept=".csv,.tsv,.xlsx"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onImportMaster(file);
                event.target.value = '';
              }}
            />
          </label>
        </div>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] text-[var(--text-sm)] font-semibold">
          Mappatura colonne master
        </div>
        <div className="grid gap-[var(--space-3)] md:grid-cols-3">
          {MAP_KEYS.map((entry) => (
            <label key={entry.key} className={LABEL}>
              {entry.label}
              <input
                className={INPUT}
                value={values[entry.key] ?? ''}
                onChange={(event) => setValue(entry.key, event.target.value)}
              />
            </label>
          ))}
        </div>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] text-[var(--text-sm)] font-semibold">
          Margini guida (mm)
        </div>
        <div className="grid gap-[var(--space-3)] md:grid-cols-4">
          {MARGIN_KEYS.map((entry) => (
            <label key={entry.key} className={LABEL}>
              {entry.label}
              <input
                className={INPUT}
                type="number"
                value={values[entry.key] ?? ''}
                onChange={(event) => setValue(entry.key, event.target.value)}
              />
            </label>
          ))}
        </div>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-2)] text-[var(--text-sm)] font-semibold">
          Descrizioni automatiche (Icecat + AI)
        </div>
        <p className="mb-[var(--space-3)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          Usate quando un prodotto non ha né bullet né flash: la scheda Icecat fornisce i dati, il
          modello AI scrive il testo. Il <b>provider</b> e la sua <b>chiave</b> (Gemini, Ollama,
          ChatGPT/Codex…) si scelgono nelle Impostazioni di Genio: per usare Gemini devi impostarlo
          come provider <b>attivo</b> lì. Il campo qui sotto cambia solo il{' '}
          <b>nome del modello dentro il provider attivo</b> — non serve a cambiare provider. Se è
          vuoto usa il modello attivo. ⚠️ Non scrivere un modello Gemini se il provider attivo è
          ChatGPT/Codex (e viceversa): otterresti un errore 400.
        </p>
        <div className="grid gap-[var(--space-3)] md:grid-cols-2">
          <label className={LABEL}>
            Icecat — username
            <input
              className={INPUT}
              autoComplete="off"
              value={values['icecat_username'] ?? ''}
              onChange={(event) => setValue('icecat_username', event.target.value)}
            />
          </label>
          <label className={LABEL}>
            Icecat — password
            <input
              className={INPUT}
              type="password"
              autoComplete="off"
              value={values['icecat_password'] ?? ''}
              onChange={(event) => setValue('icecat_password', event.target.value)}
            />
          </label>
        </div>
        <label className={`${LABEL} mt-[var(--space-3)]`}>
          Modello AI per le descrizioni (opzionale — vuoto = modello attivo di Genio)
          <input
            className={INPUT}
            placeholder="es. gemini-1.5-flash oppure llama3.1 (lascia vuoto per il default)"
            value={values['ai_model'] ?? ''}
            onChange={(event) => setValue('ai_model', event.target.value)}
          />
        </label>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-2)] flex items-center justify-between gap-[var(--space-2)]">
          <div className="text-[var(--text-sm)] font-semibold">Prompt descrizioni AI</div>
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => setPrompt({ ...aiPromptDefaults })}
          >
            Ripristina default
          </button>
        </div>
        <p className="mb-[var(--space-3)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          Istruzioni che guidano la scrittura di descrizione e flash. Il «system prompt» fissa stile
          e regole generali; le «linee guida categorie» dettano i bullet per ogni tipologia
          (notebook, TV, frigoriferi…). Modifica e salva con «Salva impostazioni»; «Ripristina
          default» riporta ai testi originali. Vuoti = default.
        </p>
        <label className={LABEL}>
          System prompt
          <textarea
            className={`${INPUT} h-40 py-[var(--space-2)] font-mono text-[12px] leading-snug`}
            value={prompt.systemPrompt}
            onChange={(event) =>
              setPrompt((current) => ({ ...current, systemPrompt: event.target.value }))
            }
          />
        </label>
        <label className={`${LABEL} mt-[var(--space-3)]`}>
          Linee guida categorie
          <textarea
            className={`${INPUT} h-64 py-[var(--space-2)] font-mono text-[12px] leading-snug`}
            value={prompt.categoryGuidelines}
            onChange={(event) =>
              setPrompt((current) => ({ ...current, categoryGuidelines: event.target.value }))
            }
          />
        </label>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-3)] text-[var(--text-sm)] font-semibold">
          Scontorno remove.bg
        </div>
        <label className="mb-[var(--space-2)] flex items-center gap-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
          <input
            type="checkbox"
            checked={removebgEnabled}
            onChange={(event) => setRemovebgEnabled(event.target.checked)}
          />
          Abilita scontorno automatico
        </label>
        <label className={LABEL}>
          Chiavi API (una per riga)
          <textarea
            className={`${INPUT} h-20 py-[var(--space-2)]`}
            value={values['removebg_api_keys'] ?? ''}
            onChange={(event) => setValue('removebg_api_keys', event.target.value)}
          />
        </label>
      </section>

      <section className={CARD}>
        <div className="mb-[var(--space-2)] text-[var(--text-sm)] font-semibold">
          Articoli di anteprima (editor)
        </div>
        <p className="mb-[var(--space-3)] text-[var(--text-xs)] text-[var(--color-text-muted)]">
          Prodotti di esempio usati dall'anteprima dell'editor template. Non indicare il template:
          si adattano a quello che stai modificando. Salva con «Salva impostazioni».
        </p>
        <div className="overflow-auto rounded-[var(--radius-sm)] border border-[var(--color-border)]">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                {PREVIEW_COLUMNS.map((column) => (
                  <th
                    key={column}
                    className="border-b border-[var(--color-border)] px-2 py-1 text-left text-[11px] font-medium text-[var(--color-text-muted)]"
                  >
                    {column}
                  </th>
                ))}
                <th className="border-b border-[var(--color-border)]" />
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {PREVIEW_COLUMNS.map((column) => (
                    <td key={column} className="border-b border-[var(--color-border)] p-0">
                      <input
                        className="h-7 w-full min-w-[110px] bg-transparent px-2 text-[12px] text-[var(--color-text-primary)] focus:bg-[var(--color-surface-elevated)] focus:outline-none"
                        value={row[column] ?? ''}
                        onChange={(event) => setPreviewCell(rowIndex, column, event.target.value)}
                      />
                    </td>
                  ))}
                  <td className="px-1 text-center">
                    <button
                      type="button"
                      className="text-[var(--color-text-muted)] hover:text-[var(--color-error)]"
                      onClick={() => removePreviewRow(rowIndex)}
                      aria-label="Elimina riga"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className={`${BTN_GHOST} mt-[var(--space-2)]`}
          onClick={addPreviewRow}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Riga
        </button>
      </section>
    </div>
  );
}
