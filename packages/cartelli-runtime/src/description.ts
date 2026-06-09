import { Buffer } from 'node:buffer';
import type { FileStore, Json } from '@open-codesign/cartelli-store';
import { loadMasterMap } from './runtime';

export interface GeneratedDescription {
  description: string;
  flash: string;
  confidence: string;
  source_url: string;
}

export interface AIPromptConfig {
  systemPrompt: string;
  categoryGuidelines: string;
}

export interface DescriptionLlmInput {
  prompt: string;
  schema: Record<string, unknown>;
}

export interface GenerateDescriptionDeps {
  store: FileStore;
  settings?: Record<string, string>;
  fetchText?: (url: string, headers: Record<string, string>) => Promise<string>;
  callLlm: (input: DescriptionLlmInput) => Promise<unknown>;
  promptConfig?: Partial<AIPromptConfig>;
}

export const DESCRIPTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    descrizione_marketing: { type: 'ARRAY', items: { type: 'STRING' } },
    flash: { type: 'STRING' },
    confidence: { type: 'STRING' },
  },
  required: ['descrizione_marketing', 'flash', 'confidence'],
} as const;

export const DEFAULT_SYSTEM_PROMPT = `Sei il copywriter tecnico del menabo promozionale DML.
Devi imitare in modo stretto lo stile dell'archivio menabo: testi tecnici compressi, non creativi.
Output obbligatorio in JSON con:
- descrizione_marketing: array di bullet point senza simboli iniziali; il numero di bullet dipende dalla categoria.
- flash: stringa unica, breve, stile bollino/claim tecnico.
- confidence: stringa.

Regole generali per DESCRIZIONE:
- Usa solo dati presenti nella scheda Icecat/master. Non inventare.
- Ogni bullet deve essere una riga tecnica autonoma, come nell'archivio.
- Non trasformare i dati flash in bullet se la categoria non lo prevede.
- Non mettere RAM, SSD, memoria, pollici o sistema operativo nei bullet di notebook/AIO/desktop: vanno nel FLASH.
- Stile archivio: "Processore Intel Core i5-...", "AMD Radeon Graphics", "Risoluzione 3840x2160", "Capacita netta totale 384 L".
- Evita frasi pubblicitarie generiche come "ideale per ogni esigenza", "massime prestazioni", "design elegante".
- Se mancano dati importanti, usa quelli disponibili e non segnalarne l'assenza.

Regole generali per FLASH:
- Deve essere una lista secca da volantino, non una frase.
- Usa parole chiave separate da virgole, senza punto finale.
- Ordina sempre secondo il pattern della categoria.
- Non inserire WINDOWS o sistema operativo nei flash informatica salvo indicazione esplicita dell'archivio o prodotto bundle.
- Preferisci maiuscolo per keyword tecniche: "5G", "RAM 16 GB", "SSD 512 GB", "NO FROST", "INVERTER", "CLASSE A".`;

