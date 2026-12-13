(function (global) {
  'use strict';

  const TA = (global.TankArena = global.TankArena || {});
  const C = TA.CONSTANTS;

  class UIController {
    constructor(engine) {
      this.engine = engine;
      this.editingPoolIndex = null;
      this.wasPausedBeforeModal = false;
      this.toastTimer = null;

      // Draft state for Mode & Alliance Setup Modal
      this.setupDraft = {
        mode: 'ffa',
        tankCount: 5,
        teamCount: 2,
        assignments: {}, // id -> teamId or '' (unassigned pool)
        tankNames: {},
        teamNames: [],
        selectedTankId: null // supports click-to-move in addition to drag-and-drop!
      };

      this.els = {
        suiteSwitcher: document.getElementById('suiteSwitcher'),
        btnQuickFFA: document.getElementById('btnQuickFFA'),
        btnQuickAlliance: document.getElementById('btnQuickAlliance'),
        btnOpenCodex: document.getElementById('btnOpenCodex'),
        btnOpenPastScores: document.getElementById('btnOpenPastScores'),
        pastSessionBadge: document.getElementById('pastSessionBadge'),

        metaRuleLabel: document.getElementById('metaRuleLabel'),
        metaModeLabel: document.getElementById('metaModeLabel'),
        gameCounter: document.getElementById('gameCounter'),
        timerDisplay: document.getElementById('timerDisplay'),

        scorePanelTitle: document.getElementById('scorePanelTitle'),
        scoreList: document.getElementById('scoreList'),
        aiRoster: document.getElementById('aiRoster'),
        bottomModeTitle: document.getElementById('bottomModeTitle'),
        bottomGamesLabel: document.getElementById('bottomGamesLabel'),
        bottomActionTip: document.getElementById('bottomActionTip'),

        mazeSpecLabel: document.getElementById('mazeSpecLabel'),
        timeoutLimitLabel: document.getElementById('timeoutLimitLabel'),
        drawVoidCounter: document.getElementById('drawVoidCounter'),
        rosterSummaryLabel: document.getElementById('rosterSummaryLabel'),
        legendTeamHint: document.getElementById('legendTeamHint'),

        roundBanner: document.getElementById('roundBanner'),
        bannerTitle: document.getElementById('bannerTitle'),
        bannerSub: document.getElementById('bannerSub'),
        pausedBadge: document.getElementById('pausedBadge'),

        btnPause: document.getElementById('btnPause'),
        pauseIcon: document.getElementById('pauseIcon'),
        pauseText: document.getElementById('pauseText'),
        btnFastForward: document.getElementById('btnFastForward'),
        ffLabel: document.getElementById('ffLabel'),
        speedPills: document.getElementById('speedPills'),
        btnNextGame: document.getElementById('btnNextGame'),
        btnResetMatch: document.getElementById('btnResetMatch'),
        btnSound: document.getElementById('btnSound'),
        btnRadioOverlay: document.getElementById('btnRadioOverlay'),
        btnDebug: document.getElementById('btnDebug'),
        btnOpenSetup: document.getElementById('btnOpenSetup'),
        btnOpenLogs: document.getElementById('btnOpenLogs'),
        recordedCount: document.getElementById('recordedCount'),
        btnExportAIs: document.getElementById('btnExportAIs'),
        btnImportAIs: document.getElementById('btnImportAIs'),
        inputImportAIs: document.getElementById('inputImportAIs'),

        // Setup Modal elements
        setupModal: document.getElementById('setupModal'),
        btnCloseSetupModal: document.getElementById('btnCloseSetupModal'),
        btnCancelSetup: document.getElementById('btnCancelSetup'),
        btnConfirmSetup: document.getElementById('btnConfirmSetup'),
        inputTankCount: document.getElementById('inputTankCount'),
        tankCountVal: document.getElementById('tankCountVal'),
        setupMazePreview: document.getElementById('setupMazePreview'),
        teamCountControlGroup: document.getElementById('teamCountControlGroup'),
        inputTeamCount: document.getElementById('inputTeamCount'),
        teamCountVal: document.getElementById('teamCountVal'),
        allianceQuickBtns: document.getElementById('allianceQuickBtns'),
        btnAutoEvenTeams: document.getElementById('btnAutoEvenTeams'),
        btnAsymmetricDemo: document.getElementById('btnAsymmetricDemo'),
        btnUnassignAll: document.getElementById('btnUnassignAll'),
        ffaSetupPanel: document.getElementById('ffaSetupPanel'),
        ffaTankGrid: document.getElementById('ffaTankGrid'),
        allianceSetupPanel: document.getElementById('allianceSetupPanel'),
        unassignedDropZone: document.getElementById('unassignedDropZone'),
        unassignedCountHint: document.getElementById('unassignedCountHint'),
        unassignedTankList: document.getElementById('unassignedTankList'),
        allianceTeamBoxes: document.getElementById('allianceTeamBoxes'),
        setupErrorBox: document.getElementById('setupErrorBox'),

        // Algorithm Modal elements
        algoModal: document.getElementById('algoModal'),
        modalTankIcon: document.getElementById('modalTankIcon'),
        modalTitle: document.getElementById('modalTitle'),
        modalTeamMemberBar: document.getElementById('modalTeamMemberBar'),
        modalProfileBanner: document.getElementById('modalProfileBanner'),
        aiNameInput: document.getElementById('aiNameInput'),
        presetSelect: document.getElementById('presetSelect'),
        btnCopyEvoPrompt: document.getElementById('btnCopyEvoPrompt'),
        btnCopyPrompt: document.getElementById('btnCopyPrompt'),
        btnCopyAlliancePrompt: document.getElementById('btnCopyAlliancePrompt'),
        btnResetAlgo: document.getElementById('btnResetAlgo'),
        algoCodeInput: document.getElementById('algoCodeInput'),
        algoErrorBox: document.getElementById('algoErrorBox'),
        algoSuccessBox: document.getElementById('algoSuccessBox'),
        modalAlgoStatus: document.getElementById('modalAlgoStatus'),
        btnTestAlgo: document.getElementById('btnTestAlgo'),
        btnCancelModal: document.getElementById('btnCancelModal'),
        btnCloseModal: document.getElementById('btnCloseModal'),
        btnConfirmAlgo: document.getElementById('btnConfirmAlgo'),

        // Past Scores & Battle Log Modal elements
        logModal: document.getElementById('logModal'),
        btnCloseLogModal: document.getElementById('btnCloseLogModal'),
        btnDoneLogModal: document.getElementById('btnDoneLogModal'),
        btnClearPastSessions: document.getElementById('btnClearPastSessions'),
        btnClearLogs: document.getElementById('btnClearLogs'),
        btnExportJson: document.getElementById('btnExportJson'),
        logStorageInfo: document.getElementById('logStorageInfo'),
        tabPastSessions: document.getElementById('tabPastSessions'),
        pastSessionsContainer: document.getElementById('pastSessionsContainer'),
        tabDiagnosis: document.getElementById('tabDiagnosis'),
        diagnosisGrid: document.getElementById('diagnosisGrid'),
        tabHistory: document.getElementById('tabHistory'),
        historyList: document.getElementById('historyList'),

        // AI Codex Modal elements
        codexModal: document.getElementById('codexModal'),
        codexParadeStrip: document.getElementById('codexParadeStrip'),
        codexTabDeepdive: document.getElementById('codexTabDeepdive'),
        codexTabCompare: document.getElementById('codexTabCompare'),
        codexTabRadio: document.getElementById('codexTabRadio'),
        codexTabPure: document.getElementById('codexTabPure'),
        codexTabArch: document.getElementById('codexTabArch'),
        btnCloseCodexModal: document.getElementById('btnCloseCodexModal'),
        btnDoneCodexModal: document.getElementById('btnDoneCodexModal'),

        toast: document.getElementById('toast')
      };

      this.populatePresetCatalog();
      this.bindEvents();
      this.rebuildRosterDOM();
      this.syncAll();

      // Notify user gently on startup if last exit's final scores were automatically saved!
      if (this.engine.sessionHistory && this.engine.sessionHistory.pastSessions.length > 0) {
        const last = this.engine.sessionHistory.pastSessions[0];
        this.showToast(`已自动存档上次退出战绩（共 ${last.gamesPlayed} 局），点顶部「🏆 以往战绩」即可查看`);
      }
    }

    bindEvents() {
      // Suite Switcher & Quick top buttons
      if (this.els.suiteSwitcher) {
        this.els.suiteSwitcher.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-suite]');
          if (!btn) return;
          this.switchSuite(btn.dataset.suite);
        });
      }
      if (this.els.btnQuickFFA) {
        this.els.btnQuickFFA.addEventListener('click', () => this.openSetupModal('ffa'));
      }
      if (this.els.btnQuickAlliance) {
        this.els.btnQuickAlliance.addEventListener('click', () => this.openSetupModal('alliance'));
      }
      if (this.els.btnOpenCodex) {
        this.els.btnOpenCodex.addEventListener('click', () => this.openCodexModal('deepdive'));
      }
      this.els.btnOpenSetup.addEventListener('click', () => this.openSetupModal(this.engine.mode));
      this.els.btnOpenPastScores.addEventListener('click', () => this.openLogModal('past'));

      // Pause & Speed controls
      this.els.btnPause.addEventListener('click', () => {
        this.engine.togglePause();
        this.syncControls();
      });

      this.els.btnFastForward.addEventListener('click', () => {
        const nextSpeed = this.engine.cycleSpeed();
        this.syncControls();
        this.showToast(`播放速度：${nextSpeed}x`);
      });

      this.els.speedPills.addEventListener('click', (e) => {
        const btn = e.target.closest('.speed-pill');
        if (!btn) return;
        this.engine.setSpeed(Number(btn.dataset.speed));
        this.syncControls();
      });

      this.els.btnNextGame.addEventListener('click', () => {
        this.engine.skipRound();
        this.syncAll();
      });

      this.els.btnResetMatch.addEventListener('click', () => {
        this.engine.startNewMatch(true);
        this.rebuildRosterDOM();
        this.syncAll();
        this.showToast('已将上一轮总比分归档至「以往战绩」，并开启新无尽赛');
      });

      this.els.btnSound.addEventListener('click', () => {
        const next = !TA.sound.enabled;
        TA.sound.setEnabled(next);
        this.els.btnSound.textContent = next ? '🔊 音效' : '🔇 静音';
        this.els.btnSound.classList.toggle('active-toggle', !next);
      });

      if (this.els.btnRadioOverlay) {
        this.els.btnRadioOverlay.addEventListener('click', () => {
          this.engine.showRadioOverlay = !this.engine.showRadioOverlay;
          this.syncControls();
          this.showToast(
            this.engine.showRadioOverlay
              ? '📡 已开启联盟加密电台协商可视化'
              : '📡 已隐藏电台协商气泡（底层电台通信仍正常运行）'
          );
        });
      }

      this.els.btnDebug.addEventListener('click', () => {
        this.engine.showDebug = !this.engine.showDebug;
        this.els.btnDebug.classList.toggle('active-toggle', this.engine.showDebug);
      });

      if (this.els.btnExportAIs) {
        this.els.btnExportAIs.addEventListener('click', () => this.exportAIBundle());
      }
      if (this.els.btnImportAIs && this.els.inputImportAIs) {
        this.els.btnImportAIs.addEventListener('click', () => {
          this.els.inputImportAIs.value = '';
          this.els.inputImportAIs.click();
        });
        this.els.inputImportAIs.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (file) this.importAIBundle(file);
        });
      }

      // Setup Modal events
      this.els.btnCloseSetupModal.addEventListener('click', () => this.closeSetupModal());
      this.els.btnCancelSetup.addEventListener('click', () => this.closeSetupModal());
      this.els.setupModal.addEventListener('click', (e) => {
        if (e.target === this.els.setupModal) this.closeSetupModal();
      });

      this.els.setupModal.querySelectorAll('[data-setup-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setupDraft.mode = btn.dataset.setupMode;
          this.setupDraft.selectedTankId = null;
          this.renderSetupModal();
        });
      });

      this.els.inputTankCount.addEventListener('input', () => {
        this.setupDraft.tankCount = Number(this.els.inputTankCount.value);
        this.renderSetupModal();
      });

      this.els.inputTeamCount.addEventListener('input', () => {
        const newK = Number(this.els.inputTeamCount.value);
        this.setupDraft.teamCount = newK;
        // Move tanks belonging to removed higher-numbered teams back to unassigned pool
        const validIds = new Set(C.ALLIANCE_PRESETS.slice(0, newK).map((t) => t.id));
        for (const id of Object.keys(this.setupDraft.assignments)) {
          const cur = this.setupDraft.assignments[id];
          if (cur && !validIds.has(cur)) {
            this.setupDraft.assignments[id] = '';
          }
        }
        this.renderSetupModal();
      });

      this.els.btnAutoEvenTeams.addEventListener('click', () => {
        const k = this.setupDraft.teamCount;
        const slice = C.TANK_POOL.slice(0, this.setupDraft.tankCount);
        const shuffled = slice.slice().sort(() => Math.random() - 0.5);
        shuffled.forEach((t, i) => {
          this.setupDraft.assignments[t.id] = C.ALLIANCE_PRESETS[i % k].id;
        });
        this.renderSetupModal();
      });

      this.els.btnAsymmetricDemo.addEventListener('click', () => {
        // Classic asymmetric example: 2 elite tanks vs rest!
        if (this.setupDraft.tankCount < 7) this.setupDraft.tankCount = 7;
        this.els.inputTankCount.value = String(this.setupDraft.tankCount);
        const slice = C.TANK_POOL.slice(0, this.setupDraft.tankCount);
        slice.forEach((t) => {
          if (t.id === 'gemini' || t.id === 'claude') {
            this.setupDraft.assignments[t.id] = 'team_1';
          } else {
            this.setupDraft.assignments[t.id] = 'team_2';
          }
        });
        this.renderSetupModal();
        this.showToast('已生成不对称对抗示例：2 强坦 vs 多坦围攻！');
      });

      this.els.btnUnassignAll.addEventListener('click', () => {
        for (const t of C.TANK_POOL) {
          this.setupDraft.assignments[t.id] = '';
        }
        this.renderSetupModal();
      });

      // Unassigned pool drop zone events
      this.bindDropZone(this.els.unassignedDropZone, () => '');

      this.els.btnConfirmSetup.addEventListener('click', () => this.confirmSetupModal());

      // Log & Past Scoreboard Modal events
      this.els.btnOpenLogs.addEventListener('click', () => this.openLogModal('diagnosis'));
      this.els.btnCloseLogModal.addEventListener('click', () => this.closeLogModal());
      this.els.btnDoneLogModal.addEventListener('click', () => this.closeLogModal());
      this.els.logModal.addEventListener('click', (e) => {
        if (e.target === this.els.logModal) this.closeLogModal();
      });

      this.els.logModal.querySelectorAll('.log-tab').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => this.switchLogTab(tabBtn.dataset.tab));
      });

      this.els.btnExportJson.addEventListener('click', () => {
        const json = this.engine.recorder.exportCompactJSON(this.engine.getActiveCompetitors());
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tank-arena-logs-${this.engine.recorder.records.length}games.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.showToast(`已导出 ${this.engine.recorder.records.length} 局轻量战报 JSON！`);
      });

      this.els.btnClearLogs.addEventListener('click', () => {
        this.engine.recorder.clear();
        this.renderLogModal();
        this.syncAll();
        this.showToast('已清空单局战报流水');
      });

      this.els.btnClearPastSessions.addEventListener('click', () => {
        this.engine.sessionHistory.clearHistory();
        this.renderLogModal();
        this.syncAll();
        this.showToast('已清空以往历史总战绩存档');
      });

      // AI Codex Modal events
      if (this.els.codexModal) {
        this.els.btnCloseCodexModal.addEventListener('click', () => this.closeCodexModal());
        this.els.btnDoneCodexModal.addEventListener('click', () => this.closeCodexModal());
        this.els.codexModal.addEventListener('click', (e) => {
          if (e.target === this.els.codexModal) this.closeCodexModal();
        });
        this.els.codexModal.querySelectorAll('[data-codex-tab]').forEach((btn) => {
          btn.addEventListener('click', () => this.switchCodexTab(btn.dataset.codexTab));
        });
      }

      // Keyboard shortcuts
      global.addEventListener('keydown', (e) => {
        const anyModalOpen =
          !this.els.algoModal.classList.contains('hidden') ||
          !this.els.logModal.classList.contains('hidden') ||
          !this.els.setupModal.classList.contains('hidden') ||
          (this.els.codexModal && !this.els.codexModal.classList.contains('hidden'));
        if (anyModalOpen) {
          if (e.key === 'Escape') {
            if (!this.els.algoModal.classList.contains('hidden')) this.closeModal();
            else if (this.els.codexModal && !this.els.codexModal.classList.contains('hidden')) this.closeCodexModal();
            else if (!this.els.setupModal.classList.contains('hidden')) this.closeSetupModal();
            else this.closeLogModal();
          }
          return;
        }
        if (e.code === 'Space') {
          e.preventDefault();
          this.engine.togglePause();
          this.syncControls();
        }
      });

      // Algorithm Modal events
      this.els.btnCloseModal.addEventListener('click', () => this.closeModal());
      this.els.btnCancelModal.addEventListener('click', () => this.closeModal());
      this.els.algoModal.addEventListener('click', (e) => {
        if (e.target === this.els.algoModal) this.closeModal();
      });

      this.els.presetSelect.addEventListener('change', () => {
        const key = this.els.presetSelect.value;
        if (!key) return;
        const catalogEntry = TA.Suites ? TA.Suites.getCatalogEntry(key) : null;
        if (catalogEntry) {
          this.els.algoCodeInput.value = catalogEntry.code;
          this.els.aiNameInput.value = catalogEntry.name;
          this.clearModalAlerts();
          this.showModalSuccess(`已载入真实 AI「${catalogEntry.name}」源码（${catalogEntry.lines} 行），点击「确定并植入算法」立即生效`);
          return;
        }
        this.els.algoCodeInput.value = TA.DefaultAIs.getPresetCode(key);
        this.clearModalAlerts();
        this.showModalSuccess('已载入内置策略模板，点击「确定并植入算法」立即生效');
      });

      this.els.btnCopyEvoPrompt.addEventListener('click', () => {
        if (this.editingPoolIndex === null) return;
        const comp = this.engine.allCompetitors[this.editingPoolIndex];
        const evoPrompt = this.engine.recorder.buildEvolutionPrompt(comp, 30);
        this.copyToClipboard(
          evoPrompt,
          `已复制「${comp.name}」的败因复盘与代码进化 Prompt！`
        );
      });

      this.els.btnCopyPrompt.addEventListener('click', () => {
        this.copyToClipboard(
          TA.Sandbox.getLLMPrompt('ffa'),
          '已复制混战通用出题 Prompt！发给任意 AI 即可生成代码'
        );
      });

      this.els.btnCopyAlliancePrompt.addEventListener('click', () => {
        this.copyToClipboard(
          TA.Sandbox.getLLMPrompt('alliance'),
          '已复制联盟团队专属 Prompt（含队友列表与传盾递枪接口）！'
        );
      });

      this.els.btnResetAlgo.addEventListener('click', () => {
        if (this.editingPoolIndex === null) return;
        this.engine.resetCompetitorToDefault(this.editingPoolIndex);
        const comp = this.engine.allCompetitors[this.editingPoolIndex];
        this.els.aiNameInput.value = comp.name;
        this.els.algoCodeInput.value = comp.code;
        this.els.presetSelect.value = '';
        this.els.modalAlgoStatus.textContent = '当前：内置默认算法';
        this.clearModalAlerts();
        this.showModalSuccess('已恢复默认算法并生效');
        this.rebuildRosterDOM();
        this.syncAll();
      });

      this.els.btnTestAlgo.addEventListener('click', () => {
        const res = TA.Sandbox.compile(this.els.algoCodeInput.value);
        this.clearModalAlerts();
        if (res.ok) {
          this.showModalSuccess('✓ 编译与模拟测试通过！返回值格式合法，可以安全植入。');
        } else {
          this.showModalError(res.error);
        }
      });

      this.els.btnConfirmAlgo.addEventListener('click', () => {
        if (this.editingPoolIndex === null) return;
        const name = this.els.aiNameInput.value;
        const code = this.els.algoCodeInput.value;
        const res = this.engine.setCompetitorAlgorithm(this.editingPoolIndex, name, code, true);
        this.clearModalAlerts();
        if (!res.ok) {
          this.showModalError(res.error);
          return;
        }
        const comp = this.engine.allCompetitors[this.editingPoolIndex];
        this.rebuildRosterDOM();
        this.syncAll();
        this.closeModal();
        this.showToast(`✓ 已成功为「${comp.name}」植入新算法！`);
      });

      this.els.algoCodeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const el = this.els.algoCodeInput;
          const start = el.selectionStart;
          const end = el.selectionEnd;
          el.value = el.value.substring(0, start) + '  ' + el.value.substring(end);
          el.selectionStart = el.selectionEnd = start + 2;
        }
      });
    }

    // ===== Mode & Alliance Drag-and-Drop Setup Modal =====
    openSetupModal(initialMode) {
      this.wasPausedBeforeModal = this.engine.paused;
      if (!this.engine.paused) {
        this.engine.paused = true;
        this.syncControls();
      }

      this.setupDraft.mode = initialMode || this.engine.mode;
      this.setupDraft.tankCount = this.engine.activeTankCount;
      this.setupDraft.teamCount = this.engine.teamCount;
      this.setupDraft.selectedTankId = null;
      this.setupDraft.assignments = {};
      this.setupDraft.tankNames = {};
      this.setupDraft.teamNames = this.engine.teams.map((t) => t.name);

      const validIds = new Set(C.ALLIANCE_PRESETS.slice(0, this.setupDraft.teamCount).map((t) => t.id));
      for (const comp of this.engine.allCompetitors) {
        this.setupDraft.tankNames[comp.id] = comp.name;
        this.setupDraft.assignments[comp.id] =
          comp.teamId && validIds.has(comp.teamId) ? comp.teamId : '';
      }

      this.els.inputTankCount.value = String(this.setupDraft.tankCount);
      this.els.inputTeamCount.value = String(this.setupDraft.teamCount);
      this.els.setupErrorBox.classList.add('hidden');

      this.renderSetupModal();
      this.els.setupModal.classList.remove('hidden');
    }

    closeSetupModal() {
      this.els.setupModal.classList.add('hidden');
      if (!this.wasPausedBeforeModal) {
        this.engine.paused = false;
        this.syncControls();
      }
    }

    renderSetupModal() {
      const d = this.setupDraft;
      const isAlliance = d.mode === 'alliance';
      const spec = C.getMazeSpecForTankCount(d.tankCount);

      // Tabs
      this.els.setupModal.querySelectorAll('[data-setup-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.setupMode === d.mode);
      });

      this.els.tankCountVal.textContent = String(d.tankCount);
      this.els.teamCountVal.textContent = String(d.teamCount);
      this.els.setupMazePreview.textContent = spec.label;

      this.els.teamCountControlGroup.classList.toggle('hidden', !isAlliance);
      this.els.allianceQuickBtns.classList.toggle('hidden', !isAlliance);
      this.els.ffaSetupPanel.classList.toggle('hidden', isAlliance);
      this.els.allianceSetupPanel.classList.toggle('hidden', !isAlliance);

      const activePool = this.engine.allCompetitors.slice(0, d.tankCount);

      if (!isAlliance) {
        // Render FFA tank name cards
        this.els.ffaTankGrid.innerHTML = '';
        for (const comp of activePool) {
          this.els.ffaTankGrid.appendChild(this.createTankChipElement(comp, false));
        }
        return;
      }

      // Render Alliance Top Unassigned Pool + Bottom K Team Drop Boxes
      this.els.unassignedTankList.innerHTML = '';
      let unassignedCount = 0;
      for (const comp of activePool) {
        const assignedTeam = d.assignments[comp.id] || '';
        if (!assignedTeam) {
          unassignedCount++;
          this.els.unassignedTankList.appendChild(this.createTankChipElement(comp, true));
        }
      }
      this.els.unassignedCountHint.textContent =
        unassignedCount > 0 ? `${unassignedCount} 辆待拖入队伍` : '全部坦克已分配进队伍 ✓';

      // Render K Team Boxes
      this.els.allianceTeamBoxes.innerHTML = '';
      for (let i = 0; i < d.teamCount; i++) {
        const preset = C.ALLIANCE_PRESETS[i];
        const members = activePool.filter((c) => d.assignments[c.id] === preset.id);

        const box = document.createElement('div');
        box.className = 'team-drop-box';
        box.style.background = preset.bgTint;
        box.style.borderColor = preset.flagColor;
        box.dataset.teamId = preset.id;

        box.innerHTML = `
          <div class="team-box-header">
            <div class="diag-id-group">
              <span class="team-flag-badge" style="background:${preset.flagColor}">⚑</span>
              <input type="text" class="team-name-edit" maxlength="12" value="${this.escapeHtml(d.teamNames[i] || preset.name)}" data-team-idx="${i}" />
            </div>
            <span class="team-member-count" style="color:${preset.darkColor}">${members.length} 辆坦克</span>
          </div>
          <div class="draggable-tank-list team-member-list"></div>
        `;

        const nameInput = box.querySelector('.team-name-edit');
        nameInput.addEventListener('input', () => {
          d.teamNames[i] = nameInput.value;
        });
        nameInput.addEventListener('click', (e) => e.stopPropagation());

        const memberList = box.querySelector('.team-member-list');
        if (members.length === 0) {
          const hint = document.createElement('div');
          hint.className = 'team-box-empty-hint';
          hint.textContent = '将上方坦克拖入此框（或选中坦克后点此框）';
          memberList.appendChild(hint);
        } else {
          for (const m of members) {
            memberList.appendChild(this.createTankChipElement(m, true, preset.flagColor));
          }
        }

        this.bindDropZone(box, () => preset.id);
        this.els.allianceTeamBoxes.appendChild(box);
      }
    }

    createTankChipElement(comp, draggable, flagColor = null) {
      const d = this.setupDraft;
      const chip = document.createElement('div');
      chip.className = 'tank-chip' + (d.selectedTankId === comp.id ? ' selected-chip' : '');
      chip.dataset.tankId = comp.id;
      if (draggable) {
        chip.draggable = true;
      }

      const curName = d.tankNames[comp.id] || comp.name;
      chip.innerHTML = `
        <span class="score-row-icon">${TA.createTankSVG(comp.color, comp.darkColor, comp.lightColor, 20, 24, flagColor)}</span>
        <input type="text" class="chip-name-input" maxlength="14" value="${this.escapeHtml(curName)}" title="自定义坦克名称" />
        <button type="button" class="chip-algo-btn" title="给这辆坦克植入算法">算法</button>
      `;

      const nameInput = chip.querySelector('.chip-name-input');
      nameInput.addEventListener('input', () => {
        d.tankNames[comp.id] = nameInput.value;
      });
      nameInput.addEventListener('click', (e) => e.stopPropagation());
      nameInput.addEventListener('mousedown', (e) => e.stopPropagation());

      const algoBtn = chip.querySelector('.chip-algo-btn');
      algoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.els.setupModal.classList.add('hidden');
        this.openModal(comp.index);
      });

      if (draggable) {
        chip.addEventListener('dragstart', (e) => {
          chip.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', comp.id);
        });
        chip.addEventListener('dragend', () => {
          chip.classList.remove('dragging');
        });
        // Click-to-select support for trackpads / quick assignment
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          d.selectedTankId = d.selectedTankId === comp.id ? null : comp.id;
          this.renderSetupModal();
        });
      }

      return chip;
    }

    bindDropZone(zoneEl, getTargetTeamId) {
      zoneEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        zoneEl.classList.add('drag-over');
      });
      zoneEl.addEventListener('dragleave', () => {
        zoneEl.classList.remove('drag-over');
      });
      zoneEl.addEventListener('drop', (e) => {
        e.preventDefault();
        zoneEl.classList.remove('drag-over');
        const tankId = e.dataTransfer.getData('text/plain');
        if (!tankId) return;
        this.setupDraft.assignments[tankId] = getTargetTeamId();
        this.setupDraft.selectedTankId = null;
        this.renderSetupModal();
      });
      // Click-to-drop when a tank chip is selected
      zoneEl.addEventListener('click', () => {
        if (!this.setupDraft.selectedTankId) return;
        this.setupDraft.assignments[this.setupDraft.selectedTankId] = getTargetTeamId();
        this.setupDraft.selectedTankId = null;
        this.renderSetupModal();
      });
    }

    confirmSetupModal() {
      const d = this.setupDraft;
      this.els.setupErrorBox.classList.add('hidden');

      if (d.mode === 'alliance') {
        const activePool = this.engine.allCompetitors.slice(0, d.tankCount);
        const validTeamIds = C.ALLIANCE_PRESETS.slice(0, d.teamCount).map((t) => t.id);
        const nonEmptyTeams = validTeamIds.filter((tid) =>
          activePool.some((c) => d.assignments[c.id] === tid)
        );
        if (nonEmptyTeams.length < 2) {
          this.els.setupErrorBox.textContent =
            '联盟模式至少需要 2 支队伍各自拥有至少 1 辆坦克！请将坦克拖入不同的队伍框中。';
          this.els.setupErrorBox.classList.remove('hidden');
          return;
        }
      }

      this.engine.applyArenaSetup({
        mode: d.mode,
        activeTankCount: d.tankCount,
        teamCount: d.teamCount,
        teamNames: d.teamNames,
        tankNames: d.tankNames,
        assignments: d.assignments
      });

      this.rebuildRosterDOM();
      this.syncAll();
      this.wasPausedBeforeModal = false;
      this.closeSetupModal();

      const activeCount = this.engine.getActiveCompetitors().length;
      if (this.engine.mode === 'alliance') {
        const tCount = this.engine.getActiveTeams().length;
        this.showToast(`🚩 联盟模式已开战：${tCount} 支联盟共 ${activeCount} 辆坦克（开局全员护盾 · 道具自动互传）`);
      } else {
        this.showToast(`⚔ 混战模式已开战：${activeCount} 辆坦克 (${this.engine.mazeSpec.label})`);
      }
    }

    // ===== Rebuild Right SCORE List & Bottom Clickable Tank Icons =====
    rebuildRosterDOM() {
      const activeComps = this.engine.getActiveCompetitors();
      const isAlliance = this.engine.mode === 'alliance';

      // 1. Right SCORE panel: Teams in Alliance mode, Individual Tanks in FFA mode
      this.els.scoreList.innerHTML = '';
      if (isAlliance) {
        const teams = this.engine.getActiveTeams();
        for (const tm of teams) {
          const row = document.createElement('div');
          row.className = 'score-row';
          row.dataset.teamId = tm.id;
          row.innerHTML = `
            <span class="score-row-icon"><span class="team-flag-badge" style="background:${tm.flagColor}">⚑</span></span>
            <span class="score-row-name" style="color:${tm.darkColor}">${this.escapeHtml(tm.name)}</span>
            <span class="score-row-ko">0/0 · K0</span>
            <span class="score-row-pts">0</span>
          `;
          this.els.scoreList.appendChild(row);
        }
      } else {
        for (const comp of activeComps) {
          const row = document.createElement('div');
          row.className = 'score-row';
          row.dataset.poolIndex = comp.index;
          row.innerHTML = `
            <span class="score-row-icon">${TA.createTankSVG(comp.color, comp.darkColor, comp.lightColor, 17, 21)}</span>
            <span class="score-row-name" style="color:${comp.darkColor}">${this.escapeHtml(comp.name)}</span>
            <span class="score-row-ko">K0</span>
            <span class="score-row-pts">0</span>
          `;
          this.els.scoreList.appendChild(row);
        }
      }

      // 2. Bottom Bar:
      //    - In Alliance mode: ONLY renders Team Flags + Team Scores (clean, zero tank clutter!)
      //    - In FFA mode: renders participating Tank Icons + Tank Scores
      this.els.aiRoster.innerHTML = '';

      if (isAlliance) {
        const teams = this.engine.getActiveTeams();
        this.els.aiRoster.classList.remove('dense');
        for (const tm of teams) {
          const members = activeComps.filter((c) => c.teamId === tm.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ai-slot';
          btn.dataset.teamId = tm.id;
          btn.title = `点击查看/植入「${tm.name}」队内坦克 (${members.map((m) => m.name).join(', ')}) 的算法`;
          btn.innerHTML = `
            <div class="ai-slot-top">
              <span class="ai-slot-icon">${TA.createTeamFlagSVG(tm.flagColor, tm.darkColor, 44, 50)}</span>
              <span class="ai-slot-score">0</span>
            </div>
            <div class="ai-slot-name-row">
              <span class="ai-slot-name" style="color:${tm.darkColor}">${this.escapeHtml(tm.name)}</span>
            </div>
          `;
          btn.addEventListener('click', () => {
            if (members.length > 0) {
              this.openModal(members[0].index);
            } else {
              this.openSetupModal('alliance');
            }
          });
          this.els.aiRoster.appendChild(btn);
        }
        return;
      }

      const dense = activeComps.length > 6;
      this.els.aiRoster.classList.toggle('dense', dense);
      const iconW = dense ? 26 : 35;
      const iconH = dense ? 32 : 43;

      for (const comp of activeComps) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ai-slot';
        btn.dataset.poolIndex = comp.index;
        btn.title = `点击为 ${comp.name} 植入或编辑算法`;
        btn.innerHTML = `
          <div class="ai-slot-top">
            <span class="ai-slot-icon">${TA.createTankSVG(comp.color, comp.darkColor, comp.lightColor, iconW, iconH)}</span>
            <span class="ai-slot-score">0</span>
          </div>
          <div class="ai-slot-name-row">
            <span class="ai-slot-name" style="color:${comp.darkColor}">${this.escapeHtml(comp.name)}</span>
            <span class="ai-badge hidden"></span>
          </div>
        `;
        btn.addEventListener('click', () => this.openModal(comp.index));
        this.els.aiRoster.appendChild(btn);
      }
    }

    // ===== Algorithm Injection Modal =====
    openModal(poolIndex) {
      const comp = this.engine.allCompetitors[poolIndex];
      if (!comp) return;

      this.editingPoolIndex = poolIndex;
      this.wasPausedBeforeModal = this.engine.paused;
      if (!this.engine.paused) {
        this.engine.paused = true;
        this.syncControls();
      }

      const team = this.engine.mode === 'alliance' ? this.engine.getTeamById(comp.teamId) : null;

      // Render quick team-member switcher bar in Alliance mode
      if (this.els.modalTeamMemberBar) {
        if (team) {
          const teamMembers = this.engine
            .getActiveCompetitors()
            .filter((c) => c.teamId === team.id);
          this.els.modalTeamMemberBar.innerHTML =
            `<span style="color:${team.darkColor}">🚩 ${this.escapeHtml(team.name)} 队内坦克切换：</span>` +
            teamMembers
              .map(
                (m) =>
                  `<button type="button" class="member-switch-pill ${m.index === poolIndex ? 'active' : ''}" data-switch-pool="${m.index}">
                    <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${m.color}"></span>
                    ${this.escapeHtml(m.name)}
                  </button>`
              )
              .join('');
          this.els.modalTeamMemberBar.querySelectorAll('[data-switch-pool]').forEach((b) => {
            b.addEventListener('click', () => this.openModal(Number(b.dataset.switchPool)));
          });
          this.els.modalTeamMemberBar.classList.remove('hidden');
        } else {
          this.els.modalTeamMemberBar.classList.add('hidden');
          this.els.modalTeamMemberBar.innerHTML = '';
        }
      }

      this.els.modalTankIcon.innerHTML = TA.createTankSVG(
        comp.color,
        comp.darkColor,
        comp.lightColor,
        32,
        38,
        team ? team.flagColor : null
      );
      this.els.modalTitle.textContent = `植入算法 — ${comp.name}${team ? ' [' + team.name + ']' : ''}`;
      this.els.modalTitle.style.color = comp.darkColor;
      this.els.aiNameInput.value = comp.name;
      this.els.algoCodeInput.value = comp.code;
      this.els.presetSelect.value = '';
      this.els.modalAlgoStatus.textContent = comp.isCustom
        ? '当前：已植入你魔改的自定义算法'
        : comp.isCurated
        ? `当前：精选真实大模型算法 (${comp.suiteProfile ? comp.suiteProfile.lines : comp.code.split('\n').length} 行)`
        : '当前：内置默认算法';

      // Render architectural profile banner if this tank has curated AI metadata!
      if (this.els.modalProfileBanner) {
        const prof = comp.suiteProfile;
        if (prof) {
          const tagsHtml = (prof.tags || [])
            .map((t) => `<span class="profile-tag">${this.escapeHtml(t)}</span>`)
            .join('');
          this.els.modalProfileBanner.innerHTML = `
            <div class="profile-top-row">
              <span class="profile-role">🧠 ${this.escapeHtml(prof.role)}</span>
              <span class="profile-meta-pill">${prof.lines} 行纯 JS · 支持直接修改热生效</span>
            </div>
            <div class="profile-tags">${tagsHtml}</div>
            <div class="profile-desc">${this.escapeHtml(prof.summary)}</div>
            <div class="profile-pros-cons">
              <div class="profile-pros"><strong>✓ 架构亮点：</strong>${this.escapeHtml(prof.strengths)}</div>
              <div class="profile-cons"><strong>△ 策略权衡：</strong>${this.escapeHtml(prof.tradeoff)}</div>
            </div>
          `;
          this.els.modalProfileBanner.classList.remove('hidden');
        } else {
          this.els.modalProfileBanner.classList.add('hidden');
          this.els.modalProfileBanner.innerHTML = '';
        }
      }

      this.clearModalAlerts();
      if (comp.lastError) {
        this.showModalError(`上次运行异常: ${comp.lastError}`);
      }

      this.els.algoModal.classList.remove('hidden');
      setTimeout(() => this.els.algoCodeInput.focus(), 40);
    }

    closeModal() {
      this.els.algoModal.classList.add('hidden');
      this.editingPoolIndex = null;
      if (!this.wasPausedBeforeModal) {
        this.engine.paused = false;
        this.syncControls();
      }
    }

    clearModalAlerts() {
      this.els.algoErrorBox.classList.add('hidden');
      this.els.algoErrorBox.textContent = '';
      this.els.algoSuccessBox.classList.add('hidden');
      this.els.algoSuccessBox.textContent = '';
    }

    showModalError(msg) {
      this.els.algoErrorBox.textContent = msg;
      this.els.algoErrorBox.classList.remove('hidden');
    }

    showModalSuccess(msg) {
      this.els.algoSuccessBox.textContent = msg;
      this.els.algoSuccessBox.classList.remove('hidden');
    }

    // ===== Past Sessions Scoreboard & Battle Log Modal =====
    openLogModal(defaultTab = 'past') {
      this.wasPausedBeforeModal = this.engine.paused;
      if (!this.engine.paused) {
        this.engine.paused = true;
        this.syncControls();
      }
      this.switchLogTab(defaultTab);
      this.renderLogModal();
      this.els.logModal.classList.remove('hidden');
    }

    switchLogTab(which) {
      this.els.logModal.querySelectorAll('.log-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === which);
      });
      this.els.tabPastSessions.classList.toggle('hidden', which !== 'past');
      this.els.tabDiagnosis.classList.toggle('hidden', which !== 'diagnosis');
      this.els.tabHistory.classList.toggle('hidden', which !== 'history');
    }

    closeLogModal() {
      this.els.logModal.classList.add('hidden');
      if (!this.wasPausedBeforeModal) {
        this.engine.paused = false;
        this.syncControls();
      }
    }

    renderLogModal() {
      const recorder = this.engine.recorder;
      const pastList = this.engine.sessionHistory ? this.engine.sessionHistory.pastSessions : [];
      const total = recorder.records.length;
      const approxKB = (JSON.stringify(recorder.records).length / 1024).toFixed(1);
      this.els.logStorageInfo.textContent = `已存档 ${pastList.length} 次以往总战绩 · 单局流水 ${total} 局 (${approxKB} KB)`;

      // 1. Render Past Exit Sessions Scoreboard
      this.els.pastSessionsContainer.innerHTML = '';

      // Show current live session preview card at top
      const curSnap = this.engine.sessionHistory.buildSnapshot(this.engine);
      if (curSnap.gamesPlayed > 0 || curSnap.hasAnyScore) {
        this.els.pastSessionsContainer.appendChild(
          this.buildSessionCardDOM(curSnap, 'live', '🟢 当前进行中战局（退出/刷新网页时将自动存档最终比分）')
        );
      }

      if (pastList.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'history-empty';
        empty.innerHTML =
          '暂无以往退出存档。<br/>每次打完至少 1 局后<strong>关闭网页、刷新网页、切换模式或点击重置</strong>，系统都会自动把当次所有坦克/联盟的最终总比分保存在这里！';
        this.els.pastSessionsContainer.appendChild(empty);
      } else {
        pastList.forEach((sess, idx) => {
          const tagTitle =
            idx === 0
              ? '⭐ 上一次退出/结束时的最终总比分'
              : `历史场次存档 #${pastList.length - idx}`;
          this.els.pastSessionsContainer.appendChild(
            this.buildSessionCardDOM(sess, idx === 0 ? 'latest' : 'normal', tagTitle)
          );
        });
      }

      // 2. Render Active AI Failure-Diagnosis Cards
      this.els.diagnosisGrid.innerHTML = '';
      for (const comp of this.engine.getActiveCompetitors()) {
        const s = recorder.getAISummary(comp.id, 50);
        const topCauses = s.sortedCauses.slice(0, 3);
        const causesHtml =
          topCauses.length > 0
            ? topCauses
                .map(
                  (c) => `
                <div class="diag-cause-row ${c.cause.startsWith('self_') ? 'self-kill' : ''}">
                  <span>• ${this.escapeHtml(c.label)}</span>
                  <span>${c.count}次 (${c.pct}%)</span>
                </div>`
                )
                .join('')
            : `<div class="diag-cause-row"><span>暂无败因数据（多跑几局即可诊断）</span></div>`;

        const card = document.createElement('div');
        card.className = 'diag-card';
        card.innerHTML = `
          <div class="diag-card-head">
            <div class="diag-id-group">
              ${TA.createTankSVG(comp.color, comp.darkColor, comp.lightColor, 20, 24)}
              <span class="diag-name" style="color:${comp.darkColor}">${this.escapeHtml(comp.name)}</span>
            </div>
            <span class="diag-winrate">胜率 ${s.winRate}%</span>
          </div>
          <div class="diag-metrics">
            <div class="diag-metric"><b>${s.wins}胜/${s.games}局</b><span>战绩</span></div>
            <div class="diag-metric"><b>${s.selfKillRate}%</b><span>自杀率</span></div>
            <div class="diag-metric"><b>${s.avgAliveT}s</b><span>均存活</span></div>
            <div class="diag-metric"><b>${s.kills}</b><span>总击杀</span></div>
            <div class="diag-metric"><b>${s.deadEndDeaths}</b><span>死胡同死</span></div>
            <div class="diag-metric"><b>${comp.transfers || 0}</b><span>传道具数</span></div>
          </div>
          <div class="diag-causes">${causesHtml}</div>
          <div class="diag-actions">
            <button type="button" class="diag-btn" data-evo-pool="${comp.index}">🧬 复制败因进化 Prompt</button>
            <button type="button" class="diag-btn secondary" data-edit-pool="${comp.index}">改代码</button>
          </div>
        `;
        this.els.diagnosisGrid.appendChild(card);
      }

      this.els.diagnosisGrid.querySelectorAll('[data-evo-pool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pIdx = Number(btn.dataset.evoPool);
          const comp = this.engine.allCompetitors[pIdx];
          const prompt = recorder.buildEvolutionPrompt(comp, 30);
          this.copyToClipboard(
            prompt,
            `已复制「${comp.name}」的败因复盘 Prompt！`
          );
        });
      });

      this.els.diagnosisGrid.querySelectorAll('[data-edit-pool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pIdx = Number(btn.dataset.editPool);
          this.els.logModal.classList.add('hidden');
          this.openModal(pIdx);
        });
      });

      // 3. Render Per-Game History
      this.els.historyList.innerHTML = '';
      if (total === 0) {
        this.els.historyList.innerHTML = `<div class="history-empty">暂无单局记录，快进几局即可查看击杀、自杀与道具传送流水！</div>`;
        return;
      }

      const recent = recorder.records.slice(-60).reverse();
      for (const r of recent) {
        const row = document.createElement('div');
        row.className = 'history-row';

        let badgeClass = r.res;
        let outcomeText = '本局作废 (超时)';
        if (r.res === 'win') {
          if (Array.isArray(r.win)) {
            const names = r.win.map((id) => (r.p[id] && r.p[id].name) || id).join(', ');
            outcomeText = `获胜队伍成员: ${names}`;
          } else {
            const wName = (r.p[r.win] && r.p[r.win].name) || r.win;
            outcomeText = `胜者: ${wName} (+1)`;
          }
        } else if (r.res === 'draw') {
          outcomeText = '同归于尽 · 无赢家 (+0)';
        }

        const keyEvents = (r.ev || []).filter(
          (e) => e.ev === 'kill' || e.ev === 'self' || e.ev === 'ff' || e.ev === 'pass'
        );
        const chipsHtml =
          keyEvents.length > 0
            ? keyEvents
                .map((e) => {
                  const vName = (r.p[e.v] && r.p[e.v].name) || e.v;
                  const aName = (r.p[e.a] && r.p[e.a].name) || e.a;
                  if (e.ev === 'pass') {
                    return `<span class="ev-chip pass">${e.t}s ⚡ ${this.escapeHtml(aName)} 传[${this.escapeHtml(e.w)}]→${this.escapeHtml(vName)}</span>`;
                  }
                  const label = recorder.getCauseLabel(e.c);
                  if (e.ev === 'self') {
                    return `<span class="ev-chip self">${e.t}s ${this.escapeHtml(vName)} [${this.escapeHtml(label)}]</span>`;
                  }
                  if (e.ev === 'ff') {
                    return `<span class="ev-chip self">${e.t}s ${this.escapeHtml(aName)} 误伤队友 ${this.escapeHtml(vName)} [${this.escapeHtml(label)}]</span>`;
                  }
                  const bTag = e.b > 0 ? ` 弹墙${e.b}次` : '';
                  return `<span class="ev-chip">${e.t}s ${this.escapeHtml(aName)}→${this.escapeHtml(vName)} (${this.escapeHtml(e.w)}${bTag})</span>`;
                })
                .join('')
            : `<span class="ev-chip">本局无击杀记录</span>`;

        row.innerHTML = `
          <div class="history-row-top">
            <span>Game #${r.g} · 时长 ${r.dur}s</span>
            <span class="history-badge ${badgeClass}">${this.escapeHtml(outcomeText)}</span>
          </div>
          <div class="history-events">${chipsHtml}</div>
        `;
        this.els.historyList.appendChild(row);
      }
    }

    buildSessionCardDOM(sess, styleType, titleText) {
      const card = document.createElement('div');
      card.className =
        'session-card' +
        (styleType === 'latest' ? ' latest-exit' : styleType === 'live' ? ' live-current' : '');

      const timeStr = new Date(sess.endedAt || sess.startedAt).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      const modeStr = sess.mode === 'alliance' ? '🚩 联盟模式' : '⚔ 自由混战';
      const tagCls = styleType === 'latest' ? 'amber' : styleType === 'live' ? 'green' : '';

      let pillsHtml = '';
      if (sess.mode === 'alliance' && Array.isArray(sess.teams) && sess.teams.length > 0) {
        const sortedTeams = [...sess.teams].sort((a, b) => b.score - a.score || b.kos - a.kos);
        pillsHtml = sortedTeams
          .map((tm) => {
            const memNames = (tm.members || []).map((m) => m.name).join(', ');
            return `
              <div class="session-score-pill">
                <span class="team-flag-badge" style="background:${tm.flagColor}">⚑</span>
                <div>
                  <div style="color:${tm.flagColor}">${this.escapeHtml(tm.name)} <small style="color:#666">(${this.escapeHtml(memNames)})</small></div>
                  <small style="color:#78754e">击杀 K${tm.kos || 0}</small>
                </div>
                <span class="pts">${tm.score} 分</span>
              </div>
            `;
          })
          .join('');
      } else {
        const sortedTanks = [...(sess.tanks || [])].sort((a, b) => b.score - a.score || b.kos - a.kos);
        pillsHtml = sortedTanks
          .map(
            (t) => `
            <div class="session-score-pill">
              <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.color}"></span>
              <span style="color:${t.darkColor || t.color}">${this.escapeHtml(t.name)}</span>
              <small style="color:#78754e">K${t.kos || 0}</small>
              <span class="pts">${t.score}</span>
            </div>
          `
          )
          .join('');
      }

      card.innerHTML = `
        <div class="session-card-head">
          <div>
            <span class="session-tag ${tagCls}">${this.escapeHtml(titleText)}</span>
            <strong style="margin-left:8px;font-size:13px">${modeStr} · 共打 ${sess.gamesPlayed} 局</strong>
          </div>
          <span style="font-size:12px;color:#6b6844;font-weight:700">记录时间: ${this.escapeHtml(timeStr)}</span>
        </div>
        <div class="session-scores-row">${pillsHtml}</div>
      `;
      return card;
    }

    copyToClipboard(text, successMsg) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => this.showToast(successMsg || '已复制到剪贴板！'),
          () => this.fallbackCopy(text, successMsg)
        );
      } else {
        this.fallbackCopy(text, successMsg);
      }
    }

    fallbackCopy(text, successMsg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        this.showToast(successMsg || '已复制到剪贴板！');
      } catch (_) {
        this.showToast('复制失败，请手动复制');
      }
      document.body.removeChild(ta);
    }

    showBanner(info) {
      if (!info) {
        this.els.roundBanner.classList.add('hidden');
        return;
      }
      this.els.bannerTitle.textContent = info.title;
      this.els.bannerTitle.style.borderBottom = `4px solid ${info.color || '#fbfab6'}`;
      this.els.bannerSub.textContent = info.sub || '';
      this.els.roundBanner.classList.remove('hidden');
    }

    syncTimer() {
      const limit = this.engine.roundTimeLimit || C.FFA_TIME_LIMIT;
      const t = Math.min(this.engine.roundTime, limit);
      const mins = Math.floor(t / 60);
      const secs = Math.floor(t % 60);
      const tenths = Math.floor((t * 10) % 10);
      const secStr = secs < 10 ? `0${secs}` : `${secs}`;
      this.els.timerDisplay.textContent = `${mins}:${secStr}.${tenths}`;
      this.els.timerDisplay.classList.toggle('warning', limit - t <= 15);
    }

    syncControls() {
      const paused = this.engine.paused;
      this.els.pauseIcon.textContent = paused ? '▶' : '⏸';
      this.els.pauseText.textContent = paused ? '继续' : '暂停';
      this.els.pausedBadge.classList.toggle('hidden', !paused);

      this.els.ffLabel.textContent = `${this.engine.speed}x`;
      this.els.speedPills.querySelectorAll('.speed-pill').forEach((pill) => {
        pill.classList.toggle('active', Number(pill.dataset.speed) === this.engine.speed);
      });

      if (this.els.btnSound) {
        const sndOn = !!(TA.sound && TA.sound.enabled);
        this.els.btnSound.textContent = sndOn ? '🔊 音效' : '🔇 静音';
        this.els.btnSound.classList.toggle('active-toggle', !sndOn);
      }

      if (this.els.btnRadioOverlay) {
        const isAlli = this.engine.mode === 'alliance';
        this.els.btnRadioOverlay.classList.toggle('active-toggle', isAlli && !!this.engine.showRadioOverlay);
        this.els.btnRadioOverlay.style.opacity = isAlli ? '1' : '0.45';
      }
    }

    syncAll() {
      const isAlliance = this.engine.mode === 'alliance';
      const activeComps = this.engine.getActiveCompetitors();
      const activeTeams = isAlliance ? this.engine.getActiveTeams() : [];

      if (this.els.suiteSwitcher) {
        this.els.suiteSwitcher.querySelectorAll('[data-suite]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.suite === this.engine.activeSuiteId);
        });
      }
      if (this.els.btnQuickFFA) this.els.btnQuickFFA.classList.toggle('active', !isAlliance);
      if (this.els.btnQuickAlliance) this.els.btnQuickAlliance.classList.toggle('active', isAlliance);
      this.els.metaRuleLabel.textContent = isAlliance ? 'ALLIANCE' : 'WIN+1 DRAW 0';
      this.els.metaModeLabel.textContent = isAlliance
        ? `${activeTeams.length} Teams (${activeComps.length} Tanks)`
        : `Free-for-all (${activeComps.length})`;
      this.els.gameCounter.textContent = `game #${this.engine.currentGame} · ∞`;

      this.els.scorePanelTitle.textContent = isAlliance ? 'TEAM SCORE' : 'SCORE';
      this.els.bottomModeTitle.textContent = isAlliance ? 'ALLIANCE SCORE' : 'TOTAL SCORE';
      if (this.els.bottomActionTip) {
        this.els.bottomActionTip.textContent = isAlliance ? '点队旗管理算法' : '点坦克植入算法';
      }
      this.els.bottomGamesLabel.textContent =
        this.engine.completedGames > 0
          ? `GAMES 1-${this.engine.completedGames} (∞)`
          : `GAMES ∞`;

      const spec = this.engine.mazeSpec || C.getMazeSpecForTankCount(activeComps.length);
      this.els.mazeSpecLabel.textContent = `${spec.cols}×${spec.rows}`;
      this.els.timeoutLimitLabel.textContent = isAlliance ? '5:00.0' : '2:00.0';
      this.els.drawVoidCounter.textContent = `${this.engine.drawGames || 0} / ${this.engine.voidGames || 0}`;
      this.els.rosterSummaryLabel.textContent = isAlliance
        ? `${activeTeams.length}队${activeComps.length}坦联盟`
        : `${activeComps.length}坦混战`;
      this.els.legendTeamHint.textContent = isAlliance ? '⚡支持秒传队友' : '';

      if (this.els.recordedCount && this.engine.recorder) {
        this.els.recordedCount.textContent = String(this.engine.recorder.records.length);
      }
      if (this.els.pastSessionBadge && this.engine.sessionHistory) {
        this.els.pastSessionBadge.textContent = String(this.engine.sessionHistory.pastSessions.length);
      }

      // Sync Right SCORE Panel
      if (isAlliance) {
        const rows = this.els.scoreList.querySelectorAll('.score-row');
        if (rows.length !== activeTeams.length) {
          this.rebuildRosterDOM();
        }
        this.els.scoreList.querySelectorAll('.score-row').forEach((row) => {
          const tid = row.dataset.teamId;
          const tm = this.engine.getTeamById(tid);
          if (!tm) return;
          const teamTanks = this.engine.tanks.filter((t) => t.teamId === tid);
          const aliveCnt = teamTanks.filter((t) => t.alive).length;
          row.classList.toggle('dead', teamTanks.length > 0 && aliveCnt === 0);
          row.querySelector('.score-row-name').textContent = tm.name;
          row.querySelector('.score-row-ko').textContent = `${aliveCnt}/${teamTanks.length} · K${tm.kos}`;
          row.querySelector('.score-row-pts').textContent = String(tm.score);
        });
      } else {
        const rows = this.els.scoreList.querySelectorAll('.score-row');
        if (rows.length !== activeComps.length) {
          this.rebuildRosterDOM();
        }
        this.els.scoreList.querySelectorAll('.score-row').forEach((row) => {
          const pIdx = Number(row.dataset.poolIndex);
          const comp = this.engine.allCompetitors[pIdx];
          const liveTank = this.engine.tanks.find((t) => t.poolIndex === pIdx);
          if (!comp) return;
          row.classList.toggle('dead', !!(liveTank && !liveTank.alive));
          row.querySelector('.score-row-name').textContent = comp.name;
          row.querySelector('.score-row-ko').textContent = `K${comp.kos}`;
          row.querySelector('.score-row-pts').textContent = String(comp.score);
        });
      }

      // Sync Bottom Bar (Team Flags + Team Scores in Alliance mode; Tank Icons + Scores in FFA mode)
      if (isAlliance) {
        const slots = this.els.aiRoster.querySelectorAll('.ai-slot[data-team-id]');
        if (slots.length !== activeTeams.length) {
          this.rebuildRosterDOM();
        }
        this.els.aiRoster.querySelectorAll('.ai-slot[data-team-id]').forEach((slot) => {
          const tid = slot.dataset.teamId;
          const tm = this.engine.getTeamById(tid);
          if (!tm) return;
          slot.querySelector('.ai-slot-score').textContent = String(tm.score);
          slot.querySelector('.ai-slot-name').textContent = tm.name;
        });
      } else {
        const slots = this.els.aiRoster.querySelectorAll('.ai-slot[data-pool-index]');
        if (slots.length !== activeComps.length) {
          this.rebuildRosterDOM();
        }
        this.els.aiRoster.querySelectorAll('.ai-slot[data-pool-index]').forEach((slot) => {
          const pIdx = Number(slot.dataset.poolIndex);
          const comp = this.engine.allCompetitors[pIdx];
          if (!comp) return;
          slot.querySelector('.ai-slot-score').textContent = String(comp.score);
          slot.querySelector('.ai-slot-name').textContent = comp.name;

          const badge = slot.querySelector('.ai-badge');
          if (comp.lastError) {
            badge.textContent = 'ERR';
            badge.className = 'ai-badge error';
          } else if (comp.isCustom) {
            badge.textContent = '已植入';
            badge.className = 'ai-badge custom';
          } else {
            badge.className = 'ai-badge hidden';
            badge.textContent = '';
          }
        });
      }

      this.syncControls();
      this.syncTimer();
    }

    populatePresetCatalog() {
      if (!this.els.presetSelect || !TA.Suites || !TA.Suites.catalog) return;
      const sel = this.els.presetSelect;
      const existingBuiltins = Array.from(sel.querySelectorAll('option')).filter((o) => o.value);
      sel.innerHTML = '<option value="">-- 一键切换全部 21 个真实 AI / 内置预设 --</option>';

      const groups = {};
      for (const item of TA.Suites.catalog) {
        if (!groups[item.group]) groups[item.group] = [];
        groups[item.group].push(item);
      }

      for (const groupLabel of Object.keys(groups)) {
        const og = document.createElement('optgroup');
        og.label = groupLabel;
        for (const item of groups[groupLabel]) {
          const opt = document.createElement('option');
          opt.value = item.catalogKey;
          opt.textContent = `${item.name} — ${item.role} (${item.lines}行)`;
          og.appendChild(opt);
        }
        sel.appendChild(og);
      }

      const builtinOg = document.createElement('optgroup');
      builtinOg.label = '⚙ 引擎内置基础模板';
      for (const opt of existingBuiltins) {
        builtinOg.appendChild(opt);
      }
      sel.appendChild(builtinOg);
    }

    switchSuite(suiteId) {
      if (!TA.Suites) return;
      const suite = TA.Suites.getById(suiteId);
      if (!suite) return;
      this.engine.loadSuite(suite.id, { commitPrevious: true, startMatch: true, saveConfig: false });
      this.rebuildRosterDOM();
      this.syncAll();
      this.showToast(`已切换至「${suite.title}」— 立即开战！`);
    }

    openCodexModal(defaultTab = 'deepdive') {
      if (!this.els.codexModal) return;
      this.wasPausedBeforeModal = this.engine.paused;
      if (!this.engine.paused) {
        this.engine.paused = true;
        this.syncControls();
      }
      this.renderCodexModal();
      this.switchCodexTab(defaultTab);
      this.els.codexModal.classList.remove('hidden');
      if (TA.Academy) TA.Academy.onModalOpen(defaultTab);
    }

    closeCodexModal() {
      if (!this.els.codexModal) return;
      this.els.codexModal.classList.add('hidden');
      if (TA.Academy) TA.Academy.onModalClose();
      if (!this.wasPausedBeforeModal) {
        this.engine.paused = false;
        this.syncControls();
      }
    }

    switchCodexTab(tabKey) {
      this.els.codexModal.querySelectorAll('[data-codex-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.codexTab === tabKey);
      });
      if (this.els.codexTabDeepdive) {
        this.els.codexTabDeepdive.classList.toggle('hidden', tabKey !== 'deepdive');
      }
      if (this.els.codexTabCompare) {
        this.els.codexTabCompare.classList.toggle('hidden', tabKey !== 'compare');
      }
      this.els.codexTabRadio.classList.toggle('hidden', tabKey !== 'radio');
      this.els.codexTabPure.classList.toggle('hidden', tabKey !== 'pure');
      this.els.codexTabArch.classList.toggle('hidden', tabKey !== 'arch');
      if (TA.Academy) TA.Academy.onModalOpen(tabKey);
    }

    renderCodexModal() {
      if (!TA.Suites) return;

      // 1. Mini-tank parade decorative strip (top 8 featured stars across both squads)
      const sRadioParade = TA.Suites.getById('radio_alliance');
      const paradeSpecs = C.TANK_POOL.slice(0, 14);
      this.els.codexParadeStrip.innerHTML = paradeSpecs
        .map((cfg, idx) => {
          const item = sRadioParade.competitors[idx] || cfg;
          const assigned = sRadioParade.setup.assignments[cfg.id];
          const flag = assigned === 'team_1' ? '#ef4444' : '#2563eb';
          return `<span class="parade-tank-chip">${TA.createTankSVG(cfg.color, cfg.darkColor, cfg.lightColor, 18, 22, flag)}<span>${this.escapeHtml(
            item.name
          )}</span></span>`;
        })
        .join('');

      // 1.5 Deep-Dive Algorithmic Dissection Tab (Interviewer Spotlight!)
      if (this.els.codexTabDeepdive) {
        this.els.codexTabDeepdive.innerHTML = `
          <div class="codex-bench-banner">
            <div>
              <div class="codex-bench-title">🔬 源码级算法解剖：为什么 Opus / Carbon / Neon / Minimax / Hy4 这么强？</div>
              <div class="codex-bench-sub">同样一份游戏接口，不同大模型写出的底层几何建模、躲弹数学与团队博弈架构截然不同——以下结论全部来自对 21 份源码的逐函数拆解与多轮无头基准实测。</div>
            </div>
            <button type="button" class="codex-bench-cta" data-codex-launch="radio_alliance">▶ 立刻观战 7v7 实战</button>
          </div>

          <div class="deepdive-grid">
            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">🥇 Opus 5.5 H — 物理建模天花板</span>
                <span class="deepdive-badge">14P 混战冠军 · 940行</span>
              </div>
              <div class="deepdive-why">它强不在花哨策略，而在<strong>把引擎物理一比一复刻进了 AI 大脑</strong>：普通 AI 用零宽度射线算弹墙，常在门角擦边算偏；Opus 自己重写了带圆形墙帽的胶囊体物理内核！</div>
              <ul class="deepdive-bullets">
                <li><strong>胶囊体射线 <code>makeKernel / testWall(caps)</code></strong>：精确计入 <code>BULLET_R + WALL_HALF</code>，精准预判子弹擦墙角后的真实偏折角；</li>
                <li><strong>零 GC 缓冲复用</strong>：预分配 <code>trace / threat</code> 定长数组，60Hz 长时间跑局无垃圾回收卡顿；</li>
                <li><strong>运动拦截 + 实体净空</strong>：<code>caSeg / caMove</code> 求连续时间弹坦交会，<code>fatClear</code> 按车体宽度验路不蹭墙。</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：物理建模 ★★★★★ · 稳健度 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="pure_squad" data-codex-pool="1">🔍 读源码</button>
              </div>
            </div>

            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">🥈 Carbon H — 寻路与生存之王</span>
                <span class="deepdive-badge">5v8 14次传盾王 · 1555行</span>
              </div>
              <div class="deepdive-why">寻路过弯与战场存活率堪称教科书级：它不把坦克当质点，而是<strong>每局开场构建全图拓扑与局部墙体空间索引</strong>，靠极高的存活率垄断全图护盾并源源不断秒传队友！</div>
              <ul class="deepdive-bullets">
                <li><strong>实体走廊寻路 <code>hasTankCorridor</code></strong>：结合 <code>resolveTankWallsFast</code> 贴墙滑动动力学，过弯极顺不卡死；</li>
                <li><strong>三重时空危险场</strong>：同时叠加飞行子弹、追踪导弹与敌方炮口射线（Sightlines），提前绕开火力死胡同；</li>
                <li><strong>敌人速度平滑 + 炸弹空爆</strong>：<code>predictEnemyPosFast</code> 过滤敌方抖动，搭配 <code>Airburst</code> 遥控炸弹精准引爆。</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：寻路轨迹 ★★★★★ · 生存支援 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="pure_squad" data-codex-pool="0">🔍 读源码</button>
              </div>
            </div>

            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">🥉 Neon ExHIGH — 极限进攻杀神</span>
                <span class="deepdive-badge">5v8 22杀王 · 1641行</span>
              </div>
              <div class="deepdive-why">全场最强正面进攻与弹幕穿插机器！不依赖粗粒度离散采样，而是用<strong>连续时间解析几何求子弹最小擦肩距</strong>，甚至精准卡住了引擎破盾后的无敌帧！</div>
              <ul class="deepdive-bullets">
                <li><strong>解析最近接触点 <code>relCPA2</code></strong>：对相对速度做二次函数闭式求极值，毫秒级识别必死弹与擦边安全弹；</li>
                <li><strong>真实动力学前向推演 <code>stepTank</code></strong>：多动作 Rollout 结合 <code>hasThickLOS</code> 加厚视线与 <code>isMuzzleClear</code> 炮口闸门；</li>
                <li><strong>破盾节奏控枪 <code>shieldSpacingOk</code></strong>：算准破盾 <code>0.32s</code> 无敌帧，留弹在 <code>0.36s</code> 无敌结束瞬间一枪致命！</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：极限进攻 ★★★★★ · 微操精度 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="pure_squad" data-codex-pool="4">🔍 读源码</button>
              </div>
            </div>

            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">⚡ minimax & hy4 — 4v4 通信进攻双核</span>
                <span class="deepdive-badge">4v4 蓝盾 60% 胜率核心</span>
              </div>
              <div class="deepdive-why">在 4v4 加密电台协商战中，蓝盾联盟凭这两台 AI 打出极强压制力，核心在于<strong>把“团队胜率”量化成统一数学目标，且电台响应零延迟</strong>：</div>
              <ul class="deepdive-bullets">
                <li><strong>minimax (1269行 · 20局17杀)</strong>：自建迷宫通道图做双路包抄，平时每 3 帧刷战略、<strong>收到新电报立即打破节流瞬时响应</strong>，并预判队友捡盾提前前压；</li>
                <li><strong>hy4 (829行 · 效用函数大师)</strong>：以「一条命值多少分」将攻防/传盾/换子全映射到 0~100 统一效用，独创 <code>n01</code> 自动归一化 <code>threatLevel</code> 防止量纲误判，<code>splashBlock</code> 严防散弹误伤队友。</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：进攻转化 ★★★★★ · 团队博弈 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="radio_alliance" data-codex-pool="6">🔍 读 minimax</button>
              </div>
            </div>

            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">🧠 deepseek & qwen & kimi — 工程与协作标杆</span>
                <span class="deepdive-badge">红旗联盟 20局43杀核心</span>
              </div>
              <div class="deepdive-why">红旗阵营展现了三种截然不同的高水准软件工程范式——<strong>严谨安全门、实时帧预算控制、完整状态机协议</strong>：</div>
              <ul class="deepdive-bullets">
                <li><strong>deepseek (753行 · 15杀2传)</strong>：<code>castHit</code> 逐段求交检查<strong>首个命中物</strong>（先碰队友/自己直接熔断），7段清晰流水线+强制不停车；</li>
                <li><strong>qwen (702行)</strong>：标准游戏引擎式<strong>双频架构</strong>（60Hz 反射 + <code>0.12s</code> 战略层 + 路径/射线限频缓存），算力极稳；</li>
                <li><strong>kimi (1691行)</strong>：<code>samePlan</code> 防协商震荡 + <code>chooseCombatGoal(oppositeAlly)</code> 显式反侧包抄，几何与协议最完整。</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：工程架构 ★★★★★ · 零误伤 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="radio_alliance" data-codex-pool="2">🔍 读 deepseek</button>
              </div>
            </div>

            <div class="deepdive-card">
              <div class="deepdive-head">
                <span class="deepdive-title">💎 Sonnet & step 5 — 巧思算法代表</span>
                <span class="deepdive-badge">在线自校准 · 承诺预判</span>
              </div>
              <div class="deepdive-why">两份非常有创意的算法思路，展示出<strong>“不靠堆代码行数，也能靠巧妙建模取胜”</strong>的算法直觉：</div>
              <ul class="deepdive-bullets">
                <li><strong>Sonnet (仅437行)</strong>：全库唯一实现<strong>转向动力学在线自校准</strong>（实时观测 <code>turn</code> 指令与 <code>angle</code> 变化符号），同时内置电台协商与传盾，代码密度极高；</li>
                <li><strong>step 5 (1490行 · 14杀)</strong>：独创 <code>shieldPromise()</code> 护盾承诺预判——看到持盾队友冲向盾箱即提升前压权重，配合 <code>firingPos</code> 解算交叉火力点。</li>
              </ul>
              <div class="codex-card-foot">
                <span class="codex-lines-tag">亮点维度：算法巧思 ★★★★★ · 代码精炼度 ★★★★★</span>
                <button type="button" class="codex-inspect-btn" data-codex-suite="pure_squad" data-codex-pool="12">🔍 读 Sonnet</button>
              </div>
            </div>
          </div>

          <div class="compare-matrix-wrap">
            <div class="compare-matrix-title">📊 代表 AI 五维工程能力横向对比（基于源码解析 + 实测遥测）</div>
            <table class="compare-matrix">
              <thead>
                <tr>
                  <th>代表 AI</th>
                  <th>最核心优势技术</th>
                  <th>寻路过弯</th>
                  <th>物理弹道</th>
                  <th>正面进攻</th>
                  <th>团队协作</th>
                  <th>帧耗时工程</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><strong>Opus 5.5 H</strong></td><td>胶囊体射线 <code>makeKernel</code> + 零 GC 预分配</td><td>★★★★☆</td><td><strong>★★★★★</strong></td><td>★★★★☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td></tr>
                <tr><td><strong>Carbon H</strong></td><td>每格局部墙体索引 + <code>hasTankCorridor</code></td><td><strong>★★★★★</strong></td><td>★★★★☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td><td>★★★★☆</td></tr>
                <tr><td><strong>Neon ExHIGH</strong></td><td>解析 <code>relCPA2</code> + <code>0.36s</code> 破盾控枪</td><td>★★★★☆</td><td><strong>★★★★★</strong></td><td><strong>★★★★★</strong></td><td>★★★★☆</td><td>★★★☆☆</td></tr>
                <tr><td><strong>minimax (4v4)</strong></td><td>通道图包抄 + 破节流瞬时电台响应</td><td>★★★★☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td><td><strong>★★★★★</strong></td><td>★★★★☆</td></tr>
                <tr><td><strong>hy4 (4v4)</strong></td><td>统一效用分 + <code>n01</code> 归一化 + <code>splashBlock</code></td><td>★★★★☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td><td><strong>★★★★★</strong></td><td>★★★★★</td></tr>
                <tr><td><strong>deepseek (4v4)</strong></td><td><code>castHit</code> 首碰零误伤 + 7段不停车流水线</td><td>★★★★☆</td><td>★★★★☆</td><td>★★★★☆</td><td>★★★★☆</td><td>★★★★★</td></tr>
                <tr><td><strong>qwen (4v4)</strong></td><td>60Hz/0.12s 双频节流 + 限频缓存</td><td>★★★★☆</td><td>★★★☆☆</td><td>★★★☆☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td></tr>
                <tr><td><strong>Sonnet</strong></td><td>437 行在线转向自校准 + 全协议集成</td><td>★★★★☆</td><td>★★★☆☆</td><td>★★★★☆</td><td>★★★★☆</td><td><strong>★★★★★</strong></td></tr>
              </tbody>
            </table>
          </div>
        `;
      }

      const buildCardsHtml = (suite, teamMap, opts = {}) => {
        const activeCount =
          (suite.setup && suite.setup.activeTankCount) ||
          (suite.coreCompetitors ? suite.coreCompetitors.length : suite.competitors.length);
        const list = suite.competitors.slice(0, activeCount);
        return list
          .map((item) => {
            const cfg = C.TANK_POOL[item.index] || C.TANK_POOL[0];
            const tm = teamMap[item.teamId];
            const originTag = opts.showRadioOrigin
              ? item.isReserve
                ? item.name === 'Sonnet'
                  ? '<span class="profile-tag profile-tag-allstar">⭐ 7v7全明星·原生电台</span>'
                  : '<span class="profile-tag profile-tag-allstar">⭐ 7v7全明星·引擎协同</span>'
                : '<span class="profile-tag profile-tag-radio">📡 原生加密电台</span>'
              : '';
            const tagsHtml =
              originTag +
              (item.tags || [])
                .map((t) => `<span class="profile-tag">${this.escapeHtml(t)}</span>`)
                .join('');
            return `
              <div class="codex-card">
                <div class="codex-card-head">
                  <div class="codex-card-id">
                    ${TA.createTankSVG(cfg.color, cfg.darkColor, cfg.lightColor, 26, 31, tm ? tm.color : null)}
                    <div>
                      <div class="codex-card-name" style="color:${cfg.darkColor}">${this.escapeHtml(item.name)}</div>
                      <div class="codex-card-role">${this.escapeHtml(item.role)}</div>
                    </div>
                  </div>
                  ${tm ? `<span class="codex-team-pill" style="background:${tm.color}">⚑ ${this.escapeHtml(tm.name)}</span>` : ''}
                </div>
                <div class="profile-tags">${tagsHtml}</div>
                <div class="codex-card-summary">${this.escapeHtml(item.summary)}</div>
                <div class="profile-pros"><strong>✓ 优势：</strong>${this.escapeHtml(item.strengths)}</div>
                <div class="profile-cons"><strong>△ 权衡：</strong>${this.escapeHtml(item.tradeoff)}</div>
                <div class="codex-card-foot">
                  <span class="codex-lines-tag">${item.lines} 行纯 JS · ${this.escapeHtml(item.file)}</span>
                  <button type="button" class="codex-inspect-btn" data-codex-suite="${suite.id}" data-codex-pool="${item.index}">🔍 看源码 / 改代码</button>
                </div>
              </div>
            `;
          })
          .join('');
      };

      // 2. Radio Alliance Tab (ALL 14 active 7v7 starters: 8 native radio + 6 cross-roster all-stars)
      const sRadio = TA.Suites.getById('radio_alliance');
      this.els.codexTabRadio.innerHTML = `
        <div class="codex-bench-banner">
          <div>
            <div class="codex-bench-title">📡 通信协同联盟 7v7 全明星（共 14 坦）· 无头实测基准（10 局 · 9,711 次电台协商 · 0 报错 · 0 作废）</div>
            <div class="codex-bench-sub">首发 14 坦全员到齐（🟥 红旗 7 坦：deepseek / step 5 / qwen / kimi / Opus 5.5 H / Sonnet / MiNimax_M4 ExH ｜ 🟦 蓝盾 7 坦：glm 5 / hy4 / doubao / minimax / Carbon H / Neon ExHIGH / GPT 6Luna High）；实测击杀 37:36 极度焦灼，蓝盾凭借 <strong>24:4 隔空传盾与递枪</strong>以 8:2 胜出！</div>
          </div>
          <button type="button" class="codex-bench-cta" data-codex-launch="radio_alliance">▶ 切到 7v7 通信联盟观战</button>
        </div>
        <div class="codex-grid">${buildCardsHtml(
          sRadio,
          {
            team_1: { name: '红旗联盟', color: '#dc2626' },
            team_2: { name: '蓝盾联盟', color: '#2563eb' }
          },
          { showRadioOrigin: true }
        )}</div>
      `;

      // 3. Pure Squad & Royale FFA Tab
      const sPure = TA.Suites.getById('pure_squad');
      this.els.codexTabPure.innerHTML = `
        <div class="codex-bench-banner">
          <div>
            <div class="codex-bench-title">⚔ 纯组队 5v8（御三家 vs 国模之光）· 无头实测（8 局 · 御三家 6:1 胜 · 48 击杀 · 0 报错）</div>
            <div class="codex-bench-sub">御三家 5 强打出极致分工：Carbon H 狂送 14 次传盾/递枪充当后勤核心，助攻 Neon ExHIGH（22 杀）与 Opus 5.5 H（12 杀）以 75% 胜率击穿 8 坦人海！14P 混战中 Opus 5.5 H 亦以 4 胜 22 杀夺魁。</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="codex-bench-cta" data-codex-launch="pure_squad">▶ 观战 5v8 纯组队</button>
            <button type="button" class="codex-bench-cta" data-codex-launch="royale_ffa">🏆 观战 13P 大混战</button>
          </div>
        </div>
        <div class="codex-grid">${buildCardsHtml(sPure, {
          team_1: { name: '御三家', color: '#dc2626' },
          team_2: { name: '国模之光', color: '#2563eb' }
        })}</div>
      `;

      // 4. Architecture Tab (Interviewer Overview)
      this.els.codexTabArch.innerHTML = `
        <div class="codex-arch-grid">
          <div class="arch-card">
            <h3>⚙ 60Hz 确定性固定步长物理引擎</h3>
            <p>支持 <code>1x ~ 16x</code> 无极倍速快进而不穿墙：高倍速采用每帧确定性 <code>1/60s</code> 子步进与线段连续碰撞反射（<code>physics.js</code>），迷宫尺寸（<code>10×5</code> ~ <code>16×8</code>）与车体/弹速参数随参赛人数动态缩放，并附带独立 Node 无头基准测试脚本 <code>benchmark/run-bench.js</code>。</p>
          </div>
          <div class="arch-card">
            <h3>📡 物理隔离的多智能体加密电台协议</h3>
            <p>按 <code>teamId</code> 严格隔离的队内通信总线（<code>state.teamRadio</code>），支持单播、组播与全队广播，原生阻断跨队窃听与身份伪造。内置 <code>PROPOSE → ACCEPT / COUNTER</code> 效用协商闭环，开启「📡 电台」即可在迷宫上实时可视化每一条协商信号。</p>
          </div>
          <div class="arch-card">
            <h3>🛡 零依赖热编译沙盒与统一协同外壳</h3>
            <p>内置 <code>Sandbox</code> 支持自动剥离 Markdown 代码块、Mock 状态预演干跑校验、运行时异常捕获隔离（单个 AI 报错不影响全场），并通过 <code>applyAllianceCoordinator</code> 实现「纯混战算法零修改无缝跑联盟自动传盾递枪」。</p>
          </div>
          <div class="arch-card">
            <h3>🧬 20 类细粒度败因诊断与闭环进化</h3>
            <p><code>MatchRecorder</code> 以每局仅 ~2KB 的超轻量存储追踪 20 种死因（含贴墙自杀、死胡同被围、友军流弹/激光误伤等）与死前 3 帧轨迹，并支持一键生成结构化 <strong>Evolution Prompt</strong> 喂给大模型进行数据驱动的迭代进化。</p>
          </div>
        </div>
      `;

      // Mount Interactive 21-Tank Source Code Classroom, Comparison & Guide Tabs!
      if (TA.Academy) {
        TA.Academy.mount(this);
      }

      // Bind launch & inspect buttons inside codex
      this.els.codexModal.querySelectorAll('[data-codex-launch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetSuite = btn.dataset.codexLaunch;
          this.wasPausedBeforeModal = false;
          this.closeCodexModal();
          this.switchSuite(targetSuite);
        });
      });

      this.els.codexModal.querySelectorAll('[data-codex-suite]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetSuite = btn.dataset.codexSuite;
          const poolIdx = Number(btn.dataset.codexPool);
          if (TA.Academy) TA.Academy.onModalClose();
          this.els.codexModal.classList.add('hidden');
          if (this.engine.activeSuiteId !== targetSuite) {
            this.engine.loadSuite(targetSuite, { commitPrevious: false, startMatch: true, saveConfig: false });
            this.rebuildRosterDOM();
            this.syncAll();
          }
          this.openModal(poolIdx);
        });
      });
    }

    exportAIBundle() {
      const originTag =
        global.location && global.location.protocol === 'file:'
          ? 'local-file'
          : (global.location && global.location.host ? global.location.host.replace(/[^a-zA-Z0-9.-]/g, '_') : 'web');

      const assignments = {};
      const tankNames = {};
      const competitors = this.engine.allCompetitors.map((comp) => {
        assignments[comp.id] = comp.teamId;
        tankNames[comp.id] = comp.name;
        const saved = TA.Sandbox.loadSaved(comp.id);
        return {
          index: comp.index,
          id: comp.id,
          name: (saved && saved.name) || comp.name,
          teamId: comp.teamId,
          isCustom: !!(comp.isCustom || (saved && saved.isCustom)),
          code: (saved && saved.isCustom && saved.code) ? saved.code : comp.code
        };
      });

      const customCount = competitors.filter((c) => c.isCustom).length;
      const bundle = {
        format: 'tank-arena-ai-bundle-v1',
        exportedAt: new Date().toISOString(),
        sourceOrigin: originTag,
        setup: {
          mode: this.engine.mode,
          activeTankCount: this.engine.activeTankCount,
          teamCount: this.engine.teamCount,
          teamNames: this.engine.teams.map((t) => t.name),
          assignments,
          tankNames
        },
        competitors
      };

      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tank-arena-ais-${originTag}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.showToast(`已导出阵容包（含 ${customCount} 个自定义 AI）→ ${a.download}`);
    }

    importAIBundle(file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          let importedCount = 0;
          let failedNames = [];

          if (parsed && Array.isArray(parsed.competitors)) {
            for (const item of parsed.competitors) {
              const comp = this.engine.allCompetitors.find((c) => c.id === item.id);
              if (!comp) continue;
              if (item.isCustom && item.code) {
                const res = this.engine.setCompetitorAlgorithm(comp.index, item.name || comp.name, item.code, true);
                if (res.ok) importedCount++;
                else failedNames.push(item.name || comp.id);
              } else if (item.name) {
                comp.name = String(item.name).trim().slice(0, 14) || comp.name;
              }
            }
            if (parsed.setup && typeof parsed.setup === 'object') {
              this.engine.applyArenaSetup(parsed.setup);
              this.rebuildRosterDOM();
            }
          } else if (parsed && typeof parsed === 'object') {
            // Also support raw localStorage export format (tank_arena_ai_v1_*)
            for (const k of Object.keys(parsed)) {
              if (k.startsWith('tank_arena_ai_v1_')) {
                const id = k.slice('tank_arena_ai_v1_'.length);
                const comp = this.engine.allCompetitors.find((c) => c.id === id);
                const val = parsed[k];
                if (comp && val && val.code) {
                  const res = this.engine.setCompetitorAlgorithm(comp.index, val.name || comp.name, val.code, !!val.isCustom);
                  if (res.ok) importedCount++;
                  else failedNames.push(val.name || id);
                }
              }
            }
            if (parsed.tank_arena_setup_config_v1) {
              this.engine.applyArenaSetup(parsed.tank_arena_setup_config_v1);
              this.rebuildRosterDOM();
            }
          } else {
            this.showToast('导入失败：JSON 格式不正确');
            return;
          }

          this.syncAll();
          if (failedNames.length > 0) {
            this.showToast(`已导入 ${importedCount} 个 AI，${failedNames.length} 个编译失败：${failedNames.join(', ')}`);
          } else {
            this.showToast(`成功导入 ${importedCount} 个自定义 AI 算法与编队配置！`);
          }
        } catch (err) {
          this.showToast(`导入失败：${err.message || '无法解析 JSON 文件'}`);
        }
      };
      reader.readAsText(file, 'utf-8');
    }

    showToast(msg) {
      this.els.toast.textContent = msg;
      this.els.toast.classList.remove('hidden');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.els.toast.classList.add('hidden');
      }, 3000);
    }

    escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  }

  TA.UIController = UIController;
})(window);
