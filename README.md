# Autômato Celular · WebGL2 (DCC063 — LFA)

Implementação prática do **Tema 2** da disciplina **DCC063 — Linguagens Formais e Autômatos** (UFJF): mecanismo de execução de Autômatos Celulares 2D inteiramente na GPU em **JavaScript (ES Modules) + WebGL2 nativo** (sem dependências externas), seguindo as regras do **Game of Life (`B3/S23`)** em malha toroidal configurável de `16×16` até `1024×1024` (abertura padrão em `64×64` com linhas de grade ativas).

## Equipe

| Nome completo | Matrícula |
| :--- | :--- |
| Renan Gomide | 201965187AB |
| Pedro Alexandre | 202065173AB |
| Daniel Thielman | 202165020AB |

---

## 1. Como baixar o projeto no seu PC

### Opção A — Via Git (recomendado)

```bash
git clone https://github.com/renangomide/lfa-automatos-celulares-webgl.git
cd lfa-automatos-celulares-webgl
```

### Opção B — Sem Git (Download ZIP)

1. Na página do repositório no GitHub, clique em **Code** → **Download ZIP**.
2. Extraia o arquivo `.zip` em uma pasta no seu computador.

---

## 2. Como rodar localmente

> **Importante:** não abra o `index.html` com duplo clique (`file://`). Os navegadores bloqueiam o carregamento de ES Modules (`<script type="module">`) em arquivos locais por política de segurança (CORS). Use um servidor HTTP local com qualquer uma das opções abaixo:

### Opção A — VS Code + Live Server (mais simples)

1. Abra a pasta `lfa-automatos-celulares-webgl` no **VS Code**.
2. Instale a extensão **Live Server** (de *Ritwick Dey*).
3. Clique com o botão direito em `index.html` → **Open with Live Server** (ou clique em **Go Live** no canto inferior direito).

### Opção B — Python 3 (sem instalar nada extra)

No terminal, dentro da pasta do projeto:

```bash
python -m http.server 8080
```

Depois, abra no navegador: `http://localhost:8080`

> Se no Windows `python` não for reconhecido, tente `py -m http.server 8080`. No Linux/macOS, tente `python3 -m http.server 8080`.

### Opção C — Node.js

No terminal, dentro da pasta do projeto:

```bash
npx serve .
```

Abra no navegador o endereço `http://localhost:...` exibido no terminal.

> **Requisito do navegador:** use um navegador atualizado (Chrome, Edge, Firefox ou Safari) com **WebGL2** habilitado.

---

## 3. Como rodar os testes automatizados

Os testes usam apenas o runner nativo do Node.js (requer **Node.js 18+**, sem `npm install`). Na raiz do projeto, execute:

```bash
node --test tests/automaton.test.js
```

Valida o parser de regras `B.../S...`, integridade dos presets, padrões clássicos (*Block*, *Beehive*, *Blinker*, *Pulsar*, *Glider*, *LWSS*, *Gosper Glider Gun*), fronteiras *Toroidal* vs. *Fixa*, shaders GLSL e contrato do motor WebGL2.

---

## 4. Estrutura do projeto e atalhos

```text
├── index.html               # Interface simplificada e botão do painel teórico (Teoria LFA)
├── css/styles.css           # Tema minimalista P&B em alto contraste
├── src/
│   ├── main.js              # Loop principal (requestAnimationFrame) e inicialização (64×64)
│   ├── engine/              # Motor WebGL2 (ping-pong FBO), presets, regras B/S e referência CPU
│   └── ui/                  # Câmera (zoom/pan), controles inteligentes e modal teórico de LFA
└── tests/automaton.test.js  # Suíte de testes automatizados (node --test)
```

### Controles e atalhos

- **Clique esquerdo (clicar/arrastar):** desenha se a célula inicial estiver morta, ou apaga se estiver viva
- **Botão direito** ou `Shift + arraste`: mover câmera (Pan)
- **Roda do mouse:** zoom centrado no cursor
- `Espaço`: Iniciar / Pausar simulação
- `S`: Avançar `+1 Geração`
- `C`: Limpar a grade
- `R`: Preencher aleatoriamente
