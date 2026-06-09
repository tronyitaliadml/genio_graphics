import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export interface PdfPreviewProps {
  bytes: Uint8Array | null;
  width: number;
}

export function PdfPreview({ bytes, width }: PdfPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bytes) {
      setError(null);
      return;
    }

    let cancelled = false;
    const data = bytes.slice();
    let task: pdfjs.RenderTask | null = null;
    let documentTask: pdfjs.PDFDocumentLoadingTask | null = null;

    async function render(): Promise<void> {
      setError(null);
      try {
        documentTask = pdfjs.getDocument({ data });
        const document = await documentTask.promise;
        const page = await document.getPage(1);
        const baseViewport = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: width / baseViewport.width });
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context || cancelled) {
          return;
        }
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvas, canvasContext: context, viewport });
        await task.promise;
      } catch (renderError) {
        if (!cancelled) {
          setError(
            renderError instanceof Error ? renderError.message : 'Anteprima PDF non disponibile',
          );
        }
      }
    }

    void render();

    return () => {
      cancelled = true;
      task?.cancel();
      void documentTask?.destroy();
    };
  }, [bytes, width]);

  return (
    <div className="flex min-h-0 w-full justify-center">
      <canvas
        ref={canvasRef}
        style={{ width }}
        className="block rounded-[var(--radius-sm)] bg-[var(--color-surface-elevated)] shadow-[var(--shadow-soft)]"
      />
      {error ? (
        <div className="absolute mx-[var(--space-4)] rounded-[var(--radius-sm)] border border-[var(--color-error)]/30 bg-[var(--color-surface)] px-[var(--space-3)] py-[var(--space-2)] text-[var(--text-xs)] text-[var(--color-error)]">
          {error}
        </div>
      ) : null}
    </div>
  );
}
