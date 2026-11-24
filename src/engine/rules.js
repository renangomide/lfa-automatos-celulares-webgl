/**
 * Definições e parser de regras Life-like na notação B.../S....
 */

/**
 * Presets clássicos de regras para autômatos celulares 2D (vizinhança de Moore).
 * @type {ReadonlyArray<{id: string, name: string, rule: string, description: string}>}
 */
export const RULE_PRESETS = Object.freeze([
  {
    id: 'game_of_life',
    name: 'Game of Life',
    rule: 'B3/S23',
    description:
      'Regra clássica de John Conway: células nascem com 3 vizinhos vivos e sobrevivem com 2 ou 3.',
  },
  {
    id: 'highlife',
    name: 'HighLife',
    rule: 'B36/S23',
    description:
      'Variante do Game of Life com nascimento adicional em 6 vizinhos; suporta replicadores naturais.',
  },
  {
    id: 'seeds',
    name: 'Seeds',
    rule: 'B2/S',
    description:
      'Nenhuma célula sobrevive à geração seguinte; nascimentos com 2 vizinhos geram expansão explosiva.',
  },
  {
    id: 'day_and_night',
    name: 'Day & Night',
    rule: 'B3678/S34678',
    description:
      'Regra simétrica entre estados vivo e morto, capaz de sustentar estruturas complexas estáveis.',
  },
  {
    id: 'replicator',
    name: 'Replicator',
    rule: 'B1357/S1357',
    description:
      'Regra auto-replicante na qual qualquer padrão finito gera múltiplas cópias periódicas de si mesmo.',
  },
]);

/**
 * Converte uma sequência de dígitos ('0'..'8') em bitmask de 9 bits e string ordenada sem duplicatas.
 * @param {string} digitStr
 * @returns {{ mask: number, sorted: string }}
 */
function encodeNeighborDigits(digitStr) {
  let mask = 0;
  for (let i = 0; i < digitStr.length; i++) {
    const k = digitStr.charCodeAt(i) - 48;
    mask |= 1 << k;
  }

  let sorted = '';
  for (let k = 0; k <= 8; k++) {
    if ((mask & (1 << k)) !== 0) {
      sorted += String(k);
    }
  }

  return { mask, sorted };
}

/**
 * Analisa uma string de regra Life-like no formato `B.../S...` (case-insensitive).
 *
 * @param {string} ruleStr
 * @returns {{ valid: true, normalized: string, birthMask: number, surviveMask: number } | { valid: false, error: string }}
 */
export function parseRule(ruleStr) {
  if (typeof ruleStr !== 'string') {
    return {
      valid: false,
      error: 'A regra deve ser um texto no formato B.../S... (ex.: B3/S23).',
    };
  }

  const trimmed = ruleStr.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      error: 'A regra não pode ser vazia. Use o formato B.../S... (ex.: B3/S23).',
    };
  }

  const structureMatch = /^B([^/]*)\/S([^/]*)$/i.exec(trimmed);
  if (!structureMatch) {
    return {
      valid: false,
      error: 'Formato inválido. Utilize a notação B<nascimentos>/S<sobrevivências> (ex.: B3/S23).',
    };
  }

  const [, birthRaw, surviveRaw] = structureMatch;
  if (!/^[0-8]*$/.test(birthRaw) || !/^[0-8]*$/.test(surviveRaw)) {
    return {
      valid: false,
      error: 'Dígitos inválidos na regra. São permitidos apenas números de vizinhos entre 0 e 8.',
    };
  }

  const birth = encodeNeighborDigits(birthRaw);
  const survive = encodeNeighborDigits(surviveRaw);

  return {
    valid: true,
    normalized: `B${birth.sorted}/S${survive.sorted}`,
    birthMask: birth.mask,
    surviveMask: survive.mask,
  };
}
