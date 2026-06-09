import { describe, expect, it } from 'vitest';
import { resolveCartelliPath, resolveCartelliSettingsPaths } from './paths';

describe('resolveCartelliPath', () => {
  it('maps the shared Windows UNC path to the default macOS SMB mount', () => {
    expect(
      resolveCartelliPath(
        '\\\\192.168.0.58\\shares\\sede\\marketing\\CARTELLI PRODOTTI FORTI\\PROGRAMMA GRAFICHE\\cartelli-store',
        'darwin',
      ),
    ).toBe(
      '/Volumes/shares/sede/marketing/CARTELLI PRODOTTI FORTI/PROGRAMMA GRAFICHE/cartelli-store',
    );
  });

  it('maps the default macOS SMB mount back to the Windows UNC path', () => {
    expect(
      resolveCartelliPath(
        '/Volumes/shares/sede/marketing/CARTELLI PRODOTTI FORTI/PROGRAMMA GRAFICHE/cartelli-store',
        'win32',
      ),
    ).toBe(
      '\\\\192.168.0.58\\shares\\sede\\marketing\\CARTELLI PRODOTTI FORTI\\PROGRAMMA GRAFICHE\\cartelli-store',
    );
  });
});

describe('resolveCartelliSettingsPaths', () => {
  it('maps only known Cartelli folder settings', () => {
    const settings = resolveCartelliSettingsPaths(
      {
        fonts_folder: '\\\\192.168.0.58\\shares\\sede\\marketing\\font',
        ai_model: 'gemini',
      },
      'darwin',
    );

    expect(settings['fonts_folder']).toBe('/Volumes/shares/sede/marketing/font');
    expect(settings['ai_model']).toBe('gemini');
  });
});
