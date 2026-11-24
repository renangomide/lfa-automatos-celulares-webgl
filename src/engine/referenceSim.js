/**
 * Simulador de referência em CPU para validação matemática das regras e fronteiras.
 * Espelha exatamente o comportamento do shader WebGL2 (vizinhança de Moore, sistema top-left).
 */

/**
 * Cria uma grade quadrada zerada de tamanho `size x size`.
 * @param {number} size
 * @returns {Uint8Array}
 */
export function createGrid(size) {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`Tamanho de grade inválido: ${size}. Esperado inteiro positivo.`);
  }
  return new Uint8Array(size * size);
}

/**
 * Define o estado das células especificadas em `[x, y]` na grade.
 * Coordenadas fora do intervalo `[0, size - 1]` são ignoradas.
 *
 * @param {Uint8Array} grid
 * @param {number} size
 * @param {Iterable<[number, number]>} cells
 * @param {number} [value=1]
 */
export function setCells(grid, size, cells, value = 1) {
  const cellValue = value ? 1 : 0;
  for (const pair of cells) {
    if (!pair || pair.length < 2) continue;
    const x = Math.floor(pair[0]);
    const y = Math.floor(pair[1]);
    if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x < size && y >= 0 && y < size) {
      grid[y * size + x] = cellValue;
    }
  }
}

/**
 * Executa uma geração do autômato celular aplicando a vizinhança de Moore (8 vizinhos).
 *
 * @param {Uint8Array} grid
 * @param {number} size
 * @param {{ birthMask: number, surviveMask: number, wrapMode?: 'toroidal' | 'fixed' }} options
 * @returns {Uint8Array}
 */
export function stepGrid(grid, size, { birthMask, surviveMask, wrapMode = 'toroidal' }) {
  if (wrapMode !== 'toroidal' && wrapMode !== 'fixed') {
    throw new Error(`Modo de contorno inválido: "${wrapMode}". Use "toroidal" ou "fixed".`);
  }

  const next = new Uint8Array(size * size);
  const toroidal = wrapMode === 'toroidal';

  for (let y = 0; y < size; y++) {
    const rowOffset = y * size;
    for (let x = 0; x < size; x++) {
      let neighbors = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;

          let nx = x + dx;
          let ny = y + dy;

          if (toroidal) {
            nx = (nx + size) % size;
            ny = (ny + size) % size;
          } else if (nx < 0 || nx >= size || ny < 0 || ny >= size) {
            continue;
          }

          if (grid[ny * size + nx] > 0) {
            neighbors++;
          }
        }
      }

      const idx = rowOffset + x;
      const alive = grid[idx] > 0;
      const mask = alive ? surviveMask : birthMask;
      next[idx] = (mask >> neighbors) & 1;
    }
  }

  return next;
}

/**
 * Conta o total de células vivas na grade.
 * @param {Uint8Array} grid
 * @returns {number}
 */
export function countAlive(grid) {
  let total = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] > 0) {
      total++;
    }
  }
  return total;
}
