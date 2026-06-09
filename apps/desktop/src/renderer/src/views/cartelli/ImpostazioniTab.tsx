import { FileUp, FolderTree, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fileToBase64 } from './browser-io';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, LABEL } from './styles';

interface ImpostazioniTabProps {
  settings: Record<string, string>;
  storeRoot: string | null;
  onReload: () => Promise<void>;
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
];

function seedValues(settings: Record<string, string>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of TEXT_KEYS) values[key] = settings[key] ?? '';
  return values;
}

export function ImpostazioniTab({ settings, storeRoot, onReload }: ImpostazioniTabProps) {
  const [values, setValues] = useState<Record<string, string>>(() => seedValues(settings));
  const [removebgEnabled, setRemovebgEnabled] = useState(settings['removebg_enabled'] === '1');
  const [root, setRoot] = useState(storeRoot ?? '');
  const [migratePath, setMigratePath] = useState('');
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
      await api.setSettingsBatch({ ...values, removebg_enabled: removebgEnabled ? '1' : '0' });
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
    </div>
  );
}
