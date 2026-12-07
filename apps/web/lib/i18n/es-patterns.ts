// Spanish for text with values inside it (E14). Numbers, hashes and names pass through unchanged.
type Translate = (text: string) => string;
type Pattern = readonly [RegExp, string | ((m: RegExpExecArray, t: Translate) => string)];

const DATE = /^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(.*)$/;
const TEMPLATE = '(Wildfire|Rain|Earthquake)';

export const ES_PATTERNS: readonly Pattern[] = [
  // Solana devnet deployment (D35)
  [/^(.+), view on Solana Explorer$/, '$1, ver en Solana Explorer'],
  [/^Signed in with (Phantom|Solflare|your Solana wallet) on Solana Devnet\.$/, (m) => 'Sesión iniciada con ' + (m[1] === 'your Solana wallet' ? 'tu billetera de Solana' : m[1]) + ' en la devnet de Solana.'],
  [/^Approve the sign-in message in (Phantom|Solflare|your Solana wallet)…$/, (m) => 'Aprueba el mensaje de inicio de sesión en ' + (m[1] === 'your Solana wallet' ? 'tu billetera de Solana' : m[1]) + '…'],
  [/^Could not connect: (.+)\. Is Phantom or Solflare installed, unlocked and on Devnet\?$/, 'No se pudo conectar: $1. ¿Está Phantom o Solflare instalado, desbloqueado y en Devnet?'],
  [DATE, (m, t) => `${m[1]} ${t(m[2] === 'Sept' ? 'Sep' : m[2]!)} ${m[3]}${m[4]}`],

  // Wording changed after the first translation pass
  [/^(\d+) transfers? signed by the arbiter, with transaction links below\.$/, (m) => (m[1] === '1' ? '1 transferencia firmada por el árbitro, con su enlace abajo.' : m[1] + ' transferencias firmadas por el árbitro, con sus enlaces abajo.')],
  [/^Auction result: (.+)\.$/, (m, t) => 'Resultado de la subasta: ' + t(m[1]!) + '.'],
  [/^Bid #(\d+) was partly filled: (.+) went back to its backer at settlement\.$/, 'La oferta n.º $1 se llenó en parte: $2 volvió a su respaldador en la liquidación.'],
  [/^Bid #(\d+) is partly filled: (.+) stays locked in its escrow until settlement\.$/, 'La oferta n.º $1 está llena en parte: $2 queda bloqueado en su escrow hasta la liquidación.'],
  [/^Bid #(\d+) would be partly filled: (.+) would stay locked in its escrow until settlement\.$/, 'La oferta n.º $1 se llenaría en parte: $2 quedaría bloqueado en su escrow hasta la liquidación.'],
  [/^(.+), view on Stellar Expert$/, '$1, ver en Stellar Expert'],
  [/^This template is (?:retired for|not open for) (?:new )?requests(?: yet)?\.$/, 'Esta plantilla no está abierta a solicitudes nuevas.'],
  [/^Open templates: (.+)\.$/, 'Plantillas abiertas: $1.'],
  [/^The rate cannot be above the buyer's maximum of (.+) % a year\.$/, 'La tasa no puede superar el máximo del comprador, $1 % anual.'],
  [/^The (.+) must be your connected wallet \((.+)\)\.$/, (m, t) => 'El ' + t(m[1]!) + ' debe ser tu billetera conectada (' + m[2] + ').'],
  [/^Connect your wallet first: only the (.+) can do this\.$/, (m, t) => 'Conecta tu billetera primero: solo el ' + t(m[1]!) + ' puede hacer esto.'],
  [/^Connect your wallet first: the (.+) is the signed-in wallet\.$/, (m, t) => 'Conecta tu billetera primero: el ' + t(m[1]!) + ' es la billetera conectada.'],
  [/^This transaction must be signed by (.+), not (.+)\.$/, 'Esta transacción la debe firmar $1, no $2.'],
  [/^The deposit could not be released: (.+)\. Try again\.$/, 'No se pudo devolver el depósito: $1. Inténtalo de nuevo.'],
  [/^The escrow could not be released: (.+)\. Try again\.$/, 'No se pudo devolver el escrow: $1. Inténtalo de nuevo.'],
  [/^The escrow did not accept the signed transaction: (.+)\. Sign a fresh one and try again\.$/, 'El escrow no aceptó la transacción firmada: $1. Firma una nueva e inténtalo de nuevo.'],

  // Backer side and practice bids
  [/^Practice bid: (.+) of (.+) would be used if the auction filled with the bids so far\.$/, 'Oferta de práctica: se usarían $1 de $2 si la subasta se llenara con las ofertas actuales.'],
  [/^Practice bid: cheaper bids already fill the limit, so this one would not be accepted\.$/, 'Oferta de práctica: ofertas más bajas ya llenan el límite, así que esta no se aceptaría.'],
  [/^Nothing was signed\.$/, 'No se firmó nada.'],
  [/^Try a lower rate\.$/, 'Prueba una tasa más baja.'],
  [/^Percent a year, at most (.+) %\.$/, 'Porcentaje anual, como máximo $1 %.'],
  [/^Place a real bid on request #(\d+)$/, 'Haz una oferta real en la solicitud n.º $1'],
  [/^This wallet is Parasol's (\w+) account, so it cannot request or back a protection\.$/, 'Esta billetera es una cuenta de Parasol ($1), así que no puede solicitar ni respaldar una protección.'],
  [/^Connect a different wallet and try again\.$/, 'Conecta otra billetera e inténtalo de nuevo.'],

  // Wallet and forms
  [/^Signed in as (.+)$/, 'Sesión iniciada como $1'],
  [/^The server answered (\d+) without details\. Please try again\.$/, 'El servidor respondió $1 sin detalles. Inténtalo de nuevo.'],
  [/^The server answered (\d+)\.$/, 'El servidor respondió $1.'],
  [/^Varial is on "(.+)"\. Switch it to Test Net and connect again\.$/, 'Varial está en "$1". Cámbialo a Test Net y conéctate de nuevo.'],
  [/^Could not connect: (.+)\. Is Varial installed and unlocked\?$/, 'No se pudo conectar: $1. ¿Está Varial instalado y desbloqueado?'],
  [/^Could not reach Varial \((.+)\)\. Enter an address to act as\.$/, 'No se pudo contactar a Varial ($1). Escribe una dirección con la que actuar.'],
  [/^Waiting for wallet signature\. Approve in Varial: (.+)\.$/, 'A la espera de la firma. Aprueba en Varial: $1.'],
  [/^Waiting for wallet signature: approve (.+) in your wallet\.$/, 'A la espera de la firma: aprueba la operación en tu billetera.'],
  [/^The wallet did not sign \((.+)\)\. Nothing was sent; you can try again\.$/, 'La billetera no firmó ($1). No se envió nada; puedes intentarlo de nuevo.'],
  [/^Deposit funded \(tx (.+)\)\. The auction is open for bids\.$/, 'Depósito financiado (tx $1). La subasta está abierta a ofertas.'],
  [/^Bid funded \(tx (.+)\); it is in the book\.$/, 'Oferta financiada (tx $1); ya está en el libro.'],
  [/^Bid #(\d+) withdrawn; its escrow was released to you(.*)\.$/, 'Oferta n.º $1 retirada; se te devolvió su escrow$2.'],
  [/^Request cancelled; the deposit was released to you(.*)\.$/, 'Solicitud cancelada; se te devolvió el depósito$1.'],
  [/^Withdraw bid #(\d+)\? Its escrow is released back to your wallet and the bid leaves the book\.$/, '¿Retirar la oferta n.º $1? Su escrow vuelve a tu billetera y la oferta sale del libro.'],
  [/^(.+) is not a valid date$/, (m, t) => `${t(m[1]!)}: no es una fecha válida`],
  [/^(.+) must be a whole number$/, (m, t) => `${t(m[1]!)}: debe ser un número entero`],
  [/^Request #(\d+) is (\w+)\.$/, (m, t) => `La solicitud n.º ${m[1]} está ${t(m[2]!)}.`],
  [/^Request #(\d+)$/, 'Solicitud n.º $1'],
  [/^Basis points a year, at most (\d+)\.$/, 'Puntos básicos anuales, máximo $1.'],

  // Market
  [/^Requests listed per day over the last (\d+) days: (.+)$/, 'Solicitudes publicadas por día en los últimos $1 días: $2'],
  [/^(\d+) open requests?$/, 'Solicitudes abiertas: $1'],
  [/^(\d+) historical replays?$/, 'Repeticiones históricas: $1'],
  [/^best ([\d.,]+ %)$/, 'mejor $1'],
  [new RegExp(`^${TEMPLATE} #([0-9]+)$`), (m, t) => `${t(m[1]!)} n.º ${m[2]}`],
  [/^(\d+ (?:d|h|min|s)(?: \d+ (?:h|min))?) left$/, 'Quedan $1'],
  [/^([\d.,]+ %) · cleared$/, '$1 · cerrada'],
  [/^no bids · ended$/, 'sin ofertas · terminada'],
  [/^no bids · (.+)$/, 'sin ofertas · $1'],
  [new RegExp(`^${TEMPLATE}(.*?): cleared at (.+) a year$`), (m, t) => `${t(m[1]!)}${place(m[2]!)}: cerrada a ${m[3]} anual`],
  [new RegExp(`^${TEMPLATE}(.*?): open, best funded bid (.+?) a year(.*)$`), (m, t) => `${t(m[1]!)}${place(m[2]!)}: abierta, mejor oferta financiada ${m[3]} anual${left(m[4]!)}`],
  [new RegExp(`^${TEMPLATE}(.*?): open, no funded bids yet(.*)$`), (m, t) => `${t(m[1]!)}${place(m[2]!)}: abierta, aún sin ofertas financiadas${left(m[3]!)}`],
  [new RegExp(`^${TEMPLATE} protection #(\\d+)(.*)$`), (m, t) => `Protección n.º ${m[2]} (${t(m[1]!)})${place(m[3]!)}`],
  [/^Map of the protected point at (.+)$/, 'Mapa del punto protegido en $1'],
  [/^(Wildfire perimeter|Heavy rainfall) data source$/, (m, t) => `Fuente de datos: ${t(m[1]!)}`],
  [/^(.+), view on Stellar Expert \(test network\)$/, '$1, ver en Stellar Expert (red de prueba)'],
  [/^test (USDC|XLM) on the Stellar test network$/, '$1 de prueba en la red de prueba de Stellar'],
  [/^test (USDC|XLM)$/, '$1 de prueba'],
  [/^([\d.,]+) test (USDC|XLM)$/, '$1 $2 de prueba'],
  [/^≥ (.+) in any (\d+) h window(.*)$/, '≥ $1 en cualquier ventana de $2 h$3'],
  [/^([\d.,]+ %) a year$/, '$1 anual'],
  [/^(\d+) funded bids?$/, 'Ofertas financiadas: $1'],
  [/^in (\d.*)$/, 'en $1'],

  [/^(Triggered|Not triggered) \((.+)\)$/, (m, t) => `${t(m[1]!)} (${m[2]})`],

  // Charts
  [/^Cumulative (.+)$/, (m, t) => `Acumulado ${t(m[1]!)}`],
  [/^([\d.,]+ %) a year · (.+)$/, (m, t) => `${m[1]} anual · ${t(m[2]!)}`],
  [/^(If cleared now|Clearing) ([\d.,]+ %)$/, (m, t) => `${t(m[1]!)} ${m[2]}`],
  [/^Bid #(\d+) was partly filled: (.+) went back to its backer at settlement \(D28\)\.$/, 'La oferta n.º $1 se llenó en parte: $2 volvieron a su respaldador en la liquidación.'],
  [/^Bid #(\d+) is partly filled: (.+) stays locked in its escrow until settlement \(D28\)\.$/, 'La oferta n.º $1 está llena en parte: $2 quedan bloqueados en su escrow hasta la liquidación.'],
  [/^Bid #(\d+) would be partly filled: (.+) would stay locked in its escrow until settlement \(D28\)\.$/, 'La oferta n.º $1 se llenaría en parte: $2 quedarían bloqueados en su escrow hasta la liquidación.'],
  [/^(\d+) of (\d+) calendar years?( \(.+\))? had a (\d+) h total of at least (.+)\.$/, (m) => `${m[1]} de ${m[2]} años calendario${partial(m[3])} tuvieron un total de ${m[4]} h de al menos ${m[5]}.`],
  [/^(\d+) fire perimeters? reached within (\d+) m of the point in ([\d.]+) years? of WFIGS data\.$/, 'Perímetros de incendio que llegaron a $2 m o menos del punto: $1, en $3 año(s) de datos WFIGS.'],
  [/^The stored data cover only ([\d.]+) years? \((\S+) to (\S+)\)\.$/, 'Los datos guardados cubren solo $1 año(s) ($2 a $3).'],
  [/^Bid #(\d+): (.+)$/, (m, t) => `Oferta n.º ${m[1]}: ${t(m[2]!)}`],
  [/^Bid (\d+): (.+?) a year, (.+?), (Filled|Partly filled|Above.*|Waiting.*)$/, (m, t) => `Oferta ${m[1]}: ${m[2]} anual, ${t(m[3]!)}, ${t(m[4]!)}`],
  [/^Bid curve\. (.+)$/, (m, t) => `Curva de ofertas. ${t(m[1]!)}`],
  [/^The buyer asks for (.+) at no more than (.+) a year\.$/, (m, t) => `El comprador pide ${t(m[1]!)} a no más de ${m[2]} anual.`],
  [
    /^(\d+) funded bids? offers? (.+) against a limit of (.+), at rates from (.+) to (.+) a year\.$/,
    (m, t) => `Ofertas financiadas: ${m[1]}, por ${t(m[2]!)} frente a un límite de ${t(m[3]!)}, con tasas de ${m[4]} a ${m[5]} anual.`,
  ],
  [/^Cleared at (.+) a year with (.+) filled\.$/, (m, t) => `Cerrada a ${m[1]} anual con ${t(m[2]!)} llenados.`],
  [/^If the auction cleared now it would clear at (.+) a year with (.+) filled\.$/, (m, t) => `Si la subasta cerrara ahora, cerraría a ${m[1]} anual con ${t(m[2]!)} llenados.`],
  [/^Market says (.+); history says (.+)\.$/, (m, t) => `El mercado dice ${t(m[1]!)}; la historia dice ${t(m[2]!)}.`],
  [/^([\d.]+) years? of (.+)$/, (m, t) => `${m[1]} ${m[1] === '1' || m[1] === '1.0' ? 'año' : 'años'} de ${t(m[2]!)}`],
  [/^Source: (.+)\.$/, (m, t) => `Fuente: ${t(m[1]!)}.`],
  [/^(.+) fire perimeter \((.+) acres, discovered (.+)\)\.$/, 'Perímetro del incendio $1 ($2 acres, descubierto el $3).'],
  [/^The protected point is inside the perimeter; the trigger needs the perimeter within (.+)\.$/, 'El punto protegido está dentro del perímetro; el disparador requiere el perímetro a $1 o menos.'],
  [/^The protected point is (.+) from it; the trigger needs the perimeter within (.+)\.$/, 'El punto protegido está a $1; el disparador requiere el perímetro a $2 o menos.'],
  [/^Largest (\d+) h total ending (.+)$/, 'Mayor total de $1 h que termina el $2'],
  [/^(\d+) h rolling rainfall at the ERA5 grid cell over the term, the largest total ending each day\.$/, 'Lluvia móvil de $1 h en la celda ERA5 durante el plazo; el mayor total que termina cada día.'],
  [/^Threshold ([\d.,]+ mm\.?)$/, 'Umbral $1'],
  [/^Peak ([\d.,]+ mm\.?)$/, 'Máximo $1'],
  [/^Peak (.+) in the window (.+) to (.+) UTC\.$/, 'Máximo $1 en la ventana del $2 al $3 UTC.'],
  [/^(\d+) days? at or above the threshold\.$/, 'Días en el umbral o por encima: $1.'],
  [/^(\d+) hours missing \(gaps, never counted as zero\)\.$/, 'Horas faltantes: $1 (vacíos, nunca contados como cero).'],

  // Protection
  [/^(Deposit split|Payout|Return) ·$/, (m, t) => `${t(m[1]!)} ·`],
  [/^Recorded rainfall: (.+) in (\d+) hours\.$/, 'Lluvia registrada: $1 en $2 horas.'],
  [/^Highest recorded rainfall: (.+) in any (\d+) hours\.$/, 'Mayor lluvia registrada: $1 en cualquier tramo de $2 horas.'],
  [/^Trigger threshold: (.+)\.$/, 'Umbral del disparador: $1.'],
  [/^Fire perimeter: the (.+) fire perimeter reached within (\S+) m of the protected point\.$/, 'Perímetro de incendio: el del incendio $1 llegó a $2 m o menos del punto protegido.'],
  [/^Fire perimeter: an official fire perimeter reached within (\S+) m of the protected point\.$/, 'Perímetro de incendio: un perímetro oficial llegó a $1 m o menos del punto protegido.'],
  [/^Fire perimeter: no qualifying fire perimeter reached within (\S+) m of the protected point\.$/, 'Perímetro de incendio: ningún perímetro que califique llegó a $1 m o menos del punto protegido.'],
  [/^Trigger: a fire of at least (\S+) acres whose perimeter reaches within (\S+) m\.$/, 'Disparador: un incendio de al menos $1 acres cuyo perímetro llega a $2 m o menos.'],
  [/^(\d+) of (\d+) testnet transfers? signed\.$/, 'Transferencias de testnet firmadas: $1 de $2.'],
  [/^Cleared: (\w+)\.$/, (m, t) => `Cerrada: ${t(m[1]!)}.`],
  [
    /^Does an official fire perimeter, for a fire that starts during the term, of at least (\S+) acres and ignited at least (\S+) m from your point, reach within (\S+) m of your point\?$/,
    '¿Un perímetro oficial de incendio, de un incendio que empieza durante el plazo, de al menos $1 acres y originado al menos a $2 m de tu punto, llega a $3 m o menos de tu punto?',
  ],
  [/^Per year \((\d+) bps\), not the term price\.$/, 'Por año ($1 pb), no el precio del plazo.'],
  [/^Term (.+) → (.+) · (\d+) % elapsed$/, (m, t) => `Plazo ${t(m[1]!)} → ${t(m[2]!)} · ${m[3]} % transcurrido`],
  [/^Rolling (\d+) h rainfall over the term$/, 'Lluvia móvil de $1 h durante el plazo'],
  [/^(\d+) testnet transfers? signed by the arbiter, with transaction links below\.$/, 'Transferencias de testnet firmadas por el árbitro: $1. Los enlaces a las transacciones están abajo.'],

  // Facts-only risk brief
  [/^Clearing rates of nearby requests on this template: (.+)\.$/, 'Tasas de cierre de solicitudes cercanas con esta plantilla: $1.'],
  [
    /^Public data \((.+), (\S+) to (\S+)\): the largest (\d+) h rainfall was (.+), in the window ending (.+)\.$/,
    (m, t) => `Datos públicos (${t(m[1]!)}, ${m[2]} a ${m[3]}): la mayor lluvia en ${m[4]} h fue ${m[5]}, en la ventana que termina el ${m[6]}.`,
  ],
  [/^Public data \((.+), (\S+) to (\S+)\): the point lies inside the (.+) fire perimeter(.*)\.$/, (m) => `Datos públicos (${m[1]}, ${m[2]} a ${m[3]}): el punto está dentro del perímetro del incendio ${m[4]}${about(m[5]!)}.`],
  [/^Public data \((.+), (\S+) to (\S+)\): the nearest fire perimeter is (.+), (.+) from the point(.*)\.$/, (m) => `Datos públicos (${m[1]}, ${m[2]} a ${m[3]}): el perímetro de incendio más cercano es ${m[4]}, a ${m[5]} del punto${about(m[6]!)}.`],
  [/^Public data \((.+), (\S+) to (\S+)\): no fire perimeter in this data\.$/, 'Datos públicos ($1, $2 a $3): no hay perímetros de incendio en estos datos.'],
  [/^Fires within (\S+) km in this data: (\d+)\.$/, 'Incendios a menos de $1 km en estos datos: $2.'],
  [/^Hours missing in the data: (\d+)\.$/, 'Horas faltantes en los datos: $1.'],
  [
    /^The threshold of (.+) would have been reached in (\d+) of (\d+) calendar years with data( \(years only partly covered count too\))?\.$/,
    (m) => `El umbral de ${m[1]} se habría alcanzado en ${m[2]} de ${m[3]} años calendario con datos${m[4] ? ' (también cuentan los años cubiertos solo en parte)' : ''}.`,
  ],
];

function place(s: string): string {
  return s.replace(/ protection #/, ' protección n.º ').replace(/ request /, ', solicitud n.º ').replace(/ at /, ' en ');
}

function partial(s?: string): string {
  if (!s) return '';
  if (s === ' (a partial year)') return ' (un año parcial)';
  if (s === ' (all partial)') return ' (todos parciales)';
  return s.replace(' partial)', ' parciales)');
}

function about(s: string): string {
  return s.replace('discovered', 'descubierto el');
}

function left(s: string): string {
  return s.replace(/ left$/, ' restantes');
}
