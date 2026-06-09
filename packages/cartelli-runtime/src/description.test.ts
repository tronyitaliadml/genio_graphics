import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '@open-codesign/cartelli-store';
import { describe, expect, it } from 'vitest';
import {
  extractIcecatContext,
  generateDescription,
  icecatXmlUrlFromEan,
  parseDescriptionPayload,
} from './description';

const XML = `<?xml version="1.0"?>
<ICECAT-interface>
  <Product>
    <SummaryDescription>Notebook 15.6 pollici con processore Ryzen.</SummaryDescription>
    <ProductFeature Name="Processore" Presentation_Value="AMD Ryzen 7 7730U" />
    <ProductFeature Name="RAM" Presentation_Value="16 GB" />
    <ProductFeature Name="SSD" Presentation_Value="512 GB" />
    <Feature>
      <Name>Grafica</Name>
      <Value>AMD Radeon Graphics</Value>
    </Feature>
  </Product>
</ICECAT-interface>`;

describe('extractIcecatContext', () => {
  it('extracts text and feature attributes from Icecat XML', () => {
    expect(extractIcecatContext(XML)).toEqual(
      expect.arrayContaining([
        'Notebook 15.6 pollici con processore Ryzen.',
        'Processore: AMD Ryzen 7 7730U',
        'RAM: 16 GB',
        'SSD: 512 GB',
        'Grafica',
        'AMD Radeon Graphics',
      ]),
    );
  });
});

describe('parseDescriptionPayload', () => {
  it('normalizes fenced JSON responses', () => {
    expect(
      parseDescriptionPayload(
        '```json\n{"descrizione_marketing":["- Processore AMD Ryzen 7 7730U"],"flash":"RAM 16 GB, SSD 512 GB","confidence":"alta"}\n```',
      ),
    ).toEqual({
      bullets: ['Processore AMD Ryzen 7 7730U'],
      flash: 'RAM 16 GB, SSD 512 GB',
      confidence: 'alta',
    });
  });
});

describe('icecatXmlUrlFromEan', () => {
  it('rejects model codes that only contain a few digits', () => {
    expect(icecatXmlUrlFromEan('UE75U7000FUXZT')).toBeNull();
    expect(icecatXmlUrlFromEan('75')).toBeNull();
  });
});

describe('generateDescription', () => {
  it('builds the Icecat URL from master EAN and maps LLM JSON to cartelli fields', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cartelli-description-'));
    const store = new FileStore(root);
    await store.init();
    await store.writeMaster([
      {
        codice_prodotto: 'TV-1',
        ean: '8001234567890',
        description: 'Notebook test',
      },
    ]);

    const seenPrompts: string[] = [];
    const result = await generateDescription('TV-1', {
      store,
      fetchText: async (url) => {
        expect(url).toBe(icecatXmlUrlFromEan('8001234567890'));
        return XML;
      },
      callLlm: async ({ prompt }) => {
        seenPrompts.push(prompt);
        return {
          descrizione_marketing: [
            'Processore AMD Ryzen 7 7730U',
            'AMD Radeon Graphics',
            'Risoluzione 1920 x 1080',
          ],
          flash: '15.6", RAM 16 GB, SSD 512 GB',
          confidence: 'alta',
        };
      },
    });

    expect(seenPrompts[0]).toContain('Codice interno: TV-1');
    expect(seenPrompts[0]).toContain('EAN: 8001234567890');
    expect(result).toEqual({
      description:
        '- Processore AMD Ryzen 7 7730U\n- AMD Radeon Graphics\n- Risoluzione 1920 x 1080',
      flash: '15.6", RAM 16 GB, SSD 512 GB',
      confidence: 'alta',
      source_url: icecatXmlUrlFromEan('8001234567890'),
    });
  });

  it('does not use the internal product code as an EAN fallback', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cartelli-description-'));
    const store = new FileStore(root);
    await store.init();
    await store.writeMaster([
      {
        codice_prodotto: 'UE75U7000FUXZT',
        description: 'TV Samsung',
      },
    ]);

    await expect(
      generateDescription('UE75U7000FUXZT', {
        store,
        fetchText: async () => {
          throw new Error('fetch should not be called');
        },
        callLlm: async () => ({}),
      }),
    ).rejects.toThrow('Il prodotto non ha link Icecat o EAN configurato nel master.');
  });
});