export const DEFAULT_CATEGORY_GUIDELINES = `NOTEBOOK
DESCRIZIONE: esattamente 2 bullet.
1. Processore completo. Forma: "Processore AMD Ryzen 7 7730U" oppure "Processore Intel Core Ultra 7 155H". Se la scheda non usa la parola Processore ma indica Qualcomm/Snapdragon, usa direttamente il nome CPU.
2. Scheda grafica/integrata. Forma: "AMD Radeon Graphics", "Intel Iris Xe Graphics", "Intel UHD Graphics", "NVIDIA GeForce RTX 4060".
NON mettere nei bullet: RAM, SSD, pollici, risoluzione display, Windows, batteria.
FLASH: pollici, RAM, SSD, poi solo feature schermo/speciali.
Ordine: 15.6", RAM 16 GB, SSD 512 GB, OLED, AI.
Inserisci AI solo se presente una funzione AI/NPU/Copilot+ nel dato prodotto. Inserisci OLED solo se il pannello e OLED. Non mettere WINDOWS.

NOTEBOOK GAMING / DESKTOP GAMING
DESCRIZIONE: esattamente 2 bullet.
1. Processore completo.
2. Scheda video/grafica. Se l'archivio non ha modello GPU ma memoria dedicata, usa "Grafica 8 GB".
FLASH: inizia con GAMING, poi RAM, SSD, GPU/modello grafica o "GRAFICA X GB".
Esempio: GAMING, RAM 16 GB, SSD 512 GB, RTX 4060.
Per notebook gaming con pollici molto rilevanti puoi usare: 16", GAMING, RAM 16 GB, SSD 512 GB, GRAFICA 8 GB.

TABLET
DESCRIZIONE: esattamente 3 bullet.
1. Risoluzione display. Forma: "Risoluzione 1920 x 1200 Px".
2. Fotocamera. Forma: "Fotocamera 8+5 Mpx" oppure "Fotocamera posteriore 13 Mpx, frontale 8 Mpx".
3. Processore. Forma: "Processore Octa Core", "Processore Mediatek MT8781".
FLASH: pollici, connettivita, RAM, MEMORIA, eventuale CLASSE/PENNA.
Ordine: 11", WI-FI, RAM 8 GB, MEMORIA 128 GB, CLASSE F.
Se cellulare: sostituisci WI-FI con 4G LTE o 5G quando pertinente.

ALL IN ONE
DESCRIZIONE: esattamente 2 bullet.
1. Processore completo.
2. Scheda grafica/integrata.
NON mettere nei bullet: RAM, SSD, pollici, Windows.
FLASH: pollici, RAM, SSD, eventuale logo grafica.
Esempio: 27", RAM 16 GB, SSD 512 GB, logo Iris Xe.

DESKTOP
DESCRIZIONE: esattamente 2 bullet.
1. Processore completo.
2. Scheda grafica/integrata.
NON mettere nei bullet: RAM, SSD, Windows, tastiera/mouse salvo unica informazione rilevante.
FLASH: RAM, SSD; se dotazione storica rilevante aggiungi TASTIERA E MOUSE INCLUSI.
Esempio: RAM 8 GB, SSD 512 GB.

MONITOR
DESCRIZIONE: normalmente 2 bullet, massimo 3 se c'e una feature distinta.
1. Tempo risposta in ms. Forma: "Tempo risposta 4 ms".
2. Luminosita. Forma: "250 CD/M2" o "300 CD/M2".
3. Solo se presente e utile: curvo, FreeSync/G-Sync, webcam, speaker, porte.
FLASH: eventuale GAMING, pollici, refresh Hz, risoluzione.
Esempio: 24", 100 HZ, FULL HD.
Esempio gaming: GAMING, 31.5", 180 HZ, QUAD HD.

SMARTPHONE
DESCRIZIONE: esattamente 3 bullet, piu eventuale quarto solo se e "Vers. Operatore".
1. Rete. Forma: "5G", "4G LTE", "4G doppia SIM".
2. RAM. Forma: "RAM 8 GB".
3. Fotocamere. Forma: "Tripla fotocamera posteriore 50+8+2 Mpx, frontale 32 Mpx".
NON mettere nei bullet: pollici, memoria, batteria, processore.
FLASH: rete se 5G, pollici, MEMORIA, PROCESSORE se disponibile, BATTERIA.
Ordine: 5G, 6.7", MEMORIA 256 GB, PROCESSORE OCTA CORE FINO A 2.2 GHZ, BATTERIA 5000 MAH.

TV
DESCRIZIONE: da 3 a 4 bullet secondo dati disponibili.
1. Risoluzione. Forma: "Risoluzione 3840x2160".
2. Processore video se presente; altrimenti audio/smart feature.
3. Tecnologia immagine/audio/motion se presente.
4. Porte. Forma: "4 HDMI, 3 USB". Se mancano altre feature, le porte possono essere terzo bullet.
FLASH: pollici, tecnologia pannello/serie, risoluzione o HDR.
Esempi: 55", OLED 4K; 65", 4K UHD HDR10; 75", QLED 4K; 32".
NON mettere nel flash processore, HDMI/USB, sistema operativo smart.

FRIGORIFERI / CONGELATORI
DESCRIZIONE: da 2 a 5 bullet.
1. Sempre capacita. Forma: "Capacita netta totale 384 L, netta frigorifero 277 L, netta congelatore 107 L".
2-4. Tecnologie/feature di conservazione: SpaceMax, All Around Cooling, Multi Air Flow, Fresh Balancer, No Frost, SmartThings, ripiani, illuminazione LED.
Ultimo bullet, se presente: dimensioni. Forma: "H203 L59,5 P67,5".
FLASH: colore/finitura o INCASSO, INVERTER, NO FROST/NOFROST, feature airflow/brand, WI-FI, altezza se incasso, CLASSE.
Ordine esempio: INOX, INVERTER, NO FROST, SISTEMA MULTI-AIRFLOW, WI-FI, CLASSE E.
Per incasso: INCASSO, NO FROST, INVERTER, ALTO 177,5 CM, CLASSE E.

LAVATRICI / LAVASCIUGA
DESCRIZIONE: da 3 a 5 bullet.
1. Sempre centrifuga. Forma: "Centrifuga 1400 giri/min".
2-4. Programmi/tecnologie: Vapore, Allergy Care, Ecobubble, AI DD, Smart Diagnosis, Pulizia Cestello, programma specifico.
Ultimo bullet: dimensioni. Forma: "H85 L60 P56,5".
FLASH: carico, tecnologie, profondita se slim, classe.
Ordine lavatrice: 9 KG, INVERTER, VAPORE, AI DD, WI-FI, CLASSE A-10.
Ordine slim: 9 KG, INVERTER, VAPORE, PROFONDA 47,5 CM, CLASSE A.
Ordine lavasciuga: LAVA 11 KG, ASCIUGA 6 KG, INVERTER, WI-FI, CLASSE D.

LAVASTOVIGLIE
DESCRIZIONE: da 3 a 6 bullet.
1. Sempre coperti. Forma: "14 Coperti" o "15 coperti".
2. Programmi o feature principale: "8 programmi", "Home Connect", "Power Clean Pro".
3. Silenziosita in dB se presente. Forma: "Silenziosita 44 dB".
4-5. Cestelli/sicurezze/asciugatura: 3° cestello, Aquastop, AirDry, NaturalDry, PerfectDry, cerniere sliding.
Ultimo bullet: dimensioni se presenti.
FLASH: INCASSO se da incasso, INOX se libera installazione inox, 3° CESTELLO, INVERTER, AUTO OPEN/AIRDRY/NATURALDRY, AQUASTOP, CLASSE.
Esempio: INCASSO, 3° CESTELLO, INVERTER, AUTO OPEN, AQUASTOP, CLASSE C.

FORNI / MICROONDE
DESCRIZIONE: da 3 a 5 bullet.
Forni:
1. Capacita o tipo forno/funzioni. Forma: "Capacita 71 L" oppure "Forno Termoventilato con 8 funzioni cottura".
2. Programmi/funzioni di cottura.
3-5. Pulizia, display, timer, cottura speciale, soft closing.
Microonde:
1. Potenza o capacita.
2. Livelli potenza/programmi.
3. Grill/ventilato/scongelamento/piatto.
FLASH forni: colore/finitura, PIROLITICO/VAPORE/AIRFRY/FUNZIONE PIZZA, VECCHIA CLASSE.
Esempio forno: INOX, PIROLITICO, FUNZIONE PIZZA, VECCHIA CLASSE A+.
FLASH microonde: litri, watt, GRILL/VENTILATO/QUICK DEFROST.
Esempio microonde: 25 LITRI, 900 W, GRILL.`;

