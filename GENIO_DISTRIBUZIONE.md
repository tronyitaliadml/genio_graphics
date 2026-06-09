# Genio - Guida installazione colleghi

Questa guida serve per distribuire Genio ai 2 colleghi e collegare tutti allo stesso archivio Cartelli condiviso.

## Artefatti Windows

Gli installer Windows vengono generati in:

`apps/desktop/release/`

File consigliato per i PC Windows normali:

`genio-0.2.2-x64-setup.exe`

File alternativi:

- `genio-0.2.2-setup.exe`: installer unico x64 + arm64, piu grande.
- `genio-0.2.2-x64.zip`: versione portable x64.
- `genio-0.2.2-arm64-setup.exe`: solo Windows ARM.

## Installazione Windows

1. Copiare `genio-0.2.2-x64-setup.exe` sul PC del collega.
2. Eseguire l'installer.
   - Se sul PC era gia stata provata la versione `0.2.0` o `0.2.1`, disinstallare `Genio` da
     `Impostazioni -> App` oppure rilanciare direttamente il setup `0.2.2` e lasciarlo aggiornare.
3. Se Windows SmartScreen avvisa che l'app non e riconosciuta:
   - cliccare `Ulteriori informazioni`;
   - cliccare `Esegui comunque`.
4. Aprire Genio.
5. Entrare in `Cartelli -> Impostazioni`.
6. Verificare/impostare la radice store condivisa:

`\\192.168.0.58\shares\sede\marketing\CARTELLI PRODOTTI FORTI\PROGRAMMA GRAFICHE\cartelli-store`

7. Verificare le cartelle asset/output, se non gia importate:

- font: `\\192.168.0.58\shares\sede\marketing\font`
- loghi: `\\192.168.0.58\shares\sede\marketing\FOTO PRODOTTI\LOGO`
- immagini: `\\192.168.0.58\shares\sede\marketing\FOTO PRODOTTI`
- output: `\\192.168.0.58\shares\sede\marketing\CARTELLI PRODOTTI FORTI\OUTPUT`

8. Fare un test:
   - aprire `Cartelli`;
   - aprire `Genera`;
   - importare un file con almeno `codice_prodotto`;
   - generare un PDF;
   - verificare anteprima e salvataggio.

## Installazione Mac Intel

Il collega con iMac Intel deve ricevere il DMG x64:

`genio-0.2.2-x64.dmg`

Il DMG macOS non si genera da Windows. Si genera con GitHub Actions tramite il workflow:

`Genio macOS x64 installer`

Passaggi sul Mac:

1. Montare la share dal Finder:
   - Finder -> `Vai` -> `Connessione al server...`
   - inserire `smb://192.168.0.58/shares`
   - autenticarsi con l'utente aziendale.
2. Aprire il DMG.
3. Trascinare `Genio.app` in `Applicazioni`.
4. Non avviare Genio dal DMG.
5. Primo avvio:
   - se macOS blocca l'app, fare tasto destro su `Genio.app` -> `Apri` -> `Apri`;
   - in alternativa: `Impostazioni di Sistema -> Privacy e sicurezza -> Apri comunque`.
6. In Genio, impostare la radice store condivisa con il percorso montato dal Mac.

Il percorso Mac dipende da come Finder monta la share. Tipicamente sara simile a:

`/Volumes/shares/sede/marketing/CARTELLI PRODOTTI FORTI/PROGRAMMA GRAFICHE/cartelli-store`

Se il volume ha un nome diverso, aprire la cartella nel Finder e copiare il percorso corretto.

## Generare il DMG Mac via GitHub

Prerequisiti:

- repository GitHub configurato come remote;
- GitHub CLI autenticata oppure push tramite Git normale;
- workflow `.github/workflows/genio-macos-x64.yml` presente nel repository.

Passaggi:

1. Fare commit e push su GitHub.
2. Aprire GitHub nel browser.
3. Entrare in `Actions`.
4. Selezionare `Genio macOS x64 installer`.
5. Cliccare `Run workflow`.
6. Attendere il completamento.
7. Scaricare l'artifact `genio-macos-x64-dmg`.
8. Consegnare il `.dmg` al collega Mac.

## Note operative multiutente

- I dati condivisi dei Cartelli stanno nello store root di rete.
- Ogni PC/Mac mantiene invece impostazioni locali di Genio, chiavi AI e percorsi montati.
- Per usare descrizioni AI servono credenziali Icecat nello store/impostazioni e provider AI configurato in Genio.
- Se due utenti modificano lo stesso record insieme, lo store usa optimistic locking: in caso di conflitto ricaricare e ripetere la modifica.
- Non copiare manualmente vecchi database SQLite dentro la cartella dello store condiviso.
