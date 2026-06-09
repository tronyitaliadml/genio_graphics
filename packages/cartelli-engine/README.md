# @open-codesign/cartelli-engine

## Fidelity pixel test

Il confronto 1:1 con i PDF Python e' separato dai test Vitest perche renderizza i PDF in PNG.

```bash
pnpm --filter @open-codesign/cartelli-engine fidelity
pnpm --filter @open-codesign/cartelli-engine fidelity -- --all
```

Default: esegue i casi `../phase1-poc/ref_*.png` ricostruendo i PDF con `generate()`.
Con `--all` include anche i casi `../phase2-poc/ref_*.png`; in quel caso lo script legge
`../phase2-poc/work.db` solo come fixture storica POC, fuori dal runtime Electron.

La soglia default e' `0.0311%` di pixel divergenti (`pixel_div%`), equivalente al
baseline storico stampato da `compare.py` come `0.03%` a due decimali. Si puo'
modificare per debug:

```bash
CARTELLI_FIDELITY_THRESHOLD=0.05 pnpm --filter @open-codesign/cartelli-engine fidelity
```

Gli output candidati vengono scritti in `packages/cartelli-engine/.fidelity/`.