function stringField(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (value != null && String(value).trim().length > 0) return String(value).trim();
  }
  return '';
}

function htmlDecode(value: string): string {
  return value
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'");
}

function cleanText(value: string | undefined): string {
  return htmlDecode(value ?? '')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function localName(tag: string): string {
  return tag.split(':').pop()?.toLowerCase() ?? tag.toLowerCase();
}

function attrsFrom(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([\w:.-]+)\s*=\s*(["'])(.*?)\2/gsu;
  for (const match of tag.matchAll(attrRegex)) {
    const key = match[1];
    const value = match[3];
    if (key !== undefined && value !== undefined) attrs[localName(key)] = cleanText(value);
  }
  return attrs;
}

// A real EAN/UPC/GTIN is 8–14 digits. A product/model code (e.g. UE75U7000FUXZT)
// is NOT an EAN: reducing it to its digits ("75") would build a bogus Icecat URL.
export function icecatXmlUrlFromEan(ean: string | null | undefined): string | null {
  const cleanEan = String(ean ?? '').replace(/\D/gu, '');
  if (cleanEan.length < 8 || cleanEan.length > 14) return null;
  return `https://data.icecat.biz/xml_s3/xml_server3.cgi?ean_upc=${cleanEan};lang=it;output=productxml`;
}

function xmlLikeIcecatUrl(value: string): string | null {
  const lowered = value.toLowerCase();
  return lowered.includes('xml') || lowered.includes('output=productxml') ? value : null;
}

export function extractIcecatContext(xmlText: string): string[] {
  if (!/<[A-Za-z_][\w:.-]*(?:\s|>|\/)/u.test(xmlText)) {
    throw new Error("La risposta Icecat non e' un XML valido.");
  }
  const facts: string[] = [];
  const tagTextRegex = /<([\w:.-]+)([^>]*)>([^<]{1,4000})<\/\1>/gsu;
  for (const match of xmlText.matchAll(tagTextRegex)) {
    const name = localName(match[1] ?? '');
    const text = cleanText(match[3]);
    if (
      text.length > 0 &&
      [
        'summarydescription',
        'shortsummarydescription',
        'longsummarydescription',
        'title',
        'name',
        'value',
        'description',
        'shortdesc',
        'longdesc',
      ].includes(name)
    ) {
      facts.push(text);
    }
    const attrs = attrsFrom(match[2] ?? '');
    const featureName = attrs['name'] ?? attrs['localized_name'];
    const featureValue = attrs['value'] ?? attrs['presentation_value'];
    if (featureName && featureValue) facts.push(`${featureName}: ${featureValue}`);
    if (facts.length >= 120) break;
  }

  const startTagRegex = /<([\w:.-]+)([^>]*?)\/?>/gsu;
  for (const match of xmlText.matchAll(startTagRegex)) {
    const attrs = attrsFrom(match[2] ?? '');
    const featureName = attrs['name'] ?? attrs['localized_name'];
    const featureValue = attrs['value'] ?? attrs['presentation_value'];
    if (featureName && featureValue) facts.push(`${featureName}: ${featureValue}`);
    if (facts.length >= 120) break;
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const fact of facts) {
    const clipped = fact.slice(0, 500);
    const key = clipped.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(clipped);
    if (deduped.join('\n').length > 9000) break;
  }
  return deduped;
}

export function parseDescriptionPayload(raw: unknown): {
  bullets: string[];
  flash: string;
  confidence: string;
} {
  const parsed =
    typeof raw === 'string' ? JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/giu, '')) : raw;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error("L'LLM non ha restituito un oggetto JSON valido.");
  }
  const record = parsed as Record<string, unknown>;
  const rawBullets = record['descrizione_marketing'];
  const bulletsInput = Array.isArray(rawBullets)
    ? rawBullets
    : typeof rawBullets === 'string'
      ? [rawBullets]
      : [];
  const bullets = bulletsInput
    .map((item) =>
      String(item)
        .trim()
        .replace(/^[-\s]+/u, ''),
    )
    .filter((item) => item.length > 0);
  return {
    bullets,
    flash: String(record['flash'] ?? '').trim(),
    confidence: String(record['confidence'] ?? 'media').trim() || 'media',
  };
}

