---
"@open-codesign/desktop": minor
---

Cartelli WP-H: one-shot data migration from the legacy `pdf_generator.db` into the
configured file store (new `cartelli:v1:migrate-db` IPC channel + Impostazioni action),
real fonts in the price/rate block WYSIWYG canvas (loaded via the font-read channel as
FontFace), and confirmation that the Cartelli section is lazy-loaded so its
konva/pdf.js chunk only loads on demand.
