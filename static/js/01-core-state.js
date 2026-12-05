/**
 * CMrpg v2.0 — Frontend Application (Vanilla ES6+)
 * Interface Dark Fantasy Medieval + Motor Completo de Regras (/docs) + WebSockets Radmin VPN.
 */

  'use strict';

  // ===========================================================================
  // Constantes e Metadados do Sistema
  // ===========================================================================
  const STORAGE_KEY_CHARS = 'rpg_chars_v1';
  const STORAGE_KEY_STATE = 'cmrpg_full_state_v2';
  const STORAGE_KEY_NOTIFICATIONS = 'cmrpg_notifications_enabled';
  const MAX_ACTIVE_TREE_PASSIVES = 3;
  const TREE_COMPLETION_POINTS_GOAL = 20;
  let notificationsEnabled = true;
  const STORAGE_KEY_MEMBER_ID = 'cmrpg_local_member_id';
  const STORAGE_KEY_CURSOR_COLOR_MAP = 'cmrpg_cursor_colors_v1';
  const SESSION_KEY_CURSOR_CLIENT_ID = 'cmrpg_cursor_client_id_v1';
  const CURSOR_THROTTLE_MS = 40; // ~25 FPS network throttle
  const CURSOR_INACTIVITY_MS = 30000; // 30 segundos de inatividade
  const HISTORY_LIMIT = 6;

  // Paleta fixa com 10 cores vibrantes e distintas para Cursores Colaborativos
  const CURSOR_COLOR_PALETTE = [
    { hex: '#FF595E', name: 'Vermelho Coral' },
    { hex: '#3B82F6', name: 'Azul Neon' },
    { hex: '#10B981', name: 'Verde Esmeralda' },
    { hex: '#F59E0B', name: 'Amarelo Ouro' },
    { hex: '#A855F7', name: 'Roxo' },
    { hex: '#06B6D4', name: 'Ciano' },
    { hex: '#F97316', name: 'Laranja' },
    { hex: '#EC4899', name: 'Rosa Choque' },
    { hex: '#84CC16', name: 'Lima' },
    { hex: '#818CF8', name: 'Lavanda' },
  ];

  const CANONICAL_ATTRIBUTES = [
    { key: 'FORCA', label: 'Força', short: 'FOR', icon: '<iconify-icon icon="game-icons:biceps"></iconify-icon>' },
    { key: 'DESTREZA', label: 'Destreza', short: 'DES', icon: '<iconify-icon icon="game-icons:bow-arrow"></iconify-icon>' },
    { key: 'INTELIGENCIA', label: 'Inteligência', short: 'INT', icon: '<iconify-icon icon="game-icons:spell-book"></iconify-icon>' },
    { key: 'SABEDORIA', label: 'Sabedoria', short: 'SAB', icon: '<iconify-icon icon="game-icons:owl"></iconify-icon>' },
    { key: 'LABIA', label: 'Lábia', short: 'LAB', icon: '<iconify-icon icon="game-icons:conversation"></iconify-icon>' },
  ];

  const RESISTANCE_TYPES = [
    { name: 'Congelamento', icon: '<iconify-icon icon="game-icons:ice-cube" style="color: #38bdf8;"></iconify-icon>', barClass: 'from-cyan-500 to-sky-400', textClass: 'text-cyan-400' },
    { name: 'Choque', icon: '<iconify-icon icon="game-icons:lightning-branches" style="color: #facc15;"></iconify-icon>', barClass: 'from-amber-400 to-yellow-300', textClass: 'text-amber-400' },
    { name: 'Sangramento', icon: '<iconify-icon icon="game-icons:bleeding-wound" style="color: #ef4444;"></iconify-icon>', barClass: 'from-rose-600 to-red-500', textClass: 'text-rose-400' },
    { name: 'Chamas', icon: '<iconify-icon icon="game-icons:ifrit" style="color: #f97316;"></iconify-icon>', barClass: 'from-orange-500 to-red-500', textClass: 'text-orange-400' },
    { name: 'Veneno', icon: '<iconify-icon icon="game-icons:poison-bottle" style="color: #a3e635;"></iconify-icon>', barClass: 'from-emerald-500 to-lime-400', textClass: 'text-emerald-400' },
    { name: 'Atordoamento', icon: '<iconify-icon icon="game-icons:knockout" style="color: #c084fc;"></iconify-icon>', barClass: 'from-purple-500 to-fuchsia-400', textClass: 'text-purple-400' },
  ];

  // ===========================================================================
  // Gerenciador Global de Áudio (static/sounds - 25% Volume + Reverso Web Audio)
  // ===========================================================================
  const AudioManager = (() => {
    const STORAGE_KEY_AUDIO_PREFS = 'cmrpg_audio_preferences_v1';
    const SOUND_PATHS = {
      buy: 'static/sounds/buy_item.mp3',
      equip: 'static/sounds/equip_item.mp3',
      move: 'static/sounds/move_item_to_player.mp3',
      hover: 'static/sounds/ui_hover_sound.mp3',
    };

    const DEFAULT_PREFS = {
      master: 25,
      buy: 100,
      equip: 100,
      move: 100,
      hover: 100,
    };

    let audioPrefs = { ...DEFAULT_PREFS };

    function loadPreferences() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_AUDIO_PREFS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            if (typeof parsed.master === 'number' && !Number.isNaN(parsed.master)) {
              audioPrefs.master = Math.max(0, Math.min(100, Math.round(parsed.master)));
            }
            ['buy', 'equip', 'move', 'hover'].forEach((k) => {
              if (typeof parsed[k] === 'number' && !Number.isNaN(parsed[k])) {
                audioPrefs[k] = Math.max(0, Math.min(100, Math.round(parsed[k])));
              }
            });
          }
        }
      } catch (_) {}
    }

    function savePreferences() {
      try {
        localStorage.setItem(STORAGE_KEY_AUDIO_PREFS, JSON.stringify(audioPrefs));
      } catch (_) {}
    }

    loadPreferences();

    let audioCtx = null;
    const audioBuffers = {};
    let lastHoverTime = 0;

    function getAudioContext() {
      if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
        const CtxClass = window.AudioContext || window.webkitAudioContext;
        audioCtx = new CtxClass();
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    async function loadBuffer(url) {
      if (audioBuffers[url]) return audioBuffers[url];
      try {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const arrayBuf = await resp.arrayBuffer();
        const ctx = getAudioContext();
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(arrayBuf);
        audioBuffers[url] = decoded;
        return decoded;
      } catch (e) {
        return null;
      }
    }

    function getEffectiveVolume(type) {
      const channel = type === 'unequip' ? 'equip' : type;
      const masterVal = audioPrefs.master !== undefined ? audioPrefs.master : 25;
      const indivVal = audioPrefs[channel] !== undefined ? audioPrefs[channel] : 100;
      const masterFrac = Math.max(0, Math.min(100, masterVal)) / 100;
      const indivFrac = Math.max(0, Math.min(100, indivVal)) / 100;
      const effective = masterFrac * indivFrac;
      return Math.max(0, Math.min(1, effective));
    }

    async function playReversed(url, volume) {
      if (volume <= 0) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) {
          playNormal(url, volume);
          return;
        }
        const buffer = await loadBuffer(url);
        if (!buffer) {
          playNormal(url, volume);
          return;
        }
        const revBuffer = ctx.createBuffer(
          buffer.numberOfChannels,
          buffer.length,
          buffer.sampleRate
        );
        for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
          const src = buffer.getChannelData(ch);
          const dst = revBuffer.getChannelData(ch);
          for (let i = 0, j = buffer.length - 1; i < buffer.length; i++, j--) {
            dst[i] = src[j];
          }
        }
        const source = ctx.createBufferSource();
        source.buffer = revBuffer;
        const gainNode = ctx.createGain();
        gainNode.gain.value = volume;
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        source.start(0);
      } catch (err) {
        playNormal(url, volume);
      }
    }

    function playNormal(url, volume) {
      if (volume <= 0) return;
      try {
        const a = new Audio(url);
        a.volume = volume;
        a.play().catch(() => {});
      } catch (_) {}
    }

    function play(type) {
      const vol = getEffectiveVolume(type);
      if (vol <= 0) return;

      if (type === 'hover') {
        const now = Date.now();
        if (now - lastHoverTime < 60) return;
        lastHoverTime = now;
        playNormal(SOUND_PATHS.hover, vol);
      } else if (type === 'buy') {
        playNormal(SOUND_PATHS.buy, vol);
      } else if (type === 'equip') {
        playNormal(SOUND_PATHS.equip, vol);
      } else if (type === 'unequip') {
        playReversed(SOUND_PATHS.equip, vol);
      } else if (type === 'move') {
        playNormal(SOUND_PATHS.move, vol);
      }
    }

    function getPreferences() {
      return { ...audioPrefs };
    }

    function setPreference(key, value) {
      const num = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
      if (key in audioPrefs) {
        audioPrefs[key] = num;
        savePreferences();
      }
    }

    function resetDefaults() {
      audioPrefs = { ...DEFAULT_PREFS };
      savePreferences();
      return { ...audioPrefs };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', () => {
        getAudioContext();
        loadBuffer(SOUND_PATHS.equip);
      }, { once: true });
    }

    return {
      play,
      getAudioContext,
      getEffectiveVolume,
      getPreferences,
      setPreference,
      resetDefaults,
    };
  })();

  if (typeof window !== 'undefined') {
    window.AudioManager = AudioManager;
  }

  const ACCUMULATION_MAX_EFFECTS = {
    Atordoamento: {
      description: '-1 PA por 2 turnos',
      duration: 2,
      paModifier: -1,
      type: 'NERF',
    },
    Congelamento: {
      description: 'Congelamento Severo: Perde o próximo turno (+25% Resistência Geral/Perfuração)',
      duration: 1,
      paModifier: 0,
      type: 'NERF',
    },
    Choque: {
      description: 'Sobrecarga de Choque: Dano 30 + (5*Nv) e redução de cargas (-1 inimigo / -2 jogador)',
      duration: 0,
      paModifier: 0,
      type: 'NERF',
    },
    Sangramento: {
      description: 'Hemorragia Profunda: Dano direto na Vida (11% Inimigo / 22% Jogador do HP Máx)',
      duration: 0,
      paModifier: 0,
      type: 'NERF',
    },
    Chamas: {
      description: 'Combustão Viva: Dano no fim do turno 15 + (2*Nv) com amplificação cumulativa de +20% por 3 turnos',
      duration: 3,
      paModifier: 0,
      type: 'NERF',
    },
    Veneno: {
      description: 'Intoxicação Letal: Dano no começo do turno direto na Vida (5% Inimigo / 10% Jogador do HP Máx) por 3 turnos',
      duration: 3,
      paModifier: 0,
      type: 'NERF',
    },
    Cegueira: {
      description: 'Cegueira Completa: Desvantagem em testes por 2 turnos',
      duration: 2,
      paModifier: 0,
      type: 'NERF',
    },
  };

  const ELEMENTAL_RESISTANCE_TYPES = [
    { key: 'FISICO', label: 'Físico', icon: '<iconify-icon icon="game-icons:gladius"></iconify-icon>', textClass: 'text-slate-300', bgClass: 'bg-slate-500/10 border-slate-500/30' },
    { key: 'MAGICO', label: 'Mágico', icon: '<iconify-icon icon="game-icons:crystal-ball"></iconify-icon>', textClass: 'text-indigo-300', bgClass: 'bg-indigo-500/10 border-indigo-500/30' },
    { key: 'PYRO', label: 'Pyro', icon: '<iconify-icon icon="game-icons:ifrit" style="color: #f97316;"></iconify-icon>', textClass: 'text-orange-400', bgClass: 'bg-orange-500/10 border-orange-500/30' },
    { key: 'CRYO', label: 'Cryo', icon: '<iconify-icon icon="game-icons:ice-cube" style="color: #38bdf8;"></iconify-icon>', textClass: 'text-cyan-300', bgClass: 'bg-cyan-500/10 border-cyan-500/30' },
    { key: 'ELETRICO', label: 'Elétrico', icon: '<iconify-icon icon="game-icons:lightning-branches" style="color: #facc15;"></iconify-icon>', textClass: 'text-yellow-300', bgClass: 'bg-yellow-500/10 border-yellow-500/30' },
    { key: 'PROFANO', label: 'Profano', icon: '<iconify-icon icon="game-icons:eclipse"></iconify-icon>', textClass: 'text-purple-400', bgClass: 'bg-purple-500/10 border-purple-500/30' },
    { key: 'SACRO', label: 'Sacro', icon: '<iconify-icon icon="game-icons:sparkles"></iconify-icon>', textClass: 'text-amber-300', bgClass: 'bg-amber-500/10 border-amber-500/30' },
  ];

  const EFFECT_TARGET_OPTIONS = [
    { group: 'Atributos Vitais & Combate', value: 'VIDA', label: 'Vida Máxima (HP)' },
    { group: 'Atributos Vitais & Combate', value: 'ARMADURA', label: 'Armadura Máxima' },
    { group: 'Atributos Vitais & Combate', value: 'MANA', label: 'Mana Máxima' },
    { group: 'Atributos Vitais & Combate', value: 'PA', label: 'Pontos de Ação (PA)' },
    { group: 'Atributos Vitais & Combate', value: 'CAPACIDADE_PESO', label: 'Capacidade de Peso (kg)' },
    { group: 'Atributos Vitais & Combate', value: 'REGEN_VIDA', label: 'Regenerar Vida' },
    { group: 'Atributos Vitais & Combate', value: 'REGEN_ARMADURA', label: 'Regenerar Armadura' },
    { group: 'Atributos Vitais & Combate', value: 'REGEN_MANA', label: 'Regenerar Mana' },
    { group: 'Atributos Vitais & Combate', value: 'DEFESA', label: 'Defesa' },
    { group: 'Atributos Vitais & Combate', value: 'ATAQUE', label: 'Ataque' },
    { group: 'Atributos Vitais & Combate', value: 'ARCANA', label: 'Arcana' },
    { group: 'Atributos Vitais & Combate', value: 'SANTIDADE', label: 'Santidade' },

    { group: 'Resistências Elementais (%)', value: 'RES_GERAL', label: 'Resistência Geral (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_FISICO', label: 'Resistência Físico (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_MAGICO', label: 'Resistência Mágico (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_PYRO', label: 'Resistência Pyro (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_CRYO', label: 'Resistência Cryo (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_ELETRICO', label: 'Resistência Elétrico (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_PROFANO', label: 'Resistência Profano (%)' },
    { group: 'Resistências Elementais (%)', value: 'RES_SACRO', label: 'Resistência Sacro (%)' },

    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_GERAL', label: 'Acúmulos Gerais' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_CONGELAMENTO', label: 'Acúmulo de Congelamento' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_CHOQUE', label: 'Acúmulo de Choque' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_SANGRAMENTO', label: 'Acúmulo de Sangramento' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_CHAMAS', label: 'Acúmulo de Chamas' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_VENENO', label: 'Acúmulo de Veneno' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_ATORDOAMENTO', label: 'Acúmulo de Atordoamento' },
    { group: 'Limites Máximos de Acúmulos', value: 'ACUMULO_CEGUEIRA', label: 'Acúmulo de Cegueira' },

    { group: '5 Atributos Canônicos', value: 'FORCA', label: 'Força' },
    { group: '5 Atributos Canônicos', value: 'DESTREZA', label: 'Destreza' },
    { group: '5 Atributos Canônicos', value: 'INTELIGENCIA', label: 'Inteligência' },
    { group: '5 Atributos Canônicos', value: 'SABEDORIA', label: 'Sabedoria' },
    { group: '5 Atributos Canônicos', value: 'LABIA', label: 'Lábia' },
  ];

  const EFFECT_TARGET_SHORT_LABELS = {
    VIDA: 'VIDA',
    ARMADURA: 'ARMADURA',
    MANA: 'MANA',
    PA: 'PA',
    CAPACIDADE_PESO: 'CAP. PESO (kg)',
    REGEN_VIDA: 'REGEN VIDA',
    REGEN_ARMADURA: 'REGEN ARMADURA',
    REGEN_MANA: 'REGEN MANA',
    DEFESA: 'DEFESA',
    ATAQUE: 'ATAQUE',
    ARCANA: 'ARCANA',
    SANTIDADE: 'SANTIDADE',
    RES_GERAL: 'RES. GERAL (%)',
    RES_FISICO: 'RES. FÍSICO (%)',
    RES_MAGICO: 'RES. MÁGICO (%)',
    RES_PYRO: 'RES. PYRO (%)',
    RES_CRYO: 'RES. CRYO (%)',
    RES_ELETRICO: 'RES. ELÉTRICO (%)',
    RES_PROFANO: 'RES. PROFANO (%)',
    RES_SACRO: 'RES. SACRO (%)',
    ACUMULO_GERAL: 'ACÚM. GERAIS',
    ACUMULO_CONGELAMENTO: 'ACÚM. CONGELAMENTO',
    ACUMULO_CHOQUE: 'ACÚM. CHOQUE',
    ACUMULO_SANGRAMENTO: 'ACÚM. SANGRAMENTO',
    ACUMULO_CHAMAS: 'ACÚM. CHAMAS',
    ACUMULO_VENENO: 'ACÚM. VENENO',
    ACUMULO_ATORDOAMENTO: 'ACÚM. ATORDOAMENTO',
    ACUMULO_CEGUEIRA: 'ACÚM. CEGUEIRA',
    FORCA: 'FORÇA',
    DESTREZA: 'DESTREZA',
    INTELIGENCIA: 'INTELIGÊNCIA',
    SABEDORIA: 'SABEDORIA',
    LABIA: 'LÁBIA',
  };

  function formatEffectTargetLabel(targetStat) {
    if (!targetStat) return '';
    if (EFFECT_TARGET_SHORT_LABELS[targetStat]) return EFFECT_TARGET_SHORT_LABELS[targetStat];
    if (targetStat === 'RESISTENCIA_GERAL') return 'RES. GERAL (%)';
    if (targetStat === 'ACUMULOS_GERAIS') return 'ACÚM. GERAIS';
    return targetStat;
  }

  function renderEffectTargetOptionsHtml(selectedValue) {
    let html = '';
    let currentGroup = null;
    for (const opt of EFFECT_TARGET_OPTIONS) {
      if (opt.group && opt.group !== currentGroup) {
        if (currentGroup !== null) html += '</optgroup>';
        currentGroup = opt.group;
        html += `<optgroup label="${escapeHtml(currentGroup)}">`;
      }
      const isSelected = selectedValue === opt.value ? 'selected' : '';
      html += `<option value="${opt.value}" ${isSelected}>${escapeHtml(opt.label)}</option>`;
    }
    if (currentGroup !== null) html += '</optgroup>';
    return html;
  }

  function renderCustomModifierDropdownHtml(selectedValue, dataAttr = 'data-eff-target', extraContainerClass = '') {
    const currentVal = selectedValue || (EFFECT_TARGET_OPTIONS[0] ? EFFECT_TARGET_OPTIONS[0].value : 'VIDA');
    const matchedOpt = EFFECT_TARGET_OPTIONS.find((o) => o.value === currentVal);
    const currentLabel = matchedOpt ? matchedOpt.label : formatEffectTargetLabel(currentVal);

    let optionsListHtml = '';
    let currentGroup = null;

    for (const opt of EFFECT_TARGET_OPTIONS) {
      if (opt.group && opt.group !== currentGroup) {
        currentGroup = opt.group;
        optionsListHtml += `
          <div class="fantasy-dropdown-group-header">
            ${escapeHtml(currentGroup)}
          </div>
        `;
      }
      const isSelected = opt.value === currentVal;
      optionsListHtml += `
        <div
          class="fantasy-dropdown-item ${isSelected ? 'is-selected' : ''}"
          data-dropdown-value="${escapeHtml(opt.value)}"
          role="option"
          aria-selected="${isSelected ? 'true' : 'false'}"
        >
          <span>${escapeHtml(opt.label)}</span>
          ${isSelected ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5 text-[#c8aa6e] shrink-0 ml-1.5"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" /></svg>' : ''}
        </div>
      `;
    }

    return `
      <div class="fantasy-dropdown-wrapper ${extraContainerClass}">
        <input type="hidden" ${dataAttr} value="${escapeHtml(currentVal)}" class="fantasy-dropdown-input" />
        <button
          type="button"
          class="fantasy-dropdown-trigger"
          aria-haspopup="listbox"
          aria-expanded="false"
        >
          <span class="fantasy-dropdown-selected-label">${escapeHtml(currentLabel)}</span>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="fantasy-dropdown-chevron">
            <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" />
          </svg>
        </button>
        <div
          class="fantasy-dropdown-menu hidden"
          role="listbox"
        >
          ${optionsListHtml}
        </div>
      </div>
    `;
  }

  // ===========================================================================
  // Estado Global no Cliente
  // ===========================================================================
  const state = {
    activeTab: 'overview',
    isHost: ['localhost', '127.0.0.1', '::1', ''].includes(window.location.hostname),
    simulatingPlayer: false,
    localClientIp: window.location.hostname || '127.0.0.1',
    localMemberId: localStorage.getItem(STORAGE_KEY_MEMBER_ID) || 'host_master',
    network: {
      preferred_ip: window.location.hostname || '127.0.0.1',
      invite_url: window.location.origin || 'http://localhost:8000',
      connected_ips: [],
    },
    room: {
      name: 'SALA1',
      subtitle: 'TESTES DE TUDOO',
      quote: 'GRANDES HISTÓRIAS NASCEM DE BOAS COMPANHIAS.\nBEM-VINDOS À MESA.',
      currencyName: 'Ouro',
      sharedGold: 1620,
      isSharedWallet: true,
      unlimitedInventory: true,
      inventoryLimit: 10,
      statModifierPrecedence: 'FLAT_FIRST',
      roundingMode: 'ROUND_DOWN',
      inviteCode: 'RADMIN-LAN-8000',
    },
    members: [],
    characters: [],
    itemsCatalog: [],
    npcs: [],
    escrowSales: [],
    purchaseProposals: [],
    bestiary: [],
    bestiarySearchQuery: '',
    bestiaryPage: 1,
    battle: {
      isActive: false,
      roundNumber: 1,
      totalTurnsCount: 0,
      masterTurnsCount: 0,
      currentTurnIndex: 0,
      groupCharges: 0,
      participantsOrder: [],
    },
    quests: [],
    auditLog: [],
    customPermissionPresets: [],
    skillTrees: [],
    classes: [],
    races: [],
    pets: [],
    table: null,

    // Pets & Battle Filter UI state
    petsSearchQuery: '',
    fichasOnlyInBattle: false,
    activePetSheetId: null,
    editingPetId: null,

    // Skill Trees, Classes & Races UI state
    activeSkillTreeId: null,
    activeSkillTreeModalCharId: null,
    activeSkillTreeModalTreeId: null,
    editingSkillTreeId: null,
    editingSkillTreeIsClass: false,
    editingRaceId: null,
    editingSkillNodeTreeId: null,
    editingSkillNodeId: null,
    skillTreeSearchQuery: '',
    skillTreeCategoryFilter: 'ALL',
    hostSkillTreeSearchQuery: '',
    hostSkillTreeCategoryFilter: 'ALL',
    hostProgressionSubTab: 'TREES', // 'TREES' | 'CLASSES' | 'RACES'
    notificationsEnabled: true,
    cardCombatStatMode: {},

    // UI Filters & Selections
    searchQuery: '',
    memberSearchQuery: '',
    memberRoleFilter: 'ALL',
    catalogTypeFilter: 'ALL',
    catalogSearchQuery: '',
    npcModalTypeFilter: 'ALL',
    selectedShopNpcId: null,
    selectedBuyerCharId: null,
    shopSearchQuery: '',
    shopTypeFilter: 'ALL',
    questsSearchQuery: '',
    questsStatusFilter: 'ALL',
    auditFilterType: 'ALL',
    auditFilterUser: 'ALL',
    auditFilterSearch: '',

    // Modals & Operations state
    editingMemberId: null,
    editingMemberPermissions: null,
    activePermCategoryId: 'characters',
    activeResistanceCharId: null,
    activeBuffsNerfsCharId: null,
    activeSheetCharId: null,
    activeInventoryCharId: null,
    invModalFilter: 'ALL',
    invModalSearchQuery: '',
    activeAttrOp: 'add',
    activeResOp: 'add',
    activeGoldOp: 'add',
    activeReviveMode: '100',
    damageMode: 'simple', // 'simple' | 'pipeline'
    confirmCallback: null,

    // Undo / Redo & WS
    undoStack: [],
    redoStack: [],
    serverCanUndo: false,
    serverCanRedo: false,
    ws: null,
    wsConnected: false,
    reconnectTimer: null,
    pingTimer: null,
    recentToastSignatures: new Map(),

    // Multiplayer Cursors state
    localCursorClientId: '',
    remoteCursors: new Map(), // cursorId -> { cursorId, memberId, ip, nickname, color, activeTab, region, modalId, relX, relY, vw, vh, lastSeen, el }
    lastCursorSentAt: 0,
    cursorThrottleTimer: null,
    lastLocalPointer: { x: 0, y: 0, hasMoved: false },
    cursorCleanupTimer: null,
  };

  // ===========================================================================
  // Funções Puras do Motor de Regras no Cliente (Espelho de rules_engine.py)
  // ===========================================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function applyRounding(val, mode = state.room?.roundingMode || 'ROUND_DOWN') {
    if (Math.abs(val - Math.round(val)) < 1e-9) return Math.round(val);
    return mode === 'ROUND_UP' ? Math.ceil(val) : Math.floor(val);
  }

  function getAttributeModifier(score) {
    const s = Number(score || 8);
    if (s <= 1) return -5;
    if (s <= 3) return -3;
    if (s <= 5) return -2;
    if (s <= 7) return -1;
    if (s <= 9) return 0;
    if (s <= 11) return 1;
    if (s <= 13) return 2;
    if (s <= 15) return 3;
    if (s <= 17) return 4;
    if (s <= 19) return 5;
    return 7;
  }

  function getPassiveAutoSuccessDc(score) {
    const s = Number(score || 8);
    if (s >= 19) return 11;
    if (s >= 17) return 8;
    if (s >= 15) return 5;
    return null;
  }

  function calculateXpRequiredForLevel(level, roundingMode = state.room?.roundingMode || 'ROUND_DOWN') {
    const lvl = Math.max(1, Math.round(Number(level || 1)));
    let req = 80;
    for (let i = 1; i < lvl; i++) {
      req = applyRounding(req * 1.08, roundingMode);
    }
    return req;
  }

  function grantXpToCharacter(char, xpAmount) {
    const mode = state.room?.roundingMode || 'ROUND_DOWN';
    char.xp = Math.max(0, Number(char.xp || 0) + Number(xpAmount || 0));
    char.level = Math.max(1, Number(char.level || 1));
    char.xpNext = calculateXpRequiredForLevel(char.level, mode);

    let levelsGained = 0;
    while (char.xp >= char.xpNext) {
      char.xp -= char.xpNext;
      char.level += 1;
      levelsGained += 1;
      char.skillPoints = Math.max(0, Number(char.skillPoints || 0)) + 2;
      char.xpNext = calculateXpRequiredForLevel(char.level, mode);
    }
    if (levelsGained > 0 && Array.isArray(state.pets)) {
      recalculateAllPets(state);
    }
    return levelsGained;
  }

  function roundHalfToEven(val) {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return 0;
    const floor = Math.floor(n);
    const diff = n - floor;
    if (Math.abs(diff - 0.5) < 1e-9) {
      return floor % 2 === 0 ? floor : floor + 1;
    }
    return Math.round(n);
  }

  /**
   * Determina de forma unificada se um efeito (buff ou nerf) é permanente.
   * Considera permanente se:
   * 1. Possui isPermanent === true (ou 'true') ou permanent === true (ou 'true'); OU
   * 2. Não possui duração definida (duration é null, undefined, vazio '' ou não-numérico).
   * Efeitos temporários com turnos positivos restantes (ex: 3) retornam false.
   * Efeitos com duração zerada (0) e sem flag de permanência retornam false (expirados).
   */
  function isBuffEffectPermanent(eff) {
    if (!eff || typeof eff !== 'object') return false;
    if (eff.isPermanent === true || eff.isPermanent === 'true' || eff.permanent === true || eff.permanent === 'true') {
      return true;
    }
    if (eff.duration === null || eff.duration === undefined || eff.duration === '' || eff.duration === 'null') {
      return true;
    }
    const durNum = Number(eff.duration);
    if (!Number.isFinite(durNum)) {
      return true;
    }
    return false;
  }

  function computeStatWithModifiers(baseVal, flatSum, pctSum) {
    const precedence = state.room?.statModifierPrecedence || 'FLAT_FIRST';
    const rounding = state.room?.roundingMode || 'ROUND_DOWN';
    const factor = 1 + Number(pctSum || 0) / 100;
    const raw =
      precedence === 'PERCENT_FIRST'
        ? Number(baseVal || 0) * factor + Number(flatSum || 0)
        : (Number(baseVal || 0) + Number(flatSum || 0)) * factor;
    return applyRounding(raw, rounding);
  }

  /**
   * Adiciona unidades de um item ao inventário do personagem:
   * - Itens equipáveis (`itemTpl.equipavel === true`) NUNCA se juntam (cada unidade ocupa 1 slot próprio com quantity=1).
   * - Itens não-equipáveis (`!itemTpl.equipavel`) podem se juntar no mesmo slot (`quantity += qty`).
   */
  function addItemsToCharacterInventory(char, itemTpl, qty = 1) {
    if (!char || !itemTpl) return;
    char.inventory = char.inventory || [];
    const count = Math.max(1, Math.round(Number(qty || 1)));
    if (itemTpl.equipavel) {
      for (let i = 0; i < count; i++) {
        char.inventory.push({
          id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${i}`,
          itemId: itemTpl.id,
          quantity: 1,
          isEquipped: false,
          status: 'IN_INVENTORY',
        });
      }
    } else {
      const existing = char.inventory.find(
        (inv) => inv.itemId === itemTpl.id && !inv.isEquipped && inv.status === 'IN_INVENTORY'
      );
      if (existing) {
        existing.quantity = Math.max(1, Number(existing.quantity || 1)) + count;
      } else {
        char.inventory.push({
          id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          itemId: itemTpl.id,
          quantity: count,
          isEquipped: false,
          status: 'IN_INVENTORY',
        });
      }
    }
  }

  function recalculateCharacterDerived(char) {
    const itemsById = {};
    for (const it of state.itemsCatalog || []) {
      itemsById[it.id] = it;
    }

    // Garante que itens equipáveis nunca fiquem agrupados (quantity > 1) no inventário
    if (Array.isArray(char.inventory)) {
      const normalizedInv = [];
      for (const inv of char.inventory) {
        if (!inv) continue;
        const tpl = itemsById[inv.itemId];
        const qty = Math.max(1, Math.round(Number(inv.quantity || 1)));
        if (tpl?.equipavel && qty > 1) {
          for (let idx = 0; idx < qty; idx++) {
            normalizedInv.push({
              ...inv,
              id: idx === 0 ? inv.id : `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${idx}`,
              quantity: 1,
              isEquipped: idx === 0 ? Boolean(inv.isEquipped) : false,
            });
          }
        } else {
          if (tpl?.equipavel) inv.quantity = 1;
          else inv.quantity = qty;
          normalizedInv.push(inv);
        }
      }
      char.inventory = normalizedInv;
    }

    const flatMods = {};
    const pctMods = {};
    for (const opt of EFFECT_TARGET_OPTIONS) {
      flatMods[opt.value] = 0;
      pctMods[opt.value] = 0;
    }
    flatMods.RESISTENCIA_GERAL = 0;
    pctMods.RESISTENCIA_GERAL = 0;
    flatMods.ACUMULOS_GERAIS = 0;
    pctMods.ACUMULOS_GERAIS = 0;

    let totalWeight = 0;
    for (const inv of char.inventory || []) {
      if (!inv.isEquipped || inv.status === 'IN_ESCROW') continue;
      const tpl = itemsById[inv.itemId];
      if (!tpl || !tpl.equipavel) continue;
      totalWeight += Number(tpl.peso || 0);

      const directAtk = Number(tpl.attack ?? tpl.ataque ?? 0);
      if (directAtk) flatMods.ATAQUE += directAtk;
      const directArc = Number(tpl.arcana ?? 0);
      if (directArc) flatMods.ARCANA += directArc;

      for (const eff of tpl.effects || []) {
        let tStat = eff.targetStat;
        if (tStat === 'RESISTENCIA_GERAL') tStat = 'RES_GERAL';
        else if (tStat === 'ACUMULOS_GERAIS') tStat = 'ACUMULO_GERAL';
        if (!(tStat in flatMods)) continue;
        if (eff.modifierType === 'PERCENT') {
          pctMods[tStat] += Number(eff.value || 0);
        } else {
          flatMods[tStat] += Number(eff.value || 0);
        }
      }
    }

    for (const buff of char.activeBuffs || []) {
      if (Number(buff.remainingTurns || 0) <= 0) continue;
      for (const eff of buff.effects || []) {
        let tStat = eff.targetStat;
        if (tStat === 'RESISTENCIA_GERAL') tStat = 'RES_GERAL';
        else if (tStat === 'ACUMULOS_GERAIS') tStat = 'ACUMULO_GERAL';
        if (!(tStat in flatMods)) continue;
        if (eff.modifierType === 'PERCENT') {
          pctMods[tStat] += Number(eff.value || 0);
        } else {
          flatMods[tStat] += Number(eff.value || 0);
        }
      }
    }

    // Buffs e Nerfs manuais do combatente (com modificadores, permanência e toggle habilitado)
    for (const bn of char.buffsNerfs || []) {
      if (bn.enabled === false) continue;
      const isPerm = isBuffEffectPermanent(bn);
      const dur = bn.duration;
      if (!isPerm && dur !== null && dur !== undefined && Number(dur) <= 0) continue;

      for (const mod of bn.modifiers || []) {
        let stat = mod.targetStat || mod.stat;
        if (stat === 'RESISTENCIA_GERAL') stat = 'RES_GERAL';
        else if (stat === 'ACUMULOS_GERAIS') stat = 'ACUMULO_GERAL';
        if (!(stat in flatMods)) continue;
        const val = Number(mod.value || 0);
        const mode = String(mod.modifierType || mod.mode || 'FLAT').toUpperCase();
        if (mode === 'PERCENT' || mode === 'PERCENTUAL' || mode === '%') {
          pctMods[stat] += val;
        } else {
          flatMods[stat] += val;
        }
      }

      // Suporte legado a paModifier se não houver modifiers para PA
      if (
        Number(bn.paModifier || 0) !== 0 &&
        (!bn.modifiers || !bn.modifiers.some((m) => (m.targetStat || m.stat) === 'PA'))
      ) {
        flatMods.PA += Number(bn.paModifier || 0);
      }
    }

    // Talentos legados da ficha (compatibilidade)
    for (const tal of char.talents || []) {
      if (!tal || tal.enabled === false) continue;
      for (const mod of tal.modifiers || tal.effects || []) {
        let stat = mod.targetStat || mod.stat;
        if (stat === 'RESISTENCIA_GERAL') stat = 'RES_GERAL';
        else if (stat === 'ACUMULOS_GERAIS') stat = 'ACUMULO_GERAL';
        if (!(stat in flatMods)) continue;
        const val = Number(mod.value || 0);
        const mode = String(mod.modifierType || mod.mode || 'FLAT').toUpperCase();
        if (mode === 'PERCENT' || mode === 'PERCENTUAL' || mode === '%') {
          pctMods[stat] += val;
        } else {
          flatMods[stat] += val;
        }
      }
    }

    // 1. Raça Base e Sub-raça (Modificadores Flat / % e Bônus Inicial de Pontos de Talento)
    if (!char.isEnemy) {
      syncCharacterRaceBonusSkillPoints(char);
      const { race: baseRace, subrace: subRace } = getCharacterRaceAndSubrace(char);
      for (const rObj of [baseRace, subRace]) {
        if (!rObj) continue;
        for (const rEff of rObj.effects || rObj.modifiers || []) {
          let stat = rEff.targetStat || rEff.stat;
          if (stat === 'RESISTENCIA_GERAL') stat = 'RES_GERAL';
          else if (stat === 'ACUMULOS_GERAIS') stat = 'ACUMULO_GERAL';
          if (!(stat in flatMods)) continue;
          const val = Number(rEff.value || 0);
          const mode = String(rEff.modifierType || rEff.mode || 'FLAT').toUpperCase();
          if (mode === 'PERCENT' || mode === 'PERCENTUAL' || mode === '%') {
            pctMods[stat] += val;
          } else {
            flatMods[stat] += val;
          }
        }
      }
    }

    // 2. Classes (2 Efeitos de Classe + Subclasse Nv. 15+ com substituição 1-por-1 e 1 habilidade herdada) + Árvores de Habilidades
    if (!char.skillTreeProgress || typeof char.skillTreeProgress !== 'object') {
      char.skillTreeProgress = {};
    }

    const applyModEffectObj = (cEff, mult = 1) => {
      if (!cEff) return;
      let stat = cEff.targetStat || cEff.stat;
      if (stat === 'RESISTENCIA_GERAL') stat = 'RES_GERAL';
      else if (stat === 'ACUMULOS_GERAIS') stat = 'ACUMULO_GERAL';
      if (!(stat in flatMods)) return;
      const val = Number(cEff.value || 0) * mult;
      const mode = String(cEff.modifierType || cEff.mode || 'FLAT').toUpperCase();
      if (mode === 'PERCENT' || mode === 'PERCENTUAL' || mode === '%') {
        pctMods[stat] += val;
      } else {
        flatMods[stat] += val;
      }
    };

    const subInfo = !char.isEnemy ? getCharacterSubclassInfo(char) : null;
    if (subInfo && subInfo.baseClass) {
      const baseSlots = getNormalizedClassSlots(subInfo.baseClass);
      if (subInfo.isActive && subInfo.hasValidSlotSwap && subInfo.subclass) {
        const subSlots = getNormalizedClassSlots(subInfo.subclass);
        for (const cEff of baseSlots[subInfo.keptBaseSlotIndex].effects) {
          applyModEffectObj(cEff, 1);
        }
        for (const cEff of subSlots[subInfo.selectedSubclassSlotIndex].effects) {
          applyModEffectObj(cEff, 1);
        }
      } else {
        for (const slot of baseSlots) {
          for (const cEff of slot.effects) {
            applyModEffectObj(cEff, 1);
          }
        }
      }
    } else if (subInfo && subInfo.isActive && subInfo.subclass && subInfo.selectedSubclassSlotIndex !== null) {
      const subSlots = getNormalizedClassSlots(subInfo.subclass);
      for (const cEff of subSlots[subInfo.selectedSubclassSlotIndex].effects) {
        applyModEffectObj(cEff, 1);
      }
    }

    const completedTreeIds = [];
    let activePassivesApplied = 0;

    const processContainerNodes = (container, isClsEntity = false) => {
      if (!container || !Array.isArray(container.nodes) || container.nodes.length === 0) return;
      let spentPoints = 0;

      for (const node of container.nodes) {
        if (!node || !node.id) continue;
        const nState = getCharacterSkillNodeState(char, node);
        const catUpper = String(node.category || 'TALENTO').toUpperCase();
        if (nState.unlocked) {
          if (catUpper === 'TALENTO') {
            spentPoints += nState.rank * nState.costPerRank;
          } else {
            spentPoints += nState.unlockCost + nState.upgrades * nState.upgradeCost;
          }
        }

        if (nState.unlocked && nState.enabled) {
          if (catUpper === 'PASSIVA') {
            if (activePassivesApplied >= MAX_ACTIVE_TREE_PASSIVES) {
              if (char.skillTreeProgress[node.id]) {
                char.skillTreeProgress[node.id].enabled = false;
                char.skillTreeProgress[node.id].active = false;
              }
              continue;
            }
            activePassivesApplied += 1;
          }

          const mult = catUpper === 'TALENTO' ? nState.rank : 1;
          if (mult > 0) {
            for (const eff of node.effects || node.modifiers || []) {
              applyModEffectObj(eff, mult);
            }
          }
        }
      }

      if (!isClsEntity && spentPoints >= TREE_COMPLETION_POINTS_GOAL) {
        completedTreeIds.push(container.id);
        for (const cEff of container.completionEffects || []) {
          applyModEffectObj(cEff, 1);
        }
      }
    };

    if (subInfo && subInfo.baseClass) {
      processContainerNodes(subInfo.baseClass, true);
    }
    if (subInfo && subInfo.isActive && subInfo.inheritedNode) {
      processContainerNodes({ nodes: [subInfo.inheritedNode] }, true);
    }
    for (const tree of state.skillTrees || []) {
      processContainerNodes(tree, false);
    }

    const effectiveAttributes = {};
    char.attributes = char.attributes || {};
    for (const attr of CANONICAL_ATTRIBUTES) {
      const base = Math.max(7, Number(char.attributes[attr.key] ?? 8));
      char.attributes[attr.key] = base;
      const eff = Math.max(1, computeStatWithModifiers(base, flatMods[attr.key], pctMods[attr.key]));
      effectiveAttributes[attr.key] = {
        base,
        effective: eff,
        modifier: getAttributeModifier(eff),
        autoSuccessDc: getPassiveAutoSuccessDc(eff),
      };
    }

    const rawBaseWeight = Number(char.baseMaxWeight ?? char.maxWeight ?? 27);
    char.baseMaxWeight = Number.isFinite(rawBaseWeight) && rawBaseWeight >= 0 ? rawBaseWeight : 27;
    char.skillPassive = String(char.skillPassive || '').trim();
    char.skillActive = String(char.skillActive || '').trim();
    char.skillSupreme = String(char.skillSupreme || '').trim();

    char.elementalResistances = char.elementalResistances || {};
    const effectiveElementalResistances = {};
    const resGeralBonus =
      Number(flatMods.RES_GERAL || flatMods.RESISTENCIA_GERAL || 0) +
      Number(pctMods.RES_GERAL || pctMods.RESISTENCIA_GERAL || 0);

    for (const er of ELEMENTAL_RESISTANCE_TYPES) {
      const rawEr = Number(char.elementalResistances[er.key] ?? 0);
      const baseEr = Number.isFinite(rawEr) ? Number(rawEr.toFixed(1)) : 0;
      char.elementalResistances[er.key] = baseEr;
      const targetKey = `RES_${er.key}`;
      const bonusEr = Number(flatMods[targetKey] || 0) + Number(pctMods[targetKey] || 0) + resGeralBonus;
      effectiveElementalResistances[er.key] = Number((baseEr + bonusEr).toFixed(1));
    }

    // Cálculo dos Limites Máximos de Acúmulos (Painel de Acúmulos / Resistências de Status)
    const ACCUMULATION_STAT_MAP = {
      Congelamento: 'ACUMULO_CONGELAMENTO',
      Choque: 'ACUMULO_CHOQUE',
      Sangramento: 'ACUMULO_SANGRAMENTO',
      Chamas: 'ACUMULO_CHAMAS',
      Veneno: 'ACUMULO_VENENO',
      Atordoamento: 'ACUMULO_ATORDOAMENTO',
      Cegueira: 'ACUMULO_CEGUEIRA',
    };

    const flatAcumGeral = Number(flatMods.ACUMULO_GERAL || flatMods.ACUMULOS_GERAIS || 0);
    const pctAcumGeral = Number(pctMods.ACUMULO_GERAL || pctMods.ACUMULOS_GERAIS || 0);

    char.resistances = char.resistances || {};
    if (!char.initial) char.initial = {};
    if (!char.initial.resistances) char.initial.resistances = {};

    const effectiveResistances = {};
    for (const r of RESISTANCE_TYPES) {
      if (!char.resistances[r.name]) {
        char.resistances[r.name] = { current: 0, max: 100 };
      }
      const curEntry = char.resistances[r.name];
      const baseMax = Number(
        char.initial.resistances[r.name]?.max ?? curEntry.baseMax ?? curEntry.max ?? 100
      );
      curEntry.baseMax = baseMax;
      if (!char.initial.resistances[r.name]) {
        char.initial.resistances[r.name] = { current: curEntry.current || 0, max: baseMax };
      }

      const tStat = ACCUMULATION_STAT_MAP[r.name];
      const indivFlat = tStat ? Number(flatMods[tStat] || 0) : 0;
      const indivPct = tStat ? Number(pctMods[tStat] || 0) : 0;
      const totFlat = flatAcumGeral + indivFlat;
      const totPct = pctAcumGeral + indivPct;

      const effMax = Math.max(1, computeStatWithModifiers(baseMax, totFlat, totPct));
      curEntry.max = effMax;
      if (curEntry.current > effMax) {
        curEntry.current = effMax;
      }
      effectiveResistances[r.name] = {
        current: curEntry.current,
        max: effMax,
        baseMax,
      };
    }

    if (char.resistances['Cegueira']) {
      const curEntry = char.resistances['Cegueira'];
      const baseMax = Number(char.initial.resistances['Cegueira']?.max ?? curEntry.baseMax ?? curEntry.max ?? 100);
      curEntry.baseMax = baseMax;
      const indivFlat = Number(flatMods.ACUMULO_CEGUEIRA || 0);
      const indivPct = Number(pctMods.ACUMULO_CEGUEIRA || 0);
      const effMax = Math.max(1, computeStatWithModifiers(baseMax, flatAcumGeral + indivFlat, pctAcumGeral + indivPct));
      curEntry.max = effMax;
      if (curEntry.current > effMax) curEntry.current = effMax;
      effectiveResistances['Cegueira'] = { current: curEntry.current, max: effMax, baseMax };
    }

    char.baseMaxHp = Math.max(1, Number(char.baseMaxHp ?? char.maxHp ?? 80));
    char.baseMaxArmor = Math.max(0, Number(char.baseMaxArmor ?? char.maxArmor ?? 0));
    char.baseMaxMana = Math.max(0, Number(char.baseMaxMana ?? char.maxMana ?? 100));
    char.baseMaxPa = Math.max(0, Number(char.baseMaxPa ?? char.maxPa ?? 3));
    char.baseRegen = Number(char.baseRegen ?? char.regen ?? 20);
    char.baseDefense = Number(char.baseDefense ?? char.defense ?? 0);
    char.baseAttack = Number(char.baseAttack ?? char.attack ?? 0);
    char.baseArcana = Number(char.baseArcana ?? char.arcana ?? 0);
    char.baseSantidade = Number(char.baseSantidade ?? char.santidade ?? 0);
    char.baseResistancePercent = Number(char.baseResistancePercent ?? char.resistancePercent ?? 0);
    char.baseDamageReductionPercent = Number(char.baseDamageReductionPercent ?? char.damageReductionPercent ?? 0);
    char.armorDegradation = 0;

    const effMaxHp = Math.max(1, computeStatWithModifiers(char.baseMaxHp, flatMods.VIDA, pctMods.VIDA));
    const effMaxArmor = Math.max(0, computeStatWithModifiers(char.baseMaxArmor, flatMods.ARMADURA, pctMods.ARMADURA));
    const effMaxArmorRaw = effMaxArmor;
    const effMaxMana = Math.max(0, computeStatWithModifiers(char.baseMaxMana, flatMods.MANA, pctMods.MANA));
    const effMaxPa = Math.max(0, computeStatWithModifiers(char.baseMaxPa, flatMods.PA, pctMods.PA));
    const effMaxWeight = char.isEnemy
      ? 999
      : Math.max(0, computeStatWithModifiers(char.baseMaxWeight, flatMods.CAPACIDADE_PESO || 0, pctMods.CAPACIDADE_PESO || 0));
    const effRegen = Math.max(0, computeStatWithModifiers(char.baseRegen, flatMods.REGEN_MANA, pctMods.REGEN_MANA));
    const effRegenVida = Math.max(0, applyRounding(flatMods.REGEN_VIDA + effMaxHp * (pctMods.REGEN_VIDA / 100)));
    const effRegenArmadura = Math.max(
      0,
      applyRounding(flatMods.REGEN_ARMADURA + effMaxArmor * (pctMods.REGEN_ARMADURA / 100))
    );
    const effDef = computeStatWithModifiers(char.baseDefense, flatMods.DEFESA, pctMods.DEFESA);
    const effAtk = computeStatWithModifiers(char.baseAttack, flatMods.ATAQUE, pctMods.ATAQUE);
    const effArc = computeStatWithModifiers(char.baseArcana, flatMods.ARCANA, pctMods.ARCANA);
    const effSan = computeStatWithModifiers(char.baseSantidade, flatMods.SANTIDADE, pctMods.SANTIDADE);
    let effResPct = Math.max(0, Math.min(100, applyRounding(char.baseResistancePercent)));
    let effRedPct = Math.max(0, Math.min(100, applyRounding(char.baseDamageReductionPercent)));

    const isFrozen = (char.buffsNerfs || []).some(
      (b) =>
        b.statusKey === 'CONGELAMENTO' ||
        (b.name?.includes('Congelamento') &&
          b.statusKey !== 'IMUNIDADE_CONGELAMENTO' &&
          !b.name?.toLowerCase().includes('imunidade'))
    );
    if (isFrozen) {
      effResPct = Math.min(100, effResPct + 25);
      if (effectiveElementalResistances['FISICO'] !== undefined) {
        effectiveElementalResistances['FISICO'] = Number(
          ((effectiveElementalResistances['FISICO'] || 0) + 25).toFixed(1)
        );
      }
    }

    char.maxHp = effMaxHp;
    char.maxArmor = effMaxArmor;
    char.maxMana = effMaxMana;
    char.maxPa = effMaxPa;
    char.maxWeight = effMaxWeight;
    char.regen = effRegen;
    char.defense = effDef;
    char.attack = effAtk;
    char.arcana = effArc;
    char.santidade = effSan;
    char.resistancePercent = effResPct;
    char.damageReductionPercent = effRedPct;
    if (char.isEnemy) {
      char.turnsPerRound = Math.max(1, parseInt(char.turnsPerRound, 10) || 1);
    } else if ('turnsPerRound' in char) {
      delete char.turnsPerRound;
    }

    char.derived = {
      totalWeight: Number(totalWeight.toFixed(2)),
      effectiveMaxWeight: effMaxWeight,
      completedTreeIds,
      effectiveAttributes,
      effectiveElementalResistances,
      effectiveResistances,
      effectiveMaxArmorUnpenalized: effMaxArmorRaw,
      effectiveRegenVida: effRegenVida,
      effectiveRegenArmadura: effRegenArmadura,
    };

    char.hp = Math.max(0, Number(char.hp ?? char.maxHp));
    char.armor = Math.max(0, Number(char.armor ?? char.maxArmor));
    char.mana = Math.max(0, Number(char.mana ?? char.maxMana));
    char.pa = Math.max(0, Number(char.pa ?? char.maxPa));

    char.isDead = Boolean(char.isDead) || char.hp === 0;
    if (char.isDead) {
      char.hp = 0;
      char.pa = 0;
    }

    return char;
  }

  function recalculatePetDerived(pet, st = state) {
    if (!pet || typeof pet !== 'object') return pet;
    pet.isPet = true;
    pet.lockedByMaster = Boolean(pet.lockedByMaster);
    pet.name = String(pet.name || 'Pet Sem Nome').trim() || 'Pet Sem Nome';
    pet.species = String(pet.species || '').trim();
    const cleanAvatar = String(pet.avatarUrl || pet.avatar || '').trim() || null;
    pet.avatarUrl = cleanAvatar;
    pet.avatar = cleanAvatar;
    pet.image = String(pet.image || '').trim() || null;

    const charsList = Array.isArray(st?.characters) ? st.characters : [];
    const rawOwnerId = String(pet.ownerCharId || '').trim();
    const ownerChar =
      !pet.lockedByMaster && rawOwnerId
        ? charsList.find((c) => c && !c.isEnemy && !c.isPet && String(c.id) === rawOwnerId) || null
        : null;

    if (!ownerChar) {
      pet.ownerCharId = null;
    } else {
      pet.ownerCharId = String(ownerChar.id);
    }

    const ownerLevel = ownerChar ? Math.max(1, Math.round(Number(ownerChar.level || 1))) : 0;
    const growthBonus = ownerChar
      ? {
          hp: roundHalfToEven(2.2 * ownerLevel),
          attack: roundHalfToEven(0.5 * ownerLevel),
          arcana: roundHalfToEven(3.4 * ownerLevel),
          defense: roundHalfToEven(0.8 * ownerLevel),
        }
      : { hp: 0, attack: 0, arcana: 0, defense: 0 };

    const flatMods = {};
    const pctMods = {};
    for (const opt of EFFECT_TARGET_OPTIONS) {
      flatMods[opt.value] = 0;
      pctMods[opt.value] = 0;
    }

    const applyModEffectObj = (effObj) => {
      if (!effObj || typeof effObj !== 'object') return;
      let tStat = effObj.targetStat || effObj.stat;
      if (tStat === 'RESISTENCIA_GERAL') tStat = 'RES_GERAL';
      else if (tStat === 'ACUMULOS_GERAIS') tStat = 'ACUMULO_GERAL';
      if (!tStat || !(tStat in flatMods)) return;
      const val = Number(effObj.value || 0);
      if (!Number.isFinite(val) || val === 0) return;
      const mType = String(effObj.modifierType || effObj.mode || 'FLAT').toUpperCase();
      if (mType === 'PERCENT' || mType === 'PERCENTUAL' || mType === '%') {
        pctMods[tStat] += val;
      } else {
        flatMods[tStat] += val;
      }
    };

    if (!Array.isArray(pet.buffsNerfs)) pet.buffsNerfs = [];
    for (const bn of pet.buffsNerfs) {
      if (!bn || typeof bn !== 'object' || bn.enabled === false) continue;
      if (!isBuffEffectPermanent(bn) && Number(bn.duration || 0) <= 0) continue;
      for (const mod of bn.modifiers || []) {
        applyModEffectObj(mod);
      }
      if (
        bn.paModifier &&
        !(bn.modifiers || []).some((m) => m && (m.targetStat || m.stat) === 'PA')
      ) {
        flatMods.PA += Number(bn.paModifier || 0);
      }
    }

    for (const skKey of ['passives', 'actives', 'supremes']) {
      if (!Array.isArray(pet[skKey])) pet[skKey] = [];
      for (const sk of pet[skKey]) {
        if (!sk || typeof sk !== 'object') continue;
        if (sk.enabled === false) continue;
        for (const eff of sk.effects || sk.modifiers || []) {
          applyModEffectObj(eff);
        }
      }
    }

    pet.attributes = pet.attributes || {};
    const effectiveAttributes = {};
    for (const attr of CANONICAL_ATTRIBUTES) {
      const base = Math.max(1, Number(pet.attributes[attr.key] ?? 8));
      pet.attributes[attr.key] = base;
      const eff = Math.max(1, computeStatWithModifiers(base, flatMods[attr.key], pctMods[attr.key]));
      effectiveAttributes[attr.key] = {
        base,
        effective: eff,
        modifier: getAttributeModifier(eff),
        autoSuccessDc: getPassiveAutoSuccessDc(eff),
      };
    }

    pet.elementalResistances = pet.elementalResistances || {};
    const effectiveElementalResistances = {};
    const resGeralBonus = Number(flatMods.RES_GERAL || 0) + Number(pctMods.RES_GERAL || 0);
    for (const er of ELEMENTAL_RESISTANCE_TYPES) {
      const rawEr = Number(pet.elementalResistances[er.key] ?? 0);
      const baseEr = Number.isFinite(rawEr) ? Number(rawEr.toFixed(1)) : 0;
      pet.elementalResistances[er.key] = baseEr;
      const targetKey = `RES_${er.key}`;
      const bonusEr = Number(flatMods[targetKey] || 0) + Number(pctMods[targetKey] || 0) + resGeralBonus;
      effectiveElementalResistances[er.key] = Number((baseEr + bonusEr).toFixed(1));
    }

    const ACCUMULATION_STAT_MAP = {
      Congelamento: 'ACUMULO_CONGELAMENTO',
      Choque: 'ACUMULO_CHOQUE',
      Sangramento: 'ACUMULO_SANGRAMENTO',
      Chamas: 'ACUMULO_CHAMAS',
      Veneno: 'ACUMULO_VENENO',
      Atordoamento: 'ACUMULO_ATORDOAMENTO',
      Cegueira: 'ACUMULO_CEGUEIRA',
    };
    const flatAcumGeral = Number(flatMods.ACUMULO_GERAL || 0);
    const pctAcumGeral = Number(pctMods.ACUMULO_GERAL || 0);

    pet.resistances = pet.resistances || {};
    if (!pet.initial) pet.initial = {};
    if (!pet.initial.resistances) pet.initial.resistances = {};
    const effectiveResistances = {};
    for (const r of RESISTANCE_TYPES) {
      if (!pet.resistances[r.name]) {
        pet.resistances[r.name] = { current: 0, max: 100 };
      }
      const curEntry = pet.resistances[r.name];
      const baseMax = Number(
        pet.initial.resistances[r.name]?.max ?? curEntry.baseMax ?? curEntry.max ?? 100
      );
      curEntry.baseMax = baseMax;
      if (!pet.initial.resistances[r.name]) {
        pet.initial.resistances[r.name] = { current: 0, max: baseMax };
      }
      const tStat = ACCUMULATION_STAT_MAP[r.name];
      const indivFlat = tStat ? Number(flatMods[tStat] || 0) : 0;
      const indivPct = tStat ? Number(pctMods[tStat] || 0) : 0;
      const effMax = Math.max(1, computeStatWithModifiers(baseMax, flatAcumGeral + indivFlat, pctAcumGeral + indivPct));
      curEntry.max = effMax;
      curEntry.current = Math.max(0, Math.min(effMax, Number(curEntry.current || 0)));
      effectiveResistances[r.name] = { current: curEntry.current, max: effMax, baseMax };
    }

    pet.baseMaxHp = Math.max(1, Number(pet.baseMaxHp ?? pet.maxHp ?? 60));
    pet.baseMaxArmor = Math.max(0, Number(pet.baseMaxArmor ?? pet.maxArmor ?? 0));
    pet.baseMaxMana = Math.max(0, Number(pet.baseMaxMana ?? pet.maxMana ?? 50));
    pet.baseMaxPa = Math.max(0, Number(pet.baseMaxPa ?? pet.maxPa ?? 2));
    pet.baseRegen = Number(pet.baseRegen ?? pet.manaRegen ?? pet.regen ?? 15);
    pet.baseDefense = Number(pet.baseDefense ?? pet.defense ?? 0);
    pet.baseAttack = Number(pet.baseAttack ?? pet.attack ?? 0);
    pet.baseArcana = Number(pet.baseArcana ?? pet.arcana ?? 0);
    pet.baseSantidade = Number(pet.baseSantidade ?? pet.santidade ?? 0);
    pet.resistancePercent = Number(pet.resistancePercent ?? 0);
    pet.damageReductionPercent = Number(pet.damageReductionPercent ?? 0);

    const scaledBaseHp = pet.baseMaxHp + growthBonus.hp;
    const scaledBaseAtk = pet.baseAttack + growthBonus.attack;
    const scaledBaseArc = pet.baseArcana + growthBonus.arcana;
    const scaledBaseDef = pet.baseDefense + growthBonus.defense;

    const effMaxHp = Math.max(1, computeStatWithModifiers(scaledBaseHp, flatMods.VIDA, pctMods.VIDA));
    const effMaxArmor = Math.max(0, computeStatWithModifiers(pet.baseMaxArmor, flatMods.ARMADURA, pctMods.ARMADURA));
    const effMaxMana = Math.max(0, computeStatWithModifiers(pet.baseMaxMana, flatMods.MANA, pctMods.MANA));
    const effMaxPa = Math.max(0, computeStatWithModifiers(pet.baseMaxPa, flatMods.PA, pctMods.PA));
    const effRegen = Math.max(0, computeStatWithModifiers(pet.baseRegen, flatMods.REGEN_MANA, pctMods.REGEN_MANA));
    const effRegenVida = Math.max(0, applyRounding(flatMods.REGEN_VIDA + effMaxHp * (pctMods.REGEN_VIDA / 100)));
    const effRegenArmadura = Math.max(0, applyRounding(flatMods.REGEN_ARMADURA + effMaxArmor * (pctMods.REGEN_ARMADURA / 100)));
    const effDef = computeStatWithModifiers(scaledBaseDef, flatMods.DEFESA, pctMods.DEFESA);
    const effAtk = computeStatWithModifiers(scaledBaseAtk, flatMods.ATAQUE, pctMods.ATAQUE);
    const effArc = computeStatWithModifiers(scaledBaseArc, flatMods.ARCANA, pctMods.ARCANA);
    const effSan = computeStatWithModifiers(pet.baseSantidade, flatMods.SANTIDADE, pctMods.SANTIDADE);

    const prevMaxHp = Number(pet._lastComputedMaxHp ?? pet.maxHp ?? effMaxHp) || effMaxHp;
    let nextHp = pet.hp === undefined || pet.hp === null ? effMaxHp : Math.max(0, Number(pet.hp));
    if (nextHp === 0 || pet.isDead) {
      nextHp = 0;
    } else if (prevMaxHp > 0 && prevMaxHp !== effMaxHp) {
      if (nextHp >= prevMaxHp) {
        nextHp = effMaxHp;
      } else {
        const ratio = nextHp / prevMaxHp;
        nextHp = Math.max(1, Math.min(effMaxHp, roundHalfToEven(ratio * effMaxHp)));
      }
    } else if (!pet._allowHpOverflow) {
      nextHp = Math.min(nextHp, effMaxHp);
    }

    pet._lastComputedMaxHp = effMaxHp;
    pet.maxHp = effMaxHp;
    pet.hp = pet._allowHpOverflow ? Math.max(0, nextHp) : Math.max(0, Math.min(nextHp, effMaxHp));
    pet.maxArmor = effMaxArmor;
    pet.maxMana = effMaxMana;
    pet.maxPa = effMaxPa;
    pet.manaRegen = effRegen;
    pet.regen = effRegen;
    pet.defense = effDef;
    pet.attack = effAtk;
    pet.arcana = effArc;
    pet.santidade = effSan;

    pet.armor = Math.max(0, Number(pet.armor ?? pet.maxArmor));
    pet.mana = Math.max(0, Number(pet.mana ?? pet.maxMana));
    pet.pa = Math.max(0, Number(pet.pa ?? pet.maxPa));
    pet.isDead = Boolean(pet.isDead) || pet.hp === 0;
    if (pet.isDead) {
      pet.hp = 0;
      pet.pa = 0;
    }

    pet.derived = {
      ownerCharId: ownerChar ? ownerChar.id : null,
      ownerCharName: ownerChar ? ownerChar.name : null,
      ownerLevel,
      growthBonus,
      effectiveAttributes,
      effectiveElementalResistances,
      effectiveResistances,
      effectiveMaxHp: effMaxHp,
      effectiveMaxArmor: effMaxArmor,
      effectiveMaxMana: effMaxMana,
      effectiveMaxPa: effMaxPa,
      effectiveRegen: effRegen,
      effectiveRegenVida: effRegenVida,
      effectiveRegenArmadura: effRegenArmadura,
      effectiveDefense: effDef,
      effectiveAttack: effAtk,
      effectiveArcana: effArc,
      effectiveSantidade: effSan,
    };

    return pet;
  }

  function recalculateAllPets(st = state) {
    if (!st || !Array.isArray(st.pets)) return;
    const usedOwners = new Set();
    for (const pet of st.pets) {
      if (!pet || typeof pet !== 'object') continue;
      if (pet.lockedByMaster) {
        pet.ownerCharId = null;
      } else if (pet.ownerCharId) {
        const oid = String(pet.ownerCharId);
        if (usedOwners.has(oid)) {
          pet.ownerCharId = null;
        } else {
          usedOwners.add(oid);
        }
      }
      recalculatePetDerived(pet, st);
    }
  }

  function findCombatEntityById(entityId, st = state) {
    if (!entityId || !st) return null;
    const idStr = String(entityId);
    const ch = (st.characters || []).find((c) => c && String(c.id) === idStr);
    if (ch) return ch;
    return (st.pets || []).find((p) => p && String(p.id) === idStr) || null;
  }

  function recalculateEntityDerived(entity, st = state) {
    if (!entity) return null;
    if (entity.isPet) {
      return recalculatePetDerived(entity, st);
    }
    const res = recalculateCharacterDerived(entity);
    recalculateAllPets(st);
    return res;
  }

  function evaluateDamagePipelineClient(attacker, target, isTrueDamage) {
    const rounding = state.room?.roundingMode || 'ROUND_DOWN';
    const baseDamage = Math.max(0, Number(attacker.baseDamage || 0));
    const multipliers = Number(attacker.statusMultipliers || 0);
    const bonusPct = Number(attacker.damageBonusPercent || 0);
    const lethalityPct = Math.max(0, Math.min(100, Number(attacker.lethalityPercent || 0)));
    const penetrationPct = Math.max(0, Math.min(100, Number(attacker.penetrationPercent || 0)));
    const rupturePct = Math.max(0, Math.min(100, Number(attacker.rupturePercent || 0)));

    const tDef = Number(target.defense || 0);
    const tResPct = Math.max(0, Math.min(100, Number(target.resistancePercent || 0)));
    const tRedPct = Math.max(0, Math.min(100, Number(target.damageReductionPercent || 0)));
    const curArmor = Math.max(0, Number(target.currentArmor || 0));
    const maxArmor = Math.max(0, Number(target.maxArmor || 0));
    const curHp = Math.max(0, Number(target.currentHp || 0));

    const dBaseEff = Math.max(0, baseDamage + multipliers);
    const dRaw = dBaseEff * (1 + bonusPct / 100);

    if (isTrueDamage) {
      const finalDamage = Math.max(0, applyRounding(dRaw, rounding));
      return {
        dRaw: Number(dRaw.toFixed(1)),
        dAfterDefense: Number(dRaw.toFixed(1)),
        dAfterResistance: Number(dRaw.toFixed(1)),
        finalDamage,
        nextArmor: curArmor,
        armorDegradedBy: 0,
        nextHp: Math.max(0, curHp - finalDamage),
      };
    }

    const effDef = Math.max(0, tDef * (1 - lethalityPct / 100));
    const d1 = Math.max(0, dRaw - effDef);

    const effRes = Math.max(0, Math.min(100, tResPct * (1 - penetrationPct / 100)));
    const d2 = d1 * (1 - effRes / 100);

    const effRed = Math.max(0, Math.min(100, tRedPct * (1 - rupturePct / 100)));
    const dFinalRaw = d2 * (1 - effRed / 100);

    const finalDamage = Math.max(0, applyRounding(dFinalRaw, rounding));

    let nextArmor = curArmor;
    let nextHp = curHp;
    let armorDegradedBy = 0;

    if (finalDamage > curArmor) {
      const overflow = finalDamage - curArmor;
      nextArmor = 0;
      armorDegradedBy = 0;
      nextHp = Math.max(0, curHp - overflow);
    } else {
      nextArmor = curArmor - finalDamage;
    }

    return {
      dRaw: Number(dRaw.toFixed(1)),
      dAfterDefense: Number(d1.toFixed(1)),
      dAfterResistance: Number(d2.toFixed(1)),
      finalDamage,
      nextArmor,
      armorDegradedBy,
      nextHp,
    };
  }

  // ===========================================================================
  // Controle de Papel (Host = Mestre vs Jogador) e Permissões
  // ===========================================================================
  function isEffectiveMaster() {
    return state.isHost && !state.simulatingPlayer;
  }

  function getActiveMember() {
    if (isEffectiveMaster()) {
      return state.members.find((m) => m.role === 'MESTRE') || state.members[0];
    }
    if (state.simulatingPlayer) {
      return (
        state.members.find((m) => m.role === 'JOGADOR') || {
          id: 'simulated_player',
          ip: '26.0.0.99',
          role: 'JOGADOR',
          name: 'Jogador (Visão Teste)',
          nickname: 'Jogador (Visão Teste)',
          characterId: null,
          permissions: getDefaultPermissionsForPreset('JOGADOR_COMUM'),
        }
      );
    }
    return (
      state.members.find((m) => m.id === state.localMemberId || (state.localClientIp && m.ip === state.localClientIp)) ||
      state.members.find((m) => m.role === 'JOGADOR') ||
      state.members[0]
    );
  }

  // ===========================================================================
  // Permissões por Categoria & Presets Canônicos
  // ===========================================================================
  const PERMISSION_CATEGORIES = [
    {
      id: 'characters',
      title: 'Personagens & Fichas',
      icon: 'game-icons:hooded-figure',
      description: 'Criação, edição, visualização e concessão de XP/níveis.',
      permissions: [
        {
          key: 'char_manage_own',
          name: 'Gerenciar Própria Ficha',
          description: 'Editar atributos, talentos, habilidades e usar inventário do próprio personagem.',
          defaultVal: true,
        },
        {
          key: 'char_view_others',
          name: 'Visualizar Outros Personagens',
          description: 'Abrir e inspecionar fichas de outros jogadores em modo somente leitura.',
          defaultVal: true,
        },
        {
          key: 'char_create',
          name: 'Criar Novos Personagens',
          description: 'Criar novas fichas de personagens na mesa através do botão ＋ CRIAR.',
          defaultVal: false,
        },
        {
          key: 'char_edit_others',
          name: 'Editar Fichas de Outros',
          description: 'Alterar atributos, talentos, habilidades e dados de fichas de outros jogadores.',
          defaultVal: false,
        },
        {
          key: 'char_delete',
          name: 'Excluir Personagens',
          description: 'Excluir fichas de personagens da mesa permanentemente.',
          defaultVal: false,
        },
        {
          key: 'char_reorder',
          name: 'Reordenar Fichas',
          description: 'Mudar a ordem dos cards de personagens na mesa arrastando pelo cabeçalho.',
          defaultVal: false,
        },
        {
          key: 'char_grant_xp',
          name: 'Distribuir XP / Nível em Lote',
          description: 'Conceder experiência e alterar níveis e pontos de atributos de personagens.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'combat',
      title: 'Combate, Turnos & Acúmulos',
      icon: 'game-icons:crossed-swords',
      description: 'Controle de batalha, iniciativa, avançar turnos, cargas e dano.',
      permissions: [
        {
          key: 'combat_advance_own_turn',
          name: 'Avançar Próprio Turno',
          description: 'Avançar o turno da batalha quando for a vez do seu próprio personagem.',
          defaultVal: true,
        },
        {
          key: 'combat_manage_battle',
          name: 'Iniciar / Encerrar Batalha',
          description: 'Iniciar novas batalhas e encerrar batalhas ativas na mesa.',
          defaultVal: false,
        },
        {
          key: 'combat_edit_order',
          name: 'Editar Ordem de Batalha',
          description: 'Alterar a fila de iniciativa e posições dos combatentes na sidebar.',
          defaultVal: false,
        },
        {
          key: 'combat_advance_any_turn',
          name: 'Avançar Qualquer Turno',
          description: 'Forçar o avanço de turno de qualquer participante ou inimigo.',
          defaultVal: false,
        },
        {
          key: 'combat_manage_charges',
          name: 'Controlar Cargas de Batalha',
          description: 'Adicionar, gastar ou resetar o contador de Cargas de batalha.',
          defaultVal: false,
        },
        {
          key: 'combat_apply_damage_others',
          name: 'Ações Rápidas nos Cards (Dano/Vida/Armadura/Mana/Resetar)',
          description: 'Permite usar os 5 botões inferiores dos cards em si mesmo, aliados e inimigos na mesa.',
          defaultVal: true,
        },
        {
          key: 'combat_manage_accumulations_others',
          name: 'Gerenciar Acúmulos / Buffs de Terceiros',
          description: 'Alterar acúmulos, buffs e debuffs de outros personagens e inimigos.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'inventory',
      title: 'Itens, Inventário & Ouro',
      icon: 'game-icons:backpack',
      description: 'Visualização e manipulação de mochilas, catálogo de itens e moedas.',
      permissions: [
        {
          key: 'inventory_view_others',
          name: 'Visualizar Outros Inventários',
          description: 'Abrir mochilas de outros jogadores em modo somente leitura.',
          defaultVal: true,
        },
        {
          key: 'inventory_transfer_any',
          name: 'Transferir Itens entre Inventários (Qualquer Ficha)',
          description: 'Mover e transferir itens de qualquer ficha para outra ficha da mesa.',
          defaultVal: true,
        },
        {
          key: 'inventory_edit_others',
          name: 'Modificar Inventários de Outros',
          description: 'Adicionar, remover livremente ou equipar itens de outros jogadores.',
          defaultVal: false,
        },
        {
          key: 'item_manage_catalog',
          name: 'Gerenciar Catálogo de Itens',
          description: 'Criar, editar e excluir itens do compêndio geral do jogo.',
          defaultVal: false,
        },
        {
          key: 'gold_manage',
          name: 'Gerenciar Ouro Global',
          description: 'Alterar o saldo de moedas de ouro do cofre compartilhado livremente.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'shop',
      title: 'Loja, Mercadores & Escrow',
      icon: 'game-icons:shop',
      description: 'Compra, venda, gerenciamento de NPCs mercadores e aprovações.',
      permissions: [
        {
          key: 'shop_buy_sell',
          name: 'Comprar e Vender na Loja',
          description: 'Comprar produtos dos mercadores e solicitar vendas para o Escrow.',
          defaultVal: true,
        },
        {
          key: 'shop_manage_npcs',
          name: 'Gerenciar Mercadores (NPCs)',
          description: 'Criar mercadores, definir estoque, preços e tipos de moeda.',
          defaultVal: false,
        },
        {
          key: 'shop_approve_escrow',
          name: 'Aprovar Vendas no Escrow',
          description: 'Avaliar e aprovar ou recusar solicitações de venda de jogadores.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'bestiary',
      title: 'Bestiário & Invocação',
      icon: 'game-icons:monster-grasp',
      description: 'Acesso a criaturas hostis, revelação e convocação para a mesa.',
      permissions: [
        {
          key: 'bestiary_view_revealed',
          name: 'Ver Bestas Reveladas',
          description: 'Ver fichas e dados de criaturas reveladas pelo Mestre.',
          defaultVal: true,
        },
        {
          key: 'bestiary_view_hidden',
          name: 'Ver Bestas Ocultas',
          description: 'Acessar informações completas de monstros não revelados aos jogadores.',
          defaultVal: false,
        },
        {
          key: 'bestiary_manage',
          name: 'Gerenciar Bestiário',
          description: 'Criar, editar e excluir criaturas do Bestiário.',
          defaultVal: false,
        },
        {
          key: 'bestiary_summon',
          name: 'Trazer Inimigos para Mesa',
          description: 'Puxar monstros do Bestiário para o combate e dispensá-los.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'system',
      title: 'Missões & Sistema',
      icon: 'game-icons:scroll-quill',
      description: 'Mural de missões, recompensas, histórico temporal e auditoria.',
      permissions: [
        {
          key: 'mission_accept',
          name: 'Aceitar Missões',
          description: 'Aceitar missões disponíveis no mural com o próprio personagem.',
          defaultVal: true,
        },
        {
          key: 'mission_manage',
          name: 'Gerenciar Mural de Missões',
          description: 'Criar, editar e remover missões do mural.',
          defaultVal: false,
        },
        {
          key: 'mission_approve',
          name: 'Aprovar Conclusão de Missões',
          description: 'Validar missões concluídas e distribuir as recompensas.',
          defaultVal: false,
        },
        {
          key: 'system_undo_redo',
          name: 'Desfazer / Refazer (Undo/Redo)',
          description: 'Usar o histórico temporal para reverter mutações do jogo.',
          defaultVal: false,
        },
        {
          key: 'system_view_audit_log',
          name: 'Ver Histórico de Auditoria',
          description: 'Consultar o log completo de ações dos participantes.',
          defaultVal: false,
        },
      ],
    },
    {
      id: 'skill_trees',
      title: 'Árvore de Habilidades',
      icon: 'game-icons:tree-branch',
      description: 'Gestão completa de árvores e nós.',
      permissions: [
        {
          key: 'manageSkillTrees',
          name: 'Gerenciar Árvores de Habilidades (Controle Total)',
          description: 'Concede liberdade total para criar, editar, duplicar, ocultar, reordenar e excluir árvores de habilidades e seus nós.',
          defaultVal: false,
        },
      ],
    },
  ];

  const PRESET_DEFINITIONS = {
    JOGADOR_COMUM: {
      char_manage_own: true,
      char_view_others: true,
      char_create: true,
      char_edit_others: false,
      char_delete: false,
      char_reorder: false,
      char_grant_xp: false,
      combat_advance_own_turn: true,
      combat_manage_battle: false,
      combat_edit_order: false,
      combat_advance_any_turn: false,
      combat_manage_charges: true,
      combat_apply_damage_others: true,
      combat_manage_accumulations_others: false,
      inventory_view_others: true,
      inventory_transfer_any: true,
      inventory_edit_others: false,
      item_manage_catalog: false,
      gold_manage: false,
      shop_buy_sell: true,
      shop_manage_npcs: false,
      shop_approve_escrow: false,
      bestiary_view_revealed: true,
      bestiary_view_hidden: false,
      bestiary_manage: false,
      bestiary_summon: false,
      mission_accept: true,
      mission_manage: false,
      mission_approve: false,
      system_undo_redo: false,
      system_view_audit_log: true,
      manageSkillTrees: false,
    },
    SUB_MESTRE: {
      char_manage_own: true,
      char_view_others: true,
      char_create: true,
      char_edit_others: true,
      char_delete: false,
      char_reorder: false,
      char_grant_xp: true,
      combat_advance_own_turn: true,
      combat_manage_battle: true,
      combat_edit_order: true,
      combat_advance_any_turn: true,
      combat_manage_charges: true,
      combat_apply_damage_others: true,
      combat_manage_accumulations_others: true,
      inventory_view_others: true,
      inventory_transfer_any: true,
      inventory_edit_others: true,
      item_manage_catalog: false,
      gold_manage: false,
      shop_buy_sell: true,
      shop_manage_npcs: true,
      shop_approve_escrow: true,
      bestiary_view_revealed: true,
      bestiary_view_hidden: false,
      bestiary_manage: false,
      bestiary_summon: true,
      mission_accept: true,
      mission_manage: true,
      mission_approve: true,
      system_undo_redo: false,
      system_view_audit_log: true,
      manageSkillTrees: true,
    },
    ESPECTADOR: {
      char_manage_own: false,
      char_view_others: true,
      char_create: false,
      char_edit_others: false,
      char_delete: false,
      char_reorder: false,
      char_grant_xp: false,
      combat_advance_own_turn: false,
      combat_manage_battle: false,
      combat_edit_order: false,
      combat_advance_any_turn: false,
      combat_manage_charges: false,
      combat_apply_damage_others: false,
      combat_manage_accumulations_others: false,
      inventory_view_others: true,
      inventory_transfer_any: false,
      inventory_edit_others: false,
      item_manage_catalog: false,
      gold_manage: false,
      shop_buy_sell: false,
      shop_manage_npcs: false,
      shop_approve_escrow: false,
      bestiary_view_revealed: true,
      bestiary_view_hidden: false,
      bestiary_manage: false,
      bestiary_summon: false,
      mission_accept: false,
      mission_manage: false,
      mission_approve: false,
      system_undo_redo: false,
      system_view_audit_log: false,
      manageSkillTrees: false,
    },
  };

  function syncLegacyPermAliases(perms) {
    if (!perms || typeof perms !== 'object') return;
    perms.canCreateCharacters = Boolean(perms.char_create);
    perms.canEditOwnCharacter = Boolean(perms.char_manage_own);
    perms.canEditOtherCharacters = Boolean(perms.char_edit_others);
    perms.canDeleteCharacters = Boolean(perms.char_delete);
    perms.canViewOtherInventories = Boolean(perms.inventory_view_others);
    perms.canManageItemsCatalog = Boolean(perms.item_manage_catalog);
    perms.canApproveSales = Boolean(perms.shop_approve_escrow);
    perms.canManageShopNpcs = Boolean(perms.shop_manage_npcs);
    perms.canManageGold = Boolean(perms.gold_manage);
    perms.canManageQuests = Boolean(perms.mission_manage);
    perms.canViewAudit = Boolean(perms.system_view_audit_log);
    const manageTrees = Boolean(perms.manageSkillTrees ?? perms.skill_tree_manage ?? perms.canManageSkillTrees);
    perms.manageSkillTrees = manageTrees;
    perms.skill_tree_manage = manageTrees;
    perms.canManageSkillTrees = manageTrees;
  }

  function getDefaultPermissionsForPreset(preset) {
    if (!preset) return { preset: 'JOGADOR_COMUM', ...PRESET_DEFINITIONS.JOGADOR_COMUM };
    const norm = String(preset).toUpperCase();
    if (norm === 'MESTRE_TOTAL') {
      return masterFullPermissionsClient();
    }
    const custom = (state.customPermissionPresets || []).find(
      (cp) => cp && (cp.id === preset || cp.id === norm || (cp.name && cp.name.toUpperCase() === norm))
    );
    if (custom && custom.permissions) {
      const perms = { preset: custom.id, ...deepClone(custom.permissions) };
      syncLegacyPermAliases(perms);
      return perms;
    }
    const def = PRESET_DEFINITIONS[norm] || PRESET_DEFINITIONS.JOGADOR_COMUM;
    const perms = { preset: norm in PRESET_DEFINITIONS ? norm : 'PERSONALIZADO', ...def };
    syncLegacyPermAliases(perms);
    return perms;
  }

  function masterFullPermissionsClient() {
    const full = { preset: 'MESTRE_TOTAL' };
    PERMISSION_CATEGORIES.forEach((cat) => {
      cat.permissions.forEach((p) => {
        full[p.key] = true;
      });
    });
    syncLegacyPermAliases(full);
    return full;
  }

  function detectMatchingPreset(perms) {
    if (!perms) return 'JOGADOR_COMUM';
    if (perms.preset) {
      const explicitCustom = (state.customPermissionPresets || []).find((cp) => cp && cp.id === perms.preset);
      if (explicitCustom && explicitCustom.permissions) {
        let matches = true;
        for (const cat of PERMISSION_CATEGORIES) {
          for (const p of cat.permissions) {
            if (Boolean(perms[p.key]) !== Boolean(explicitCustom.permissions[p.key])) {
              matches = false;
              break;
            }
          }
          if (!matches) break;
        }
        if (matches) return explicitCustom.id;
      }
      if (PRESET_DEFINITIONS[perms.preset]) {
        const defObj = PRESET_DEFINITIONS[perms.preset];
        let matches = true;
        for (const [k, v] of Object.entries(defObj)) {
          if (Boolean(perms[k]) !== Boolean(v)) {
            matches = false;
            break;
          }
        }
        if (matches) return perms.preset;
      }
    }
    for (const cp of (state.customPermissionPresets || [])) {
      if (!cp || !cp.permissions) continue;
      let matches = true;
      for (const cat of PERMISSION_CATEGORIES) {
        for (const p of cat.permissions) {
          if (Boolean(perms[p.key]) !== Boolean(cp.permissions[p.key])) {
            matches = false;
            break;
          }
        }
        if (!matches) break;
      }
      if (matches) return cp.id;
    }
    for (const [presetKey, defObj] of Object.entries(PRESET_DEFINITIONS)) {
      let matches = true;
      for (const [k, v] of Object.entries(defObj)) {
        if (Boolean(perms[k]) !== Boolean(v)) {
          matches = false;
          break;
        }
      }
      if (matches) return presetKey;
    }
    return 'PERSONALIZADO';
  }

  const PERM_LEGACY_MAP = {
    char_manage_own: 'canEditOwnCharacter',
    char_create: 'canCreateCharacters',
    char_edit_others: 'canEditOtherCharacters',
    char_delete: 'canDeleteCharacters',
    inventory_view_others: 'canViewOtherInventories',
    item_manage_catalog: 'canManageItemsCatalog',
    shop_approve_escrow: 'canApproveSales',
    shop_manage_npcs: 'canManageShopNpcs',
    gold_manage: 'canManageGold',
    mission_manage: 'canManageQuests',
    system_view_audit_log: 'canViewAudit',
    manageSkillTrees: 'skill_tree_manage',
    skill_tree_manage: 'manageSkillTrees',
  };
  const LEGACY_TO_PERM_MAP = {
    canEditOwnCharacter: 'char_manage_own',
    canCreateCharacters: 'char_create',
    canEditOtherCharacters: 'char_edit_others',
    canDeleteCharacters: 'char_delete',
    canViewOtherInventories: 'inventory_view_others',
    canManageItemsCatalog: 'item_manage_catalog',
    canApproveSales: 'shop_approve_escrow',
    canManageShopNpcs: 'shop_manage_npcs',
    canManageGold: 'gold_manage',
    canManageQuests: 'mission_manage',
    canViewAudit: 'system_view_audit_log',
    canManageSkillTrees: 'manageSkillTrees',
    skill_tree_manage: 'manageSkillTrees',
  };

  function hasPermission(permKey) {
    if (isEffectiveMaster()) return true;
    const member = getActiveMember();
    if (!member || !member.permissions) return false;
    const perms = member.permissions;

    if (perms[permKey] !== undefined) return Boolean(perms[permKey]);
    if (PERM_LEGACY_MAP[permKey] && perms[PERM_LEGACY_MAP[permKey]] !== undefined) {
      return Boolean(perms[PERM_LEGACY_MAP[permKey]]);
    }
    if (LEGACY_TO_PERM_MAP[permKey] && perms[LEGACY_TO_PERM_MAP[permKey]] !== undefined) {
      return Boolean(perms[LEGACY_TO_PERM_MAP[permKey]]);
    }
    const def = getDefaultPermissionsForPreset(perms.preset || (member.role === 'MESTRE' ? 'MESTRE_TOTAL' : 'JOGADOR_COMUM'));
    if (def && def[permKey] !== undefined) {
      return Boolean(def[permKey]);
    }
    return false;
  }

  function isCharacterOwner(char) {
    if (!char) return false;
    if (char.isEnemy || char.type === 'enemy' || char.bestiaryId) return false;
    const activeMem = getActiveMember();
    if (!activeMem) return false;

    if (char.ownerId && (char.ownerId === activeMem.id || char.ownerId === state.localMemberId)) return true;
    if (activeMem.characterId && activeMem.characterId === char.id) return true;
    if (char.ownerMemberId && char.ownerMemberId === activeMem.id) return true;
    if (!state.simulatingPlayer && state.localClientIp && char.ownerIp && char.ownerIp === state.localClientIp) {
      return true;
    }
    if (activeMem.ip && char.ownerIp && char.ownerIp === activeMem.ip) {
      return true;
    }
    return false;
  }

  function isCharMesaCompact(char) {
    if (!char || typeof char !== 'object') return false;
    if (char.mesaCompact !== undefined) return Boolean(char.mesaCompact);
    return Boolean(char.isCompact);
  }

  function getPlayerOwnedCharacters(st = state) {
    const chars = Array.isArray(st?.characters) ? st.characters : [];
    const activeMem = getActiveMember();
    const owned = [];
    if (activeMem?.characterId) {
      const linked = chars.find((c) => c && !c.isEnemy && !c.isPet && c.id === activeMem.characterId);
      if (linked) owned.push(linked);
    }
    for (const c of chars) {
      if (!c || c.isEnemy || c.isPet) continue;
      if (owned.some((x) => x.id === c.id)) continue;
      if (isCharacterOwner(c)) owned.push(c);
    }
    return owned;
  }

  function getMyLinkedCharacter(st = state) {
    const owned = getPlayerOwnedCharacters(st);
    return owned.length > 0 ? owned[0] : null;
  }

  function isPetOwner(pet, st = state) {
    if (!pet || !pet.ownerCharId) return false;
    const ownerChar = (st?.characters || []).find(
      (c) => c && !c.isEnemy && String(c.id) === String(pet.ownerCharId)
    );
    return Boolean(ownerChar && isCharacterOwner(ownerChar));
  }

  function canEditCharacter(char) {
    if (!char) return false;
    if (isEffectiveMaster()) return true;
    if (char.isPet) {
      if (isPetOwner(char)) return hasPermission('char_manage_own');
      return hasPermission('char_edit_others');
    }
    if (char.isEnemy) return false;

    if (isCharacterOwner(char)) {
      return hasPermission('char_manage_own');
    }
    return hasPermission('char_edit_others');
  }

  function canViewCharacter(char) {
    if (!char) return false;
    if (isEffectiveMaster()) return true;
    if (char.isPet) return true;
    if (char.isEnemy) {
      const bestiaryRef = (state.bestiary || []).find((b) => b.id === char.bestiaryId);
      const isRevealed = bestiaryRef ? Boolean(bestiaryRef.reveladoParaJogadores) : Boolean(char.reveladoParaJogadores);
      return isRevealed || hasPermission('bestiary_view_hidden');
    }
    if (isCharacterOwner(char)) return true;
    return hasPermission('char_view_others') || hasPermission('char_edit_others');
  }

  function canEditInventory(char) {
    if (!char || char.isPet) return false;
    if (isEffectiveMaster()) return true;
    if (char.isEnemy) return false;

    if (isCharacterOwner(char)) {
      return hasPermission('char_manage_own');
    }
    return hasPermission('inventory_edit_others');
  }

  function canTransferFromInventory(char) {
    if (!char || char.isPet) return false;
    if (isEffectiveMaster()) return true;
    if (char.isEnemy) return false;
    if (hasPermission('inventory_transfer_any')) return true;
    if (isCharacterOwner(char)) return hasPermission('char_manage_own');
    return hasPermission('inventory_edit_others');
  }

  function canViewInventory(char) {
    if (!char || char.isPet) return false;
    if (isEffectiveMaster()) return true;
    if (char.isEnemy) return false;
    if (isCharacterOwner(char)) return true;
    return (
      hasPermission('inventory_view_others') ||
      hasPermission('inventory_transfer_any') ||
      hasPermission('inventory_edit_others')
    );
  }

  function canApplyCombatActions(char) {
    if (!char) return false;
    if (isEffectiveMaster()) return true;
    if (char.isPet) {
      if (isPetOwner(char)) return hasPermission('char_manage_own');
      return hasPermission('combat_apply_damage_others');
    }
    if (char.isEnemy) {
      return hasPermission('combat_apply_damage_others');
    }
    if (isCharacterOwner(char)) {
      return hasPermission('char_manage_own');
    }
    return hasPermission('combat_apply_damage_others');
  }

  function canAdjustPa(char) {
    if (!char) return false;
    if (isEffectiveMaster()) return true;
    if (char.isPet) {
      if (isPetOwner(char)) return hasPermission('char_manage_own');
      return hasPermission('combat_apply_damage_others');
    }
    if (char.isEnemy) {
      return hasPermission('combat_apply_damage_others') || hasPermission('combat_edit_order');
    }
    if (isCharacterOwner(char)) {
      return hasPermission('char_manage_own');
    }
    return hasPermission('combat_apply_damage_others');
  }

  function canManageAccumulations(char) {
    if (!char) return false;
    if (isEffectiveMaster()) return true;
    if (char.isPet) {
      if (isPetOwner(char)) return hasPermission('char_manage_own');
      return hasPermission('combat_manage_accumulations_others');
    }
    if (char.isEnemy) {
      return hasPermission('combat_manage_accumulations_others');
    }
    if (isCharacterOwner(char)) {
      return hasPermission('char_manage_own');
    }
    return hasPermission('combat_manage_accumulations_others');
  }

  function canManageSkillTrees() {
    return isEffectiveMaster() || hasPermission('manageSkillTrees');
  }

  function updateRoleUI() {
    const roleBtn = document.getElementById('btn-role-badge');
    const roleIcon = document.getElementById('role-badge-icon');
    const roleText = document.getElementById('role-badge-text');

    const masterMode = isEffectiveMaster();
    if (roleBtn && roleIcon && roleText) {
      const currentRole = masterMode ? 'master' : (state.isHost ? 'player_host' : 'player');
      if (roleBtn.dataset.currentRole !== currentRole) {
        roleBtn.dataset.currentRole = currentRole;
        if (masterMode) {
          roleBtn.classList.remove('role-player');
          roleIcon.innerHTML = '<iconify-icon icon="game-icons:crown"></iconify-icon>';
          roleText.textContent = 'MODO MESTRE';
        } else {
          roleBtn.classList.add('role-player');
          roleIcon.innerHTML = '<iconify-icon icon="game-icons:hooded-figure"></iconify-icon>';
          roleText.textContent = state.isHost ? 'VISÃO JOGADOR' : 'MODO JOGADOR';
        }
      }
    }

    document.querySelectorAll('.master-only-el').forEach((el) => {
      if (masterMode) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });

    // Controle da aba de Árvore de Habilidades (Mestre ou permissão manageSkillTrees)
    const canManageTrees = canManageSkillTrees();
    document.querySelectorAll('[data-nav-tab="skill-trees"]').forEach((el) => {
      el.classList.toggle('hidden', !canManageTrees);
    });
    if (!canManageTrees) {
      if (typeof closeModal === 'function') {
        closeModal('modal-skill-tree-form');
        closeModal('modal-skill-node-form');
      } else {
        document.getElementById('modal-skill-tree-form')?.classList.add('hidden');
        document.getElementById('modal-skill-node-form')?.classList.add('hidden');
      }
      if (state.activeTab === 'skill-trees') {
        state.activeTab = 'characters';
        document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
          const btnTab = btn.getAttribute('data-nav-tab');
          btn.classList.toggle('active', btnTab === 'characters' || btnTab === 'fichas');
        });
        document.querySelectorAll('.tab-section').forEach((sec) => {
          sec.classList.toggle('hidden', sec.id !== 'tab-characters' && sec.id !== 'tab-fichas');
        });
        const bcSec = document.getElementById('topbar-section-breadcrumb');
        if (bcSec) bcSec.textContent = 'FICHAS';
        if (typeof renderCharactersTab === 'function') {
          renderCharactersTab();
        }
      }
    }

    // Ajustes finos baseados no novo sistema granular de permissões
    const canCreateChar = hasPermission('char_create');
    document.getElementById('btn-create-char')?.classList.toggle('hidden', !canCreateChar);
    document.getElementById('btn-fichas-create-char')?.classList.toggle('hidden', !canCreateChar);

    const canSummon = hasPermission('bestiary_summon');
    document.getElementById('btn-spawn-enemy')?.classList.toggle('hidden', !canSummon);
    document.getElementById('btn-fichas-spawn-enemy')?.classList.toggle('hidden', !canSummon);

    const canManageBattle = hasPermission('combat_manage_battle');
    document.getElementById('btn-battle-toggle')?.classList.toggle('hidden', !canManageBattle);
    document.getElementById('btn-fichas-battle-toggle')?.classList.toggle('hidden', !canManageBattle);

    const canGrantXp = hasPermission('char_grant_xp');
    document.getElementById('btn-bulk-rewards')?.classList.toggle('hidden', !canGrantXp);
    document.getElementById('btn-fichas-bulk-rewards')?.classList.toggle('hidden', !canGrantXp);
    document.getElementById('btn-quests-bulk-xp')?.classList.toggle('hidden', !canGrantXp);

    const canManageCatalog = hasPermission('item_manage_catalog');
    document.getElementById('btn-new-catalog-item')?.classList.toggle('hidden', !canManageCatalog);

    const canManageShopNpc = hasPermission('shop_manage_npcs');
    document.getElementById('btn-new-npc')?.classList.toggle('hidden', !canManageShopNpc);

    const canManageBestiary = hasPermission('bestiary_manage');
    document.getElementById('btn-create-enemy')?.classList.toggle('hidden', !canManageBestiary);

    const canManageQuests = hasPermission('mission_manage');
    document.getElementById('btn-new-quest')?.classList.toggle('hidden', !canManageQuests);

    const canManageGold = hasPermission('gold_manage');
    const goldBtn = document.getElementById('btn-manage-gold');
    if (goldBtn) {
      goldBtn.classList.toggle('hidden', !canManageGold);
      goldBtn.style.cursor = canManageGold ? 'pointer' : 'default';
      goldBtn.title = canManageGold ? 'Gerenciar Saldo de Ouro' : 'Saldo Global de Ouro';
    }

    const canUndoRedo = hasPermission('system_undo_redo');
    const undoBtn = document.getElementById('btn-undo');
    const redoBtn = document.getElementById('btn-redo');
    if (undoBtn) undoBtn.classList.toggle('hidden', !canUndoRedo);
    if (redoBtn) redoBtn.classList.toggle('hidden', !canUndoRedo);
    updateHistoryButtonsUI();
  }

  // ===========================================================================
  // Persistência Local (Fallback) & Controle de Notificações (Sino)
  // ===========================================================================
  function initNotifications() {
    let enabled = true;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_NOTIFICATIONS);
      if (saved === 'false' || saved === '0') enabled = false;
    } catch (_) {}
    applyNotificationsState(enabled);
  }

  function applyNotificationsState(enabled) {
    const isEnabled = Boolean(enabled);
    notificationsEnabled = isEnabled;
    state.notificationsEnabled = isEnabled;
    const html = document.documentElement;
    html.setAttribute('data-theme', 'dark');
    html.classList.add('dark');

    const toggleInput = document.getElementById('pref-notifications-toggle');
    if (toggleInput) {
      toggleInput.checked = isEnabled;
    }

    const btn = document.getElementById('btn-toggle-notifications');
    const iconSpan = document.getElementById('notifications-bell-icon');
    if (btn) {
      if (isEnabled) {
        btn.title = 'Notificações Ativas (Clique para desativar)';
        btn.className =
          'w-9 h-9 rounded-lg flex items-center justify-center text-base border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition';
      } else {
        btn.title = 'Notificações Silenciadas (Clique para ativar)';
        btn.className =
          'w-9 h-9 rounded-lg flex items-center justify-center text-base border border-neutral-700/60 bg-neutral-900/60 text-neutral-500 hover:text-neutral-300 hover:border-neutral-600 transition opacity-75';
      }
    }
    if (iconSpan) {
      iconSpan.innerHTML = isEnabled
        ? '<iconify-icon icon="lucide:bell"></iconify-icon>'
        : '<iconify-icon icon="lucide:bell-off"></iconify-icon>';
    }
    try {
      localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, isEnabled ? 'true' : 'false');
    } catch (_) {}
  }

  const CardTiltPrefs = (() => {
    const STORAGE_KEY_CARD_TILT_PREFS = 'cmrpg_card_tilt_preferences_v1';
    const DEFAULT_TILT_PREFS = {
      enabled: true,
      strength: 0.5,
    };

    let tiltPrefs = { ...DEFAULT_TILT_PREFS };

    function clampStrength(val) {
      const n = Number(val);
      if (!Number.isFinite(n)) return DEFAULT_TILT_PREFS.strength;
      return Math.max(0.1, Math.min(3, Number(n.toFixed(1))));
    }

    function applyDomClass() {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.classList.toggle('card-tilt-disabled', !tiltPrefs.enabled);
      }
    }

    function load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_CARD_TILT_PREFS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            if (typeof parsed.enabled === 'boolean') {
              tiltPrefs.enabled = parsed.enabled;
            }
            if (parsed.strength !== undefined) {
              tiltPrefs.strength = clampStrength(parsed.strength);
            }
          }
        }
      } catch (_) {}
      applyDomClass();
    }

    function save() {
      try {
        localStorage.setItem(STORAGE_KEY_CARD_TILT_PREFS, JSON.stringify(tiltPrefs));
      } catch (_) {}
    }

    load();

    function getPreferences() {
      return { ...tiltPrefs };
    }

    function setEnabled(enabled) {
      tiltPrefs.enabled = Boolean(enabled);
      applyDomClass();
      save();
      if (!tiltPrefs.enabled && typeof window !== 'undefined' && typeof window.suspendAllReflectiveCardsTilt === 'function') {
        window.suspendAllReflectiveCardsTilt();
      }
    }

    function setStrength(strength) {
      tiltPrefs.strength = clampStrength(strength);
      save();
    }

    function resetDefaults() {
      tiltPrefs = { ...DEFAULT_TILT_PREFS };
      applyDomClass();
      save();
      return { ...tiltPrefs };
    }

    return {
      getPreferences,
      setEnabled,
      setStrength,
      resetDefaults,
    };
  })();

  if (typeof window !== 'undefined') {
    window.CardTiltPrefs = CardTiltPrefs;
  }

  const TooltipPrefs = (() => {
    const STORAGE_KEY_ICON_TOOLTIPS = 'cmrpg_icon_tooltips_enabled_v1';
    const DEFAULT_ENABLED = true;
    let iconTooltipsEnabled = DEFAULT_ENABLED;

    function applyBodyClass() {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('icon-tooltips-enabled', iconTooltipsEnabled);
      }
    }

    function load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_ICON_TOOLTIPS);
        if (raw === 'true') iconTooltipsEnabled = true;
        else if (raw === 'false') iconTooltipsEnabled = false;
      } catch (_) {}
      applyBodyClass();
    }

    function save() {
      try {
        localStorage.setItem(STORAGE_KEY_ICON_TOOLTIPS, iconTooltipsEnabled ? 'true' : 'false');
      } catch (_) {}
    }

    load();

    function isEnabled() {
      return Boolean(iconTooltipsEnabled);
    }

    function setEnabled(val) {
      iconTooltipsEnabled = Boolean(val);
      applyBodyClass();
      save();
      if (!iconTooltipsEnabled && typeof window !== 'undefined' && typeof window.hideAllAnimatedTooltips === 'function') {
        window.hideAllAnimatedTooltips();
      }
    }

    function resetDefaults() {
      iconTooltipsEnabled = DEFAULT_ENABLED;
      applyBodyClass();
      save();
      return iconTooltipsEnabled;
    }

    return {
      isEnabled,
      setEnabled,
      resetDefaults,
    };
  })();

  if (typeof window !== 'undefined') {
    window.TooltipPrefs = TooltipPrefs;
  }

  function syncPreferencesUI() {
    const toggleInput = document.getElementById('pref-notifications-toggle');
    if (toggleInput) {
      toggleInput.checked = Boolean(notificationsEnabled);
    }

    const iconTtToggle = document.getElementById('pref-icon-tooltips-toggle');
    if (iconTtToggle) {
      iconTtToggle.checked = TooltipPrefs.isEnabled();
    }

    const tiltPrefs = CardTiltPrefs.getPreferences();
    const tiltToggle = document.getElementById('pref-card-tilt-toggle');
    const tiltSlider = document.getElementById('pref-card-tilt-strength');
    const tiltValEl = document.getElementById('pref-card-tilt-strength-val');
    const tiltWrap = document.getElementById('pref-card-tilt-strength-wrap');
    if (tiltToggle) tiltToggle.checked = Boolean(tiltPrefs.enabled);
    if (tiltSlider) {
      tiltSlider.value = String(tiltPrefs.strength);
      tiltSlider.disabled = !tiltPrefs.enabled;
    }
    if (tiltValEl) tiltValEl.textContent = `${Number(tiltPrefs.strength).toFixed(1)}°`;
    if (tiltWrap) {
      tiltWrap.classList.toggle('opacity-50', !tiltPrefs.enabled);
      tiltWrap.classList.toggle('pointer-events-none', !tiltPrefs.enabled);
    }

    const prefs = AudioManager && typeof AudioManager.getPreferences === 'function'
      ? AudioManager.getPreferences()
      : { master: 25, buy: 100, equip: 100, move: 100, hover: 100 };

    const masterEl = document.getElementById('pref-volume-master');
    const masterValEl = document.getElementById('pref-volume-master-val');
    if (masterEl) masterEl.value = prefs.master;
    if (masterValEl) masterValEl.textContent = `${prefs.master}%`;

    const channels = ['buy', 'equip', 'move', 'hover'];
    channels.forEach((ch) => {
      const inputEl = document.getElementById(`pref-volume-${ch}`);
      const valEl = document.getElementById(`pref-volume-${ch}-val`);
      if (inputEl) inputEl.value = prefs[ch] !== undefined ? prefs[ch] : 100;
      if (valEl) valEl.textContent = `${prefs[ch] !== undefined ? prefs[ch] : 100}%`;
    });
  }

  function openPreferencesModal() {
    syncPreferencesUI();
    if (typeof openModal === 'function') {
      openModal('modal-preferences');
    } else {
      const modalEl = document.getElementById('modal-preferences');
      modalEl?.classList.remove('hidden', 'is-closing');
      modalEl?.classList.add('is-open');
    }
  }

  if (typeof window !== 'undefined') {
    window.syncPreferencesUI = syncPreferencesUI;
    window.openPreferencesModal = openPreferencesModal;
  }

  function toggleNotifications() {
    const next = !notificationsEnabled;
    applyNotificationsState(next);
    if (next) {
      showToast('🔔 Notificações ativadas.', 'success');
    }
  }

  function buildGeomanciaSkillTreeTemplate() {
    return {
      id: 'tree_geomancia_exemplo',
      name: 'Geomancia',
      description: 'Domínio telúrico focado em fortificação de armadura, postura defensiva inabalável e retaliação sísmica.',
      hiddenForPlayers: false,
      completionDescription: 'Domínio completo da terra: +10 kg de Capacidade de Peso máxima na mochila.',
      completionEffects: [
        { targetStat: 'CAPACIDADE_PESO', modifierType: 'FLAT', value: 10 },
      ],
      nodes: [
        {
          id: 'node_geo_passiva_1',
          category: 'PASSIVA',
          name: 'Geomancia',
          subtype: '',
          description:
            'Inicia batalhas com 10% de sua capacidade de armadura como armadura adicional, e aumenta sua defesa enquanto tem armadura em 8%+2. Se sua armadura for quebrada, causa 25+40% de seu ataque e arcana ao atacante, esse dano possui 50% de letalidade.',
          unlockCost: 6,
          maxRanks: 1,
          costPerRank: 6,
          maxUpgrades: 0,
          upgradeCost: 0,
          upgradeDescription: '',
          manaCost: '',
          paCost: '',
          uses: '',
          cooldown: '',
          effects: [],
          order: 0,
        },
        {
          id: 'node_geo_passiva_2',
          category: 'PASSIVA',
          name: 'Foco de Armadura',
          subtype: '',
          description:
            'Aumenta sua redução de dano em 10% enquanto tiver armadura, mas recebe 15%+1 de dano quando sofrer dano fora da armadura (efeitos não inclusos).',
          unlockCost: 4,
          maxRanks: 1,
          costPerRank: 4,
          maxUpgrades: 0,
          upgradeCost: 0,
          upgradeDescription: '',
          manaCost: '',
          paCost: '',
          uses: '',
          cooldown: '',
          effects: [],
          order: 1,
        },
        {
          id: 'node_geo_ativa_1',
          category: 'ATIVA',
          name: 'Armadura de Rochas',
          subtype: 'Postura',
          description:
            'Recupera 10% de sua armadura máxima e um adicional de 65% de sua arcana, para si ou um aliado, enquanto mantiver a postura o alvo recebe 5 de defesa e 8% de resistência geral, mas se sua postura for quebrada você sofre 55 acúmulos de atordoamento.',
          unlockCost: 4,
          maxRanks: 1,
          costPerRank: 4,
          maxUpgrades: 2,
          upgradeCost: 2,
          upgradeDescription: 'Recuperação com base em armadura +2%.',
          manaCost: '35',
          paCost: '2',
          uses: '3',
          cooldown: '',
          effects: [],
          order: 2,
        },
        {
          id: 'node_geo_talento_1',
          category: 'TALENTO',
          name: 'Blindagem',
          subtype: '',
          description: 'Aumenta a armadura em 4 e defesa em 1.',
          unlockCost: 1,
          maxRanks: 5,
          costPerRank: 1,
          maxUpgrades: 0,
          upgradeCost: 1,
          upgradeDescription: '',
          manaCost: '',
          paCost: '',
          uses: '',
          cooldown: '',
          effects: [
            { targetStat: 'ARMADURA', modifierType: 'FLAT', value: 4 },
            { targetStat: 'DEFESA', modifierType: 'FLAT', value: 1 },
          ],
          order: 3,
        },
        {
          id: 'node_geo_talento_2',
          category: 'TALENTO',
          name: 'Vigor',
          subtype: '',
          description: 'Aumenta o HP em 5.',
          unlockCost: 1,
          maxRanks: 5,
          costPerRank: 1,
          maxUpgrades: 0,
          upgradeCost: 1,
          upgradeDescription: '',
          manaCost: '',
          paCost: '',
          uses: '',
          cooldown: '',
          effects: [
            { targetStat: 'VIDA', modifierType: 'FLAT', value: 5 },
          ],
          order: 4,
        },
      ],
    };
  }

  function buildDefaultRacesTemplate() {
    return [
      {
        id: 'race_dragao',
        name: 'Dragão',
        isSubrace: false,
        parentRaceId: null,
        bonusSkillPoints: 0,
        description: 'Pode voar e possui afinidade com poder diacrônico.',
        effects: [
          { targetStat: 'FORCA', modifierType: 'FLAT', value: 1 },
          { targetStat: 'MANA', modifierType: 'FLAT', value: 5 },
          { targetStat: 'RES_FISICO', modifierType: 'FLAT', value: 8 },
        ],
      },
      {
        id: 'race_humano',
        name: 'Humano',
        isSubrace: false,
        parentRaceId: null,
        bonusSkillPoints: 8,
        description: 'Versatilidade humana: recebe +8 Pontos de Talento iniciais na criação da ficha.',
        effects: [],
      },
      {
        id: 'race_elfo',
        name: 'Elfo',
        isSubrace: false,
        parentRaceId: null,
        bonusSkillPoints: 0,
        description: 'Afinidade ancestral com o fluxo arcano e regeneração espiritual.',
        effects: [
          { targetStat: 'MANA', modifierType: 'FLAT', value: 10 },
          { targetStat: 'REGEN_MANA', modifierType: 'FLAT', value: 3 },
        ],
      },
      {
        id: 'race_orc',
        name: 'Orc',
        isSubrace: false,
        parentRaceId: null,
        bonusSkillPoints: 0,
        description: 'Armas recebem +5% de multiplicadores.',
        effects: [
          { targetStat: 'FORCA', modifierType: 'FLAT', value: 2 },
          { targetStat: 'CAPACIDADE_PESO', modifierType: 'FLAT', value: 5 },
        ],
      },
      {
        id: 'race_xituiara',
        name: 'Xituiara',
        isSubrace: false,
        parentRaceId: null,
        bonusSkillPoints: 0,
        description:
          'Regenera 1% + 2 do HP no final do turno. Ao atacar desarmado (mãos nuas, soco), causa 10 + 45% x2 do ataque e aplica 10 de sangramento por acerto.',
        effects: [],
      },
    ];
  }

  function getVisibleSkillTrees() {
    const trees = Array.isArray(state.skillTrees) ? state.skillTrees : [];
    if (canManageSkillTrees()) return trees;
    return trees.filter((t) => t && !t.hiddenForPlayers && !t.ocultarParaJogadores);
  }

  function getVisibleClasses() {
    const clsList = Array.isArray(state.classes) ? state.classes : [];
    if (canManageSkillTrees()) return clsList;
    return clsList.filter((c) => c && !c.hiddenForPlayers && !c.ocultarParaJogadores);
  }

  function findProgressionContainerById(id, st = state) {
    if (!id) return null;
    const fromTrees = (st?.skillTrees || []).find((t) => t && t.id === id);
    if (fromTrees) return fromTrees;
    const fromClasses = (st?.classes || []).find((c) => c && c.id === id);
    if (fromClasses) return fromClasses;
    return null;
  }

  function isClassContainer(container, st = state) {
    if (!container) return false;
    if (container.isClassEntity) return true;
    return (st?.classes || []).some((c) => c && c.id === container.id);
  }

  function getCharacterRaceAndSubrace(char, st = state) {
    if (!char || char.isEnemy) return { race: null, subrace: null };
    const races = Array.isArray(st?.races) ? st.races : [];
    const race = char.raceId ? races.find((r) => r && r.id === char.raceId && !r.isSubrace) || null : null;
    const subrace =
      char.subraceId && race
        ? races.find((r) => r && r.id === char.subraceId && r.isSubrace && r.parentRaceId === race.id) || null
        : null;
    return { race, subrace };
  }

  function syncCharacterRaceBonusSkillPoints(char, st = state) {
    if (!char || char.isEnemy) return;
    const { race, subrace } = getCharacterRaceAndSubrace(char, st);
    const desiredBonus =
      Math.max(0, Math.round(Number(race?.bonusSkillPoints || 0))) +
      Math.max(0, Math.round(Number(subrace?.bonusSkillPoints || 0)));
    const prevApplied = Math.max(0, Math.round(Number(char.appliedRaceBonusPoints || 0)));
    if (prevApplied !== desiredBonus) {
      const delta = desiredBonus - prevApplied;
      char.skillPoints = Math.max(0, Math.round(Number(char.skillPoints || 0)) + delta);
      char.appliedRaceBonusPoints = desiredBonus;
    } else if (char.appliedRaceBonusPoints === undefined) {
      char.appliedRaceBonusPoints = desiredBonus;
    }
  }

  function getNormalizedClassSlots(clsObj) {
    if (!clsObj) {
      return [
        { description: '', effects: [] },
        { description: '', effects: [] },
      ];
    }
    if (Array.isArray(clsObj.classEffectsSlots) && clsObj.classEffectsSlots.length > 0) {
      const slots = [];
      for (let i = 0; i < 2; i++) {
        const s = clsObj.classEffectsSlots[i] && typeof clsObj.classEffectsSlots[i] === 'object' ? clsObj.classEffectsSlots[i] : {};
        const rawEffs = Array.isArray(s.effects) ? s.effects : Array.isArray(s.modifiers) ? s.modifiers : [];
        slots.push({
          description: String(s.description || '').trim(),
          effects: rawEffs.filter((e) => e && (e.targetStat || e.stat) && Number(e.value || 0) !== 0),
        });
      }
      return slots;
    }
    const legacyEffs = Array.isArray(clsObj.completionEffects)
      ? clsObj.completionEffects
      : Array.isArray(clsObj.classEffects)
      ? clsObj.classEffects
      : [];
    const legacyDesc = String(clsObj.completionDescription || clsObj.classEffectDescription || '').trim();
    return [
      {
        description: legacyDesc,
        effects: legacyEffs.filter((e) => e && (e.targetStat || e.stat) && Number(e.value || 0) !== 0),
      },
      { description: '', effects: [] },
    ];
  }

  function getCharacterSubclassInfo(char, st = state) {
    if (!char || char.isEnemy) {
      return {
        baseClass: null,
        subclass: null,
        subclassConfig: null,
        isActive: false,
        hasValidSlotSwap: false,
        keptBaseSlotIndex: null,
        replacedBaseSlotIndex: null,
        selectedSubclassSlotIndex: null,
        inheritedNode: null,
      };
    }
    const clsList = Array.isArray(st?.classes) ? st.classes : [];
    const normClassId = String(char.classId || '').trim();
    const baseClass = normClassId
      ? clsList.find((c) => c && String(c.id || '').trim() === normClassId) || null
      : null;

    // Migração suave em memória caso exista formato legado subclassInheritance
    if (!char.subclassConfig && char.subclassInheritance && typeof char.subclassInheritance === 'object') {
      const legOtherId = String(char.subclassInheritance.otherClassId || '').trim();
      const effSubId = String(char.subclassId || legOtherId || '').trim();
      if (effSubId && effSubId !== normClassId) {
        char.subclassId = effSubId;
        const repI = Number(char.subclassInheritance.replacedEffectIndex);
        char.subclassConfig = {
          subclassId: effSubId,
          baseReplacedSlotIndex: repI === 1 ? 1 : 0,
          subclassSelectedSlotIndex: 0,
          inheritedNodeId: String(char.subclassInheritance.inheritedNodeId || '').trim() || null,
        };
      }
      delete char.subclassInheritance;
    }

    const rawCfg = char.subclassConfig && typeof char.subclassConfig === 'object' ? char.subclassConfig : null;
    const normSubId = String((rawCfg && rawCfg.subclassId) || char.subclassId || '').trim();
    const charLvl = Math.max(1, Number(char.level || 1));
    const subclass =
      normSubId && normSubId !== normClassId
        ? clsList.find((c) => c && String(c.id || '').trim() === normSubId) || null
        : null;

    const isActive = charLvl >= 15 && Boolean(subclass);
    const repIdx =
      rawCfg && (rawCfg.baseReplacedSlotIndex === 0 || rawCfg.baseReplacedSlotIndex === 1)
        ? Number(rawCfg.baseReplacedSlotIndex)
        : null;
    const subIdx =
      rawCfg && (rawCfg.subclassSelectedSlotIndex === 0 || rawCfg.subclassSelectedSlotIndex === 1)
        ? Number(rawCfg.subclassSelectedSlotIndex)
        : null;
    const hasValidSlotSwap = isActive && repIdx !== null && subIdx !== null;

    let inheritedNode = null;
    const inhId = String(rawCfg?.inheritedNodeId || '').trim();
    if (isActive && subclass && inhId && Array.isArray(subclass.nodes)) {
      inheritedNode =
        subclass.nodes.find(
          (n) =>
            n &&
            String(n.id || '').trim() === inhId &&
            ['TALENTO', 'ATIVA', 'PASSIVA'].includes(String(n.category || 'TALENTO').toUpperCase())
        ) || null;
    }

    return {
      baseClass,
      subclass,
      subclassConfig: rawCfg,
      isActive,
      hasValidSlotSwap,
      keptBaseSlotIndex: hasValidSlotSwap ? 1 - repIdx : null,
      replacedBaseSlotIndex: hasValidSlotSwap ? repIdx : null,
      selectedSubclassSlotIndex: hasValidSlotSwap ? subIdx : null,
      inheritedNode,
    };
  }

  function getCharacterEquippedClasses(char, st = state) {
    if (!char || char.isEnemy) return [];
    const clsList = Array.isArray(st?.classes) ? st.classes : [];
    const normClassId = String(char.classId || '').trim();
    if (!normClassId) return [];
    const baseCls = clsList.find((c) => c && String(c.id || '').trim() === normClassId);
    return baseCls ? [baseCls] : [];
  }

  function refundCharacterSubclassInheritedNode(char, st = state) {
    if (!char) return { refundedPoints: 0, nodeName: null };
    if (!char.skillTreeProgress || typeof char.skillTreeProgress !== 'object') {
      char.skillTreeProgress = {};
    }
    const cfg = char.subclassConfig || char.subclassInheritance || null;
    const subId = String(cfg?.subclassId || cfg?.otherClassId || char.subclassId || '').trim();
    const inhNodeId = String(cfg?.inheritedNodeId || '').trim();
    if (!inhNodeId) return { refundedPoints: 0, nodeName: null };

    const clsList = Array.isArray(st?.classes) ? st.classes : [];
    const subCls = subId ? clsList.find((c) => c && String(c.id || '').trim() === subId) : null;
    let inhNode = subCls?.nodes?.find((n) => n && String(n.id || '').trim() === inhNodeId) || null;
    if (!inhNode) {
      for (const c of clsList) {
        const found = (c?.nodes || []).find((n) => n && String(n.id || '').trim() === inhNodeId);
        if (found) {
          inhNode = found;
          break;
        }
      }
    }
    let refundedPoints = 0;
    let nodeName = inhNode?.name || null;
    if (inhNode) {
      const ns = getCharacterSkillNodeState(char, inhNode);
      if (ns.unlocked) {
        refundedPoints = ns.isTalent ? ns.rank * ns.costPerRank : ns.unlockCost + ns.upgrades * ns.upgradeCost;
        if (refundedPoints > 0) {
          char.skillPoints = Math.max(0, Math.round(Number(char.skillPoints || 0)) + refundedPoints);
        }
      }
    }
    if (char.skillTreeProgress[inhNodeId]) {
      delete char.skillTreeProgress[inhNodeId];
    }
    return { refundedPoints, nodeName };
  }

  function refundAndResetContainerNodes(char, containerObj) {
    if (!char || !containerObj || !Array.isArray(containerObj.nodes)) {
      return { refundedPoints: 0, resetNodesCount: 0 };
    }
    if (!char.skillTreeProgress || typeof char.skillTreeProgress !== 'object') {
      char.skillTreeProgress = {};
    }
    let refundedPoints = 0;
    let resetNodesCount = 0;
    for (const node of containerObj.nodes) {
      if (!node || !node.id) continue;
      const ns = getCharacterSkillNodeState(char, node);
      if (ns.unlocked) {
        resetNodesCount += 1;
        if (ns.isTalent) {
          refundedPoints += ns.rank * ns.costPerRank;
        } else {
          refundedPoints += ns.unlockCost + ns.upgrades * ns.upgradeCost;
        }
      }
      if (char.skillTreeProgress[node.id]) {
        delete char.skillTreeProgress[node.id];
      }
    }
    if (refundedPoints > 0) {
      char.skillPoints = Math.max(0, Math.round(Number(char.skillPoints || 0)) + refundedPoints);
    }
    return { refundedPoints, resetNodesCount };
  }

  function getCharacterSkillNodeState(char, node) {
    if (!node || !node.id) {
      return {
        isTalent: true,
        unlocked: false,
        isAcquired: false,
        isMaxed: false,
        rank: 0,
        upgrades: 0,
        maxRanks: 1,
        maxUpgrades: 0,
        enabled: true,
        acquiredSteps: 0,
        totalSteps: 1,
        unlockCost: 1,
        upgradeCost: 1,
        costPerRank: 1,
      };
    }
    const rawProg = (char?.skillTreeProgress && char.skillTreeProgress[node.id]) || {};
    const cat = String(node.category || 'TALENTO').toUpperCase();
    const isTalent = cat === 'TALENTO';
    const enabled = rawProg.enabled !== false;

    if (isTalent) {
      const maxRanks = Math.max(1, Math.round(Number(node.maxRanks || 1)));
      const costPerRank = Math.max(0, Math.round(Number(node.costPerRank ?? node.unlockCost ?? 1)));
      const rank = Math.max(0, Math.min(maxRanks, Math.round(Number(rawProg.rank || 0))));
      const unlocked = rank > 0;
      const isMaxed = rank >= maxRanks;
      return {
        isTalent: true,
        unlocked,
        isAcquired: unlocked,
        isMaxed,
        rank,
        upgrades: 0,
        maxRanks,
        maxUpgrades: 0,
        enabled,
        acquiredSteps: rank,
        totalSteps: maxRanks,
        unlockCost: costPerRank,
        upgradeCost: costPerRank,
        costPerRank,
      };
    }

    const unlockCost = Math.max(0, Math.round(Number(node.unlockCost ?? node.costPerRank ?? 1)));
    const maxUpgrades = Math.max(0, Math.round(Number(node.maxUpgrades || 0)));
    const upgradeCost = Math.max(0, Math.round(Number(node.upgradeCost ?? 1)));
    const unlocked = Boolean(rawProg.unlocked || Number(rawProg.rank || 0) > 0);
    const upgrades = unlocked
      ? Math.max(0, Math.min(maxUpgrades, Math.round(Number(rawProg.upgrades || 0))))
      : 0;
    const rank = unlocked ? 1 : 0;
    const acquiredSteps = (unlocked ? 1 : 0) + upgrades;
    const totalSteps = 1 + maxUpgrades;
    const isMaxed = unlocked && acquiredSteps >= totalSteps;

    return {
      isTalent: false,
      unlocked,
      isAcquired: unlocked,
      isMaxed,
      rank,
      upgrades,
      maxRanks: 1,
      maxUpgrades,
      enabled,
      acquiredSteps,
      totalSteps,
      unlockCost,
      upgradeCost,
      costPerRank: unlockCost,
    };
  }

  function countCharacterActiveTreePassives(char) {
    if (!char) return 0;
    let count = 0;
    const subInfo = getCharacterSubclassInfo(char);
    const containers = [...getCharacterEquippedClasses(char), ...(state.skillTrees || [])];
    const seenIds = new Set();
    for (const tree of containers) {
      if (!tree || !tree.id || seenIds.has(tree.id)) continue;
      seenIds.add(tree.id);
      for (const node of tree?.nodes || []) {
        if (!node || !node.id) continue;
        if (String(node.category || 'TALENTO').toUpperCase() !== 'PASSIVA') continue;
        const ns = getCharacterSkillNodeState(char, node);
        if (ns.unlocked && ns.enabled) {
          count += 1;
        }
      }
    }
    if (
      subInfo.isActive &&
      subInfo.inheritedNode &&
      String(subInfo.inheritedNode.category || 'TALENTO').toUpperCase() === 'PASSIVA'
    ) {
      const inhNs = getCharacterSkillNodeState(char, subInfo.inheritedNode);
      if (inhNs.unlocked && inhNs.enabled) {
        count += 1;
      }
    }
    return count;
  }

  function normalizeSkillSearchTerm(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function doesSkillNodeMatchSearch(node, searchQuery) {
    const qRaw = String(searchQuery || '').toLowerCase().trim();
    if (!qRaw) return true;
    const qNorm = normalizeSkillSearchTerm(qRaw);
    if (!node) return false;

    const candidateParts = [
      node.name || '',
      node.description || '',
      node.upgradeDescription || '',
      node.subtype || '',
      node.category || '',
    ];

    const effectsList = Array.isArray(node.effects)
      ? node.effects
      : Array.isArray(node.modifiers)
      ? node.modifiers
      : [];
    for (const ef of effectsList) {
      if (!ef || !ef.targetStat) continue;
      candidateParts.push(ef.targetStat);
      candidateParts.push(formatEffectTargetLabel(ef.targetStat));
      const fullOpt = EFFECT_TARGET_OPTIONS.find((o) => o.value === ef.targetStat);
      if (fullOpt && fullOpt.label) {
        candidateParts.push(fullOpt.label);
      }
    }

    const haystackRaw = candidateParts.join(' ').toLowerCase();
    if (haystackRaw.includes(qRaw)) return true;
    const haystackNorm = normalizeSkillSearchTerm(haystackRaw);
    return haystackNorm.includes(qNorm);
  }

  function doesSkillNodeMatchFilter(node, char, searchQuery, categoryFilter = 'ALL') {
    if (!node) return false;
    const filter = String(categoryFilter || 'ALL').toUpperCase();
    const nodeCat = String(node.category || 'TALENTO').toUpperCase();

    if (filter === 'ACQUIRED') {
      if (!char) return false;
      const ns = getCharacterSkillNodeState(char, node);
      if (!ns.isAcquired) return false;
    } else if (filter !== 'ALL' && nodeCat !== filter) {
      return false;
    }

    return doesSkillNodeMatchSearch(node, searchQuery);
  }

  function countMatchingNodesInTree(tree, char, searchQuery, categoryFilter = 'ALL') {
    const nodes = Array.isArray(tree?.nodes) ? tree.nodes : [];
    let count = 0;
    for (const n of nodes) {
      if (doesSkillNodeMatchFilter(n, char, searchQuery, categoryFilter)) {
        count += 1;
      }
    }
    return count;
  }

  function computeSkillTreeProgress(char, tree) {
    const nodes = Array.isArray(tree?.nodes) ? tree.nodes : [];
    const isCls = isClassContainer(tree);
    if (nodes.length === 0) {
      return {
        acquiredSteps: 0,
        totalSteps: 0,
        percent: 0,
        isComplete: false,
        unlockedNodesCount: 0,
        totalNodesCount: 0,
        spentPoints: 0,
      };
    }
    let acquiredSteps = 0;
    let totalSteps = 0;
    let unlockedNodesCount = 0;
    let spentPoints = 0;

    for (const node of nodes) {
      if (!node || !node.id) continue;
      const st = getCharacterSkillNodeState(char, node);
      acquiredSteps += st.acquiredSteps;
      totalSteps += st.totalSteps;
      if (st.unlocked) {
        unlockedNodesCount += 1;
        if (String(node.category || 'TALENTO').toUpperCase() === 'TALENTO') {
          spentPoints += st.rank * st.costPerRank;
        } else {
          spentPoints += st.unlockCost + st.upgrades * st.upgradeCost;
        }
      }
    }

    const isComplete = isCls
      ? totalSteps > 0 && acquiredSteps >= totalSteps
      : spentPoints >= TREE_COMPLETION_POINTS_GOAL;
    const percent = isCls
      ? totalSteps > 0
        ? Math.min(100, Math.floor((acquiredSteps / totalSteps) * 100))
        : 0
      : isComplete
      ? 100
      : Math.min(100, Math.floor((spentPoints / TREE_COMPLETION_POINTS_GOAL) * 100));

    return {
      acquiredSteps,
      totalSteps,
      percent: isComplete ? 100 : percent,
      isComplete,
      unlockedNodesCount,
      totalNodesCount: nodes.length,
      spentPoints,
    };
  }

  function getCharacterAcquiredTreeSkillsByCategory(char, category) {
    const targetCat = String(category || '').toUpperCase();
    const results = [];
    if (!char) return results;
    const subInfo = getCharacterSubclassInfo(char);
    const containers = [...getCharacterEquippedClasses(char), ...(state.skillTrees || [])];
    const seenIds = new Set();
    for (const tree of containers) {
      if (!tree || !tree.id || seenIds.has(tree.id) || !Array.isArray(tree.nodes)) continue;
      seenIds.add(tree.id);
      if (!canManageSkillTrees() && (tree.hiddenForPlayers || tree.ocultarParaJogadores)) continue;
      for (const node of tree.nodes) {
        if (!node || String(node.category || '').toUpperCase() !== targetCat) continue;
        const nodeState = getCharacterSkillNodeState(char, node);
        if (nodeState.unlocked) {
          results.push({ tree, node, nodeState, isInherited: false });
        }
      }
    }
    if (
      subInfo.isActive &&
      subInfo.subclass &&
      subInfo.inheritedNode &&
      String(subInfo.inheritedNode.category || '').toUpperCase() === targetCat
    ) {
      const inhState = getCharacterSkillNodeState(char, subInfo.inheritedNode);
      if (inhState.unlocked) {
        results.push({
          tree: subInfo.subclass,
          node: subInfo.inheritedNode,
          nodeState: inhState,
          isInherited: true,
        });
      }
    }
    return results;
  }

  // Função auxiliar isolada para metadados de combate de habilidades (Mana, PA, Usos, Recarga, Cargas em Supremas)
  function renderSkillCombatTags(node) {
    if (!node) return '';
    const badges = [];
    const mana = String(node.manaCost ?? '').trim();
    const pa = String(node.paCost ?? '').trim();
    const uses = String(node.uses ?? '').trim();
    const cooldown = String(node.cooldown ?? '').trim();
    const charges = String(node.charges ?? '').trim();

    if (mana !== '' && mana !== '0') {
      badges.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-indigo-500/15 text-indigo-300 border border-indigo-500/40" title="Custo de Mana"><iconify-icon icon="game-icons:sparkles"></iconify-icon> Mana: ${escapeHtml(mana)}</span>`
      );
    }
    if (pa !== '' && pa !== '0') {
      badges.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-amber-500/15 text-amber-300 border border-amber-500/40" title="Custo de Pontos de Ação (PA)"><iconify-icon icon="game-icons:lightning-helix"></iconify-icon> PA: ${escapeHtml(pa)}</span>`
      );
    }
    if (uses !== '' && uses !== '0') {
      badges.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40" title="Limite de Usos"><iconify-icon icon="game-icons:Concentric-crescents"></iconify-icon> Usos: ${escapeHtml(uses)}</span>`
      );
    }
    if (cooldown !== '' && cooldown !== '0') {
      badges.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-purple-500/15 text-purple-300 border border-purple-500/40" title="Recarga / Cooldown"><iconify-icon icon="game-icons:sands-of-time"></iconify-icon> Recarga: ${escapeHtml(cooldown)}</span>`
      );
    }
    if (charges !== '' && charges !== '0') {
      badges.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-extrabold bg-rose-500/15 text-rose-300 border border-rose-500/40" title="Cargas (Habilidade Suprema)"><iconify-icon icon="game-icons:battery-75"></iconify-icon> Cargas: ${escapeHtml(charges)}</span>`
      );
    }

    if (badges.length === 0) return '';
    return `<div class="skill-combat-tags-bar flex flex-wrap items-center gap-1.5">${badges.join('')}</div>`;
  }

  function saveStateToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY_CHARS, JSON.stringify(state.characters));
      localStorage.setItem(
        STORAGE_KEY_STATE,
        JSON.stringify({
          room: state.room,
          members: state.members,
          characters: state.characters,
          itemsCatalog: state.itemsCatalog,
          npcs: state.npcs,
          escrowSales: state.escrowSales,
          purchaseProposals: state.purchaseProposals,
          bestiary: state.bestiary,
          battle: state.battle,
          quests: state.quests,
          auditLog: state.auditLog,
          customPermissionPresets: state.customPermissionPresets,
          skillTrees: state.skillTrees,
          classes: state.classes,
          races: state.races,
          pets: state.pets,
          table: state.table,
        })
      );
    } catch (_) {}
  }

  function buildFallbackDefaultState() {
    const res = {};
    for (const r of RESISTANCE_TYPES) {
      res[r.name] = { current: 0, max: 100 };
    }
    state.characters = [
      {
        id: 'char_default_1',
        name: 'Teste',
        level: 1,
        xp: 0,
        xpNext: 80,
        skillPoints: 0,
        pendingAttributePoints: 0,
        hp: 143,
        maxHp: 143,
        baseMaxHp: 143,
        armor: 117,
        maxArmor: 117,
        baseMaxArmor: 117,
        armorDegradation: 0,
        mana: 200,
        maxMana: 200,
        baseMaxMana: 200,
        pa: 3,
        maxPa: 3,
        baseMaxPa: 3,
        regen: 20,
        baseRegen: 20,
        defense: 0,
        baseDefense: 0,
        attack: 12,
        baseAttack: 12,
        arcana: 5,
        baseArcana: 5,
        santidade: 0,
        baseSantidade: 0,
        resistancePercent: 0,
        baseResistancePercent: 0,
        damageReductionPercent: 0,
        baseDamageReductionPercent: 0,
        gold: 250,
        maxWeight: 27,
        ownerMemberId: 'host_master',
        skillPassive: '',
        skillActive: '',
        skillSupreme: '',
        isDead: false,
        attributes: { FORCA: 16, DESTREZA: 13, INTELIGENCIA: 8, SABEDORIA: 11, LABIA: 9 },
        resistances: deepClone(res),
        inventory: [],
        activeBuffs: [],
        talents: [],
        initial: {
          hp: 143,
          maxHp: 143,
          armor: 117,
          maxArmor: 117,
          mana: 200,
          maxMana: 200,
          pa: 3,
          maxPa: 3,
          regen: 20,
          defense: 0,
          maxWeight: 27,
          resistances: deepClone(res),
        },
      },
      {
        id: 'char_default_2',
        name: 'Teste2',
        level: 1,
        xp: 0,
        xpNext: 80,
        skillPoints: 0,
        pendingAttributePoints: 0,
        hp: 1000,
        maxHp: 1000,
        baseMaxHp: 1000,
        armor: 500,
        maxArmor: 500,
        baseMaxArmor: 500,
        armorDegradation: 0,
        mana: 300,
        maxMana: 300,
        baseMaxMana: 300,
        pa: 3,
        maxPa: 3,
        baseMaxPa: 3,
        regen: 40,
        baseRegen: 40,
        defense: 10,
        baseDefense: 10,
        attack: 8,
        baseAttack: 8,
        arcana: 25,
        baseArcana: 25,
        santidade: 10,
        baseSantidade: 10,
        resistancePercent: 10,
        baseResistancePercent: 10,
        damageReductionPercent: 5,
        baseDamageReductionPercent: 5,
        gold: 400,
        maxWeight: 27,
        ownerMemberId: 'host_master',
        skillPassive: '',
        skillActive: '',
        skillSupreme: '',
        isDead: false,
        attributes: { FORCA: 8, DESTREZA: 10, INTELIGENCIA: 18, SABEDORIA: 13, LABIA: 8 },
        resistances: deepClone(res),
        inventory: [],
        activeBuffs: [],
        talents: [],
        initial: {
          hp: 1000,
          maxHp: 1000,
          armor: 500,
          maxArmor: 500,
          mana: 300,
          maxMana: 300,
          pa: 3,
          maxPa: 3,
          regen: 40,
          defense: 10,
          maxWeight: 27,
          resistances: deepClone(res),
        },
      },
    ];
    const hostIp = state.network?.preferred_ip || window.location.hostname || '127.0.0.1';
    state.members = [
      {
        id: 'host_master',
        ip: hostIp,
        nickname: 'Mestre',
        name: 'Mestre',
        title: `IP Principal (Host): ${hostIp}`,
        role: 'MESTRE',
        avatar: 'crown',
        characterId: null,
        online: true,
        connectionsCount: 1,
        permissions: masterFullPermissionsClient(),
      },
    ];
    if (!Array.isArray(state.skillTrees)) {
      state.skillTrees = [];
    } else {
      state.skillTrees = state.skillTrees.filter((t) => t && t.id !== 'tree_geomancia');
    }
    if (!Array.isArray(state.classes)) {
      state.classes = [];
    }
    if (!Array.isArray(state.purchaseProposals)) {
      state.purchaseProposals = [];
    }
    if (!Array.isArray(state.races) || state.races.length === 0) {
      state.races = buildDefaultRacesTemplate();
    }
    if (!Array.isArray(state.pets)) {
      state.pets = [];
    }
    state.characters.forEach(recalculateCharacterDerived);
    recalculateAllPets(state);
  }

  function sanitizeLegacyMembersClient() {
    const legacyIds = new Set(['member_master', 'member_leetobr', 'member_san']);
    const legacyNames = new Set(['dan ray', 'mestre dan ray', 'leetobr', 'san']);
    const hostIp = state.network?.preferred_ip || window.location.hostname || '127.0.0.1';

    state.members = (state.members || []).filter((m) => {
      if (!m || typeof m !== 'object') return false;
      if (legacyIds.has(m.id)) return false;
      if (legacyNames.has(String(m.name || '').trim().toLowerCase())) return false;
      if (legacyNames.has(String(m.nickname || '').trim().toLowerCase())) return false;
      return true;
    });

    if (!state.members.some((m) => m.role === 'MESTRE' || m.id === 'host_master')) {
      state.members.unshift({
        id: 'host_master',
        ip: hostIp,
        nickname: 'Mestre',
        name: 'Mestre',
        title: `IP Principal (Host): ${hostIp}`,
        role: 'MESTRE',
        avatar: 'crown',
        characterId: null,
        online: true,
        connectionsCount: 1,
        permissions: masterFullPermissionsClient(),
      });
    }
  }

  function loadInitialLocalFallback() {
    try {
      const rawFull = localStorage.getItem(STORAGE_KEY_STATE);
      if (rawFull) {
        const parsed = JSON.parse(rawFull);
        if (parsed && Array.isArray(parsed.characters) && parsed.characters.length > 0) {
          Object.assign(state, parsed);
          if (!Array.isArray(state.skillTrees)) {
            state.skillTrees = [];
          } else {
            state.skillTrees = state.skillTrees.filter((t) => t && t.id !== 'tree_geomancia');
          }
          if (!Array.isArray(state.classes)) {
            state.classes = [];
          }
          if (!Array.isArray(state.purchaseProposals)) {
            state.purchaseProposals = [];
          }
          if (!Array.isArray(state.races) || state.races.length === 0) {
            state.races = buildDefaultRacesTemplate();
          }
          if (!Array.isArray(state.pets)) {
            state.pets = [];
          }
          sanitizeLegacyMembersClient();
          state.characters.forEach(recalculateCharacterDerived);
          recalculateAllPets(state);
          return;
        }
      }
    } catch (_) {}
    buildFallbackDefaultState();
    saveStateToLocalStorage();
  }

  // ===========================================================================
  // Toasts (Notificações Flutuantes no Canto Superior Direito)
  // ===========================================================================
  function showToast(message, variant = 'warning') {
    if (notificationsEnabled === false || state.notificationsEnabled === false) return;
    if (!message) return;
    const now = Date.now();
    const lastShown = state.recentToastSignatures.get(message) || 0;
    if (now - lastShown < 550) return;
    state.recentToastSignatures.set(message, now);

    const container = document.getElementById('toast-container');
    if (!container) return;

    const bgClass =
      variant === 'success'
        ? 'from-emerald-700 to-teal-700 border-emerald-400/50'
        : 'from-rose-700 via-amber-700 to-orange-700 border-amber-300/60';

    const toast = document.createElement('div');
    toast.className = `toast-item flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border shadow-2xl bg-gradient-to-r ${bgClass} text-white`;
    toast.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="text-lg shrink-0 flex items-center">${variant === 'success' ? '<iconify-icon icon="game-icons:sparkles"></iconify-icon>' : '<iconify-icon icon="game-icons:hazard-sign"></iconify-icon>'}</span>
        <span class="font-extrabold text-xs sm:text-sm tracking-wide break-words">${escapeHtml(message)}</span>
      </div>
      <button type="button" class="shrink-0 w-6 h-6 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center text-xs font-bold">✕</button>
    `;

    const removeToast = () => {
      if (toast.classList.contains('toast-leaving')) return;
      toast.classList.add('toast-leaving');
      setTimeout(() => toast.remove(), 200);
    };

    toast.querySelector('button')?.addEventListener('click', removeToast);
    container.appendChild(toast);
    setTimeout(removeToast, 4800);
  }

  // ===========================================================================
  // Histórico (Undo/Redo) & Commit de Mutação via WebSocket
  // ===========================================================================
  function snapshotCoreState() {
    return deepClone({
      room: state.room,
      members: state.members,
      characters: state.characters,
      itemsCatalog: state.itemsCatalog,
      npcs: state.npcs,
      escrowSales: state.escrowSales,
      bestiary: state.bestiary,
      battle: state.battle,
      quests: state.quests,
      customPermissionPresets: state.customPermissionPresets,
      skillTrees: state.skillTrees,
      classes: state.classes,
      races: state.races,
      pets: state.pets,
      table: state.table,
    });
  }

  function restoreCoreState(snap) {
    for (const k of ['room', 'members', 'characters', 'itemsCatalog', 'npcs', 'escrowSales', 'purchaseProposals', 'bestiary', 'battle', 'quests', 'customPermissionPresets', 'skillTrees', 'classes', 'races', 'pets', 'table']) {
      if (snap[k] !== undefined) state[k] = deepClone(snap[k]);
    }
    state.characters.forEach(recalculateCharacterDerived);
    recalculateAllPets(state);
    if (typeof reconcileMesaTableStateClient === 'function') {
      reconcileMesaTableStateClient(state);
    }
  }

  function updateHistoryButtonsUI() {
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const allowed = isEffectiveMaster() || hasPermission('system_undo_redo');
    const canUndo = allowed && (state.wsConnected ? state.serverCanUndo : state.undoStack.length > 0);
    const canRedo = allowed && (state.wsConnected ? state.serverCanRedo : state.redoStack.length > 0);
    if (btnUndo) {
      btnUndo.disabled = !canUndo;
      btnUndo.classList.toggle('hidden', !allowed);
    }
    if (btnRedo) {
      btnRedo.disabled = !canRedo;
      btnRedo.classList.toggle('hidden', !allowed);
    }
  }

  function commitMutation(mutatorFn, auditInfo = null) {
    const prevSnap = snapshotCoreState();
    const toasts = [];

    const ok = mutatorFn(state, toasts);
    if (ok === false) return;

    state.undoStack.push(prevSnap);
    if (state.undoStack.length > HISTORY_LIMIT) {
      state.undoStack = state.undoStack.slice(-HISTORY_LIMIT);
    }
    state.redoStack = [];

    state.characters.forEach(recalculateCharacterDerived);
    recalculateAllPets(state);
    if (typeof reconcileMesaTableStateClient === 'function') {
      reconcileMesaTableStateClient(state);
    }

    const activeMember = getActiveMember();
    const auditEntry = auditInfo
      ? {
          actorName: activeMember ? `${activeMember.name} (${activeMember.role})` : 'Mestre',
          actionType: auditInfo.actionType || 'UPDATE',
          targetEntity: auditInfo.targetEntity || '',
          summary: auditInfo.summary || '',
        }
      : null;

    if (auditEntry) {
      state.auditLog.unshift({
        id: `audit_${Date.now()}`,
        ...auditEntry,
        createdAt: new Date().toLocaleString('pt-BR'),
      });
    }

    saveStateToLocalStorage();
    renderAll();

    if (state.wsConnected && state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(
        JSON.stringify({
          type: 'update_state',
          room: state.room,
          members: state.members,
          characters: state.characters,
          itemsCatalog: state.itemsCatalog,
          npcs: state.npcs,
          escrowSales: state.escrowSales,
          purchaseProposals: state.purchaseProposals,
          bestiary: state.bestiary,
          battle: state.battle,
          quests: state.quests,
          customPermissionPresets: state.customPermissionPresets,
          skillTrees: state.skillTrees,
          classes: state.classes,
          races: state.races,
          pets: state.pets,
          auditEntry,
          record_history: true,
          toasts,
        })
      );
    } else {
      updateHistoryButtonsUI();
      for (const msg of toasts) showToast(msg);
    }
  }

  function triggerUndo() {
    if (!isEffectiveMaster() && !hasPermission('system_undo_redo')) {
      showToast('Você não tem permissão para desfazer ações.', 'warning');
      return;
    }
    if (state.wsConnected && state.ws && state.ws.readyState === WebSocket.OPEN) {
      if (!state.serverCanUndo) return;
      state.ws.send(JSON.stringify({ type: 'undo' }));
      return;
    }
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack.pop();
    state.redoStack.push(snapshotCoreState());
    if (state.redoStack.length > HISTORY_LIMIT) state.redoStack = state.redoStack.slice(-HISTORY_LIMIT);
    restoreCoreState(prev);
    saveStateToLocalStorage();
    updateHistoryButtonsUI();
    renderAll();
  }

  function triggerRedo() {
    if (!isEffectiveMaster() && !hasPermission('system_undo_redo')) {
      showToast('Você não tem permissão para refazer ações.', 'warning');
      return;
    }
    if (state.wsConnected && state.ws && state.ws.readyState === WebSocket.OPEN) {
      if (!state.serverCanRedo) return;
      state.ws.send(JSON.stringify({ type: 'redo' }));
      return;
    }
    if (state.redoStack.length === 0) return;
    const nxt = state.redoStack.pop();
    state.undoStack.push(snapshotCoreState());
    if (state.undoStack.length > HISTORY_LIMIT) state.undoStack = state.undoStack.slice(-HISTORY_LIMIT);
    restoreCoreState(nxt);
    saveStateToLocalStorage();
    updateHistoryButtonsUI();
    renderAll();
  }