export function buildDescriptionPrompt(facts: readonly string[], config: AIPromptConfig): string {
  return [
    config.systemPrompt.trim(),
    '',
    'Linee guida per categorie prodotto:',
    config.categoryGuidelines.trim(),
    '',
    'Compito:',
    '1. Identifica la categoria piu probabile dai dati prodotto.',
    '2. Scegli le informazioni piu importanti seguendo le linee guida della categoria.',
    '3. Crea esattamente 3 bullet point brevi per descrizione_marketing.',
    '4. Crea un flash molto sintetico, massimo 75 caratteri.',
    '5. Se un dato non e presente, non citarlo.',
    'Rispondi in JSON con descrizione_marketing array, flash string, confidence string.',
    '',
    'Dati prodotto:',
    ...facts.slice(0, 80).map((fact) => `- ${fact}`),
  ].join('\n');
}

export async function fetchIcecatText(
  url: string,
  opts: { username?: string | undefined; password?: string | undefined } = {},
): Promise<string> {
  const headers: Record<string, string> = {
    'User-Agent': 'OpenCoDesign-Cartelli/0.1',
    Accept: 'application/xml,text/xml,*/*',
  };
  if (opts.username && opts.password) {
    headers['Authorization'] =
      `Basic ${Buffer.from(`${opts.username}:${opts.password}`, 'utf8').toString('base64')}`;
  }
  const response = await fetch(url, { headers });
  if (response.status === 401) {
    throw new Error(
      opts.username && opts.password
        ? "Icecat ha risposto 401 Unauthorized: le credenziali sono presenti, ma Icecat le ha rifiutate o l'account non ha accesso agli XML."
        : 'Icecat ha risposto 401 Unauthorized: configura icecat_username e icecat_password nelle impostazioni Cartelli.',
    );
  }
  if (!response.ok) {
    throw new Error(
      `Icecat ha restituito HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`,
    );
  }
  return response.text();
}

