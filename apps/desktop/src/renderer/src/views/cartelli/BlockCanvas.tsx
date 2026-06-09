import type { BlockElement } from '@open-codesign/cartelli-engine';
import type Konva from 'konva';
import { useEffect, useRef, useState } from 'react';
import { Group, Image as KImage, Layer, Rect, Stage, Text, Transformer } from 'react-konva';
import { ensureFont, fontFamilyFor, onFontsChanged } from './fonts';

const PT_TO_MM = 25.4 / 72;

interface BlockCanvasPalette {
  accent: string;
  anchorFill: string;
  mutedStroke: string;
}

function readToken(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value.length > 0 ? value : fallback;
}

function readPalette(): BlockCanvasPalette {
  return {
    accent: readToken('--color-accent', '#14b8a6'),
    anchorFill: readToken('--color-surface', '#ffffff'),
    mutedStroke: 'rgba(120,140,160,.5)',
  };
}

export interface BlockCanvasProps {
  bgW: number;
  bgH: number;
  bgUrl: string | null;
  elements: BlockElement[];
  values: Record<string, string>;
  selectedIdx: number | null;
  onSelect: (idx: number | null) => void;
  onChange: (idx: number, patch: Partial<BlockElement>) => void;
  baseW?: number;
  zoom?: number;
}

export function BlockCanvas({
  bgW,
  bgH,
  bgUrl,
  elements,
  values,
  selectedIdx,
  onSelect,
  onChange,
  baseW = 460,
  zoom = 1,
}: BlockCanvasProps) {
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Record<number, Konva.Group>>({});
  const [bgImg, setBgImg] = useState<HTMLImageElement | null>(null);
  const [palette, setPalette] = useState<BlockCanvasPalette>(() => readPalette());
  const [, setFontTick] = useState(0);
  useEffect(() => {
    setPalette(readPalette());
  }, []);
  useEffect(() => onFontsChanged(() => setFontTick((tick) => tick + 1)), []);
  useEffect(() => {
    for (const el of elements) ensureFont(el.font_name);
  }, [elements]);

  const scale = (baseW / (bgW || 100)) * zoom;
  const width = (bgW || 100) * scale;
  const height = (bgH || 50) * scale;

  useEffect(() => {
    if (!bgUrl) {
      setBgImg(null);
      return;
    }
    const img = new window.Image();
    img.onload = () => setBgImg(img);
    img.onerror = () => setBgImg(null);
    img.src = bgUrl;
  }, [bgUrl]);

  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selectedIdx !== null ? nodeRefs.current[selectedIdx] : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedIdx]);

  return (
    <Stage
      width={width}
      height={height}
      className="rounded-[var(--radius-sm)] shadow-[var(--shadow-medium)]"
      style={{ background: bgImg ? '#ffffff' : 'var(--color-surface-muted)' }}
      onMouseDown={(event) => {
        if (event.target === event.target.getStage()) onSelect(null);
      }}
    >
      <Layer>
        {bgImg ? <KImage image={bgImg} width={width} height={height} listening={false} /> : null}
        {elements.map((el, index) => {
          const selected = index === selectedIdx;
          const ew = (el.w_mm ?? 40) * scale;
          const eh = (el.h_mm ?? 10) * scale;
          const text = String(values[el.field ?? ''] ?? el.static_text ?? el.field ?? '');
          const fontPx = (el.font_size ?? 14) * PT_TO_MM * scale;
          const strokeW =
            (el.stroke_width ?? 0) > 0 ? (el.stroke_width ?? 0) * PT_TO_MM * scale : 0;
          return (
            <Group
              key={index}
              x={(el.x_mm ?? 0) * scale}
              y={(el.y_mm ?? 0) * scale}
              draggable
              ref={(node) => {
                if (node) nodeRefs.current[index] = node;
              }}
              onClick={() => onSelect(index)}
              onTap={() => onSelect(index)}
              onDragEnd={(event) => {
                onChange(index, {
                  x_mm: event.target.x() / scale,
                  y_mm: event.target.y() / scale,
                });
              }}
              onTransformEnd={(event) => {
                const node = event.target;
                const w = Math.max(2, (el.w_mm ?? 40) * node.scaleX());
                const h = Math.max(2, (el.h_mm ?? 10) * node.scaleY());
                node.scaleX(1);
                node.scaleY(1);
                onChange(index, {
                  x_mm: node.x() / scale,
                  y_mm: node.y() / scale,
                  w_mm: w,
                  h_mm: h,
                });
              }}
            >
              <Rect
                width={ew}
                height={eh}
                fill="rgba(0,0,0,0.001)"
                stroke={selected ? palette.accent : palette.mutedStroke}
                strokeWidth={selected ? 1.5 : 0.6}
                dash={selected ? [] : [4, 3]}
              />
              <Text
                text={text}
                x={0}
                y={Math.max(0, (eh - fontPx) / 2)}
                width={ew}
                align={el.align ?? 'left'}
                fontFamily={fontFamilyFor(el.font_name)}
                fontSize={fontPx}
                fontStyle={
                  `${el.bold ? 'bold' : ''} ${el.italic ? 'italic' : ''}`.trim() || 'normal'
                }
                fill={el.color ?? '#000000'}
                stroke={strokeW > 0 ? (el.stroke_color ?? '#ffffff') : ''}
                strokeWidth={strokeW}
                fillAfterStrokeEnabled={strokeW > 0}
                shadowEnabled={Boolean(el.shadow_enabled)}
                shadowColor={el.shadow_color ?? '#000000'}
                shadowBlur={(el.shadow_blur ?? 0) * scale}
                shadowOffsetX={(el.shadow_dx ?? 0) * scale}
                shadowOffsetY={(el.shadow_dy ?? 0) * scale}
                shadowOpacity={el.shadow_opacity ?? 0.35}
                lineJoin="round"
                listening={false}
              />
            </Group>
          );
        })}
        <Transformer
          ref={transformerRef}
          rotateEnabled={false}
          keepRatio={false}
          anchorSize={8}
          borderStroke={palette.accent}
          anchorStroke={palette.accent}
          anchorFill={palette.anchorFill}
          boundBoxFunc={(oldBox, newBox) =>
            newBox.width < 8 || newBox.height < 8 ? oldBox : newBox
          }
        />
      </Layer>
    </Stage>
  );
}
