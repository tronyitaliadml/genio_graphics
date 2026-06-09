import type Konva from 'konva';
import { useEffect, useMemo, useRef } from 'react';
import { Group, Layer, Rect, Stage, Text, Transformer } from 'react-konva';
import type { EditorGuide, EditorTemplate, EditorZone, ZoneMeta } from './editor-utils';
import { zoneMetaFor } from './editor-utils';

interface CanvasPalette {
  accent: string;
  success: string;
  warning: string;
  error: string;
  muted: string;
  border: string;
  text: string;
  focus: string;
}

function readToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function useCanvasPalette(): CanvasPalette {
  return useMemo(
    () => ({
      accent: readToken('--color-accent', 'CanvasText'),
      success: readToken('--color-success', 'CanvasText'),
      warning: readToken('--color-warning', 'CanvasText'),
      error: readToken('--color-error', 'CanvasText'),
      muted: readToken('--color-text-muted', 'CanvasText'),
      border: readToken('--color-border', 'CanvasText'),
      text: readToken('--color-text-primary', 'CanvasText'),
      focus: readToken('--color-focus-ring', 'CanvasText'),
    }),
    [],
  );
}

function zoneColor(meta: ZoneMeta, palette: CanvasPalette): string {
  return palette[meta.token];
}

export interface TemplateCanvasProps {
  template: EditorTemplate;
  scale: number;
  selectedId: string | null;
  guide: EditorGuide;
  onSelect: (id: string | null) => void;
  onZoneChange: (id: string, patch: Partial<EditorZone>) => void;
}

export function TemplateCanvas({
  template,
  scale,
  selectedId,
  guide,
  onSelect,
  onZoneChange,
}: TemplateCanvasProps) {
  const palette = useCanvasPalette();
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Record<string, Konva.Group>>({});

  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selectedId ? nodeRefs.current[selectedId] : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedId]);

  const width = template.page_width_mm * scale;
  const height = template.page_height_mm * scale;
  const guideVisible = guide.style !== 'Nessuna';

  return (
    <Stage
      width={width}
      height={height}
      className="shadow-[var(--shadow-medium)]"
      onMouseDown={(event) => {
        if (event.target === event.target.getStage()) onSelect(null);
      }}
      onTap={(event) => {
        if (event.target === event.target.getStage()) onSelect(null);
      }}
    >
      <Layer>
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill={template.background_color || readToken('--color-surface-elevated', 'Canvas')}
          listening={false}
        />
        {guideVisible ? (
          <Rect
            x={guide.left * scale}
            y={guide.top * scale}
            width={width - (guide.left + guide.right) * scale}
            height={height - (guide.top + guide.bottom) * scale}
            stroke={palette.border}
            strokeWidth={Math.max(1, guide.width)}
            dash={
              guide.style === 'Tratteggiata' ? [8, 5] : guide.style === 'Punteggiata' ? [2, 4] : []
            }
            listening={false}
          />
        ) : null}
        {template.zones
          .filter((zone) => zone.visible !== false)
          .map((zone) => {
            const meta = zoneMetaFor(zone.zone_type);
            const selected = zone.id === selectedId;
            const color = zoneColor(meta, palette);
            return (
              <Group
                key={zone.id}
                x={zone.x_mm * scale}
                y={zone.y_mm * scale}
                draggable
                ref={(node) => {
                  if (node) nodeRefs.current[zone.id] = node;
                }}
                onClick={() => onSelect(zone.id)}
                onTap={() => onSelect(zone.id)}
                onDragEnd={(event) => {
                  onZoneChange(zone.id, {
                    x_mm: event.target.x() / scale,
                    y_mm: event.target.y() / scale,
                  });
                }}
                onTransformEnd={(event) => {
                  const node = event.target;
                  const nextWidth = Math.max(2, zone.w_mm * node.scaleX());
                  const nextHeight = Math.max(2, zone.h_mm * node.scaleY());
                  node.scaleX(1);
                  node.scaleY(1);
                  onZoneChange(zone.id, {
                    x_mm: node.x() / scale,
                    y_mm: node.y() / scale,
                    w_mm: nextWidth,
                    h_mm: nextHeight,
                  });
                }}
              >
                <Rect
                  width={zone.w_mm * scale}
                  height={zone.h_mm * scale}
                  fill={color}
                  opacity={selected ? 0.24 : 0.16}
                  stroke={selected ? palette.focus : color}
                  strokeWidth={selected ? 2 : 1}
                  dash={selected ? [] : [4, 3]}
                  cornerRadius={2}
                />
                <Text
                  text={meta.label}
                  fontSize={11}
                  fontStyle="bold"
                  /* Fixed dark ink: zone labels sit on the always-white A4 sheet,
                     so they must stay dark regardless of the (dark) app theme. */
                  fill="#16202a"
                  x={4}
                  y={4}
                  listening={false}
                  width={Math.max(10, zone.w_mm * scale - 8)}
                  ellipsis
                  wrap="none"
                />
              </Group>
            );
          })}
        <Transformer
          ref={transformerRef}
          rotateEnabled={false}
          keepRatio={false}
          anchorSize={8}
          borderStroke={palette.focus}
          anchorStroke={palette.focus}
          anchorFill={readToken('--color-surface', 'Canvas')}
          boundBoxFunc={(oldBox, newBox) =>
            newBox.width < 10 || newBox.height < 10 ? oldBox : newBox
          }
        />
      </Layer>
    </Stage>
  );
}
