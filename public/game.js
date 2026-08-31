// game.js - 2048 单机游戏
(function () {
  'use strict';
  const SIZE = 4, MOVE_MS = 120;
  const $ = id => document.getElementById(id);
  const scoreEl = $('score'), bestEl = $('best');
  const overlay = $('overlay'), overlayTitle = $('overlay-title'), overlayMsg = $('overlay-msg');
  const overlayBtn = $('overlay-btn');

  let best = 0;
  try { best = Number(localStorage.getItem('2048-best') || 0) || 0; } catch (e) {}

  const SAVE_KEY = '2048-save';
  function saveGame() {
    if (myBoard.over) return;
    try { const st = myBoard.getState(); localStorage.setItem(SAVE_KEY, JSON.stringify({ grid: st.grid, score: st.score, won: st.won, over: st.over, ts: Date.now() })); } catch (e) {}
  }
  function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  function emptyGrid() { return Array.from({ length: SIZE }, () => Array(SIZE).fill(0)); }

  /* ================= GameBoard ================= */
  class GameBoard {
    constructor(el) {
      this.el = el;
      this.cells = []; this.tiles = new Map(); this.grid = [];
      this.nextId = 1; this.score = 0; this.won = false; this.over = false; this.lock = false;
      this.onScore = null; this.onWin = null; this.onGameOver = null;
      for (let i = 0; i < SIZE * SIZE; i++) { const c = document.createElement('div'); c.className = 'cell'; this.el.appendChild(c); this.cells.push(c); }
      this.grid = emptyGrid();
    }
    cellAt(r, c) { return this.cells[r * SIZE + c]; }
    tileAt(r, c) { const id = this.grid[r][c]; return id ? this.tiles.get(id) : null; }
    valueAt(r, c) { const t = this.tileAt(r, c); return t ? t.value : 0; }
    _makeDom(v) {
      const d = document.createElement('div');
      d.className = 'tile t-' + v + (v >= 1024 ? ' small' : '') + (v >= 8192 ? ' tiny' : '');
      if (v > 8192) d.classList.add('t-super');
      d.textContent = v; return d;
    }
    _place(t, animate) {
      if (!t.dom) return;
      const cell = this.cellAt(t.row, t.col);
      const x = cell.offsetLeft, y = cell.offsetTop;
      if (!animate) t.dom.classList.add('no-anim');
      t.dom.style.left = x + 'px'; t.dom.style.top = y + 'px';
      if (!animate) { void t.dom.offsetWidth; t.dom.classList.remove('no-anim'); }
    }
    _spawn(value, row, col, pop) {
      const nt = { id: this.nextId++, value, row, col, dom: this._makeDom(value) };
      if (pop) nt.dom.classList.add('pop');
      this.tiles.set(nt.id, nt); this.grid[row][col] = nt.id;
      this.el.appendChild(nt.dom); this._place(nt, false); return nt;
    }
    _randomEmptyCell() {
      const e = [];
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!this.grid[r][c]) e.push([r, c]);
      if (!e.length) return [-1, -1];
      return e[Math.floor(Math.random() * e.length)];
    }
    _processLine(tileList) {
      const moves = [], merges = []; let gained = 0, outIdx = 0;
      for (let i = 0; i < tileList.length; i++) {
        const t = tileList[i];
        if (i + 1 < tileList.length && tileList[i + 1].value === t.value) {
          merges.push({ tileA: t, tileB: tileList[i + 1], toIdx: outIdx, value: t.value * 2 });
          gained += t.value * 2; outIdx++; i++;
        } else { moves.push({ tile: t, toIdx: outIdx }); outIdx++; }
      }
      return { moves, merges, gained };
    }
    move(dir) {
      if (this.lock || this.over) return false;
      const lines = getLines(this, dir);
      const allMoves = [], allMerges = []; let moved = false, gained = 0;
      for (const line of lines) {
        const res = this._processLine(line.tiles); gained += res.gained;
        for (const m of res.moves) {
          m.toRC = line.toRC(m.toIdx);
          if (m.toRC.row !== m.tile.row || m.toRC.col !== m.tile.col) moved = true;
          allMoves.push(m);
        }
        for (const mg of res.merges) { mg.toRC = line.toRC(mg.toIdx); moved = true; allMerges.push(mg); }
      }
      if (!moved) return false;
      this.lock = true; this.score += gained;
      if (this.onScore) this.onScore(this.score);
      this.grid = emptyGrid();
      for (const m of allMoves) {
        m.tile.row = m.toRC.row; m.tile.col = m.toRC.col;
        this.grid[m.tile.row][m.tile.col] = m.tile.id; this._place(m.tile, true);
      }
      const mergedNew = [];
      for (const mg of allMerges) {
        const nt = { id: this.nextId++, value: mg.value, row: mg.toRC.row, col: mg.toRC.col, dom: null };
        this.tiles.set(nt.id, nt); this.grid[nt.row][nt.col] = nt.id; mergedNew.push(nt);
        this._place(mg.tileA, true); this._place(mg.tileB, true);
        mg.tileA._dead = true; mg.tileB._dead = true;
      }
      setTimeout(() => this._commit(allMerges, mergedNew), MOVE_MS);
      return true;
    }
    _commit(merges, mergedNew) {
      for (const mg of merges) for (const t of [mg.tileA, mg.tileB]) { if (t.dom) t.dom.remove(); this.tiles.delete(t.id); }
      for (const nt of mergedNew) { nt.dom = this._makeDom(nt.value); nt.dom.classList.add('pop'); this.el.appendChild(nt.dom); this._place(nt, false); }
      const [r, c] = this._randomEmptyCell();
      if (r !== -1) this._spawn(Math.random() < 0.9 ? 2 : 4, r, c, true);
      this.lock = false;
      if (!this.won && this.hasTile(2048)) { this.won = true; if (this.onWin) this.onWin(); }
      else if (!this.canMove()) { this.over = true; if (this.onGameOver) this.onGameOver(); }
      saveGame();
    }
    hasTile(v) { for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (this.valueAt(r, c) === v) return true; return false; }
    canMove() {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (!this.grid[r][c]) return true;
        if (c + 1 < SIZE && this.valueAt(r, c) === this.valueAt(r, c + 1)) return true;
        if (r + 1 < SIZE && this.valueAt(r, c) === this.valueAt(r + 1, c)) return true;
      }
      return false;
    }
    maxTile() { let m = 0; for (const t of this.tiles.values()) if (t.value > m) m = t.value; return m; }
    newGame() {
      for (const t of this.tiles.values()) if (t.dom) t.dom.remove();
      this.tiles.clear(); this.grid = emptyGrid(); this.nextId = 1;
      this.score = 0; this.won = false; this.over = false; this.lock = false;
      for (let i = 0; i < 2; i++) { const [r, c] = this._randomEmptyCell(); if (r === -1) break; this._spawn(Math.random() < 0.9 ? 2 : 4, r, c, true); }
      if (this.onScore) this.onScore(this.score);
      clearSave();
    }
    setFromState(state) {
      for (const t of this.tiles.values()) if (t.dom) t.dom.remove();
      this.tiles.clear(); this.grid = emptyGrid(); this.nextId = 1;
      this.score = 0; this.won = false; this.over = false; this.lock = false;
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) { const v = state.grid[r][c]; if (v) this._spawn(v, r, c, false); }
      this.score = state.score; this.over = !!state.over; this.won = !!state.won;
    }
    getState() { const g = []; for (let r = 0; r < SIZE; r++) { const row = []; for (let c = 0; c < SIZE; c++) row.push(this.valueAt(r, c)); g.push(row); } return { grid: g, score: this.score, over: this.over, won: this.won }; }
    _repositionAll(animate) { for (const t of this.tiles.values()) if (t.dom) this._place(t, animate); }
  }

  function getLines(board, dir) {
    const lines = [];
    for (let i = 0; i < SIZE; i++) {
      const tileList = [];
      if (dir === 0) { for (let c = 0; c < SIZE; c++) { const t = board.tileAt(i, c); if (t) tileList.push(t); } lines.push({ tiles: tileList, toRC: idx => ({ row: i, col: idx }) }); }
      else if (dir === 1) { for (let r = 0; r < SIZE; r++) { const t = board.tileAt(r, i); if (t) tileList.push(t); } lines.push({ tiles: tileList, toRC: idx => ({ row: idx, col: i }) }); }
      else if (dir === 2) { for (let c = SIZE - 1; c >= 0; c--) { const t = board.tileAt(i, c); if (t) tileList.push(t); } lines.push({ tiles: tileList, toRC: idx => ({ row: i, col: SIZE - 1 - idx }) }); }
      else { for (let r = SIZE - 1; r >= 0; r--) { const t = board.tileAt(r, i); if (t) tileList.push(t); } lines.push({ tiles: tileList, toRC: idx => ({ row: SIZE - 1 - idx, col: i }) }); }
    }
    return lines;
  }

  const myBoard = new GameBoard($('board'));

  function showOverlay(title, msg, btnText, action) {
    overlayTitle.textContent = title; overlayMsg.textContent = msg;
    overlayBtn.textContent = btnText; overlayBtn.onclick = action;
    overlay.classList.add('show');
  }
  function hideOverlay() { overlay.classList.remove('show'); }
  function saveBest(v) { if (v > best) { best = v; try { localStorage.setItem('2048-best', best); } catch (e) {} bestEl.textContent = best; } }

  myBoard.onScore = function (v) {
    scoreEl.textContent = v; scoreEl.classList.remove('score-bump'); void scoreEl.offsetWidth; scoreEl.classList.add('score-bump');
    saveBest(v);
  };
  myBoard.onWin = function () { showOverlay('你赢了！🎉', '继续玩可以冲击更高分', '继续游戏', hideOverlay); };
  myBoard.onGameOver = function () {
    const maxTile = myBoard.maxTile();
    clearSave();
    showOverlay('游戏结束', '最终得分：' + myBoard.score + '（最高方块 ' + maxTile + '）', '再来一局', function () { myBoard.newGame(); });
  };

  $('new-game').addEventListener('click', function () { myBoard.newGame(); });

  document.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
    const map = { ArrowLeft: 0, a: 0, A: 0, ArrowUp: 1, w: 1, W: 1, ArrowRight: 2, d: 2, D: 2, ArrowDown: 3, s: 3, S: 3 };
    if (e.key === 'r' || e.key === 'R') { myBoard.newGame(); return; }
    if (map[e.key] !== undefined) { e.preventDefault(); if (myBoard.won) hideOverlay(); myBoard.move(map[e.key]); }
  });

  const boardEl = myBoard.el;
  let touchStart = null;
  boardEl.addEventListener('touchstart', function (e) { const t = e.touches[0]; touchStart = { x: t.clientX, y: t.clientY }; }, { passive: true });
  boardEl.addEventListener('touchend', function (e) {
    if (!touchStart) return;
    const t = e.changedTouches[0]; const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
    touchStart = null; const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < 24) return;
    if (myBoard.won) hideOverlay();
    if (ax > ay) myBoard.move(dx > 0 ? 2 : 0); else myBoard.move(dy > 0 ? 3 : 1);
  }, { passive: true });
  let mouseStart = null;
  boardEl.addEventListener('mousedown', function (e) { mouseStart = { x: e.clientX, y: e.clientY }; });
  boardEl.addEventListener('mouseup', function (e) {
    if (!mouseStart) return;
    const dx = e.clientX - mouseStart.x, dy = e.clientY - mouseStart.y;
    mouseStart = null; const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < 24) return;
    if (myBoard.won) hideOverlay();
    if (ax > ay) myBoard.move(dx > 0 ? 2 : 0); else myBoard.move(dy > 0 ? 3 : 1);
  });
  window.addEventListener('resize', function () { myBoard._repositionAll(false); });

  /* ============ 存档恢复 ============ */
  function maybeRestore() {
    const saved = loadSave();
    const tileCount = saved && saved.grid ? saved.grid.flat().filter(Boolean).length : 0;
    if (saved && !saved.over && (tileCount > 2 || saved.score > 0)) { myBoard.setFromState(saved); if (myBoard.onScore) myBoard.onScore(myBoard.score); }
    else { clearSave(); myBoard.newGame(); }
  }

  /* ============ 初始化 ============ */
  bestEl.textContent = best;
  maybeRestore();
})();
