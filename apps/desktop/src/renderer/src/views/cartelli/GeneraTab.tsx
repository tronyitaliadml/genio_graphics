import type {
  Article,
  BatchResultItem,
  PriceBlockRecord,
  RateBlockRecord,
  TemplateRecord,
} from '@open-codesign/cartelli-engine';
import { Download, FileUp, FolderDown, Layers, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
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
  PANEL,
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
      <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden bg-[var(--color-surface-muted)] p-[var(--space-2)]">
        <span className="absolute left-[var(--space-2)] top-[var(--space-2)] z-10 inline-flex h-6 min-w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-1)] font-mono text-[var(--text-xs)] tabular-nums text-[var(--color-text-secondary)] shadow-[var(--shadow-soft)]">
          {index + 1}
        </span>
        <PdfPreview bytes={bytes} width={172} />
      </div>
      <div className="flex min-w-0 items-center gap-[var(--space-2)] border-t border-[var(--color-border)] px-[var(--space-2)] py-[var(--space-2)]">
        <div className="min-w-0 flex-1">
          <div
            className="truncate font-mono text-[var(--text-xs)] tabular-nums"
            title={item.codice}
          >
            {item.codice}.pdf
          </div>
          <div className="truncate text-[var(--text-xs)] text-[var(--color-text-muted)]">
            {item.template}
            {item.savedPath ? ' · salvato' : ''}
          </div>
        </div>
        <button
          type="button"
          className="inline-flex h-7 shrink-0 items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-[var(--space-2)] text-[var(--text-xs)] font-semibold text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
          onClick={onEdit}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Modifica
        </button>
      </div>
    </div>
  );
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
  if (rowNeedsDescription(row)) return { label: 'AI', className: TAG_WARN };
  if (cellText(row, 'codice_prodotto').length === 0)
    return { label: 'vuota', className: TAG_MUTED };
  return { label: 'ok', className: TAG_OK };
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
      const base64 = await fileToBase64(file);
      const result = await api.importRows(file.name, base64);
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
      setNotice(
        updated === missingDescriptionIndexes.length
          ? `Descrizioni generate: ${updated}`
          : `Descrizioni generate: ${updated}/${missingDescriptionIndexes.length}`,
      );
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
      if (result.results.length === 0) setNotice('Nessun cartello generato (codici mancanti?).');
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
      <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-3)]">
        <div
          className={`${PANEL} flex flex-wrap items-center gap-[var(--space-2)] p-[var(--space-2)]`}
        >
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
          <button
            type="button"
            className={BTN_GHOST}
            disabled={busy !== null}
            onClick={() => fileRef.current?.click()}
          >
            <FileUp className="h-4 w-4" aria-hidden />
            Importa CSV/Excel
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
            {busy === 'describe'
              ? `Descrivo ${describingRow === null ? '' : describingRow + 1}`
              : `Genera descrizioni mancanti (${missingDescriptionIndexes.length})`}
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-[var(--space-2)]">
            <label className="flex items-center gap-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
              Template default
              <select
                value={defaultTemplate}
                onChange={(event) => setDefaultTemplate(event.target.value)}
                className="h-8 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-[var(--space-2)] text-[var(--text-sm)] shadow-[var(--shadow-inset-soft)]"
              >
                <option value="">(per riga / primo)</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.name}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
              <input
                type="checkbox"
                checked={writeToOutput}
                onChange={(event) => setWriteToOutput(event.target.checked)}
              />
              Scrivi in output
            </label>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={busy !== null || rows.length === 0}
              onClick={() => void onGenerate()}
            >
              <Layers className="h-4 w-4" aria-hidden />
              {busy === 'generate' ? `Genero ${rows.length}…` : `Genera ${rows.length}`}
            </button>
          </div>
        </div>

        {error ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-error)]/30 bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-error)]">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
            {notice}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-soft)]">
          {rows.length === 0 ? (
            <div className="flex h-full min-h-[160px] items-center justify-center text-[var(--text-sm)] text-[var(--color-text-muted)]">
              Importa un CSV/Excel o aggiungi una riga per iniziare.
            </div>
          ) : (
            <table className={GRID_TABLE}>
              <thead>
                <tr>
                  <th className={`${GRID_TH} w-24`}>stato</th>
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
                    <td className={`${GRID_TD} w-24`}>
                      <div className="flex items-center gap-[var(--space-1)]">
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
                              describingRow === rowIndex ? 'h-4 w-4 animate-spin' : 'h-4 w-4'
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
                          <Trash2 className="h-4 w-4" aria-hidden />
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

        {results.length > 0 ? (
          <div className="flex shrink-0 flex-col gap-[var(--space-3)]">
            <div className="flex flex-wrap items-center gap-[var(--space-2)]">
              <span className="text-[var(--text-sm)] font-medium">{results.length} cartelli</span>
              <button
                type="button"
                className={BTN_GHOST}
                disabled={busy !== null}
                onClick={() => void onSaveOutput()}
              >
                <FolderDown className="h-4 w-4" aria-hidden />
                Salva in output
              </button>
              <button
                type="button"
                className={BTN_GHOST}
                disabled={busy !== null}
                onClick={() => void onExportZip()}
              >
                <Download className="h-4 w-4" aria-hidden />
                ZIP
              </button>
              <button
                type="button"
                className={BTN_GHOST}
                disabled={busy !== null}
                onClick={() => void onExportMerged()}
              >
                <Download className="h-4 w-4" aria-hidden />
                PDF unito
              </button>
            </div>
            <div className="grid max-h-[360px] grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-[var(--space-3)] overflow-auto pr-[var(--space-1)]">
              {results.map((item, index) => (
                <ResultCard
                  key={`${item.codice}-${item.template}`}
                  item={item}
                  index={index}
                  onEdit={() => openEditor(item)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
