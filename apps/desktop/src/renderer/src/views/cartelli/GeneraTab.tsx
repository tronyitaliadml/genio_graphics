import type {
  Article,
  BatchResultItem,
  PriceBlockRecord,
  RateBlockRecord,
  TemplateRecord,
} from '@open-codesign/cartelli-engine';
import {
  Download,
  FileUp,
  Filter,
  FolderDown,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { base64ToBytes, downloadBase64, fileToBase64 } from './browser-io';
import { FreeEditor } from './FreeEditor';
import { PdfPreview } from './PdfPreview';
import {
  BTN_GHOST,
  BTN_PRIMARY,
  GRID_INPUT,
  GRID_TABLE,
  GRID_TD,
  GRID_TH,
  PREVIEW_CARD,
  TAG_MUTED,
  TAG_OK,
  TAG_WARN,
} from './styles';

const DEFAULT_COLUMNS = [
  'codice_prodotto',
  'titolo',
  'prezzo_iniziale',
  'prezzo_scontato',
  'blocco_prezzo',
  'bullet_point',
  'flash',
  'layout',
];

interface GeneraTabProps {
  templates: TemplateRecord[];
  priceBlocks: Record<string, PriceBlockRecord>;
  rateBlocks: Record<string, RateBlockRecord>;
}

function cellText(row: Article, key: string): string {
  return String(row[key] ?? '').trim();
}

function rowNeedsDescription(row: Article): boolean {
  return (
    cellText(row, 'codice_prodotto').length > 0 &&
    cellText(row, 'bullet_point').length === 0 &&
    cellText(row, 'flash').length === 0
  );
}

function isNumericColumn(column: string): boolean {
  return /prezzo|sconto|rata|pezzi|confidence|_int|_dec/iu.test(column);
}

function rowStatus(row: Article): { label: string; className: string } {
  if (rowNeedsDescription(row)) return { label: 'Bozza', className: TAG_WARN };
  if (cellText(row, 'codice_prodotto').length === 0)
    return { label: 'Da fare', className: TAG_MUTED };
  return { label: 'Pronto', className: TAG_OK };
}

function ResultCard({
  item,
  index,
  onEdit,
}: {
  item: BatchResultItem;
  index: number;
  onEdit: () => void;
}) {
  const bytes = useMemo(() => base64ToBytes(item.pdfBase64), [item.pdfBase64]);
  return (
    <div className={PREVIEW_CARD}>
      <div className="relative grid aspect-[3/4] place-items-center overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] p-2">
        <span className="absolute left-[7px] top-[7px] z-10 rounded-[4px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-1.5 py-px font-mono text-[10px] text-[var(--color-text-secondary)]">
          {item.codice || index + 1}
        </span>
        <PdfPreview bytes={bytes} width={172} />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-1.5 px-2.5 py-2">
        <span className="min-w-0 truncate font-mono text-[10.5px] text-[var(--color-text-secondary)]">
          {item.codice}.pdf
        </span>
        <button
          type="button"
          className="inline-flex h-[22px] shrink-0 items-center rounded-[var(--radius-sm)] px-2 text-[12px] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
          onClick={onEdit}
        >
          Modifica
        </button>
      </div>
    </div>
  );
}

export function GeneraTab({ templates, priceBlocks, rateBlocks }: GeneraTabProps) {
  const [columns, setColumns] = useState<string[]>(DEFAULT_COLUMNS);
  const [rows, setRows] = useState<Article[]>([]);
  const [defaultTemplate, setDefaultTemplate] = useState<string>('');
  const [writeToOutput, setWriteToOutput] = useState(false);
  const [busy, setBusy] = useState<
    null | 'import' | 'generate' | 'save' | 'zip' | 'merged' | 'describe'
  >(null);
  const [describingRow, setDescribingRow] = useState<number | null>(null);
  const [results, setResults] = useState<BatchResultItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    item: BatchResultItem;
    template: TemplateRecord;
    article: Article;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const api = window.codesign?.cartelli;

  const missingDescriptionIndexes = useMemo(
    () =>
      rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => rowNeedsDescription(row))
        .map(({ index }) => index),
    [rows],
  );

  function fail(err: unknown): void {
    setError(err instanceof Error ? err.message : String(err));
  }

  function ensureDescriptionColumns(): void {
    setColumns((current) => {
      const next = [...current];
      for (const column of ['bullet_point', 'flash', 'ai_confidence', 'ai_source_url']) {
        if (!next.includes(column)) next.push(column);
      }
      return next;
    });
  }

  async function onImportFile(file: File): Promise<void> {
    if (!api) return;
    setBusy('import');
    setError(null);
    setNotice(null);
    try {
      const result = await api.importRows(file.name, await fileToBase64(file));
      setRows(result.rows);
      setColumns(result.columns.length > 0 ? result.columns : DEFAULT_COLUMNS);
      setResults([]);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  function updateCell(rowIndex: number, column: string, value: string): void {
    setRows((current) =>
      current.map((row, index) => (index === rowIndex ? { ...row, [column]: value } : row)),
    );
  }

  async function describeRow(rowIndex: number): Promise<boolean> {
    if (!api) return false;
    const row = rows[rowIndex];
    const code = String(row?.['codice_prodotto'] ?? '').trim();
    if (!row || code.length === 0) {
      setError('Codice prodotto mancante per la descrizione.');
      return false;
    }
    setDescribingRow(rowIndex);
    try {
      const generated = await api.describe(code);
      ensureDescriptionColumns();
      setRows((current) =>
        current.map((item, index) =>
          index === rowIndex
            ? {
                ...item,
                bullet_point: generated.description,
                flash: generated.flash,
                ai_confidence: generated.confidence,
                ai_source_url: generated.source_url,
              }
            : item,
        ),
      );
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      setDescribingRow(null);
    }
  }

  async function describeMissingRows(): Promise<void> {
    if (!api || missingDescriptionIndexes.length === 0) return;
    setBusy('describe');
    setError(null);
    setNotice(null);
    let updated = 0;
    try {
      for (const rowIndex of missingDescriptionIndexes) {
        if (await describeRow(rowIndex)) updated += 1;
      }
      setNotice(`Descrizioni generate: ${updated}/${missingDescriptionIndexes.length}`);
    } finally {
      setBusy(null);
      setDescribingRow(null);
    }
  }

  function addRow(): void {
    setRows((current) => [...current, Object.fromEntries(columns.map((c) => [c, '']))]);
  }

  function removeRow(rowIndex: number): void {
    setRows((current) => current.filter((_, index) => index !== rowIndex));
  }

  async function onGenerate(): Promise<void> {
    if (!api || rows.length === 0) return;
    setBusy('generate');
    setError(null);
    setNotice(null);
    try {
      const result = await api.generateBatch({
        rows,
        writeToOutput,
        ...(defaultTemplate.length > 0 ? { defaultTemplate } : {}),
      });
      setResults(result.results);
      if (result.results.length === 0) setNotice('Nessun cartello generato.');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  function exportItems() {
    return results.map((item) => ({ name: item.codice, pdfBase64: item.pdfBase64 }));
  }

  async function onSaveOutput(): Promise<void> {
    if (!api || results.length === 0) return;
    setBusy('save');
    setError(null);
    try {
      const saved = await api.savePdfs(exportItems());
      setNotice(`Salvati ${saved.saved} PDF in ${saved.folder}`);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function onExportZip(): Promise<void> {
    if (!api || results.length === 0) return;
    setBusy('zip');
    setError(null);
    try {
      const zip = await api.exportZip(exportItems());
      downloadBase64(zip.bytesBase64, 'cartelli.zip', 'application/zip');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function onExportMerged(): Promise<void> {
    if (!api || results.length === 0) return;
    setBusy('merged');
    setError(null);
    try {
      const merged = await api.exportMerged(exportItems());
      downloadBase64(merged.bytesBase64, 'cartelli-uniti.pdf', 'application/pdf');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  function openEditor(item: BatchResultItem): void {
    const article = rows.find((r) => String(r['codice_prodotto'] ?? '') === item.codice);
    const template = templates.find((t) => t.name === item.template) ?? templates[0];
    if (template && article) setEditing({ item, template, article });
  }

  function onEditorSaved(item: BatchResultItem, pdfBase64: string): void {
    setResults((current) =>
      current.map((r) =>
        r.codice === item.codice && r.template === item.template ? { ...r, pdfBase64 } : r,
      ),
    );
  }

  return (
    <>
      {editing ? (
        <FreeEditor
          template={editing.template}
          article={editing.article}
          priceBlocks={priceBlocks}
          rateBlocks={rateBlocks}
          onClose={() => setEditing(null)}
          onSaved={(pdfBase64) => onEditorSaved(editing.item, pdfBase64)}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--color-background)]">
        <div className="flex h-[42px] shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.xlsx"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onImportFile(file);
              event.target.value = '';
            }}
          />
          <div className="flex h-7 w-[200px] items-center gap-[7px] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-2.5 text-[12px] text-[var(--color-text-muted)]">
            <Search className="h-3.5 w-3.5" aria-hidden />
            Cerca articolo o EAN...
          </div>
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy !== null}
            onClick={() => fileRef.current?.click()}
          >
            <FileUp className="h-4 w-4" aria-hidden />
            Importa
          </button>
          <button type="button" className={BTN_GHOST}>
            <Filter className="h-4 w-4" aria-hidden />
            Filtri
          </button>
          <button type="button" className={BTN_GHOST} disabled={busy !== null} onClick={addRow}>
            <Plus className="h-4 w-4" aria-hidden />
            Riga
          </button>
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy !== null || missingDescriptionIndexes.length === 0}
            onClick={() => void describeMissingRows()}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            {busy === 'describe' ? `Descrivo ${describingRow ?? ''}` : 'Descrizioni mancanti'}
          </button>
          <div className="ml-auto flex items-center gap-2">
            <span className="inline-flex items-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-[9px] py-1 text-[11.5px] text-[var(--color-text-secondary)]">
              <b className="mr-1.5 font-mono text-[var(--color-text-primary)]">{rows.length}</b>
              selezionati
            </span>
            <select
              value={defaultTemplate}
              onChange={(event) => setDefaultTemplate(event.target.value)}
              className="hidden h-7 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-2 text-[12px] text-[var(--color-text-primary)] xl:block"
            >
              <option value="">Template default</option>
              {templates.map((template) => (
                <option key={template.id} value={template.name}>
                  {template.name}
                </option>
              ))}
            </select>
            <label className="hidden items-center gap-2 text-[12px] text-[var(--color-text-secondary)] xl:flex">
              <input
                type="checkbox"
                checked={writeToOutput}
                onChange={(event) => setWriteToOutput(event.target.checked)}
              />
              output
            </label>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy !== null || rows.length === 0}
              onClick={() => void onGenerate()}
            >
              <Layers className="h-4 w-4" aria-hidden />
              {busy === 'generate' ? `Genero ${rows.length}` : 'Genera PDF selezionati'}
            </button>
          </div>
        </div>

        {error || notice ? (
          <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-[12px]">
            {error ? <span className="text-[var(--color-error)]">{error}</span> : null}
            {notice ? <span className="text-[var(--color-text-secondary)]">{notice}</span> : null}
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-[1.35] flex-col overflow-hidden border-r border-[var(--color-border)] bg-[var(--color-surface)]">
            <div className="min-h-0 flex-1 overflow-auto">
              {rows.length === 0 ? (
                <div className="flex h-full min-h-[160px] items-center justify-center text-[var(--text-sm)] text-[var(--color-text-muted)]">
                  Importa un CSV/Excel o aggiungi una riga per iniziare.
                </div>
              ) : (
                <table className={GRID_TABLE}>
                  <thead>
                    <tr>
                      <th className={`${GRID_TH} w-[34px]`}>#</th>
                      <th className={`${GRID_TH} w-[84px]`}>stato</th>
                      {columns.map((column) => (
                        <th key={column} className={GRID_TH}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="hover:bg-[var(--color-surface-hover)]">
                        <td className={`${GRID_TD} w-[34px]`}>
                          <div className="flex h-[31px] items-center justify-end px-2 font-mono text-[12px] tabular-nums text-[var(--color-text-secondary)]">
                            {String(rowIndex + 1).padStart(2, '0')}
                          </div>
                        </td>
                        <td className={`${GRID_TD} w-[84px]`}>
                          <div className="flex h-[31px] items-center gap-1 px-2">
                            <span className={rowStatus(row).className}>{rowStatus(row).label}</span>
                            <button
                              type="button"
                              className="text-[var(--color-text-muted)] hover:text-[var(--color-accent)] disabled:opacity-40"
                              onClick={() => void describeRow(rowIndex)}
                              disabled={busy !== null || !rowNeedsDescription(row)}
                              aria-label="Genera descrizione riga"
                              title="Genera descrizione"
                            >
                              <Sparkles
                                className={
                                  describingRow === rowIndex
                                    ? 'h-3.5 w-3.5 animate-spin'
                                    : 'h-3.5 w-3.5'
                                }
                                aria-hidden
                              />
                            </button>
                            <button
                              type="button"
                              className="text-[var(--color-text-muted)] hover:text-[var(--color-error)]"
                              onClick={() => removeRow(rowIndex)}
                              aria-label="Elimina riga"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        </td>
                        {columns.map((column) => (
                          <td key={column} className={GRID_TD}>
                            <input
                              value={String(row[column] ?? '')}
                              onChange={(event) => updateCell(rowIndex, column, event.target.value)}
                              className={`${GRID_INPUT} ${
                                isNumericColumn(column) ? 'font-mono tabular-nums' : ''
                              }`}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <aside className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--color-surface-muted)]">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5">
              <span className="text-[12px] font-semibold">Anteprime PDF - {results.length}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={BTN_GHOST}
                  disabled={busy !== null || results.length === 0}
                  onClick={() => void onSaveOutput()}
                >
                  <FolderDown className="h-4 w-4" aria-hidden />
                  Output
                </button>
                <button
                  type="button"
                  className={BTN_GHOST}
                  disabled={busy !== null || results.length === 0}
                  onClick={() => void onExportZip()}
                >
                  <Download className="h-4 w-4" aria-hidden />
                  ZIP
                </button>
                <button
                  type="button"
                  className={BTN_GHOST}
                  disabled={busy !== null || results.length === 0}
                  onClick={() => void onExportMerged()}
                >
                  <Download className="h-4 w-4" aria-hidden />
                  PDF unito
                </button>
              </div>
            </div>
            <div className="grid flex-1 auto-rows-max grid-cols-[repeat(3,minmax(0,1fr))] gap-3 overflow-auto p-3.5">
              {results.map((item, index) => (
                <ResultCard
                  key={`${item.codice}-${item.template}`}
                  item={item}
                  index={index}
                  onEdit={() => openEditor(item)}
                />
              ))}
              {results.length === 0 ? (
                <div className="col-span-3 flex min-h-40 items-center justify-center text-[12px] text-[var(--color-text-muted)]">
                  Genera i PDF per vedere le anteprime.
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