function sourceUrlFor(record: Json): string | null {
  const icecatUrl = stringField(record, ['icecat_url', 'link_icecat']);
  if (icecatUrl.length > 0) return icecatUrl;
  const icecat = stringField(record, ['icecat']);
  if (icecat.length > 0) {
    const xml = xmlLikeIcecatUrl(icecat);
    if (xml !== null) return xml;
  }
  // EAN only from the dedicated EAN column — the internal product code is NOT an EAN.
  return icecatXmlUrlFromEan(stringField(record, ['ean']));
}

export async function generateDescription(
  code: string,
  deps: GenerateDescriptionDeps,
): Promise<GeneratedDescription> {
  const normalizedCode = code.trim();
  if (normalizedCode.length === 0) throw new Error('Codice prodotto mancante.');
  const master = await loadMasterMap(deps.store);
  const product = master.get(normalizedCode);
  if (product === undefined) throw new Error('Codice non trovato nel master.');
  const sourceUrl = sourceUrlFor(product);
  if (sourceUrl === null) {
    throw new Error('Il prodotto non ha link Icecat o EAN configurato nel master.');
  }

  const settings = deps.settings ?? (await deps.store.readSettings());
  const fetchText =
    deps.fetchText ??
    ((url, _headers) =>
      fetchIcecatText(url, {
        username: settings['icecat_username'],
        password: settings['icecat_password'],
      }));
  const headers: Record<string, string> = {
    'User-Agent': 'OpenCoDesign-Cartelli/0.1',
    Accept: 'application/xml,text/xml,*/*',
  };
  if (settings['icecat_username'] && settings['icecat_password']) {
    headers['Authorization'] =
      `Basic ${Buffer.from(`${settings['icecat_username']}:${settings['icecat_password']}`, 'utf8').toString('base64')}`;
  }
  const xmlText = await fetchText(sourceUrl, headers);
  const facts = extractIcecatContext(xmlText);
  const ean = stringField(product, ['ean']);
  const description = stringField(product, ['description', 'descrizione', 'titolo']);
  if (description.length > 0) facts.unshift(`Descrizione master: ${description}`);
  if (ean.length > 0) facts.unshift(`EAN: ${ean}`);
  facts.unshift(`Codice interno: ${normalizedCode}`);

  const prompt = buildDescriptionPrompt(facts, {
    systemPrompt: deps.promptConfig?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    categoryGuidelines: deps.promptConfig?.categoryGuidelines ?? DEFAULT_CATEGORY_GUIDELINES,
  });
  const payload = parseDescriptionPayload(
    await deps.callLlm({ prompt, schema: DESCRIPTION_RESPONSE_SCHEMA }),
  );
  return {
    description: payload.bullets
      .slice(0, 3)
      .map((item) => `- ${item}`)
      .join('\n'),
    flash: payload.flash,
    confidence: payload.confidence,
    source_url: sourceUrl,
  };
}
