(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const C = TA.CONSTANTS;

  class Maze {
    constructor(cols = C.BASE_COLS, rows = C.BASE_ROWS, cellSize = 96, pad = C.PADDING, loopOpenRate = 0.24) {
      this.cols = cols;
      this.rows = rows;
      this.cellSize = cellSize;
      this.pad = pad;
      this.loopOpenRate = loopOpenRate;
      this.width = cols * cellSize;
      this.height = rows * cellSize;

      // Grid walls:
      // hWalls[r][c]: horizontal wall along top edge of cell (r, c), r in [0..rows], c in [0..cols-1]
      // vWalls[r][c]: vertical wall along left edge of cell (r, c), r in [0..rows-1], c in [0..cols]
      this.hWalls = [];
      this.vWalls = [];
      this.walls = []; // merged wall segments [{ x1, y1, x2, y2, orientation }]

      this.generate();
    }

    generate() {
      const { cols, rows } = this;

      // Initialize all walls present
      this.hWalls = Array.from({ length: rows + 1 }, () => Array(cols).fill(true));
      this.vWalls = Array.from({ length: rows }, () => Array(cols + 1).fill(true));

      // Recursive backtracker (DFS) to build connected spanning tree
      const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
      const stack = [];
      const startR = Math.floor(Math.random() * rows);
      const startC = Math.floor(Math.random() * cols);
      visited[startR][startC] = true;
      stack.push([startR, startC]);

      const dirs = [
        [-1, 0, 'top'],
        [1, 0, 'bottom'],
        [0, -1, 'left'],
        [0, 1, 'right']
      ];

      while (stack.length > 0) {
        const [r, c] = stack[stack.length - 1];
        const neighbors = [];

        for (const [dr, dc, side] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
            neighbors.push([nr, nc, side]);
          }
        }

        if (neighbors.length === 0) {
          stack.pop();
        } else {
          const [nr, nc, side] = neighbors[Math.floor(Math.random() * neighbors.length)];
          if (side === 'top') this.hWalls[r][c] = false;
          else if (side === 'bottom') this.hWalls[r + 1][c] = false;
          else if (side === 'left') this.vWalls[r][c] = false;
          else if (side === 'right') this.vWalls[r][c + 1] = false;
          visited[nr][nc] = true;
          stack.push([nr, nc]);
        }
      }

      // Open ~24% of interior walls to create authentic Tank Trouble loops & bounce corridors
      const interiorWalls = [];
      for (let r = 1; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (this.hWalls[r][c]) interiorWalls.push({ type: 'h', r, c });
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 1; c < cols; c++) {
          if (this.vWalls[r][c]) interiorWalls.push({ type: 'v', r, c });
        }
      }

      // Shuffle interior walls
      for (let i = interiorWalls.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [interiorWalls[i], interiorWalls[j]] = [interiorWalls[j], interiorWalls[i]];
      }

      const targetRemove = Math.floor(interiorWalls.length * this.loopOpenRate);
      let removed = 0;
      for (const w of interiorWalls) {
        if (removed >= targetRemove) break;
        if (w.type === 'h') {
          this.hWalls[w.r][w.c] = false;
        } else {
          this.vWalls[w.r][w.c] = false;
        }
        removed++;
      }

      this.buildWallSegments();
    }

    buildWallSegments() {
      const { cols, rows, cellSize, pad } = this;
      const segments = [];

      // Merge contiguous horizontal walls
      for (let r = 0; r <= rows; r++) {
        let c = 0;
        while (c < cols) {
          if (!this.hWalls[r][c]) {
            c++;
            continue;
          }
          const startC = c;
          while (c < cols && this.hWalls[r][c]) c++;
          segments.push({
            x1: pad + startC * cellSize,
            y1: pad + r * cellSize,
            x2: pad + c * cellSize,
            y2: pad + r * cellSize,
            orientation: 'h'
          });
        }
      }

      // Merge contiguous vertical walls
      for (let c = 0; c <= cols; c++) {
        let r = 0;
        while (r < rows) {
          if (!this.vWalls[r][c]) {
            r++;
            continue;
          }
          const startR = r;
          while (r < rows && this.vWalls[r][c]) r++;
          segments.push({
            x1: pad + c * cellSize,
            y1: pad + startR * cellSize,
            x2: pad + c * cellSize,
            y2: pad + r * cellSize,
            orientation: 'v'
          });
        }
      }

      this.walls = segments;
    }

    cellCenter(r, c) {
      return {
        x: this.pad + (c + 0.5) * this.cellSize,
        y: this.pad + (r + 0.5) * this.cellSize
      };
    }

    pointToCell(x, y) {
      const c = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.pad) / this.cellSize)));
      const r = Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.pad) / this.cellSize)));
      return { r, c };
    }

    getNeighbors(r, c) {
      const res = [];
      if (r > 0 && !this.hWalls[r][c]) res.push({ r: r - 1, c });
      if (r < this.rows - 1 && !this.hWalls[r + 1][c]) res.push({ r: r + 1, c });
      if (c > 0 && !this.vWalls[r][c]) res.push({ r, c: c - 1 });
      if (c < this.cols - 1 && !this.vWalls[r][c + 1]) res.push({ r, c: c + 1 });
      return res;
    }

    // Check if straight segment (ax, ay) -> (bx, by) has full wall-corner clearance for a tank
    hasCorridorClearance(ax, ay, bx, by, clearance) {
      const P = TA.Physics;
      if (!P) return true;
      const walls = this.walls;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (P.segmentIntersection(ax, ay, bx, by, w.x1, w.y1, w.x2, w.y2)) {
          return false;
        }
        if (clearance > 0) {
          if (
            P.pointToSegmentDist(w.x1, w.y1, ax, ay, bx, by) < clearance ||
            P.pointToSegmentDist(w.x2, w.y2, ax, ay, bx, by) < clearance
          ) {
            return false;
          }
        }
      }
      return true;
    }

    // BFS shortest path returning array of corner-safe world waypoints [{x, y}]
    findPath(x1, y1, x2, y2, clearance = 0) {
      const start = this.pointToCell(x1, y1);
      const goal = this.pointToCell(x2, y2);
      const clearR = clearance > 0 ? clearance : Math.min(18, this.cellSize * 0.24);
      if (start.r === goal.r && start.c === goal.c) {
        return [{ x: x2, y: y2 }];
      }

      const key = (r, c) => r * this.cols + c;
      const visited = new Uint8Array(this.rows * this.cols);
      const parent = new Int16Array(this.rows * this.cols).fill(-1);
      const queue = [start.r * this.cols + start.c];
      visited[queue[0]] = 1;
      const goalKey = key(goal.r, goal.c);

      let head = 0;
      let found = false;
      while (head < queue.length) {
        const curr = queue[head++];
        if (curr === goalKey) {
          found = true;
          break;
        }
        const cr = Math.floor(curr / this.cols);
        const cc = curr % this.cols;
        const neigh = this.getNeighbors(cr, cc);
        for (let i = 0; i < neigh.length; i++) {
          const nk = key(neigh[i].r, neigh[i].c);
          if (!visited[nk]) {
            visited[nk] = 1;
            parent[nk] = curr;
            queue.push(nk);
          }
        }
      }

      if (!found) return [{ x: x2, y: y2 }];

      const cells = [];
      let curr = goalKey;
      while (curr !== -1) {
        cells.push({ r: Math.floor(curr / this.cols), c: curr % this.cols });
        curr = parent[curr];
      }
      cells.reverse();

      const pts = [];
      const c0 = this.cellCenter(cells[0].r, cells[0].c);
      const c1 = this.cellCenter(cells[1].r, cells[1].c);

      // Prevent diagonal corner-snagging when starting off-center in cells[0]
      if (!this.hasCorridorClearance(x1, y1, c1.x, c1.y, clearR)) {
        const door01 = { x: (c0.x + c1.x) * 0.5, y: (c0.y + c1.y) * 0.5 };
        if (this.hasCorridorClearance(x1, y1, door01.x, door01.y, clearR * 0.85)) {
          pts.push(door01);
        } else if (Math.hypot(x1 - c0.x, y1 - c0.y) > 8) {
          pts.push(c0);
          pts.push(door01);
        }
      }

      for (let i = 1; i < cells.length; i++) {
        pts.push(this.cellCenter(cells[i].r, cells[i].c));
      }

      // Keep the goal cell's center before exact (x2, y2) so tanks enter the doorway cleanly instead of ramming the wall
      const lastPt = pts[pts.length - 1];
      if (!lastPt || Math.hypot(lastPt.x - x2, lastPt.y - y2) > 10) {
        pts.push({ x: x2, y: y2 });
      }
      return pts;
    }

    // Pick N well-separated spawn cells using greedy farthest-point sampling
    pickSpawnPoints(count) {
      const allCells = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          allCells.push({ r, c });
        }
      }

      const chosen = [];
      const first = allCells[Math.floor(Math.random() * allCells.length)];
      chosen.push(first);

      while (chosen.length < count) {
        let bestCell = null;
        let bestScore = -1;
        for (const cand of allCells) {
          if (chosen.some((p) => p.r === cand.r && p.c === cand.c)) continue;
          let minDist = Infinity;
          for (const p of chosen) {
            const d = Math.hypot(p.r - cand.r, p.c - cand.c);
            if (d < minDist) minDist = d;
          }
          // Add tiny jitter so layouts stay varied
          const score = minDist + Math.random() * 0.35;
          if (score > bestScore) {
            bestScore = score;
            bestCell = cand;
          }
        }
        if (bestCell) chosen.push(bestCell);
        else break;
      }

      // Shuffle order so AI slot 0 isn't always first pick
      for (let i = chosen.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }

      return chosen.map((cell) => {
        const center = this.cellCenter(cell.r, cell.c);
        const jitter = Math.min(12, this.cellSize * 0.12);
        return {
          x: center.x + (Math.random() - 0.5) * jitter,
          y: center.y + (Math.random() - 0.5) * jitter,
          angle: Math.random() * Math.PI * 2
        };
      });
    }

    toSerializable() {
      return {
        cols: this.cols,
        rows: this.rows,
        cellSize: this.cellSize,
        pad: this.pad,
        width: this.width,
        height: this.height,
        walls: this.walls.map((w) => ({
          x1: w.x1,
          y1: w.y1,
          x2: w.x2,
          y2: w.y2
        })),
        hWalls: this.hWalls.map((row) => row.slice()),
        vWalls: this.vWalls.map((row) => row.slice())
      };
    }
  }

  TA.Maze = Maze;
})(window);
