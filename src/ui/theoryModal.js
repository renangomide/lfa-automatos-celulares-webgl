const MOORE_CELLS = [
  { label: '(-1,-1)', isCenter: false },
  { label: '(0,-1)', isCenter: false },
  { label: '(+1,-1)', isCenter: false },
  { label: '(-1,0)', isCenter: false },
  { label: '(x, y)', isCenter: true },
  { label: '(+1,0)', isCenter: false },
  { label: '(-1,+1)', isCenter: false },
  { label: '(0,+1)', isCenter: false },
  { label: '(+1,+1)', isCenter: false },
];

/**
 * Builds the HTML markup for the LFA educational modal.
 * @returns {string}
 */
function buildModalMarkup() {
  const mooreGridCells = MOORE_CELLS.map(
    (cell) =>
      `<div class="moore-cell${cell.isCenter ? ' is-center' : ''}" aria-label="${
        cell.isCenter ? 'Célula central (x, y)' : `Vizinho ${cell.label}`
      }">${cell.label}</div>`
  ).join('');

  return `
    <div class="modal-backdrop" id="theoryBackdrop" hidden>
      <div
        class="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theoryModalTitle"
      >
        <header class="modal-header">
          <div>
            <h2 id="theoryModalTitle">Fundamentação em Linguagens Formais e Autômatos</h2>
            <p class="modal-subtitle">DCC063 — LFA · Autômatos Celulares Bidimensionais</p>
          </div>
          <button
            type="button"
            class="modal-close"
            id="theoryCloseBtn"
            aria-label="Fechar janela teórica"
            title="Fechar (Esc)"
          >
            ×
          </button>
        </header>

        <div class="modal-body">
          <section class="theory-section">
            <h3>1. Definição Formal</h3>
            <p>
              Formalmente, um autômato celular bidimensional determinístico é definido pela quádrupla:
            </p>
            <div class="formal-box">
              <i>M</i> = (<i>L</i>, <i>S</i>, <i>N</i>, <i>f</i>)
            </div>
            <ul class="tuple-list">
              <li>
                <strong>Reticulado (<code>L = ℤₙ × ℤₘ</code>):</strong> grade discreta finita de células
                indexadas por pares <code>(x, y)</code>. No modo <em>toroidal</em>, as bordas opostas se
                conectam módulo <code>n</code> e <code>m</code>; no modo <em>fixo</em>, células além das
                fronteiras assumem estado morto (<code>0</code>).
              </li>
              <li>
                <strong>Conjunto de Estados (<code>S = {0, 1}</code>):</strong> alfabeto finito de estados
                de cada célula, onde <code>0</code> representa célula <em>morta</em> e <code>1</code> representa
                célula <em>viva</em>.
              </li>
              <li>
                <strong>Vizinhança (<code>N</code>):</strong> conjunto ordenado de deslocamentos relativos que
                define os vizinhos observados por cada célula. Aqui utiliza-se a <strong>vizinhança de Moore</strong>
                de raio <code>r = 1</code> (8 células adjacentes).
              </li>
              <li>
                <strong>Função de Transição Local (<code>f : S × S⁸ → S</code>):</strong> mapeamento síncrono
                que determina o próximo estado <code>sₜ₊₁(x, y)</code> a partir do estado atual
                <code>sₜ(x, y)</code> e da soma <code>k</code> dos estados vivos na vizinhança. Na notação
                <code>B/S</code> (<em>Birth/Survive</em>), <code>k ∈ B</code> gera nascimento e
                <code>k ∈ S</code> garante sobrevivência.
              </li>
            </ul>
          </section>

          <section class="theory-section">
            <h3>2. Vizinhança de Moore &amp; Regra B3/S23</h3>
            <p>
              Na vizinhança de Moore, cada célula <code>(x, y)</code> interage com seus 8 vizinhos
              ortogonais e diagonais imediatos:
            </p>
            <div class="moore-layout">
              <div class="moore-diagram">
                <div class="moore-grid" role="img" aria-label="Grade 3 por 3 da vizinhança de Moore com célula central (x, y) e 8 vizinhos ao redor">
                  ${mooreGridCells}
                </div>
                <span class="moore-caption">Raio r = 1 · |N| = 8 vizinhos</span>
              </div>
              <ul class="rule-list">
                <li>
                  <strong>Nascimento (<code>B3</code>):</strong> uma célula morta (<code>0</code>) com
                  exatamente <strong>3</strong> vizinhos vivos torna-se viva (<code>1</code>).
                </li>
                <li>
                  <strong>Sobrevivência (<code>S23</code>):</strong> uma célula viva (<code>1</code>) com
                  <strong>2 ou 3</strong> vizinhos vivos permanece viva.
                </li>
                <li>
                  <strong>Morte por subpopulação:</strong> uma célula viva com menos de 2 vizinhos vivos
                  (<code>k &lt; 2</code>) morre na geração seguinte.
                </li>
                <li>
                  <strong>Morte por superpopulação:</strong> uma célula viva com mais de 3 vizinhos vivos
                  (<code>k &gt; 3</code>) morre por excesso de vizinhos.
                </li>
              </ul>
            </div>
          </section>

          <section class="theory-section">
            <h3>3. Relação com LFA &amp; Turing-Completude</h3>
            <p>
              Cada célula do reticulado opera como um <strong>Autômato Finito Determinístico (AFD)</strong>
              de dois estados (<code>Q = {0, 1}</code>) operando em sincronismo discreto. O símbolo de entrada
              lido em cada pulso de relógio é determinado pela configuração local de sua vizinhança, e a
              composição simultânea dessas transições locais define uma função de transição global
              <code>F : S^L → S^L</code>.
            </p>
            <p>
              Embora cada autômato individual seja finito e sem memória auxiliar, a interação espacial coletiva
              sob a regra <code>B3/S23</code> (<em>Jogo da Vida de Conway</em>) é comprovadamente
              <strong>Turing-completa</strong>. Através de fluxos de <em>gliders</em> emitidos por canhões
              (como o <em>Gosper Glider Gun</em>) e colisões controladas, é possível implementar portas lógicas
              (<code>AND</code>, <code>OR</code>, <code>NOT</code>), sinais de relógio, memória e até simular
              uma Máquina de Turing Universal.
            </p>
          </section>

          <section class="theory-section">
            <h3>4. Execução Paralela em GPU (WebGL2)</h3>
            <p>
              Como <code>sₜ₊₁(x, y)</code> depende apenas da geração <code>t</code>, todas as células podem
              ser atualizadas em paralelo sem dependência de ordem. Para evitar conflito entre leitura e escrita
              na memória de vídeo, o motor gráfico adota a técnica de <strong>Ping-Pong Framebuffers</strong>:
            </p>
            <div class="pingpong-flow" aria-label="Fluxo Ping-Pong Framebuffers entre Textura A e Textura B">
              <span class="pingpong-node">Textura A (t)</span>
              <span class="pingpong-arrow">→ Fragment Shader (Moore + B/S) →</span>
              <span class="pingpong-node">Framebuffer B (t+1)</span>
              <span class="pingpong-arrow">⇄ alternam a cada geração</span>
            </div>
            <p>
              Em cada geração, um <em>fragment shader</em> lê os 9 texels da vizinhança na textura de origem
              e grava o novo estado no <em>framebuffer</em> de destino em um único passo paralelo, permitindo
              simular grades de até <code>1024 × 1024</code> células a 60 quadros por segundo.
            </p>
          </section>
        </div>
      </div>
    </div>
  `;
}

