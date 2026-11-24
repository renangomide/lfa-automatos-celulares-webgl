const MIN_PIXELS_PER_CELL = 0.25;
const MAX_PIXELS_PER_CELL = 64;

/**
 * Clamps a numeric value to the inclusive range [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Interactive 2D camera mapping between screen CSS pixels and cellular grid coordinates.
 * Shared coordinate contract with the WebGL2 shader:
 * - Grid X runs [0, gridSize - 1] from left to right.
 * - Grid Y runs [0, gridSize - 1] from top to bottom.
 * - State shape: { centerX, centerY, pixelsPerCell }.
 */
export class Camera {
  /**
   * Creates a Camera instance.
   * @param {{ centerX?: number, centerY?: number, pixelsPerCell?: number }} [initial]
   */
  constructor({ centerX = 128, centerY = 128, pixelsPerCell = 4 } = {}) {
    this.centerX = Number.isFinite(centerX) ? centerX : 128;
    this.centerY = Number.isFinite(centerY) ? centerY : 128;
    this.pixelsPerCell = clamp(
      Number.isFinite(pixelsPerCell) ? pixelsPerCell : 4,
      MIN_PIXELS_PER_CELL,
      MAX_PIXELS_PER_CELL
    );
  }

  /**
   * Converts client screen coordinates into integer cell indices.
   * @param {number} clientX
   * @param {number} clientY
   * @param {{ left: number, top: number, width: number, height: number }} rect
   * @returns {{ x: number, y: number }}
   */
  screenToCell(clientX, clientY, rect) {
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const x = Math.floor(this.centerX + (localX - rect.width * 0.5) / this.pixelsPerCell);
    const y = Math.floor(this.centerY + (localY - rect.height * 0.5) / this.pixelsPerCell);
    return { x, y };
  }

  /**
   * Converts continuous grid world coordinates to local CSS pixel coordinates inside rect.
   * @param {number} worldX
   * @param {number} worldY
   * @param {{ width: number, height: number }} rect
   * @returns {{ x: number, y: number }}
   */
  worldToLocal(worldX, worldY, rect) {
    return {
      x: rect.width * 0.5 + (worldX - this.centerX) * this.pixelsPerCell,
      y: rect.height * 0.5 + (worldY - this.centerY) * this.pixelsPerCell,
    };
  }

  /**
   * Zooms the camera while keeping the exact grid point beneath (clientX, clientY) stationary.
   * Limits pixelsPerCell to [0.25, 64].
   * @param {number} clientX
   * @param {number} clientY
   * @param {number} factor
   * @param {{ left: number, top: number, width: number, height: number }} [rect]
   */
  zoomAt(clientX, clientY, factor, rect) {
    if (!Number.isFinite(factor) || factor <= 0) {
      return;
    }

    const nextZoom = clamp(
      this.pixelsPerCell * factor,
      MIN_PIXELS_PER_CELL,
      MAX_PIXELS_PER_CELL
    );
    if (nextZoom === this.pixelsPerCell) {
      return;
    }

    const hasRect = rect && rect.width > 0 && rect.height > 0;
    const offsetX = hasRect ? clientX - rect.left - rect.width * 0.5 : 0;
    const offsetY = hasRect ? clientY - rect.top - rect.height * 0.5 : 0;

    const worldX = this.centerX + offsetX / this.pixelsPerCell;
    const worldY = this.centerY + offsetY / this.pixelsPerCell;

    this.centerX = worldX - offsetX / nextZoom;
    this.centerY = worldY - offsetY / nextZoom;
    this.pixelsPerCell = nextZoom;
  }

  /**
   * Translates the camera center opposite to pointer drag delta in CSS pixels.
   * @param {number} dx
   * @param {number} dy
   */
  panByPixels(dx, dy) {
    this.centerX -= dx / this.pixelsPerCell;
    this.centerY -= dy / this.pixelsPerCell;
  }

  /**
   * Centers the entire grid within the viewport with comfortable padding.
   * @param {number} gridSize
   * @param {{ width: number, height: number }} rect
   */
  fitGrid(gridSize, rect) {
    const safeGrid = Math.max(1, gridSize);
    const minDim = Math.max(1, Math.min(rect?.width || 1, rect?.height || 1));
    const paddingFactor = 0.92;

    this.centerX = safeGrid * 0.5;
    this.centerY = safeGrid * 0.5;
    this.pixelsPerCell = clamp(
      (minDim * paddingFactor) / safeGrid,
      MIN_PIXELS_PER_CELL,
      MAX_PIXELS_PER_CELL
    );
  }

  /**
   * Centers the camera at (centerX, centerY) displaying approximately spanCells across the smaller viewport axis.
   * @param {number} centerX
   * @param {number} centerY
   * @param {number} spanCells
   * @param {{ width: number, height: number }} rect
   */
  focusArea(centerX, centerY, spanCells, rect) {
    const minDim = Math.max(1, Math.min(rect?.width || 1, rect?.height || 1));
    const safeSpan = Math.max(1, spanCells);

    this.centerX = centerX;
    this.centerY = centerY;
    this.pixelsPerCell = clamp(
      minDim / safeSpan,
      MIN_PIXELS_PER_CELL,
      MAX_PIXELS_PER_CELL
    );
  }

  /**
   * Returns a plain snapshot of the current camera state for the WebGL2 renderer.
   * @returns {{ centerX: number, centerY: number, pixelsPerCell: number }}
   */
  getState() {
    return {
      centerX: this.centerX,
      centerY: this.centerY,
      pixelsPerCell: this.pixelsPerCell,
    };
  }
}
