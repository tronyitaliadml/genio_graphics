import { app, dialog, shell } from './electron-runtime';
import { getLogger } from './logger';

/**
 * Installation sanity checks that run before anything else at boot.
 *
 * On macOS, users frequently double-click the app inside the mounted DMG
 * instead of dragging it to /Applications first. That launches the binary from
 * `/Volumes/Genio/...`, a read-only mount whose identity Electron cannot use
 * to establish stable secure storage.
 */

const log = getLogger('install-check');

function isRunningFromDmgMount(): boolean {
  if (process.platform !== 'darwin') return false;
  return process.execPath.startsWith('/Volumes/');
}

export async function maybeAbortIfRunningFromDmg(): Promise<boolean> {
  if (!isRunningFromDmgMount()) return false;
  log.warn('boot.blocked', { reason: 'running_from_dmg', execPath: process.execPath });

  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Genio non e ancora installato',
    message: 'Trascina Genio nella cartella Applicazioni prima di aprirlo',
    detail: [
      'In questo momento Genio e stato avviato direttamente dal DMG.',
      'macOS in questo stato puo impedire il salvataggio sicuro delle chiavi API e delle impostazioni.',
      '',
      'Passaggi corretti:',
      '1. Apri la cartella Applicazioni dal pulsante sotto.',
      '2. Trascina Genio.app dal Finder dentro Applicazioni.',
      '3. Avvia Genio da Applicazioni.',
      '',
      "Al primo avvio macOS puo chiedere conferma perche l'app arriva da Internet: scegli Apri.",
    ].join('\n'),
    buttons: ['Apri Applicazioni ed esci', 'Continua dal DMG (non consigliato)'],
    defaultId: 0,
    cancelId: 1,
  });

  if (response === 0) {
    try {
      await shell.openPath('/Applications');
    } catch (err) {
      log.warn('openPath.applications.fail', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    app.quit();
    return true;
  }

  log.warn('boot.continued_from_dmg_despite_warning');
  return false;
}