/**
 * Mounts and manages the accessible LFA theory modal dialog.
 * @param {{
 *   triggerButton?: HTMLElement | null,
 *   container?: HTMLElement | null,
 *   onToggle?: (isOpen: boolean) => void
 * }} [options]
 * @returns {{ open: () => void, close: () => void, isOpen: () => boolean, destroy: () => void }}
 */
export function createTheoryModal({
  triggerButton = null,
  container = document.body,
  onToggle = null,
} = {}) {
  const host = container || document.body;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = buildModalMarkup();

  const backdrop = wrapper.querySelector('#theoryBackdrop');
  const closeBtn = wrapper.querySelector('#theoryCloseBtn');
  host.appendChild(backdrop);

  let openState = false;
  let previousFocus = null;

  const isOpen = () => openState;

  const open = () => {
    if (openState) {
      return;
    }
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openState = true;
    backdrop.hidden = false;
    closeBtn.focus();
    if (typeof onToggle === 'function') {
      onToggle(true);
    }
  };

  const close = () => {
    if (!openState) {
      return;
    }
    openState = false;
    backdrop.hidden = true;
    if (typeof onToggle === 'function') {
      onToggle(false);
    }
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    } else if (triggerButton && typeof triggerButton.focus === 'function') {
      triggerButton.focus();
    }
  };

  const handleBackdropClick = (event) => {
    if (event.target === backdrop) {
      close();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && openState) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  const handleTriggerClick = () => open();

  if (triggerButton) {
    triggerButton.addEventListener('click', handleTriggerClick);
  }
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', handleBackdropClick);
  document.addEventListener('keydown', handleKeyDown);

  const destroy = () => {
    if (triggerButton) {
      triggerButton.removeEventListener('click', handleTriggerClick);
    }
    closeBtn.removeEventListener('click', close);
    backdrop.removeEventListener('click', handleBackdropClick);
    document.removeEventListener('keydown', handleKeyDown);
    backdrop.remove();
  };

  return { open, close, isOpen, destroy };
}
