(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});

  function bootstrap() {
    const canvas = document.getElementById('arenaCanvas');
    const engine = new TA.GameEngine();
    engine.initAIs();

    const renderer = new TA.Renderer(canvas);
    const ui = new TA.UIController(engine);

    engine.onUIUpdate = () => ui.syncAll();
    engine.onBanner = (info) => ui.showBanner(info);

    // Automatically save current session's final scoreboard whenever exiting / refreshing / hiding page!
    const flushExitSnapshot = () => {
      if (engine.sessionHistory) {
        engine.sessionHistory.saveLiveSnapshot(engine);
      }
    };
    global.addEventListener('beforeunload', flushExitSnapshot);
    global.addEventListener('pagehide', flushExitSnapshot);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushExitSnapshot();
    });

    global.__tankArena = engine;

    engine.startNewMatch(false);

    let lastTimestamp = performance.now();
    function frame(now) {
      const realDt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      engine.update(realDt);
      renderer.render(engine);
      ui.syncTimer();

      global.requestAnimationFrame(frame);
    }

    global.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
