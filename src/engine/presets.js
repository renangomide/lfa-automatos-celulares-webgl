/**
 * Biblioteca de padrões clássicos para autômatos celulares 2D (sistema top-left 0-indexado).
 */

/**
 * Converte linhas ASCII ('.' morto, 'O' vivo) em bounding box e lista de coordenadas [x, y].
 * @param {string[]} rows
 * @returns {{ width: number, height: number, cells: Array<[number, number]> }}
 */
function parseAsciiPattern(rows) {
  const height = rows.length;
  const width = height > 0 ? rows[0].length : 0;
  const cells = [];

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (row.length !== width) {
      throw new Error(`Linha ${y} do preset possui largura inconsistente (${row.length} vs ${width}).`);
    }
    for (let x = 0; x < width; x++) {
      if (row[x] === 'O') {
        cells.push([x, y]);
      }
    }
  }

  return { width, height, cells };
}

/**
 * Cria um objeto de preset validado a partir de sua grade ASCII.
 * @param {{ id: string, name: string, category: string, description: string, rows: string[] }} def
 */
function definePreset({ id, name, category, description, rows }) {
  const { width, height, cells } = parseAsciiPattern(rows);
  return { id, name, category, description, width, height, cells };
}

/**
 * Catálogo de padrões clássicos (coordenadas [x, y] relativas ao canto superior esquerdo).
 * @type {ReadonlyArray<{id: string, name: string, category: string, description: string, width: number, height: number, cells: Array<[number, number]>}>}
 */
export const PATTERN_PRESETS = Object.freeze([
  definePreset({
    id: 'gosper_glider_gun',
    name: 'Gosper Glider Gun',
    category: 'Emissor',
    description: 'Primeiro canhão finito descoberto (Bill Gosper, 1970); emite um glider a cada 30 gerações.',
    rows: [
      '........................O...........',
      '......................O.O...........',
      '............OO......OO............OO',
      '...........O...O....OO............OO',
      'OO........O.....O...OO..............',
      'OO........O...O.OO....O.O...........',
      '..........O.....O.......O...........',
      '...........O...O....................',
      '............OO......................',
    ],
  }),
  definePreset({
    id: 'glider',
    name: 'Glider',
    category: 'Nave',
    description: 'Menor nave espacial do Game of Life; desloca (+1, +1) a cada 4 gerações.',
    rows: [
      '.O.',
      '..O',
      'OOO',
    ],
  }),
  definePreset({
    id: 'pulsar',
    name: 'Pulsar',
    category: 'Oscilador',
    description: 'Oscilador simétrico clássico de período 3 com 48 células iniciais.',
    rows: [
      '..OOO...OOO..',
      '.............',
      'O....O.O....O',
      'O....O.O....O',
      'O....O.O....O',
      '..OOO...OOO..',
      '.............',
      '..OOO...OOO..',
      'O....O.O....O',
      'O....O.O....O',
      'O....O.O....O',
      '.............',
      '..OOO...OOO..',
    ],
  }),
  definePreset({
    id: 'lwss',
    name: 'LWSS (Nave Leve)',
    category: 'Nave',
    description: 'Lightweight Spaceship; desloca horizontalmente 2 células a cada 4 gerações.',
    rows: [
      'O..O.',
      '....O',
      'O...O',
      '.OOOO',
    ],
  }),
  definePreset({
    id: 'r_pentomino',
    name: 'R-pentomino',
    category: 'Matusalém',
    description: 'Padrão de apenas 5 células que evolui por 1103 gerações antes de estabilizar.',
    rows: [
      '.OO',
      'OO.',
      '.O.',
    ],
  }),
  definePreset({
    id: 'block',
    name: 'Block',
    category: 'Estático',
    description: 'Estrutura estática (still life) 2x2 mais comum no Game of Life.',
    rows: [
      'OO',
      'OO',
    ],
  }),
  definePreset({
    id: 'blinker',
    name: 'Blinker',
    category: 'Oscilador',
    description: 'Oscilador mais simples de período 2, alternando entre barra horizontal e vertical.',
    rows: [
      'OOO',
    ],
  }),
  definePreset({
    id: 'beehive',
    name: 'Beehive',
    category: 'Estático',
    description: 'Estrutura estática (still life) hexagonal de 6 células.',
    rows: [
      '.OO.',
      'O..O',
      '.OO.',
    ],
  }),
]);

/**
 * Busca um preset pelo identificador único.
 * @param {string} id
 * @returns {{id: string, name: string, category: string, description: string, width: number, height: number, cells: Array<[number, number]>} | null}
 */
export function getPresetById(id) {
  return PATTERN_PRESETS.find((preset) => preset.id === id) ?? null;
}
