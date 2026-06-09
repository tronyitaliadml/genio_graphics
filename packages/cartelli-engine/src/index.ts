// @open-codesign/cartelli-engine — PDF generation engine for product price cards
// (cartelli). Faithful TypeScript port of the Python ReportLab engine, validated
// to ≤0.03% pixel diff. I/O is injected via SharedContext so the same engine runs
// in the Electron main process and (later) in the renderer.

export * from './dates';
export { generate } from './engine';
export * from './ipc';
export * from './normalize';
export * from './numeric';
export type {
  Article,
  BlockElement,
  Bollino,
  CartelliLogger,
  EngineIO,
  PriceBlock,
  RateBlock,
  SharedContext,
  Template,
  Zone,
} from './types';
