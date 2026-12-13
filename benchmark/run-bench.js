#!/usr/bin/env node
/**
 * TANK ARENA — Headless Multi-Agent Benchmark CLI (Zero Dependencies)
 *
 * Runs the exact production browser physics & AI engine inside Node.js vm
 * to produce reproducible multi-round benchmark metrics (win rates, KOs,
 * item transfers, encrypted radio negotiations, and runtime error count).
 *
 * Usage:
 *   node benchmark/run-bench.js                     # runs radio_alliance (10 games)
 *   node benchmark/run-bench.js radio_alliance 12   # 7v7 14-tank all-star encrypted radio alliance
 *   node benchmark/run-bench.js pure_squad 10       # 5v8 asymmetric squad battle (御三家 vs 国模之光)
 *   node benchmark/run-bench.js royale_ffa 10       # 13-tank Free-for-All Battle Royale
 *   node benchmark/run-bench.js all 10              # run all 3 suites sequentially
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'js');

function loadArenaRuntime() {
  const sandbox = {
    Math,
    console,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    URLSearchParams,
    devicePixelRatio: 1,
    performance: {
      now: () => Number(process.hrtime.bigint() / 1000000n)
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };
  sandbox.window = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;

  const files = [
    'constants.js',
    'sound.js',
    'maze.js',
    'physics.js',
    'recorder.js',
    'defaultAIs.js',
    'sandbox.js',
    'suites.js',
    'engine.js'
  ];

  for (const f of files) {
    const src = fs.readFileSync(path.join(JS_DIR, f), 'utf8');
    vm.runInNewContext(src, sandbox, { filename: f });
  }
  return sandbox.TankArena;
}

function runSuiteBenchmark(TA, suiteId, totalGames) {
  const suite = TA.Suites.getById(suiteId);
  const engine = new TA.GameEngine();
  engine.initAIs();
  engine.loadSuite(suite.id, { commitPrevious: false, startMatch: true, saveConfig: false });

  let radioPublishes = 0;
  let radioAccepts = 0;
  let radioCounters = 0;
  const origPub = engine.publishTankRadio.bind(engine);
  engine.publishTankRadio = (tank, raw) => {
    const items = Array.isArray(raw) ? raw : [raw];
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      radioPublishes++;
      if (it.decision === 'ACCEPT') radioAccepts++;
      else if (it.decision === 'COUNTER') radioCounters++;
    }
    return origPub(tank, raw);
  };

  let completed = 0;
  let ticks = 0;
  const t0 = Date.now();
  const maxTicks = totalGames * 60 * (suite.setup.mode === 'alliance' ? 305 : 125);

  while (completed < totalGames && ticks < maxTicks) {
    engine.stepSimulation(1 / 60);
    ticks++;
    if (engine.roundState === 'ended') {
      completed++;
      if (completed < totalGames) {
        engine.currentGame++;
        engine.startRound();
      }
    }
  }

  const elapsedMs = Date.now() - t0;
  const errors = engine.getActiveCompetitors().filter((c) => c.lastError);

  console.log(`\n============================================================`);
  console.log(`Suite: ${suite.title} [${suite.id}]`);
  console.log(
    `Games: ${completed} | Elapsed: ${(elapsedMs / 1000).toFixed(2)}s (${Math.round(ticks / Math.max(0.001, elapsedMs / 1000))} ticks/s)`
  );
  console.log(
    `Draws: ${engine.drawGames} | Voids: ${engine.voidGames} | Runtime Errors: ${errors.length}`
  );
  console.log(
    `Radio Signals: ${radioPublishes} (ACCEPT=${radioAccepts}, COUNTER=${radioCounters})`
  );
  console.log(`------------------------------------------------------------`);

  if (suite.setup.mode === 'alliance') {
    for (const tm of engine.getActiveTeams()) {
      const members = engine.getActiveCompetitors().filter((c) => c.teamId === tm.id);
      const transfers = members.reduce((s, m) => s + (m.transfers || 0), 0);
      const winPct = completed > 0 ? ((tm.score / completed) * 100).toFixed(1) : '0.0';
      console.log(
        `  [${tm.name}] Wins: ${tm.score}/${completed} (${winPct}%) | KOs: ${tm.kos} | Transfers: ${transfers}`
      );
      for (const m of members.sort((a, b) => b.kos - a.kos)) {
        console.log(
          `    - ${m.name.padEnd(16)} KO=${String(m.kos).padEnd(3)} Transfers=${String(m.transfers).padEnd(3)} Err=${m.lastError || '0'}`
        );
      }
    }
  } else {
    const sorted = engine
      .getActiveCompetitors()
      .slice()
      .sort((a, b) => b.score - a.score || b.kos - a.kos);
    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const winPct = completed > 0 ? ((c.score / completed) * 100).toFixed(1) : '0.0';
      console.log(
        `  #${String(i + 1).padEnd(2)} ${c.name.padEnd(16)} Wins=${String(c.score).padEnd(3)} (${winPct.padStart(5)}%) | KO=${String(c.kos).padEnd(3)} | Err=${c.lastError || '0'}`
      );
    }
  }
}

const argSuite = process.argv[2] || 'radio_alliance';
const argGames = Math.max(1, Number(process.argv[3]) || 10);
const TA = loadArenaRuntime();

if (argSuite === 'all') {
  for (const s of TA.Suites.list) {
    runSuiteBenchmark(TA, s.id, argGames);
  }
} else {
  runSuiteBenchmark(TA, argSuite, argGames);
}
