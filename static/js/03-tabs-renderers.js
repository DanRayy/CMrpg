  // ---------------------------------------------------------------------------
  // ABA 2: MESA & CARDS DE PERSONAGENS / INIMIGOS (Cards + Barras + 6 Action Pills)
  // ---------------------------------------------------------------------------
  function getDefaultUserAvatarSvg(svgClass = 'char-card-avatar-fallback') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${svgClass}" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
  }

  function renderItemThumbnailHtml(item, sizeClasses = 'w-9 h-9') {
    const fullImgUrl = (item?.image && String(item.image).trim()) || (item?.avatar && String(item.avatar).trim()) || '';
    const tokenImgUrl = (item?.avatar && String(item.avatar).trim()) || fullImgUrl;
    if (tokenImgUrl) {
      return `
        <span
          class="${sizeClasses} rounded-full border border-amber-500/70 bg-black/60 overflow-hidden flex items-center justify-center shrink-0 shadow-sm image-viewer-trigger"
          data-view-image-src="${escapeHtml(fullImgUrl)}"
          data-view-image-title="${escapeHtml(item?.nome || 'Item')}"
          title="Clique para ampliar imagem (${escapeHtml(item?.nome || 'Item')})"
        >
          <img src="${escapeHtml(tokenImgUrl)}" alt="${escapeHtml(item?.nome || 'Item')}" class="w-full h-full object-cover rounded-full pointer-events-none" loading="lazy" />
        </span>
      `;
    }
    const fallbackIcon = ITEM_TYPE_ICONS[item?.tipo] || '<iconify-icon icon="game-icons:knapsack"></iconify-icon>';
    return `<span class="text-xl flex items-center shrink-0">${fallbackIcon}</span>`;
  }

  function canMoveCharacterOnMesa(char) {
    if (!char) return false;
    return true; // Movimentação irrestrita na Mesa: todos os jogadores podem mover fichas e inimigos
  }

  function buildCharacterCardHtml(char, opts = {}) {
    const isMaster = isEffectiveMaster();
    const isEnemy = Boolean(char.isEnemy);
    const bestiaryRef = isEnemy ? (state.bestiary || []).find((b) => b.id === char.bestiaryId) : null;
    const isRevealed = !isEnemy || (bestiaryRef ? Boolean(bestiaryRef.reveladoParaJogadores) : Boolean(char.reveladoParaJogadores));
    const isMasked = isEnemy && !isMaster && !isRevealed && !hasPermission('bestiary_view_hidden');
    const entityFullImage = (char.image && String(char.image).trim())
      || (isEnemy && bestiaryRef?.image && String(bestiaryRef.image).trim())
      || (char.avatar && String(char.avatar).trim().startsWith('/') ? String(char.avatar).trim() : null)
      || null;
    const entityTokenImage = (char.avatar && String(char.avatar).trim().startsWith('/') ? String(char.avatar).trim() : null)
      || (isEnemy && bestiaryRef?.avatar && String(bestiaryRef.avatar).trim().startsWith('/') ? String(bestiaryRef.avatar).trim() : null)
      || entityFullImage;
    const entityImage = entityFullImage;
    const forMesa = Boolean(opts && opts.forMesa);
    const isCompact = forMesa && (typeof isCharMesaCompact === 'function' ? isCharMesaCompact(char) : Boolean(char.mesaCompact !== undefined ? char.mesaCompact : char.isCompact));

    const hpPct = isMasked ? 0 : calcPercentage(char.hp, char.maxHp);
    const armorPct = isMasked ? 0 : calcPercentage(char.armor, char.maxArmor);
    const manaPct = isMasked ? 0 : calcPercentage(char.mana, char.maxMana);
    const xpPct = calcPercentage(char.xp, char.xpNext || 80);

    const battle = getBattleState();
    const isBattleActive = Boolean(battle.isActive);
    const orderIds = Array.isArray(battle.orderIds) ? battle.orderIds : [];
    const actingCharId = isBattleActive && orderIds.length > 0
      ? orderIds[battle.currentTurnIndex % orderIds.length]
      : null;
    const isCurrentTurn = isBattleActive && actingCharId === char.id;
    const turnCount = isBattleActive ? Number(battle.turnCounts?.[char.id] || 0) : 0;

    const hpOverflow = !isMasked && char.hp > char.maxHp;
    const armorOverflow = !isMasked && char.armor > char.maxArmor;
    const manaOverflow = !isMasked && char.mana > char.maxMana;

    let activeResCount = 0;
    let maxedResCount = 0;
    const activeResBadges = [];
    if (!isMasked) {
      for (const r of RESISTANCE_TYPES) {
        const entry = char.resistances?.[r.name] || { current: 0, max: 100 };
        if (entry.current > 0) {
          activeResCount++;
          const isMax = entry.max > 0 && entry.current >= entry.max;
          if (isMax) maxedResCount++;
          activeResBadges.push({
            name: r.name,
            icon: r.icon,
            current: entry.current,
            max: entry.max,
            isMax,
          });
        }
      }
    }

    const resChipsHtml =
      !isMasked && activeResBadges.length > 0
        ? `<div class="flex flex-wrap gap-1.5 pt-2 border-t border-[#fff4e0]/[0.06]">
            ${activeResBadges
              .map(
                (b) => `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                b.isMax
                  ? 'bg-rose-950/60 text-rose-200 border-rose-500/50'
                  : 'bg-[#1a1510] text-amber-200 border-amber-500/30'
              }">
                <span class="flex items-center">${b.icon}</span>
                <span>${escapeHtml(b.name)}: ${b.current}/${b.max}</span>
              </span>`
              )
              .join('')}
          </div>`
        : '';

    const pendingBannerHtml =
      !isEnemy && Number(char.pendingAttributePoints || 0) > 0
        ? `<button
            type="button"
            data-action="open-sheet"
            data-char-id="${escapeHtml(char.id)}"
            class="w-full py-1.5 px-3 rounded-lg bg-emerald-950/40 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold flex items-center justify-between hover:bg-emerald-950/65 transition"
          >
            <span class="flex items-center gap-1.5"><iconify-icon icon="game-icons:chest"></iconify-icon> <span>+${char.pendingAttributePoints} Ponto(s) de Atributo Pendente(s)!</span></span>
            <span class="inline-flex items-center gap-1 underline">Distribuir <iconify-icon icon="lucide:arrow-right" class="text-xs"></iconify-icon></span>
          </button>`
        : '';

    const deadBannerHtml = char.isDead
      ? `<div class="p-2.5 rounded-lg bg-red-950/80 border border-red-500/50 flex items-center justify-between">
          <span class="text-xs font-extrabold text-red-300 flex items-center gap-1.5">
            <iconify-icon icon="game-icons:crowned-skull"></iconify-icon>
            <span>${isEnemy ? 'INIMIGO DERROTADO / MORTO' : 'PERSONAGEM MORTO (0 HP)'}</span>
          </span>
          ${
            isMaster
              ? `<button type="button" data-action="open-revive" data-char-id="${escapeHtml(char.id)}" class="px-2.5 py-1 rounded text-[11px] font-extrabold btn-gold flex items-center gap-1"><iconify-icon icon="game-icons:sparkles"></iconify-icon> <span>Reviver</span></button>`
              : ''
          }
        </div>`
      : '';

    let enemyCurrentSlotLabel = '';
    if (isCurrentTurn && isEnemy && orderIds.length > 0) {
      const actingIndex = battle.currentTurnIndex % orderIds.length;
      const totalInQueue = orderIds.filter((x) => x === char.id).length;
      let turnOccurrence = 0;
      for (let i = 0; i <= actingIndex; i++) {
        if (orderIds[i] === char.id) turnOccurrence++;
      }
      if (totalInQueue > 1) {
        enemyCurrentSlotLabel = ` (${turnOccurrence}/${totalInQueue})`;
      }
    }

    const activeTurnBannerHtml = isCurrentTurn
      ? `<div class="px-3 py-2 rounded-lg bg-[#1d1810] border border-[#c8aa6e] flex items-center justify-between text-[#f0c674] font-serif-fantasy text-xs font-black uppercase tracking-wider">
          <span class="flex items-center gap-2">
            <iconify-icon icon="game-icons:crossed-swords" class="text-base text-[#d4a853]"></iconify-icon>
            <span>TURNO ATUAL${enemyCurrentSlotLabel}</span>
          </span>
          <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-[#2a2216] border border-[#c8aa6e]/50 text-[#f0c674]">AGINDO AGORA</span>
        </div>`
      : '';

    const weight = char.derived?.totalWeight ?? 0;
    const maxWeight = Number.isFinite(Number(char.maxWeight)) ? Number(char.maxWeight) : 27;
    const isOverweight = !isEnemy && weight > maxWeight;
    const canEdit = !isEnemy && canEditCharacter(char);
    const canCombat = canApplyCombatActions(char);
    const canPa = canAdjustPa(char);
    const canViewSheet = canViewCharacter(char);
    const canViewInv = canViewInventory(char);
    const canReorderChar = opts.forMesa ? canMoveCharacterOnMesa(char) : (isMaster || hasPermission('char_reorder'));
    const dragTitle = opts.forMesa
      ? (canReorderChar ? 'Clique e arraste o card para posicioná-lo na Mesa' : escapeHtml(char.name))
      : (canReorderChar ? 'Clique e segure no nome para arrastar e reordenar' : escapeHtml(char.name));
    const ownerMem =
      (state.members || []).find(
        (m) => m.id === char.ownerMemberId || (char.ownerIp && m.ip === char.ownerIp) || m.characterId === char.id
      ) || null;
    const ownerLabel = ownerMem
      ? ownerMem.nickname?.trim() || ownerMem.name || ownerMem.ip
      : char.ownerIp || 'Mestre';

    // Linha de Subtítulo Limpa sob o Nome
    let subtitleHtml = '';
    if (isEnemy) {
      if (isMasked) {
        subtitleHtml = `
          <div class="flex items-center gap-1.5 mt-0.5 text-[11px] app-muted italic truncate">
            <iconify-icon icon="game-icons:blindfold" class="text-xs shrink-0"></iconify-icon>
            <span class="truncate">Informações Ocultas pelo Mestre</span>
          </div>
        `;
      } else {
        const enemyModelName = bestiaryRef ? bestiaryRef.name : char.name;
        const turnsMeta = char.turnsPerRound > 1 ? ` • ${char.turnsPerRound} Turnos/Rodada` : '';
        subtitleHtml = `
          <div class="flex items-center gap-1.5 mt-0.5 text-[11px] app-label truncate" title="${escapeHtml(`Criatura Hostil • ${enemyModelName}${turnsMeta}`)}">
            <iconify-icon icon="game-icons:monster-grasp" class="text-rose-400 text-xs shrink-0"></iconify-icon>
            <span class="truncate">Criatura Hostil • ${escapeHtml(enemyModelName)}${escapeHtml(turnsMeta)}</span>
          </div>
        `;
      }
    } else {
      const { race: cardRace, subrace: cardSubrace } = getCharacterRaceAndSubrace(char);
      const subInfoCard = getCharacterSubclassInfo(char);
      const cardBaseCls = subInfoCard.baseClass;
      const cardSubCls = subInfoCard.isActive ? subInfoCard.subclass : null;
      const racePart = cardRace ? (cardSubrace ? `${cardRace.name} / ${cardSubrace.name}` : cardRace.name) : '';
      const clsPart = cardBaseCls ? (cardSubCls ? `${cardBaseCls.name} / ${cardSubCls.name}` : cardBaseCls.name) : (cardSubCls ? cardSubCls.name : '');
      const subtitleText = [racePart, clsPart, ownerLabel].filter(Boolean).join(' • ');

      subtitleHtml = `
        <div class="mt-0.5 text-[11px] app-label truncate" title="${escapeHtml(subtitleText)}">
          ${escapeHtml(subtitleText)}
        </div>
      `;
    }

    // Barra de Experiência Horizontal Full-Width (ou Linha de Identificação para Inimigos)
    let xpOrEnemyBarHtml = '';
    if (!isEnemy) {
      xpOrEnemyBarHtml = `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-[10px]">
            <span class="font-bold uppercase tracking-wider text-[#c8aa6e]">EXPERIÊNCIA</span>
            <span class="font-mono font-semibold text-[#a69882]">${char.xp || 0} / ${char.xpNext || 80} XP</span>
          </div>
          <div class="stat-bar-track h-1.5 w-full rounded-full">
            <div class="stat-bar-fill stat-bar-xp" style="width: ${xpPct}%"></div>
          </div>
        </div>
      `;
    } else if (!isMasked) {
      xpOrEnemyBarHtml = `
        <div class="flex items-center justify-between gap-2 text-[10px] font-mono text-[#a69882] pt-0.5">
          <span class="inline-flex items-center gap-1 text-rose-300 font-bold uppercase tracking-wider">
            <iconify-icon icon="game-icons:monster-grasp" class="text-rose-400"></iconify-icon>
            <span>INIMIGO</span>
          </span>
          <div class="flex items-center gap-2">
            ${
              char.turnsPerRound > 1
                ? `<span class="inline-flex items-center gap-1 text-amber-300 font-bold"><iconify-icon icon="game-icons:sands-of-time"></iconify-icon> ${char.turnsPerRound} Turnos/Rodada</span>`
                : '<span>1 Turno/Rodada</span>'
            }
            ${
              isBattleActive
                ? `<span class="inline-flex items-center gap-1 text-sky-300 font-bold">• Turnos: ${turnCount}</span>`
                : ''
            }
          </div>
        </div>
      `;
    }

    // Painel Interno de Status Táticos (Box Escuro Consolidado)
    const atkVal = Number(char.attack ?? 0);
    const arcVal = Number(char.arcana ?? 0);

    let paPillHtml = '';
    if (isMasked) {
      paPillHtml = `
        <span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#8e8266] border border-[#fff4e0]/10 whitespace-nowrap shrink-0">
          <iconify-icon icon="game-icons:lightning-branches"></iconify-icon>
          <span>PA: ?</span>
        </span>
      `;
    } else if (canPa) {
      paPillHtml = `
        <span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#f0c674] border border-[#fff4e0]/10 select-none whitespace-nowrap shrink-0" title="Pontos de Ação (PA): Clique para gastar 1 PA ou use os botões - / +">
          <button type="button" data-action="adjust-pa" data-delta="-1" data-char-id="${escapeHtml(char.id)}" class="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#231f1a] hover:bg-[#2f2922] text-[#d9ccae] transition font-black leading-none shrink-0" title="Gastar 1 PA">-</button>
          <button type="button" data-action="spend-pa" data-char-id="${escapeHtml(char.id)}" class="inline-flex items-center gap-0.5 hover:text-[#fff4e0] transition px-0.5 whitespace-nowrap" title="Gastar 1 PA">
            <iconify-icon icon="game-icons:lightning-branches" class="text-amber-400"></iconify-icon>
            <span>PA: ${char.pa}/${char.maxPa}</span>
          </button>
          <button type="button" data-action="adjust-pa" data-delta="1" data-char-id="${escapeHtml(char.id)}" class="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#231f1a] hover:bg-[#2f2922] text-[#d9ccae] transition font-black leading-none shrink-0" title="Restaurar 1 PA">+</button>
        </span>
      `;
    } else {
      paPillHtml = `
        <span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#f0c674] border border-[#fff4e0]/10 whitespace-nowrap shrink-0">
          <iconify-icon icon="game-icons:lightning-branches" class="text-amber-400"></iconify-icon>
          <span>PA: ${char.pa}/${char.maxPa}</span>
        </span>
      `;
    }

    const defPillHtml = `
      <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold whitespace-nowrap shrink-0 ${
        isMasked
          ? 'bg-[#181512] text-[#8e8266] border border-[#fff4e0]/10'
          : 'bg-emerald-950/35 text-emerald-300 border border-emerald-500/35'
      }">
        <iconify-icon icon="game-icons:dragon-shield"></iconify-icon>
        <span>DEF: ${isMasked ? '?' : char.defense}</span>
      </span>
    `;

    let thirdTopPillHtml = '';
    if (!isEnemy && !isMasked) {
      if (char.skillPoints > 0) {
        thirdTopPillHtml = `
          <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-purple-950/40 text-purple-300 border border-purple-500/35 whitespace-nowrap shrink-0" title="Pontos de Habilidade disponíveis">
            <span>+${char.skillPoints} Hab</span>
          </span>
        `;
      } else if (isBattleActive) {
        thirdTopPillHtml = `
          <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-sky-300 border border-sky-500/30 whitespace-nowrap shrink-0" title="Turnos executados nesta batalha">
            <iconify-icon icon="game-icons:sands-of-time"></iconify-icon>
            <span>T: ${turnCount}</span>
          </span>
        `;
      } else {
        thirdTopPillHtml = `
          <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-purple-950/20 text-purple-300/60 border border-purple-500/20 whitespace-nowrap shrink-0" title="Pontos de Habilidade disponíveis">
            <span>0 Hab</span>
          </span>
        `;
      }
    } else if (isEnemy && !isMasked && char.turnsPerRound > 1) {
      thirdTopPillHtml = `
        <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-rose-950/40 text-rose-300 border border-rose-500/35 whitespace-nowrap shrink-0" title="Turnos por rodada">
          <iconify-icon icon="game-icons:sands-of-time"></iconify-icon>
          <span>${char.turnsPerRound}T</span>
        </span>
      `;
    }

    const defaultCombatStatMode = atkVal >= arcVal ? 'ATTACK' : 'ARCANA';
    const activeCombatStatMode = (state.cardCombatStatMode && state.cardCombatStatMode[char.id]) || defaultCombatStatMode;
    const showAttack = activeCombatStatMode === 'ATTACK';

    const col1Html = isMasked
      ? `<div class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] rounded-lg p-2 flex flex-col items-center justify-center text-center">
          <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1">ATK / ARC</span>
          <span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-[#8e8266]"><iconify-icon icon="game-icons:broadsword"></iconify-icon><span>?</span></span>
        </div>`
      : `<button
          type="button"
          data-action="toggle-combat-stat"
          data-char-id="${escapeHtml(char.id)}"
          class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] hover:border-[#c8aa6e66] rounded-lg p-2 flex flex-col items-center justify-center text-center cursor-pointer transition"
        >
          <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1">${showAttack ? 'ATAQUE' : 'ARCANA'}</span>
          ${
            showAttack
              ? `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-rose-300"><iconify-icon icon="game-icons:broadsword" class="text-rose-400"></iconify-icon><span>${atkVal}</span></span>`
              : `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-sky-300"><iconify-icon icon="game-icons:crystal-wand" class="text-sky-400"></iconify-icon><span>${arcVal}</span></span>`
          }
        </button>`;

    const col2ValueHtml = isMasked
      ? `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-[#8e8266]"><iconify-icon icon="game-icons:fairy-wand"></iconify-icon><span>?</span></span>`
      : `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-violet-300" title="Regeneração de Mana"><iconify-icon icon="game-icons:fairy-wand" class="text-violet-400"></iconify-icon><span>${char.regen}%</span></span>`;

    const col3Label = isEnemy ? 'TURNOS' : 'CARGA';
    const col3ValueHtml = isEnemy
      ? `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs ${isMasked ? 'text-[#8e8266]' : 'text-amber-300'}" title="Turnos por rodada em combate"><iconify-icon icon="game-icons:sands-of-time" class="${isMasked ? 'text-[#8e8266]' : 'text-amber-300'}"></iconify-icon><span>${isMasked ? '?' : `${char.turnsPerRound || 1}/rod`}</span></span>`
      : `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs ${isOverweight ? 'text-rose-300' : 'text-amber-200'}" title="Carga atual / Capacidade máxima"><iconify-icon icon="game-icons:weight" class="${isOverweight ? 'text-rose-400' : 'text-amber-300'}"></iconify-icon><span>${weight}/${maxWeight}kg</span></span>`;

    const equippedPet = !isEnemy && !isMasked
      ? (state.pets || []).find((p) => p && String(p.ownerCharId) === String(char.id)) || null
      : null;
    const equippedPetBtnHtml = equippedPet
      ? `<button type="button" data-action="open-equipped-pet" data-char-id="${escapeHtml(char.id)}" data-pet-id="${escapeHtml(equippedPet.id)}" class="bg-amber-950/35 border border-[#c8aa6e]/40 text-[#e6c88a] hover:border-[#c8aa6e] rounded-lg px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0 whitespace-nowrap" title="Abrir ficha completa do Pet (${escapeHtml(equippedPet.name || 'Pet')})"><iconify-icon icon="game-icons:wolf-head" class="pointer-events-none"></iconify-icon><span class="pointer-events-none">Pet</span></button>`
      : '';

    const tacticalBoxHtml = `
      <div class="char-tactical-box bg-[#12100d] rounded-xl p-3 space-y-2.5 border ${
        isCurrentTurn ? 'border-[#c8aa6e]' : 'border-[#c8aa6e]/25'
      }">
        <!-- Linha Superior: PA, Pet (se vinculado), DEF, Pontos de Habilidade -->
        <div class="char-tactical-top-row flex items-center justify-between gap-1.5 flex-nowrap min-w-0">
          <div class="flex items-center gap-1.5 min-w-0 shrink-0">
            ${paPillHtml}
            ${equippedPetBtnHtml}
          </div>
          <div class="flex items-center gap-1.5 min-w-0 shrink-0">
            ${defPillHtml}
            ${thirdTopPillHtml}
          </div>
        </div>

        <!-- Grade Central de 3 Colunas Iguais -->
        <div class="grid grid-cols-3 gap-2">
          ${col1Html}
          <div class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] rounded-lg p-2 flex flex-col items-center justify-center text-center">
            <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1">REGEN</span>
            ${col2ValueHtml}
          </div>
          <div class="char-tactical-cell ${
            isOverweight ? 'bg-rose-950/25 border-rose-500/45' : 'bg-[#181512] border-[#fff4e0]/[0.08]'
          } border rounded-lg p-2 flex flex-col items-center justify-center text-center">
            <span class="text-[9.5px] font-bold uppercase tracking-wider ${isOverweight ? 'text-rose-300' : 'app-muted'} leading-none mb-1">${col3Label}</span>
            ${col3ValueHtml}
          </div>
        </div>

        ${resChipsHtml}
      </div>
    `;

    const activeBuffsNerfsCount = Array.isArray(char.buffsNerfs) ? char.buffsNerfs.length : 0;
    const buffsNerfsSig = Array.isArray(char.buffsNerfs)
      ? char.buffsNerfs
          .map(
            (b) =>
              `${b.id}:${b.type}:${b.enabled !== false}:${b.duration}:${b.name || ''}:${b.paModifier || 0}:${(b.modifiers || [])
                .map((m) => `${m.targetStat || m.stat}:${m.modifierType || m.mode}:${m.value}`)
                .join('|')}`
          )
          .join(';')
      : '';
    const buffsNerfsBtnHtml = !isMasked
      ? `<button
          type="button"
          data-action="open-buffs-nerfs"
          data-char-id="${escapeHtml(char.id)}"
          data-buffs-sig="${escapeHtml(buffsNerfsSig)}"
          data-tooltip="Buffs & Nerfs"
          aria-label="Buffs & Nerfs (Efeitos Ativos)"
          class="char-dock-btn t-tt-trigger relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
        >
          <iconify-icon icon="game-icons:arrows-shield"></iconify-icon>
          ${
            activeBuffsNerfsCount > 0
              ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center text-white bg-purple-600">${activeBuffsNerfsCount}</span>`
              : ''
          }
        </button>`
      : '';

    // Botões de Topo Agrupados no Container Fosco à Direita
    let topButtonsHtml = '';
    if (isEnemy) {
      if (isMasked) {
        topButtonsHtml = `
          <button
            type="button"
            data-tooltip="Ficha Oculta pelo Mestre"
            aria-label="Ficha e habilidades ocultas pelo Mestre"
            class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm opacity-40 cursor-not-allowed shrink-0"
          >
            <iconify-icon icon="game-icons:blindfold"></iconify-icon>
          </button>
        `;
      } else {
        topButtonsHtml = `
          <button
            type="button"
            data-action="open-sheet"
            data-char-id="${escapeHtml(char.id)}"
            data-tooltip="Ficha do Inimigo"
            aria-label="Abrir Ficha Completa do Inimigo"
            class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
          >
            <iconify-icon icon="game-icons:tied-scroll"></iconify-icon>
          </button>
          <button
            type="button"
            data-action="open-resistances"
            data-char-id="${escapeHtml(char.id)}"
            data-tooltip="Acúmulos"
            aria-label="Painel de Acúmulos"
            class="char-dock-btn t-tt-trigger relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
          >
            <iconify-icon icon="game-icons:round-bottom-flask"></iconify-icon>
            ${
              activeResCount > 0
                ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center text-white ${
                    maxedResCount > 0 ? 'bg-rose-600' : 'bg-amber-600'
                  }">${activeResCount}</span>`
                : ''
            }
          </button>
          ${buffsNerfsBtnHtml}
          ${
            (isMaster || hasPermission('bestiary_summon'))
              ? `<button
                  type="button"
                  data-action="dismiss-enemy"
                  data-char-id="${escapeHtml(char.id)}"
                  data-tooltip="Despachar da Mesa"
                  aria-label="Remover da Mesa (Despachar)"
                  class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm text-rose-400 hover:bg-rose-950/60 shrink-0 transition"
                >
                  <iconify-icon icon="game-icons:portal"></iconify-icon>
                </button>`
              : ''
          }
        `;
      }
    } else {
      topButtonsHtml = `
        ${
          canViewSheet
            ? `<button
                type="button"
                data-action="open-sheet"
                data-char-id="${escapeHtml(char.id)}"
                data-tooltip="${canEdit ? 'Ficha' : 'Visualizar Ficha'}"
                aria-label="${canEdit ? 'Abrir Ficha Completa, 5 Atributos e Habilidades' : 'Visualizar Ficha do Personagem (Somente Leitura)'}"
                class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
              >
                <iconify-icon icon="game-icons:tied-scroll"></iconify-icon>
              </button>`
            : ''
        }
        ${
          canViewInv
            ? `<button
                type="button"
                data-action="open-inventory"
                data-char-id="${escapeHtml(char.id)}"
                data-tooltip="${canEdit ? 'Inventário' : 'Visualizar Inventário'}"
                aria-label="${canEdit ? 'Abrir Inventário' : 'Visualizar Inventário (Somente Leitura)'}"
                class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
              >
                <iconify-icon icon="game-icons:knapsack"></iconify-icon>
              </button>`
            : ''
        }
        <button
          type="button"
          data-action="open-resistances"
          data-char-id="${escapeHtml(char.id)}"
          data-tooltip="Acúmulos"
          aria-label="Painel de Acúmulos"
          class="char-dock-btn t-tt-trigger relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
        >
          <iconify-icon icon="game-icons:round-bottom-flask"></iconify-icon>
          ${
            activeResCount > 0
              ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center text-white ${
                  maxedResCount > 0 ? 'bg-rose-600' : 'bg-amber-600'
                }">${activeResCount}</span>`
              : ''
          }
        </button>
        ${
          canEdit
            ? `<button
                type="button"
                data-action="open-edit"
                data-char-id="${escapeHtml(char.id)}"
                data-tooltip="Editar"
                aria-label="Editar Personagem"
                class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
              >
                <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
              </button>`
            : ''
        }
        ${buffsNerfsBtnHtml}
      `;
    }

    // Habilidades Gerais Banner para Inimigos Revelados
    let generalSkillsBannerHtml = '';
    if (isEnemy && !isMasked) {
      generalSkillsBannerHtml = `
        <button
          type="button"
          data-action="open-general-skills"
          data-char-id="${escapeHtml(char.id)}"
          class="w-full py-1.5 px-3 rounded-lg font-serif-fantasy font-extrabold text-xs uppercase tracking-wider bg-purple-950/40 hover:bg-purple-900/55 border border-purple-500/35 text-purple-200 flex items-center justify-center gap-1.5 transition"
        >
          <iconify-icon icon="game-icons:scroll-unfurled"></iconify-icon>
          <span>HABILIDADES GERAIS</span>
        </button>
      `;
    }

    // Grade Inferior de 6 Botões de Ação (ou Mensagem de Bloqueio)
    let bottomActionsHtml = '';
    if (isMasked) {
      bottomActionsHtml = `
        <div class="p-2.5 rounded-lg bg-[#12100d] border app-divider-border text-center text-xs font-mono text-amber-300/70 italic flex items-center justify-center gap-1.5">
          <iconify-icon icon="game-icons:blindfold"></iconify-icon>
          <span>Atributos e Ficha Ocultos pelo Mestre</span>
        </div>
      `;
    } else if (!canCombat) {
      bottomActionsHtml = `
        <div class="flex items-center gap-2 pt-2.5 border-t app-divider-border">
          <div class="flex-1 p-2 rounded-lg bg-[#12100d] border app-divider-border text-center text-xs font-mono ${isEnemy ? 'text-emerald-300/80' : 'text-amber-200/80'} flex items-center justify-center gap-1.5">
            <iconify-icon icon="${isEnemy ? 'game-icons:eyeball' : 'game-icons:tied-scroll'}" style="color: ${isEnemy ? '#4ade80' : '#c8aa6e'};"></iconify-icon>
            <span>${isEnemy ? 'Criatura Revelada (Controle do Mestre)' : 'Ficha de Aliado (Somente Visualização)'}</span>
          </div>
          <button
            type="button"
            data-action="pill-notes"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-teal-500/30 text-teal-200 hover:bg-[#24201b] hover:border-teal-400/55 py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 transition"
            title="Anotações e Bloco de Notas"
          >
            <iconify-icon icon="game-icons:quill-ink" class="text-teal-300 shrink-0"></iconify-icon>
            <span>Notas</span>
          </button>
        </div>
      `;
    } else {
      bottomActionsHtml = `
        <div class="grid grid-cols-3 gap-2 pt-2.5 border-t app-divider-border">
          <button
            type="button"
            data-action="pill-damage"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-rose-950/45 border border-rose-500/40 text-rose-200 hover:bg-rose-950/70 hover:border-rose-400/60 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Aplicar Dano"
          >
            <iconify-icon icon="game-icons:broadsword" class="text-rose-400 shrink-0"></iconify-icon>
            <span>Dano</span>
          </button>
          <button
            type="button"
            data-action="pill-attr"
            data-attr="hp"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-emerald-500/30 text-emerald-200 hover:bg-[#24201b] hover:border-emerald-400/55 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Gerenciar Vida"
          >
            <iconify-icon icon="game-icons:heart-bottle" class="text-emerald-400 shrink-0"></iconify-icon>
            <span>Vida</span>
          </button>
          <button
            type="button"
            data-action="pill-attr"
            data-attr="armor"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-sky-500/30 text-sky-200 hover:bg-[#24201b] hover:border-sky-400/55 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Gerenciar Armadura"
          >
            <iconify-icon icon="game-icons:breastplate" class="text-sky-400 shrink-0"></iconify-icon>
            <span>Armadura</span>
          </button>
          <button
            type="button"
            data-action="pill-attr"
            data-attr="mana"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-indigo-500/30 text-indigo-200 hover:bg-[#24201b] hover:border-indigo-400/55 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Gerenciar Mana"
          >
            <iconify-icon icon="game-icons:crystal-bars" class="text-indigo-400 shrink-0"></iconify-icon>
            <span>Mana</span>
          </button>
          <button
            type="button"
            data-action="pill-reset"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-amber-500/25 text-amber-200 hover:bg-[#24201b] hover:border-amber-400/50 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Resetar Personagem"
          >
            <iconify-icon icon="game-icons:sands-of-time" class="text-amber-400 shrink-0"></iconify-icon>
            <span>Resetar</span>
          </button>
          <button
            type="button"
            data-action="pill-notes"
            data-char-id="${escapeHtml(char.id)}"
            class="card-action-btn bg-[#1c1915] border border-teal-500/30 text-teal-200 hover:bg-[#24201b] hover:border-teal-400/55 py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
            title="Anotações e Bloco de Notas"
          >
            <iconify-icon icon="game-icons:quill-ink" class="text-teal-300 shrink-0"></iconify-icon>
            <span>Notas</span>
          </button>
        </div>
      `;
    }

    const avatarInnerHtml = entityTokenImage
      ? `<img src="${escapeHtml(entityTokenImage)}" alt="${escapeHtml(char.name)}" class="char-card-avatar-img" />`
      : getDefaultUserAvatarSvg('char-card-avatar-fallback');
    const avatarViewerAttrs = entityFullImage
      ? `data-view-image-src="${escapeHtml(entityFullImage)}" data-view-image-title="${escapeHtml(char.name)}"`
      : '';
    const compactTagText = isEnemy
      ? `${char.name}`
      : `${char.name} - Nv. ${char.level || 1}`;

    if (isCompact) {
      return `
        <article
          class="char-card character-card card-compact-mode"
          data-char-id="${escapeHtml(char.id)}"
          title="${escapeHtml(char.name)} (${isMasked ? 'NV. ?' : `NV. ${char.level || 1}`})"
        >
          <div
            class="compact-token-circle ${isEnemy ? 'enemy-token' : ''} ${char.isDead ? 'dead-token' : ''} ${isCurrentTurn ? 'active-turn-token' : ''} ${canReorderChar ? 'char-drag-handle' : ''} ${entityFullImage ? 'image-viewer-trigger' : ''}"
            ${canReorderChar ? `data-drag-char-id="${escapeHtml(char.id)}"` : ''}
            ${avatarViewerAttrs}
          >
            ${avatarInnerHtml}
          </div>
          <button
            type="button"
            data-action="toggle-compact-card"
            data-char-id="${escapeHtml(char.id)}"
            class="btn-expand-full-mode"
            title="Modo Completo (${escapeHtml(char.name)})"
            aria-label="Modo Completo"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4 pointer-events-none"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="compact-token-label ${isEnemy ? 'compact-token-label-enemy' : ''}">
            ${escapeHtml(compactTagText)}
          </div>
        </article>
      `;
    }

    return `
        <article
          class="char-card character-card character-card-with-avatar p-4 sm:p-5 flex flex-col justify-between gap-3 relative ${
            isCurrentTurn ? 'card-active-turn' : ''
          } ${
            char.isDead
              ? 'border-red-500/50 opacity-90'
              : (isEnemy ? 'border-rose-950/50 hover:border-[#c8aa6e]/50' : '')
          }"
          data-char-id="${escapeHtml(char.id)}"
          data-buffs-sig="${escapeHtml(buffsNerfsSig)}"
        >
          <!-- Camada Interna de Chanfro Metálico Fosco & Reflexo Sutil -->
          <div class="char-card-reflective-layer" aria-hidden="true"></div>

          <!-- Avatar Circular no Topo Central & Badge de Nível -->
          <div
            class="char-card-top-avatar-wrap ${isEnemy ? 'enemy-avatar-ring' : ''} ${entityFullImage ? 'image-viewer-trigger' : ''}"
            ${avatarViewerAttrs}
            title="${entityFullImage ? `Clique para ampliar imagem (${escapeHtml(char.name)})` : escapeHtml(char.name)}"
          >
            ${avatarInnerHtml}
          </div>
          <div class="char-card-level-badge ${isEnemy ? 'enemy-level-badge' : ''}">
            ${isMasked ? 'NV. ?' : `NV. ${char.level || 1}`}
          </div>

          <!-- Topo: Identificação à Esquerda + Agrupamento de Ícones à Direita -->
          <div class="char-card-header flex items-start justify-between gap-2.5 min-w-0">
            <div class="min-w-0 flex-1">
              <div
                class="${canReorderChar ? 'char-drag-handle' : ''} inline-flex items-center gap-1 px-1.5 py-0.5 -ml-1.5 rounded-lg ${canReorderChar ? 'hover:bg-amber-500/10 cursor-grab' : 'cursor-default'} transition group min-w-0 max-w-full"
                ${canReorderChar ? `data-drag-char-id="${escapeHtml(char.id)}"` : ''}
                title="${dragTitle}"
              >
                ${canReorderChar ? '<iconify-icon icon="lucide:grip-vertical" class="text-xs opacity-40 group-hover:opacity-90 shrink-0 text-[#c8aa6e]"></iconify-icon>' : ''}
                <h2 class="font-serif-fantasy text-base sm:text-lg font-black tracking-wide uppercase truncate app-title leading-tight">
                  ${escapeHtml(char.name)}
                </h2>
              </div>
              ${subtitleHtml}
            </div>

            <!-- Container Fosco Agrupado de Ícones no Topo Direito -->
            <div class="char-card-icon-dock t-tt-group flex items-center gap-0.5 bg-[#12100d] border border-[#fff4e0]/10 rounded-xl p-1 shrink-0">
              ${topButtonsHtml}
              <span class="t-tt" role="tooltip" aria-hidden="true" data-show="false"><span class="t-tt-text"></span></span>
            </div>
          </div>

          <!-- Barra de Experiência Full-Width / Identificação de Inimigo -->
          ${xpOrEnemyBarHtml}

          ${activeTurnBannerHtml}
          ${deadBannerHtml}
          ${pendingBannerHtml}

          <!-- Painel Interno de Status Táticos Consolidado -->
          ${tacticalBoxHtml}

          <!-- Barras Vitais: Vida, Armadura e Mana -->
          <div class="space-y-2.5">
            <!-- VIDA -->
            <div>
              <div class="flex items-center justify-between text-xs font-bold mb-1">
                <span class="flex items-center gap-1.5 text-rose-400 uppercase tracking-wider text-[11px]">
                  <iconify-icon icon="game-icons:heart-bottle" class="icon-hp"></iconify-icon>
                  <span>VIDA</span>
                  ${hpOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-400/40">OVERFLOW</span>' : ''}
                </span>
                <span class="font-mono font-extrabold text-xs sm:text-sm ${hpOverflow ? 'text-amber-400' : 'app-title'}">
                  ${isMasked ? '? <span class="opacity-50">/ ?</span>' : `${char.hp} <span class="opacity-50">/ ${char.maxHp}</span>`}
                </span>
              </div>
              <div class="stat-bar-track h-2.5 rounded-full ${hpOverflow ? 'stat-overflow-glow' : ''}">
                <div class="stat-bar-fill stat-bar-hp" style="width: ${hpPct}%"></div>
              </div>
            </div>

            <!-- ARMADURA -->
            <div>
              <div class="flex items-center justify-between text-xs font-bold mb-1">
                <span class="flex items-center gap-1.5 text-sky-400 uppercase tracking-wider text-[11px]">
                  <iconify-icon icon="game-icons:breastplate" class="icon-armor"></iconify-icon>
                  <span>ARMADURA</span>
                  ${armorOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-400/40">OVERFLOW</span>' : ''}
                </span>
                <span class="font-mono font-extrabold text-xs sm:text-sm ${armorOverflow ? 'text-amber-400' : 'app-title'}">
                  ${isMasked ? '? <span class="opacity-50">/ ?</span>' : `${char.armor} <span class="opacity-50">/ ${char.maxArmor}</span>`}
                </span>
              </div>
              <div class="stat-bar-track h-2.5 rounded-full ${armorOverflow ? 'stat-overflow-glow' : ''}">
                <div class="stat-bar-fill stat-bar-armor" style="width: ${armorPct}%"></div>
              </div>
            </div>

            <!-- MANA -->
            <div>
              <div class="flex items-center justify-between text-xs font-bold mb-1">
                <span class="flex items-center gap-1.5 text-indigo-400 uppercase tracking-wider text-[11px]">
                  <iconify-icon icon="game-icons:crystal-bars" class="icon-mana"></iconify-icon>
                  <span>MANA</span>
                  ${manaOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-400/40">OVERFLOW</span>' : ''}
                </span>
                <span class="font-mono font-extrabold text-xs sm:text-sm ${manaOverflow ? 'text-amber-400' : 'app-title'}">
                  ${isMasked ? '? <span class="opacity-50">/ ?</span>' : `${char.mana} <span class="opacity-50">/ ${char.maxMana}</span>`}
                </span>
              </div>
              <div class="stat-bar-track h-2.5 rounded-full ${manaOverflow ? 'stat-overflow-glow' : ''}">
                <div class="stat-bar-fill stat-bar-mana" style="width: ${manaPct}%"></div>
              </div>
            </div>
          </div>

          ${generalSkillsBannerHtml}
          ${bottomActionsHtml}

          ${forMesa ? `
          <!-- Rodapé Inferior: Botão Modo Compacto (Exclusivo da Mesa) -->
          <div class="char-card-compact-footer">
            <button
              type="button"
              data-action="toggle-compact-card"
              data-char-id="${escapeHtml(char.id)}"
              class="btn-toggle-compact-mode"
              title="Recolher para Modo Compacto (Token Circular)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5 pointer-events-none"><path d="m18 15-6-6-6 6"/></svg>
              <span>Modo Compacto</span>
            </button>
          </div>
          ` : ''}
        </article>
      `;
  }

  function getActiveBattleParticipantIds() {
    const battle = getBattleState();
    const ids = new Set();
    if (!battle || !(battle.isActive || battle.active)) return ids;
    const petIds = new Set((state.pets || []).map((p) => p && p.id).filter(Boolean));
    for (const id of battle.orderIds || []) {
      const s = String(id || '').trim();
      if (s && s !== 'MESTRE' && !petIds.has(s)) ids.add(s);
    }
    if (Array.isArray(battle.turnOrder)) {
      for (const item of battle.turnOrder) {
        const s = typeof item === 'string' ? item.trim() : String(item?.id || '').trim();
        if (s && s !== 'MESTRE' && !petIds.has(s)) ids.add(s);
      }
    }
    if (ids.size === 0 && Array.isArray(battle.participantsOrder)) {
      for (const p of battle.participantsOrder) {
        const s = String(p?.id || '').trim();
        if (s && s !== 'MESTRE' && !p?.isMaster && !p?.isPet && !petIds.has(s)) ids.add(s);
      }
    }
    return ids;
  }

  function syncFichasBattleFilterToolbarUI() {
    const wrap = document.getElementById('fichas-battle-filter-wrap');
    const btn = document.getElementById('btn-fichas-battle-filter');
    const battle = getBattleState();
    const isBattleActive = Boolean(battle && (battle.isActive || battle.active));

    if (!isBattleActive) {
      state.fichasOnlyInBattle = false;
      if (wrap) {
        wrap.classList.add('hidden');
        const tt = wrap.querySelector('.t-tt');
        if (tt) tt.setAttribute('data-show', 'false');
      }
      if (btn) {
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('fichas-battle-filter-active');
      }
      return false;
    }

    if (wrap) wrap.classList.remove('hidden');
    if (btn) {
      const active = Boolean(state.fichasOnlyInBattle);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('fichas-battle-filter-active', active);
    }
    return true;
  }

  function renderCharactersTab() {
    const grid = document.getElementById('characters-grid');
    const emptyState = document.getElementById('empty-search-state');
    const countLabel = document.getElementById('fichas-count-label');

    const isBattleActive = syncFichasBattleFilterToolbarUI();
    const onlyInBattle = isBattleActive && Boolean(state.fichasOnlyInBattle);
    const inBattleIds = onlyInBattle ? getActiveBattleParticipantIds() : null;

    const q = (state.searchQuery || '').trim().toLowerCase();
    const allChars = (state.characters || []).filter((c) => c && !c.isPet);
    const filtered = allChars.filter((c) => {
      if (!(c.name || '').toLowerCase().includes(q)) return false;
      if (onlyInBattle && inBattleIds && !inBattleIds.has(c.id)) return false;
      return true;
    });

    if (countLabel) {
      const countText = `${filtered.length} / ${allChars.length} CHAR(S)`;
      if (countLabel.textContent !== countText) {
        countLabel.textContent = countText;
      }
    }

    if (grid && emptyState) {
      if (filtered.length === 0) {
        if (grid.innerHTML !== '') grid.innerHTML = '';
        grid.dataset.renderedSig = 'empty';
        grid.classList.add('hidden');
        emptyState.classList.remove('hidden');
        emptyState.classList.add('flex');
      } else {
        emptyState.classList.add('hidden');
        emptyState.classList.remove('flex');
        grid.classList.remove('hidden');

        const battle = getBattleState();
        const actingCharId = battle.isActive && battle.orderIds?.length
          ? battle.orderIds[battle.currentTurnIndex % battle.orderIds.length]
          : null;

        const buildCharSignature = (c) => {
          const bnSig = Array.isArray(c.buffsNerfs)
            ? c.buffsNerfs
                .map(
                  (b) =>
                    `${b.id}:${b.type}:${b.enabled !== false}:${b.duration}:${b.name || ''}:${b.paModifier || 0}:${(b.modifiers || [])
                      .map((m) => `${m.targetStat || m.stat}:${m.modifierType || m.mode}:${m.value}`)
                      .join('|')}`
                )
                .join(';')
            : '';
          const resSig = c.resistances
            ? Object.entries(c.resistances)
                .map(([k, v]) => `${k}:${v?.current || 0}/${v?.max || 100}`)
                .join(',')
            : '';
          const elemSig = c.elementalResistances
            ? Object.entries(c.elementalResistances)
                .map(([k, v]) => `${k}:${v}`)
                .join(',')
            : '';
          const activeBuffsSig = Array.isArray(c.activeBuffs)
            ? c.activeBuffs.map((b) => `${b.id}:${b.remainingTurns}`).join(';')
            : '';
          const equippedPetSig = !c.isEnemy
            ? ((state.pets || []).find((p) => p && p.ownerCharId === c.id)?.id || '')
            : '';
          return [
            c.id, c.name, c.level, c.hp, c.maxHp, c.armor, c.maxArmor, c.mana, c.maxMana,
            c.pa, c.maxPa, c.xp, c.xpNext, c.image, c.avatar, c.isEnemy, c.reveladoParaJogadores,
            c.isDead ? 1 : 0, c.pendingAttributePoints, c.skillPoints,
            c.defense, c.attack, c.arcana, c.santidade, c.regen,
            state.cardCombatStatMode?.[c.id] || '',
            c.maxWeight, c.derived?.totalWeight ?? 0,
            c.conditions?.length || 0,
            equippedPetSig,
            resSig,
            elemSig,
            bnSig,
            activeBuffsSig,
          ].join(',');
        };

        const battleFilterSig = onlyInBattle ? `1:${Array.from(inBattleIds || []).join(',')}` : '0';
        const sig = `${q}:${isEffectiveMaster()}:${isBattleActive}:${battleFilterSig}:${actingCharId}:` +
          filtered.map(buildCharSignature).join(';');

        if (grid.dataset.renderedSig === sig) {
          renderBattleSidebar();
          updateBattleToggleButton();
          return;
        }

        const nextHtml = filtered.map((char) => buildCharacterCardHtml(char, { forMesa: false })).join('');
        const scrollParent = grid.closest('main') || document.documentElement;
        const prevScrollY = scrollParent.scrollTop !== undefined ? scrollParent.scrollTop : window.scrollY;
        grid.innerHTML = nextHtml;
        grid.dataset.renderedSig = sig;
        if (scrollParent.scrollTop !== undefined) {
          scrollParent.scrollTop = prevScrollY;
        } else {
          window.scrollTo(window.scrollX, prevScrollY);
        }
      }
    }

    renderBattleSidebar();
    updateBattleToggleButton();
  }
  // ---------------------------------------------------------------------------
  // ABA 3: CATÁLOGO DE ITENS
  // ---------------------------------------------------------------------------
  const ITEM_TYPE_ICONS = {
    ARMADURA: '<iconify-icon icon="game-icons:breastplate" class="icon-armor"></iconify-icon>',
    ARMA: '<iconify-icon icon="game-icons:gladius"></iconify-icon>',
    ACESSORIO: '<iconify-icon icon="game-icons:ring"></iconify-icon>',
    CONSUMIVEL: '<iconify-icon icon="game-icons:health-potion"></iconify-icon>',
    OUTRO: '<iconify-icon icon="game-icons:knapsack"></iconify-icon>',
  };

  function renderCatalogTab() {
    const grid = document.getElementById('catalog-items-grid');
    if (!grid) return;

    const q = state.catalogSearchQuery.trim().toLowerCase();
    const tFilter = state.catalogTypeFilter;
    const canManage = isEffectiveMaster() || hasPermission('item_manage_catalog') || hasPermission('canManageItemsCatalog');
    const canGrant = isEffectiveMaster() || hasPermission('inventory_edit_others');

    const items = (state.itemsCatalog || []).filter((it) => {
      if (!canManage && it.visivelParaJogadores === false) return false;
      if (tFilter !== 'ALL' && it.tipo !== tFilter) return false;
      return it.nome.toLowerCase().includes(q) || (it.descricao || '').toLowerCase().includes(q);
    });

    if (items.length === 0) {
      grid.innerHTML = `<div class="col-span-full py-12 text-center app-muted">Nenhum item encontrado no catálogo.</div>`;
      return;
    }

    grid.innerHTML = items
      .map((it) => {
        const effectsHtml =
          (it.effects || []).length > 0
            ? `<div class="flex flex-wrap gap-1.5 pt-1">
                ${it.effects
                  .map(
                    (ef) => `
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 gold-title border border-amber-500/30">
                    ${ef.value >= 0 ? '+' : ''}${ef.value}${ef.modifierType === 'PERCENT' ? '%' : ''} ${escapeHtml(
                      formatEffectTargetLabel(ef.targetStat)
                    )}
                  </span>`
                  )
                  .join('')}
              </div>`
            : '<span class="text-[11px] app-muted italic">Sem efeitos se equipado</span>';

        return `
        <div class="fantasy-card p-4 flex flex-col justify-between gap-3">
          <div class="space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5">
                ${renderItemThumbnailHtml(it, 'w-9 h-9')}
                <div>
                  <h4 class="font-serif-fantasy font-bold text-sm app-title">${escapeHtml(it.nome)}</h4>
                  <span class="text-[10px] font-mono uppercase gold-title">${escapeHtml(it.tipo)}</span>
                </div>
              </div>
              <span class="px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold bg-amber-500/10 gold-title border border-amber-500/30">
                ${it.precoIndefinido ? 'Preço Indef.' : `<iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> ${it.preco}`}
              </span>
            </div>

            ${
              it.descricao
                ? (it.descricao.length > 70
                    ? `<div class="mt-1">
                        <p id="cat-desc-${escapeHtml(it.id)}" class="text-xs app-muted leading-relaxed item-description line-clamp-1">${escapeHtml(it.descricao)}</p>
                        <button type="button" data-toggle-desc="cat-desc-${escapeHtml(it.id)}" class="text-[10px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 mt-0.5" title="Ver descrição completa">
                          <iconify-icon icon="game-icons:magnifying-glass" class="text-xs"></iconify-icon> <span>Ver descrição</span>
                        </button>
                      </div>`
                    : `<p class="text-xs app-muted leading-relaxed item-description">${escapeHtml(it.descricao)}</p>`)
                : '<p class="text-xs app-muted italic">Sem descrição.</p>'
            }

            ${effectsHtml}

            <div class="flex flex-wrap gap-2 text-[10px] font-mono app-muted pt-1">
              <span class="flex items-center gap-1"><iconify-icon icon="game-icons:weight"></iconify-icon> <span>Peso: ${it.peso}kg</span></span>
              <span>• ${it.equipavel ? 'Equipável' : 'Não-equipável'}</span>
              ${it.naoNegociavel ? '<span class="text-rose-400">• Não Negociável</span>' : ''}
              ${it.visivelParaJogadores === false ? '<span class="text-amber-400">• Oculto p/ Jogadores</span>' : ''}
            </div>
          </div>

          <div class="pt-2.5 border-t app-divider-border flex items-center justify-between gap-2">
            ${
              canGrant
                ? `
              <button type="button" data-grant-item="${escapeHtml(it.id)}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold btn-gold-outline">
                <iconify-icon icon="game-icons:chest"></iconify-icon> <span>Conceder Item</span>
              </button>
            `
                : '<div></div>'
            }
            ${
              canManage
                ? `
              <div class="flex items-center gap-1">
                <button type="button" data-edit-item="${escapeHtml(it.id)}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold app-secondary-btn" title="Editar Item"><iconify-icon icon="game-icons:quill-ink"></iconify-icon></button>
                <button type="button" data-delete-item="${escapeHtml(it.id)}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-400 app-secondary-btn" title="Excluir Item"><iconify-icon icon="game-icons:crowned-skull"></iconify-icon></button>
              </div>
            `
                : (!canGrant ? `<span class="text-[11px] app-muted">Catálogo da Campanha</span>` : '')
            }
          </div>
        </div>
      `;
      })
      .join('');
  }

  // ---------------------------------------------------------------------------
  // ABA 4: LOJA & MERCADORES + ESCROW
  // ---------------------------------------------------------------------------
  function renderShopTab() {
    const buyerSelect = document.getElementById('shop-buyer-char-select');
    const isEnemyChar = (c) => Boolean(c.isEnemy || c.type === 'enemy' || c.bestiaryId);
    const nonEnemyChars = (state.characters || []).filter((c) => !isEnemyChar(c));
    const availableBuyers = isEffectiveMaster() ? nonEnemyChars : nonEnemyChars.filter((c) => isCharacterOwner(c));

    if (buyerSelect) {
      if (availableBuyers.length === 0) {
        state.selectedBuyerCharId = null;
        buyerSelect.innerHTML = '<option value="" disabled selected>Nenhuma ficha vinculada a você</option>';
        buyerSelect.disabled = true;
      } else {
        buyerSelect.disabled = false;
        if (!state.selectedBuyerCharId || !availableBuyers.some((c) => c.id === state.selectedBuyerCharId)) {
          state.selectedBuyerCharId = availableBuyers[0].id;
        }
        buyerSelect.innerHTML = availableBuyers
          .map(
            (c) =>
              `<option value="${escapeHtml(c.id)}" ${c.id === state.selectedBuyerCharId ? 'selected' : ''}>${escapeHtml(
                c.name
              )} ${state.room?.isSharedWallet ? '' : `(${c.gold || 0} ${state.room?.currencyName || 'Ouro'})`}</option>`
          )
          .join('');
      }
    }

    // Atualizar badge de propostas de compra pendentes
    const pendingProps = (state.purchaseProposals || []).filter((p) => p && p.status === 'PENDENTE');
    const propBadge = document.getElementById('badge-pending-proposals');
    if (propBadge) {
      if (pendingProps.length > 0) {
        propBadge.textContent = String(pendingProps.length);
        propBadge.classList.remove('hidden');
      } else {
        propBadge.classList.add('hidden');
      }
    }

    // Escrow approvals box (visível para todos os jogadores e para o Mestre)
    const escrowBox = document.getElementById('escrow-approvals-box');
    const escrowList = document.getElementById('escrow-sales-list');
    const canApprove = hasPermission('canApproveSales');

    if (escrowBox && escrowList) {
      const pending = state.escrowSales || [];
      if (pending.length > 0) {
        escrowBox.classList.remove('hidden');
        escrowList.innerHTML = pending
          .map(
            (s) => `
          <div class="p-3 rounded-lg bg-black/30 border app-divider-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span class="font-bold gold-title">${escapeHtml(s.charName)}</span> solicita vender
              <strong>${escapeHtml(s.itemName)}</strong> por <span class="font-mono font-bold text-amber-400"><iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> ${s.salePrice} ${escapeHtml(state.room.currencyName)}</span>
            </div>
            <div class="flex items-center gap-2">
              ${
                canApprove
                  ? `
                <button type="button" data-approve-escrow="${escapeHtml(s.id)}" class="px-3 py-1 rounded font-bold bg-emerald-600 text-white hover:bg-emerald-500 transition"><iconify-icon icon="game-icons:check-mark" style="color: #4ade80;"></iconify-icon> <span>Aprovar</span></button>
                <button type="button" data-reject-escrow="${escapeHtml(s.id)}" class="px-3 py-1 rounded font-bold bg-rose-600 text-white hover:bg-rose-500 transition flex items-center gap-1"><iconify-icon icon="game-icons:crowned-skull"></iconify-icon> <span>Recusar</span></button>
              `
                  : `<span class="px-2.5 py-1 rounded-lg font-mono font-bold text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1.5"><iconify-icon icon="game-icons:sands-of-time"></iconify-icon> <span>Aguardando aprovação do Mestre</span></span>`
              }
            </div>
          </div>
        `
          )
          .join('');
      } else {
        escrowBox.classList.add('hidden');
      }
    }

    // NPCs list
    const npcSidebar = document.getElementById('shop-npcs-sidebar');
    const showcase = document.getElementById('shop-npc-showcase');
    if (!npcSidebar || !showcase) return;

    if (!state.selectedShopNpcId && state.npcs.length > 0) {
      state.selectedShopNpcId = state.npcs[0].id;
    }

    const canManageShop = hasPermission('canManageShopNpcs');

    npcSidebar.innerHTML = (state.npcs || [])
      .map((npc) => {
        const active = npc.id === state.selectedShopNpcId;
        return `
        <div class="fantasy-card p-3.5 cursor-pointer transition ${
          active ? 'border-amber-400 bg-amber-500/10' : ''
        }" data-select-npc="${escapeHtml(npc.id)}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="text-2xl shrink-0 flex items-center"><iconify-icon icon="game-icons:shop" class="text-amber-400"></iconify-icon></span>
              <div class="min-w-0">
                <h4 class="font-serif-fantasy font-bold text-xs sm:text-sm gold-title truncate">${escapeHtml(npc.name)}</h4>
                <p class="text-[11px] app-muted line-clamp-1">${escapeHtml(npc.description || '')}</p>
              </div>
            </div>
            ${
              canManageShop
                ? `<div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-edit-npc="${escapeHtml(npc.id)}" title="Editar Mercador e Estoque" class="text-xs app-icon-btn px-2 py-1 rounded"><iconify-icon icon="game-icons:quill-ink"></iconify-icon></button>
                    <button type="button" data-delete-npc="${escapeHtml(npc.id)}" title="Excluir Mercador NPC" class="text-xs app-icon-btn px-2 py-1 rounded text-rose-400 hover:bg-rose-500/20"><iconify-icon icon="game-icons:crowned-skull"></iconify-icon></button>
                  </div>`
                : ''
            }
          </div>
        </div>
      `;
      })
      .join('');

    const activeNpc = (state.npcs || []).find((n) => n.id === state.selectedShopNpcId);
    if (!activeNpc) {
      showcase.innerHTML = `<div class="fantasy-card p-8 text-center app-muted">Selecione ou cadastre um Mercador NPC.</div>`;
      return;
    }

    const itemsById = {};
    for (const it of state.itemsCatalog) itemsById[it.id] = it;

    const query = (state.shopSearchQuery || '').trim().toLowerCase();
    const typeFilter = state.shopTypeFilter || 'ALL';
    const canBuySell = isEffectiveMaster() || hasPermission('shop_buy_sell');
    const hasValidBuyer = Boolean(state.selectedBuyerCharId && availableBuyers.some((c) => c.id === state.selectedBuyerCharId));
    if (buyerSelect && availableBuyers.length > 0) {
      buyerSelect.disabled = !canBuySell;
    }

    const matchingStock = (activeNpc.stock || []).filter((st) => {
      const item = itemsById[st.itemId];
      if (!item) return false;
      if (!isEffectiveMaster() && !canManageShop && item.visivelParaJogadores === false) return false;
      if (typeFilter !== 'ALL' && (item.tipo || 'OUTRO') !== typeFilter) return false;
      if (query) {
        const matchName = (item.nome || '').toLowerCase().includes(query);
        const matchDesc = (item.descricao || '').toLowerCase().includes(query);
        if (!matchName && !matchDesc) return false;
      }
      return true;
    });

    let stockContentHtml = '';

    if (matchingStock.length > 0) {
      const stockCards = matchingStock
        .map((st) => {
          const item = itemsById[st.itemId];
          if (!item) return '';
          const outOfStock = !st.infinite && Number(st.quantity || 0) <= 0;
          const hasCustomPrice =
            st.customPrice !== undefined && st.customPrice !== null && String(st.customPrice).trim() !== '';
          const effectivePrice = hasCustomPrice ? Math.max(0, Number(st.customPrice)) : Number(item.preco || 0);
          const maxBuyQty = st.infinite ? 999 : Math.max(1, Number(st.quantity || 1));
          const buyDisabled = outOfStock || !hasValidBuyer || !canBuySell;

          let buyBtnLabel = '';
          if (outOfStock) {
            buyBtnLabel = 'Esgotado';
          } else if (!canBuySell) {
            buyBtnLabel = '<iconify-icon icon="game-icons:padlock"></iconify-icon> <span>Compra Bloqueada</span>';
          } else if (!hasValidBuyer) {
            buyBtnLabel = '<iconify-icon icon="game-icons:padlock"></iconify-icon> <span>Sem ficha vinculada</span>';
          } else {
            buyBtnLabel = `<iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> <span>Comprar (${effectivePrice} ${escapeHtml(state.room.currencyName)})</span>`;
          }

          return `
          <div class="fantasy-card p-4 flex flex-col justify-between gap-3 ${outOfStock ? 'opacity-50' : ''}">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  ${renderItemThumbnailHtml(item, 'w-9 h-9')}
                  <div class="min-w-0">
                    <h4 class="font-serif-fantasy font-bold text-sm app-title flex items-center gap-1.5 truncate"><span>${escapeHtml(item.nome)}</span></h4>
                    <span class="text-[10px] font-mono app-muted flex items-center gap-1"><iconify-icon icon="game-icons:weight"></iconify-icon> <span>${item.peso}kg</span> • ${
                      st.infinite ? 'Estoque Infinito' : `Estoque: ${st.quantity}`
                    }</span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5">
                  <span class="px-2.5 py-1 rounded-lg font-mono font-extrabold text-xs bg-amber-500/15 gold-title border border-amber-500/30">
                    <iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> ${effectivePrice}
                  </span>
                  ${
                    canManageShop
                      ? `<button
                          type="button"
                          data-remove-shop-item="${escapeHtml(item.id)}"
                          data-npc-id="${escapeHtml(activeNpc.id)}"
                          title="Remover este item da loja do NPC"
                          class="px-2 py-1 rounded-lg text-xs font-bold text-rose-400 app-secondary-btn hover:bg-rose-500/20"
                        >
                          <iconify-icon icon="game-icons:crowned-skull"></iconify-icon>
                        </button>`
                      : ''
                  }
                </div>
              </div>
              ${
                item.descricao
                  ? (item.descricao.length > 70
                      ? `<div class="mt-2">
                          <p id="shop-desc-${escapeHtml(item.id)}" class="text-xs app-muted item-description line-clamp-1 leading-relaxed">${escapeHtml(item.descricao)}</p>
                          <button type="button" data-toggle-desc="shop-desc-${escapeHtml(item.id)}" class="text-[10px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 mt-0.5" title="Ver descrição completa">
                            <iconify-icon icon="game-icons:magnifying-glass" class="text-xs"></iconify-icon> <span>Ver descrição</span>
                          </button>
                        </div>`
                      : `<p class="text-xs app-muted mt-2 item-description leading-relaxed">${escapeHtml(item.descricao)}</p>`)
                  : ''
              }
            </div>

            <div class="space-y-2 pt-2 border-t app-divider-border">
              ${
                canManageShop
                  ? `<div class="flex items-center justify-between gap-2 text-[11px]">
                      <span class="font-bold app-muted" title="Apenas o Mestre pode alterar o valor cobrado pelo NPC (vazio = preço padrão ${item.preco})">
                        <iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> Valor no NPC <span class="opacity-60 font-mono">(Padrão: ${item.preco})</span>:
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-shop-custom-price="${escapeHtml(item.id)}"
                        data-npc-id="${escapeHtml(activeNpc.id)}"
                        value="${hasCustomPrice ? effectivePrice : ''}"
                        placeholder="${item.preco}"
                        class="w-24 app-input px-2 py-1 rounded-lg text-xs font-mono font-bold text-amber-300 text-right"
                      />
                    </div>`
                  : ''
              }

              <div class="flex items-center gap-2">
                <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 border app-divider-border shrink-0" title="Quantidade para comprar de uma vez">
                  <span class="text-[10px] font-bold uppercase app-muted">Qtd:</span>
                  <input
                    type="number"
                    min="1"
                    max="${maxBuyQty}"
                    step="1"
                    value="1"
                    data-shop-buy-qty="${escapeHtml(item.id)}"
                    data-unit-price="${effectivePrice}"
                    ${buyDisabled ? 'disabled' : ''}
                    class="w-14 app-input px-1.5 py-0.5 rounded text-xs font-mono font-bold text-center"
                  />
                </div>
                <button
                  type="button"
                  data-buy-item="${escapeHtml(item.id)}"
                  data-npc-id="${escapeHtml(activeNpc.id)}"
                  data-unit-price="${effectivePrice}"
                  ${buyDisabled ? 'disabled' : ''}
                  class="btn-gold rounded-lg flex-1 py-2 px-3 text-xs font-serif-fantasy uppercase tracking-wider disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  ${buyBtnLabel}
                </button>
                <button
                  type="button"
                  data-propose-buy="${escapeHtml(item.id)}"
                  data-npc-id="${escapeHtml(activeNpc.id)}"
                  data-unit-price="${effectivePrice}"
                  data-item-name="${escapeHtml(item.nome)}"
                  data-npc-name="${escapeHtml(activeNpc.name)}"
                  ${buyDisabled ? 'disabled' : ''}
                  class="app-secondary-btn rounded-lg py-2 px-2.5 text-xs font-serif-fantasy uppercase tracking-wider disabled:opacity-40 flex items-center justify-center gap-1 hover:border-amber-500/60"
                  title="Fazer proposta personalizada de compra para o Mestre"
                >
                  <iconify-icon icon="game-icons:trade" class="text-amber-400"></iconify-icon>
                  <span>Proposta</span>
                </button>
              </div>
            </div>
          </div>
        `;
        })
        .join('');

      stockContentHtml = `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">${stockCards}</div>`;
    } else {
      if (query) {
        const otherNpcs = (state.npcs || []).filter((n) => n.id !== activeNpc.id);
        const crossMatches = [];
        otherNpcs.forEach((oNpc) => {
          const itemsFound = [];
          (oNpc.stock || []).forEach((st) => {
            const item = itemsById[st.itemId];
            if (!item) return;
            if (!isEffectiveMaster() && item.visivelParaJogadores === false) return;
            if (typeFilter !== 'ALL' && (item.tipo || 'OUTRO') !== typeFilter) return;
            const matchName = (item.nome || '').toLowerCase().includes(query);
            const matchDesc = (item.descricao || '').toLowerCase().includes(query);
            if (matchName || matchDesc) {
              itemsFound.push(item);
            }
          });
          if (itemsFound.length > 0) {
            crossMatches.push({ npc: oNpc, items: itemsFound });
          }
        });

        if (crossMatches.length > 0) {
          stockContentHtml = `
            <div class="fantasy-card p-5 border-amber-500/40 bg-amber-500/5 space-y-3.5">
              <div class="flex items-start gap-3">
                <span class="text-2xl sm:text-3xl text-amber-400 shrink-0">
                  <iconify-icon icon="game-icons:compass"></iconify-icon>
                </span>
                <div>
                  <h4 class="font-serif-fantasy text-sm sm:text-base font-bold gold-title">
                    Este item não é vendido por <span class="underline">${escapeHtml(activeNpc.name)}</span>, mas foi encontrado em:
                  </h4>
                  <p class="text-xs app-muted mt-1">
                    Clique no botão abaixo para alternar direto para a loja do mercador correspondente:
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap gap-2 pt-2 border-t app-divider-border">
                ${crossMatches
                  .map((m) => {
                    const namesStr = m.items.map((it) => it.nome).join(', ');
                    return `
                      <button
                        type="button"
                        data-switch-to-npc="${escapeHtml(m.npc.id)}"
                        class="btn-gold py-2 px-3 text-xs font-serif-fantasy flex items-center gap-2 group transition"
                        title="Ir para a loja de ${escapeHtml(m.npc.name)}"
                      >
                        <iconify-icon icon="game-icons:shop" class="text-base"></iconify-icon>
                        <span>Ir para <strong>${escapeHtml(m.npc.name)}</strong> (Possui: ${escapeHtml(namesStr)})</span>
                        <span class="font-bold group-hover:translate-x-1 transition-transform">➔</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `;
        } else {
          stockContentHtml = `
            <div class="p-8 text-center app-muted space-y-2 fantasy-card">
              <div class="text-2xl text-zinc-600 flex justify-center"><iconify-icon icon="game-icons:magnifying-glass"></iconify-icon></div>
              <p class="text-xs">Nenhum item correspondente a "<strong class="text-amber-300">${escapeHtml(query)}</strong>" foi encontrado em nenhum mercador.</p>
              <button type="button" data-action="clear-shop-filters" class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline inline-flex items-center gap-1.5 mt-1">
                <iconify-icon icon="game-icons:cancel"></iconify-icon> <span>Limpar Busca</span>
              </button>
            </div>
          `;
        }
      } else {
        stockContentHtml = `
          <div class="p-8 text-center app-muted space-y-2 fantasy-card">
            <p class="text-xs">Este mercador não possui itens cadastrados nesta categoria.</p>
            ${typeFilter !== 'ALL' ? `<button type="button" data-action="clear-shop-filters" class="mt-2 px-3 py-1 rounded-lg text-xs font-bold btn-gold-outline inline-flex items-center gap-1.5"><iconify-icon icon="game-icons:cancel"></iconify-icon> <span>Ver Todos os Itens</span></button>` : ''}
          </div>
        `;
      }
    }

    showcase.innerHTML = `
      <div class="fantasy-card p-4 border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="font-serif-fantasy text-base font-extrabold gold-title flex items-center gap-2"><iconify-icon icon="game-icons:shop"></iconify-icon> <span>${escapeHtml(activeNpc.name)}</span></h3>
          <p class="text-xs app-muted mt-0.5">${escapeHtml(activeNpc.description || '')}</p>
        </div>
        ${
          canManageShop
            ? `<div class="flex items-center gap-2">
                <button type="button" data-edit-npc="${escapeHtml(activeNpc.id)}" class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline">
                  <iconify-icon icon="game-icons:quill-ink"></iconify-icon> <span>Editar Loja</span>
                </button>
                <button type="button" data-delete-npc="${escapeHtml(activeNpc.id)}" class="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-400 bg-rose-500/15 border border-rose-500/35 hover:bg-rose-500/25 transition">
                  <iconify-icon icon="game-icons:crowned-skull"></iconify-icon> <span>Excluir NPC</span>
                </button>
              </div>`
            : ''
        }
      </div>

      <!-- Barra de Filtros da Loja -->
      <div class="fantasy-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div class="t-tt-group flex flex-wrap items-center gap-1.5" id="shop-type-filters">
          <button type="button" data-shop-item-type="ALL" data-tooltip="Todos" aria-label="Todos" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'ALL' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="lucide:layout-grid" class="text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Todos</span></button>
          <button type="button" data-shop-item-type="ARMADURA" data-tooltip="Armaduras" aria-label="Armaduras" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'ARMADURA' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="game-icons:breastplate" class="icon-armor text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Armaduras</span></button>
          <button type="button" data-shop-item-type="ARMA" data-tooltip="Armas" aria-label="Armas" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'ARMA' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="game-icons:gladius" class="text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Armas</span></button>
          <button type="button" data-shop-item-type="ACESSORIO" data-tooltip="Acessórios" aria-label="Acessórios" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'ACESSORIO' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="game-icons:ring" class="text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Acessórios</span></button>
          <button type="button" data-shop-item-type="CONSUMIVEL" data-tooltip="Consumíveis" aria-label="Consumíveis" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'CONSUMIVEL' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="game-icons:health-potion" class="text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Consumíveis</span></button>
          <button type="button" data-shop-item-type="OUTRO" data-tooltip="Outros" aria-label="Outros" class="t-tt-trigger tt-compact-btn px-2.5 py-1.5 rounded-lg text-xs font-bold ${typeFilter === 'OUTRO' ? 'btn-gold' : 'app-secondary-btn'} flex items-center gap-1"><iconify-icon icon="game-icons:knapsack" class="text-sm shrink-0"></iconify-icon> <span class="tt-btn-label">Outros</span></button>
          <span class="t-tt" role="tooltip" aria-hidden="true" data-show="false"><span class="t-tt-text"></span></span>
        </div>
        <div class="flex items-center gap-2 flex-1 sm:flex-initial min-w-[200px]">
          <div class="relative flex-1">
            <iconify-icon icon="game-icons:magnifying-glass" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber-400/70 text-xs"></iconify-icon>
            <input
              id="shop-search-input"
              type="text"
              placeholder="Pesquisar item na loja..."
              value="${escapeHtml(state.shopSearchQuery || '')}"
              class="w-full pl-8 pr-3 py-1.5 text-xs app-input"
            />
          </div>
          ${query || typeFilter !== 'ALL' ? `
            <button type="button" data-action="clear-shop-filters" class="p-1.5 rounded-lg text-xs app-secondary-btn text-rose-400 hover:bg-rose-500/20" title="Limpar pesquisa e filtros">
              <iconify-icon icon="game-icons:cancel"></iconify-icon>
            </button>
          ` : ''}
        </div>
      </div>

      ${stockContentHtml}
    `;
  }

  // ---------------------------------------------------------------------------
  // ABA 5: BESTIÁRIO DE CRIATURAS & INIMIGOS
  // ---------------------------------------------------------------------------
  function renderBestiaryTab() {
    const isMaster = isEffectiveMaster();
    const canSeeHidden = isMaster || hasPermission('bestiary_view_hidden');
    const canSeeRevealed = isMaster || hasPermission('bestiary_view_revealed') || canSeeHidden;
    const canManage = isMaster || hasPermission('bestiary_manage');
    const canSummon = isMaster || hasPermission('bestiary_summon');

    const visibleEnemies = canSeeHidden
      ? (state.bestiary || [])
      : canSeeRevealed
      ? (state.bestiary || []).filter((b) => b.reveladoParaJogadores)
      : [];

    const q = (state.bestiarySearchQuery || '').trim().toLowerCase();
    const filtered = visibleEnemies.filter((e) => (e.name || '').toLowerCase().includes(q));

    const countPill = document.getElementById('bestiary-count-pill');
    if (countPill) countPill.textContent = `${filtered.length} MONSTRO(S)`;

    const grid = document.getElementById('bestiary-grid');
    const empty = document.getElementById('empty-bestiary-state');
    const emptyMsg = document.getElementById('empty-bestiary-message');
    const pageInfo = document.getElementById('bestiary-page-info');
    const btnPrev = document.getElementById('btn-bestiary-prev');
    const btnNext = document.getElementById('btn-bestiary-next');

    const PAGE_SIZE = 6;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.bestiaryPage > totalPages) state.bestiaryPage = totalPages;
    if (state.bestiaryPage < 1) state.bestiaryPage = 1;

    if (pageInfo) pageInfo.textContent = `Página ${state.bestiaryPage} de ${totalPages}`;
    if (btnPrev) btnPrev.disabled = state.bestiaryPage <= 1;
    if (btnNext) btnNext.disabled = state.bestiaryPage >= totalPages;

    if (filtered.length === 0) {
      if (grid) {
        grid.innerHTML = '';
        grid.classList.add('hidden');
      }
      if (empty) {
        empty.classList.remove('hidden');
        empty.classList.add('flex');
      }
      if (emptyMsg) {
        emptyMsg.textContent = q
          ? `Nenhuma criatura corresponde à busca "${q}".`
          : (isMaster
            ? 'Nenhum inimigo cadastrado ainda no Bestiário. Clique em "CRIAR INIMIGO" para começar.'
            : 'Nenhum inimigo revelado pelo Mestre até o momento.');
      }
      return;
    }

    if (empty) {
      empty.classList.add('hidden');
      empty.classList.remove('flex');
    }
    if (grid) grid.classList.remove('hidden');

    const paged = filtered.slice((state.bestiaryPage - 1) * PAGE_SIZE, state.bestiaryPage * PAGE_SIZE);

    if (grid) {
      grid.innerHTML = paged
        .map((e) => {
          const isRevealed = Boolean(e.reveladoParaJogadores);

          const normElemRes = normalizeElementalResistances(e.elementalResistances);
          const elemResChips = ELEMENTAL_RESISTANCE_TYPES.map((er) => {
            const val = normElemRes[er.key];
            return `
              <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${er.bgClass} ${er.textClass}" title="Resistência a Dano ${escapeHtml(er.label)}: ${val}%">
                ${er.icon} <span>${escapeHtml(er.label)}: ${val}%</span>
              </span>
            `;
          }).join('');

          const resChips = RESISTANCE_TYPES.map((r) => {
            const resVal = e.resistances?.[r.name]?.max ?? 100;
            return `
              <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/10 text-amber-200 border border-amber-500/20" title="${r.label}">
                ${r.icon} <span>${r.name}: ${resVal}</span>
              </span>
            `;
          }).join('');

          const bFullImg = (e.image && String(e.image).trim()) || (e.avatar && String(e.avatar).trim().startsWith('/') ? String(e.avatar).trim() : null) || '';
          const bTokenImg = (e.avatar && String(e.avatar).trim().startsWith('/') ? String(e.avatar).trim() : null) || bFullImg;

          return `
          <article class="char-card character-card character-card-with-avatar p-4 sm:p-5 flex flex-col justify-between gap-3.5 relative border border-rose-950/40 hover:border-amber-500/40 transition">
            <!-- Avatar Circular no Topo do Card do Bestiário -->
            <div
              class="char-card-top-avatar-wrap enemy-avatar-ring ${bFullImg ? 'image-viewer-trigger' : ''}"
              ${bFullImg ? `data-view-image-src="${escapeHtml(bFullImg)}" data-view-image-title="${escapeHtml(e.name)}"` : ''}
              title="${escapeHtml(e.name)}"
            >
              ${
                bTokenImg
                  ? `<img src="${escapeHtml(bTokenImg)}" alt="${escapeHtml(e.name)}" class="char-card-avatar-img" />`
                  : getDefaultUserAvatarSvg('char-card-avatar-fallback')
              }
            </div>
            <!-- Topo: Ícone + Nome + Nível + Visibilidade -->
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span
                    class="w-8 h-8 rounded-lg bg-rose-950/60 border border-rose-500/40 flex items-center justify-center text-rose-400 text-lg shrink-0 overflow-hidden ${bFullImg ? 'image-viewer-trigger' : ''}"
                    ${bFullImg ? `data-view-image-src="${escapeHtml(bFullImg)}" data-view-image-title="${escapeHtml(e.name)}"` : ''}
                  >
                    ${
                      bTokenImg
                        ? `<img src="${escapeHtml(bTokenImg)}" alt="${escapeHtml(e.name)}" class="w-full h-full object-cover pointer-events-none" />`
                        : '<iconify-icon icon="game-icons:monster-grasp"></iconify-icon>'
                    }
                  </span>
                  <div class="min-w-0">
                    <h3 class="font-serif-fantasy text-base sm:text-lg font-black tracking-wide truncate gold-title" title="${escapeHtml(e.name)}">
                      ${escapeHtml(e.name)}
                    </h3>
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="px-2 py-0.2 rounded text-[10px] font-mono font-extrabold bg-amber-500/15 gold-title border border-amber-500/30">
                        NV. ${e.level || 1}
                      </span>
                      ${
                        e.turnsPerRound && Number(e.turnsPerRound) > 1
                          ? `<span class="px-2 py-0.2 rounded text-[10px] font-mono font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40" title="Quantidade de turnos por rodada em combate">
                              ${e.turnsPerRound} Turnos/Rodada
                            </span>`
                          : ''
                      }
                    </div>
                  </div>
                </div>
              </div>

              <!-- Switch / Indicador de Liberação -->
              <div class="shrink-0">
                ${
                  canManage
                    ? `<button
                        type="button"
                        data-toggle-reveal="${escapeHtml(e.id)}"
                        class="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition ${
                          isRevealed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-500/30'
                            : 'bg-black/50 text-neutral-400 border border-neutral-700 hover:border-amber-500/40'
                        }"
                        title="${isRevealed ? 'Liberado para jogadores (Clique para Ocultar)' : 'Oculto para jogadores (Clique para Liberar)'}"
                      >
                        <iconify-icon icon="${isRevealed ? 'game-icons:eyeball' : 'game-icons:blindfold'}" style="color: ${isRevealed ? '#4ade80' : '#94a3b8'};"></iconify-icon>
                        <span>${isRevealed ? 'Liberado' : 'Oculto'}</span>
                      </button>`
                    : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                        <iconify-icon icon="game-icons:eyeball" style="color: #4ade80;"></iconify-icon> <span>Conhecido</span>
                      </span>`
                }
              </div>
            </div>

            <!-- Recursos Vitais do Inimigo -->
            <div class="space-y-1.5 p-2.5 rounded-xl bg-black/30 border app-divider-border text-xs font-mono">
              <div class="grid grid-cols-3 gap-2">
                <div class="flex items-center gap-1 text-rose-400">
                  <iconify-icon icon="game-icons:heart-bottle" class="icon-hp"></iconify-icon>
                  <span class="font-extrabold">${e.maxHp} HP</span>
                </div>
                <div class="flex items-center gap-1 text-sky-400">
                  <iconify-icon icon="game-icons:breastplate" class="icon-armor"></iconify-icon>
                  <span class="font-extrabold">${e.maxArmor} ARM</span>
                </div>
                <div class="flex items-center gap-1 text-indigo-400">
                  <iconify-icon icon="game-icons:crystal-bars" class="icon-mana"></iconify-icon>
                  <span class="font-extrabold">${e.maxMana} MP</span>
                </div>
              </div>
              <div class="flex items-center justify-between pt-1 border-t app-divider-border text-[11px]">
                <span class="text-emerald-400 flex items-center gap-1">
                  <iconify-icon icon="game-icons:dragon-shield"></iconify-icon> DEF: <strong>${e.defense || 0}</strong>
                </span>
                <span class="text-violet-400 flex items-center gap-1">
                  <iconify-icon icon="game-icons:fairy-wand" class="icon-mana"></iconify-icon> REGEN: <strong>${e.regen || 10}%</strong>
                </span>
                <span class="text-amber-300 flex items-center gap-1">
                  <iconify-icon icon="game-icons:gladius" class="icon-dmg"></iconify-icon> ATQ: <strong>${e.attack || 0}</strong>
                </span>
              </div>
            </div>

            <!-- 7 Resistências a Dano Visuais (%) -->
            <div class="space-y-1">
              <span class="text-[10px] uppercase font-bold tracking-wider gold-title flex items-center gap-1">
                <iconify-icon icon="game-icons:breastplate" class="icon-armor"></iconify-icon> <span>Resistências a Dano (%)</span>
              </span>
              <div class="flex flex-wrap gap-1">
                ${elemResChips}
              </div>
            </div>

            <!-- 7 Resistências de Status -->
            <div class="space-y-1">
              <span class="text-[10px] uppercase font-bold tracking-wider app-muted flex items-center gap-1">
                <iconify-icon icon="game-icons:round-bottom-flask"></iconify-icon> <span>Limites de Acúmulo</span>
              </span>
              <div class="flex flex-wrap gap-1">
                ${resChips}
              </div>
            </div>

            <!-- Botão HABILIDADES GERAIS -->
            <button
              type="button"
              data-open-general-skills="${escapeHtml(e.id)}"
              data-target-type="bestiary"
              class="w-full py-2 px-3 rounded-lg font-serif-fantasy font-extrabold text-xs uppercase tracking-wider bg-purple-950/40 hover:bg-purple-900/60 border border-purple-500/40 text-purple-200 flex items-center justify-center gap-1.5 transition"
            >
              <iconify-icon icon="game-icons:scroll-unfurled"></iconify-icon>
              <span>HABILIDADES GERAIS</span>
            </button>

            <!-- Ações do Mestre / Invocação -->
            ${
              (canSummon || canManage)
                ? `<div class="flex items-center gap-2 pt-2 border-t app-divider-border">
                    ${
                      canSummon
                        ? `<button
                            type="button"
                            data-spawn-enemy="${escapeHtml(e.id)}"
                            class="btn-gold flex-1 py-1.5 px-3 text-xs font-serif-fantasy font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5"
                            title="Trazer este inimigo para a mesa de combate"
                          >
                            <iconify-icon icon="game-icons:portal"></iconify-icon>
                            <span>Trazer p/ Mesa</span>
                          </button>`
                        : ''
                    }
                    ${
                      canManage
                        ? `<button
                            type="button"
                            data-edit-enemy="${escapeHtml(e.id)}"
                            class="app-secondary-btn py-1.5 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center"
                            title="Editar Ficha do Inimigo"
                          >
                            <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
                          </button>
                          <button
                            type="button"
                            data-delete-enemy="${escapeHtml(e.id)}"
                            class="py-1.5 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center text-rose-400 border border-rose-500/30 hover:bg-rose-950/50 transition"
                            title="Excluir do Bestiário"
                          >
                            <iconify-icon icon="game-icons:crowned-skull"></iconify-icon>
                          </button>`
                        : ''
                    }
                  </div>`
                : ''
            }
          </article>
          `;
        })
        .join('');
    }
  }

  // ---------------------------------------------------------------------------
  // ABA 5B: PETS & COMPANHEIROS
  // ---------------------------------------------------------------------------
  function buildPetCardHtml(pet) {
    recalculatePetDerived(pet, state);
    const isMaster = isEffectiveMaster();
    const activeMem = getActiveMember();
    const ownerChar = pet.ownerCharId
      ? (state.characters || []).find((c) => c && !c.isEnemy && !c.isPet && String(c.id) === String(pet.ownerCharId)) || null
      : null;

    const myChar = !isMaster
      ? getMyLinkedCharacter(state)
      : (activeMem?.characterId
          ? (state.characters || []).find((c) => c && !c.isEnemy && !c.isPet && c.id === activeMem.characterId) || getMyLinkedCharacter(state)
          : getMyLinkedCharacter(state));

    const isOwnedByMyPlayerChar = Boolean(
      ownerChar &&
        ((!isMaster && isCharacterOwner(ownerChar)) ||
          (isMaster && activeMem?.characterId && activeMem.characterId === ownerChar.id))
    );

    const canCombat = canApplyCombatActions(pet);
    const canPa = canAdjustPa(pet);

    const petFullImage =
      (pet.image && String(pet.image).trim()) ||
      (pet.avatarUrl && String(pet.avatarUrl).trim()) ||
      (pet.avatar && String(pet.avatar).trim().startsWith('/') ? String(pet.avatar).trim() : null) ||
      null;
    const petTokenImage =
      (pet.avatarUrl && String(pet.avatarUrl).trim()) ||
      (pet.avatar && String(pet.avatar).trim().startsWith('/') ? String(pet.avatar).trim() : null) ||
      petFullImage;

    const hpPct = calcPercentage(pet.hp, pet.maxHp);
    const armorPct = calcPercentage(pet.armor, pet.maxArmor);
    const manaPct = calcPercentage(pet.mana, pet.maxMana);
    const hpOverflow = pet.hp > pet.maxHp;
    const armorOverflow = pet.armor > pet.maxArmor;
    const manaOverflow = pet.mana > pet.maxMana;

    let activeResCount = 0;
    let maxedResCount = 0;
    const activeResBadges = [];
    for (const r of RESISTANCE_TYPES) {
      const entry = pet.resistances?.[r.name] || { current: 0, max: 100 };
      if (entry.current > 0) {
        activeResCount++;
        const isMax = entry.max > 0 && entry.current >= entry.max;
        if (isMax) maxedResCount++;
        activeResBadges.push({
          name: r.name,
          icon: r.icon,
          current: entry.current,
          max: entry.max,
          isMax,
        });
      }
    }

    const resChipsHtml =
      activeResBadges.length > 0
        ? `<div class="flex flex-wrap gap-1.5 pt-2 border-t border-[#fff4e0]/[0.06]">
            ${activeResBadges
              .map(
                (b) => `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                b.isMax
                  ? 'bg-rose-950/60 text-rose-200 border-rose-500/50'
                  : 'bg-[#181512] text-amber-200 border-[#c8aa6e]/30'
              }">
                <span class="flex items-center">${b.icon}</span>
                <span>${escapeHtml(b.name)}: ${b.current}/${b.max}</span>
              </span>`
              )
              .join('')}
          </div>`
        : '';

    const speciesText = pet.species ? pet.species : 'Companheiro';
    const linkSubText = pet.lockedByMaster && !ownerChar
      ? 'Bloqueado pelo Mestre'
      : ownerChar
      ? `Vinculado a ${ownerChar.name} (Nv. ${ownerChar.level || 1})`
      : 'Livre';
    const subtitleText = `${speciesText} • ${linkSubText}`;

    const growth = pet.derived?.growthBonus || { hp: 0, attack: 0, arcana: 0, defense: 0 };
    const growthFullTooltip = ownerChar
      ? `Crescimento Nv. ${ownerChar.level || 1}: +${growth.hp} HP • +${growth.attack} ATK • +${growth.arcana} ARC • +${growth.defense} DEF`
      : 'Vincule este Pet a um personagem para escalar atributos por nível';

    let linkControlsHtml = '';
    if (pet.lockedByMaster && !ownerChar) {
      linkControlsHtml = `
        <div class="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#12100d] border border-[#c8aa6e]/20">
          <span class="pet-badge-locked">
            <iconify-icon icon="game-icons:padlock"></iconify-icon>
            <span>Uso bloqueado pelo Mestre</span>
          </span>
        </div>
      `;
    } else if (!ownerChar) {
      const canUsePetBtn = Boolean(myChar);
      linkControlsHtml = canUsePetBtn
        ? `<button
            type="button"
            data-action="pet-link"
            data-pet-id="${escapeHtml(pet.id)}"
            class="w-full py-2 px-3 rounded-lg text-xs font-serif-fantasy font-extrabold uppercase tracking-wider btn-gold-outline flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <iconify-icon icon="game-icons:wolf-head"></iconify-icon>
            <span>Usar Pet</span>
          </button>`
        : `<div class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#12100d] border border-[#c8aa6e]/20">
            <span class="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#cfc2a3]">
              <iconify-icon icon="lucide:circle-dashed" class="gold-title"></iconify-icon>
              <span>Livre</span>
            </span>
            <span class="text-[10px] font-mono app-muted">Requer personagem</span>
          </div>`;
    } else if (isOwnedByMyPlayerChar) {
      linkControlsHtml = `
        <div class="w-full flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-action="pet-unlink"
            data-pet-id="${escapeHtml(pet.id)}"
            class="flex-1 py-2 px-3 rounded-lg text-xs font-serif-fantasy font-bold uppercase tracking-wider app-secondary-btn flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <iconify-icon icon="lucide:unlink"></iconify-icon>
            <span>Deixar Pet</span>
          </button>
          ${
            isMaster
              ? `<button
                  type="button"
                  data-action="pet-force-unlink"
                  data-pet-id="${escapeHtml(pet.id)}"
                  class="pet-btn-force-unlink py-2 px-3"
                >
                  <iconify-icon icon="lucide:shield-off"></iconify-icon>
                  <span>Forçar Desvínculo</span>
                </button>`
              : ''
          }
        </div>
      `;
    } else {
      linkControlsHtml = `
        <div class="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#12100d] border border-[#c8aa6e]/20">
          <span class="pet-badge-owned-other">
            <iconify-icon icon="game-icons:padlock"></iconify-icon>
            <span>Em uso por ${escapeHtml(ownerChar.name)}</span>
          </span>
          ${
            isMaster
              ? `<button
                  type="button"
                  data-action="pet-force-unlink"
                  data-pet-id="${escapeHtml(pet.id)}"
                  class="pet-btn-force-unlink"
                >
                  <iconify-icon icon="lucide:shield-off"></iconify-icon>
                  <span>Forçar Desvínculo</span>
                </button>`
              : ''
          }
        </div>
      `;
    }

    const atkVal = Number(pet.attack ?? 0);
    const arcVal = Number(pet.arcana ?? 0);
    const regenVal = Number(pet.manaRegen ?? pet.regen ?? 15);
    const defaultStatMode = atkVal >= arcVal ? 'ATTACK' : 'ARCANA';
    const activeStatMode = (state.cardCombatStatMode && state.cardCombatStatMode[pet.id]) || defaultStatMode;
    const showAttack = activeStatMode === 'ATTACK';

    const passivesCount = Array.isArray(pet.passives) ? pet.passives.length : 0;
    const activesCount = Array.isArray(pet.actives) ? pet.actives.length : 0;
    const supremesCount = Array.isArray(pet.supremes) ? pet.supremes.length : 0;
    const totalSkillsCount = passivesCount + activesCount + supremesCount;

    const paPillHtml = canPa
      ? `<span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#f0c674] border border-[#fff4e0]/10 select-none whitespace-nowrap shrink-0" title="Pontos de Ação (PA): Clique para gastar 1 PA ou use os botões - / +">
          <button type="button" data-action="adjust-pa" data-delta="-1" data-char-id="${escapeHtml(pet.id)}" class="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#231f1a] hover:bg-[#2f2922] text-[#d9ccae] transition font-black leading-none shrink-0" title="Gastar 1 PA">-</button>
          <button type="button" data-action="spend-pa" data-char-id="${escapeHtml(pet.id)}" class="inline-flex items-center gap-0.5 hover:text-[#fff4e0] transition px-0.5 whitespace-nowrap" title="Gastar 1 PA">
            <iconify-icon icon="game-icons:lightning-branches" class="text-amber-400"></iconify-icon>
            <span>PA: ${pet.pa}/${pet.maxPa}</span>
          </button>
          <button type="button" data-action="adjust-pa" data-delta="1" data-char-id="${escapeHtml(pet.id)}" class="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#231f1a] hover:bg-[#2f2922] text-[#d9ccae] transition font-black leading-none shrink-0" title="Restaurar 1 PA">+</button>
        </span>`
      : `<span class="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#f0c674] border border-[#fff4e0]/10 whitespace-nowrap shrink-0">
          <iconify-icon icon="game-icons:lightning-branches" class="text-amber-400"></iconify-icon>
          <span>PA: ${pet.pa}/${pet.maxPa}</span>
        </span>`;

    const growthTopBadgeHtml = ownerChar
      ? `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-amber-950/35 text-[#e6c88a] border border-[#c8aa6e]/40 whitespace-nowrap shrink-0" title="${escapeHtml(growthFullTooltip)}">
          <span>Nv. ${ownerChar.level || 1} Ativo</span>
        </span>`
      : `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-[#181512] text-[#c8aa6e] border border-[#c8aa6e]/30 whitespace-nowrap shrink-0" title="Passivas / Ativas / Supremas">
          <span>${totalSkillsCount} Hab</span>
        </span>`;

    const activeBuffsNerfsCount = Array.isArray(pet.buffsNerfs) ? pet.buffsNerfs.length : 0;
    const deadBannerHtml = pet.isDead
      ? `<div class="p-2.5 rounded-lg bg-[#241316] border border-[#7f3941] flex items-center justify-between">
          <span class="text-xs font-extrabold text-[#e3a7ad] flex items-center gap-1.5">
            <iconify-icon icon="game-icons:crowned-skull"></iconify-icon>
            <span>PET CAÍDO (0 HP)</span>
          </span>
          ${
            canCombat
              ? `<button type="button" data-action="pill-reset" data-char-id="${escapeHtml(pet.id)}" class="px-2.5 py-1 rounded text-[11px] font-extrabold btn-gold flex items-center gap-1"><iconify-icon icon="game-icons:sands-of-time"></iconify-icon> <span>Restaurar</span></button>`
              : ''
          }
        </div>`
      : '';

    const bottomActionsHtml = `
      <div class="space-y-2 pt-2.5 border-t app-divider-border">
        ${
          canCombat
            ? `<div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-action="pill-damage"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#241316] border border-[#7f3941] text-[#e3a7ad] hover:bg-[#32181c] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:broadsword" class="shrink-0"></iconify-icon>
                  <span>Dano</span>
                </button>
                <button
                  type="button"
                  data-action="pill-attr"
                  data-attr="hp"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#181512] border border-emerald-500/30 text-emerald-200 hover:bg-[#221d16] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:heart-bottle" class="text-emerald-400 shrink-0"></iconify-icon>
                  <span>Vida</span>
                </button>
                <button
                  type="button"
                  data-action="pill-attr"
                  data-attr="armor"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#181512] border border-sky-500/30 text-sky-200 hover:bg-[#221d16] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:breastplate" class="text-sky-400 shrink-0"></iconify-icon>
                  <span>Armadura</span>
                </button>
                <button
                  type="button"
                  data-action="pill-attr"
                  data-attr="mana"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#181512] border border-indigo-500/30 text-indigo-200 hover:bg-[#221d16] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:crystal-bars" class="text-indigo-400 shrink-0"></iconify-icon>
                  <span>Mana</span>
                </button>
                <button
                  type="button"
                  data-action="pill-reset"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#181512] border border-[#c8aa6e]/30 text-[#e6d9bb] hover:bg-[#221d16] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:sands-of-time" class="gold-title shrink-0"></iconify-icon>
                  <span>Resetar</span>
                </button>
                <button
                  type="button"
                  data-action="pill-notes"
                  data-char-id="${escapeHtml(pet.id)}"
                  class="card-action-btn bg-[#181512] border border-teal-500/30 text-teal-200 hover:bg-[#221d16] py-2 px-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <iconify-icon icon="game-icons:quill-ink" class="text-teal-300 shrink-0"></iconify-icon>
                  <span>Notas</span>
                </button>
              </div>`
            : ''
        }
        ${linkControlsHtml}
      </div>
    `;

    return `
      <article
        class="char-card character-card character-card-with-avatar pet-card p-4 sm:p-5 flex flex-col justify-between gap-3 relative"
        data-pet-id="${escapeHtml(pet.id)}"
      >
        <div class="char-card-reflective-layer" aria-hidden="true"></div>

        <!-- Avatar Circular no Topo -->
        <div
          class="char-card-top-avatar-wrap ${petFullImage ? 'image-viewer-trigger' : ''}"
          ${petFullImage ? `data-view-image-src="${escapeHtml(petFullImage)}" data-view-image-title="${escapeHtml(pet.name)}"` : ''}
          title="${escapeHtml(pet.name)}"
        >
          ${
            petTokenImage
              ? `<img src="${escapeHtml(petTokenImage)}" alt="${escapeHtml(pet.name)}" class="char-card-avatar-img" />`
              : '<iconify-icon icon="game-icons:wolf-head" class="text-2xl gold-title pointer-events-none"></iconify-icon>'
          }
        </div>
        <div class="char-card-level-badge">
          ${ownerChar ? `NV. ${ownerChar.level || 1}` : 'BASE'}
        </div>

        <!-- Cabeçalho + Dock de Ícones -->
        <div class="char-card-header flex items-start justify-between gap-2.5 min-w-0">
          <div class="min-w-0 flex-1">
            <h3 class="font-serif-fantasy text-base sm:text-lg font-black tracking-wide uppercase truncate app-title leading-tight">
              ${escapeHtml(pet.name)}
            </h3>
            <div class="mt-0.5 text-[11px] app-label truncate" title="${escapeHtml(subtitleText)}">
              ${escapeHtml(subtitleText)}
            </div>
          </div>

          <div class="char-card-icon-dock t-tt-group flex items-center gap-0.5 bg-[#12100d] border border-[#fff4e0]/10 rounded-xl p-1 shrink-0">
            <button
              type="button"
              data-action="open-pet-sheet"
              data-pet-id="${escapeHtml(pet.id)}"
              data-tooltip="Ficha do Pet"
              aria-label="Ficha do Pet"
              class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
            >
              <iconify-icon icon="game-icons:tied-scroll" class="pointer-events-none"></iconify-icon>
            </button>
            <button
              type="button"
              data-action="open-resistances"
              data-char-id="${escapeHtml(pet.id)}"
              data-tooltip="Acúmulos"
              aria-label="Painel de Acúmulos"
              class="char-dock-btn t-tt-trigger relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
            >
              <iconify-icon icon="game-icons:round-bottom-flask" class="pointer-events-none"></iconify-icon>
              ${
                activeResCount > 0
                  ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center text-white ${
                      maxedResCount > 0 ? 'bg-rose-600' : 'bg-amber-600'
                    } pointer-events-none">${activeResCount}</span>`
                  : ''
              }
            </button>
            <button
              type="button"
              data-action="open-buffs-nerfs"
              data-char-id="${escapeHtml(pet.id)}"
              data-tooltip="Buffs & Nerfs"
              aria-label="Buffs & Nerfs"
              class="char-dock-btn t-tt-trigger relative w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
            >
              <iconify-icon icon="game-icons:arrows-shield" class="pointer-events-none"></iconify-icon>
              ${
                activeBuffsNerfsCount > 0
                  ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center text-white bg-purple-600 pointer-events-none">${activeBuffsNerfsCount}</span>`
                  : ''
              }
            </button>
            ${
              isMaster
                ? `<button
                    type="button"
                    data-action="open-pet-edit"
                    data-pet-id="${escapeHtml(pet.id)}"
                    data-tooltip="Editar Pet"
                    aria-label="Editar Pet"
                    class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 transition"
                  >
                    <iconify-icon icon="game-icons:quill-ink" class="pointer-events-none"></iconify-icon>
                  </button>
                  <button
                    type="button"
                    data-action="delete-pet"
                    data-pet-id="${escapeHtml(pet.id)}"
                    data-tooltip="Excluir Pet"
                    aria-label="Excluir Pet"
                    class="char-dock-btn t-tt-trigger w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm text-rose-400 hover:bg-rose-950/60 shrink-0 transition"
                  >
                    <iconify-icon icon="lucide:trash-2" class="pointer-events-none"></iconify-icon>
                  </button>`
                : ''
            }
            <span class="t-tt" role="tooltip" aria-hidden="true" data-show="false"><span class="t-tt-text"></span></span>
          </div>
        </div>

        ${deadBannerHtml}

        <!-- Painel Interno Tático -->
        <div class="char-tactical-box bg-[#12100d] rounded-xl p-3 space-y-2.5 border border-[#c8aa6e]/25">
          <div class="char-tactical-top-row flex items-center justify-between gap-1.5 flex-nowrap min-w-0">
            ${paPillHtml}
            <div class="flex items-center gap-1.5 min-w-0 shrink-0">
              <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-emerald-950/35 text-emerald-300 border border-emerald-500/35 whitespace-nowrap shrink-0">
                <iconify-icon icon="game-icons:dragon-shield"></iconify-icon>
                <span>DEF: ${pet.defense}</span>
              </span>
              ${growthTopBadgeHtml}
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2">
            <button
              type="button"
              data-action="toggle-pet-combat-stat"
              data-char-id="${escapeHtml(pet.id)}"
              class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] hover:border-[#c8aa6e66] rounded-lg p-2 flex flex-col items-center justify-center text-center cursor-pointer transition"
            >
              <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1 pointer-events-none">${showAttack ? 'ATAQUE' : 'ARCANA'}</span>
              ${
                showAttack
                  ? `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-rose-300 pointer-events-none"><iconify-icon icon="game-icons:broadsword" class="text-rose-400"></iconify-icon><span>${atkVal}</span></span>`
                  : `<span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-sky-300 pointer-events-none"><iconify-icon icon="game-icons:crystal-wand" class="text-sky-400"></iconify-icon><span>${arcVal}</span></span>`
              }
            </button>
            <div class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] rounded-lg p-2 flex flex-col items-center justify-center text-center">
              <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1">REGEN</span>
              <span class="inline-flex items-center gap-1 font-mono font-extrabold text-xs text-violet-300" title="Regeneração de Mana"><iconify-icon icon="game-icons:fairy-wand" class="text-violet-400"></iconify-icon><span>${regenVal}%</span></span>
            </div>
            <div class="char-tactical-cell bg-[#181512] border border-[#fff4e0]/[0.08] rounded-lg p-2 flex flex-col items-center justify-center text-center min-w-0" title="${escapeHtml(growthFullTooltip)}">
              <span class="text-[9.5px] font-bold uppercase tracking-wider app-muted leading-none mb-1 truncate max-w-full">${ownerChar ? 'BÔNUS VÍNCULO' : 'STATUS'}</span>
              ${
                ownerChar
                  ? `<span class="font-mono font-extrabold text-[10px] text-[#e6c88a] leading-tight truncate max-w-full">+${growth.hp} HP / +${growth.arcana} ARC</span>`
                  : pet.lockedByMaster
                  ? `<span class="font-mono font-extrabold text-[11px] text-rose-300 leading-tight">Bloqueado</span>`
                  : `<span class="font-mono font-extrabold text-[11px] text-[#cfc2a3] leading-tight">Sem Dono</span>`
              }
            </div>
          </div>

          ${resChipsHtml}
        </div>

        <!-- Barras de VIDA, ARMADURA e MANA -->
        <div class="space-y-2.5">
          <div>
            <div class="flex items-center justify-between text-xs font-bold mb-1">
              <span class="flex items-center gap-1.5 text-rose-400 uppercase tracking-wider text-[11px]">
                <iconify-icon icon="game-icons:heart-bottle" class="icon-hp"></iconify-icon>
                <span>VIDA</span>
                ${hpOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-[#241e14] text-[#c8aa6e] border border-[#c8aa6e]/40">OVERFLOW</span>' : ''}
              </span>
              <span class="font-mono font-extrabold text-xs sm:text-sm ${hpOverflow ? 'gold-title' : 'app-title'}">
                ${pet.hp} <span class="opacity-50">/ ${pet.maxHp}</span>
              </span>
            </div>
            <div class="stat-bar-track h-2.5 rounded-full">
              <div class="stat-bar-fill stat-bar-hp" style="width: ${hpPct}%"></div>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between text-xs font-bold mb-1">
              <span class="flex items-center gap-1.5 text-sky-400 uppercase tracking-wider text-[11px]">
                <iconify-icon icon="game-icons:breastplate" class="icon-armor"></iconify-icon>
                <span>ARMADURA</span>
                ${armorOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-[#241e14] text-[#c8aa6e] border border-[#c8aa6e]/40">OVERFLOW</span>' : ''}
              </span>
              <span class="font-mono font-extrabold text-xs sm:text-sm ${armorOverflow ? 'gold-title' : 'app-title'}">
                ${pet.armor} <span class="opacity-50">/ ${pet.maxArmor}</span>
              </span>
            </div>
            <div class="stat-bar-track h-2.5 rounded-full">
              <div class="stat-bar-fill stat-bar-armor" style="width: ${armorPct}%"></div>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between text-xs font-bold mb-1">
              <span class="flex items-center gap-1.5 text-indigo-400 uppercase tracking-wider text-[11px]">
                <iconify-icon icon="game-icons:crystal-bars" class="icon-mana"></iconify-icon>
                <span>MANA</span>
                ${manaOverflow ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-[#241e14] text-[#c8aa6e] border border-[#c8aa6e]/40">OVERFLOW</span>' : ''}
              </span>
              <span class="font-mono font-extrabold text-xs sm:text-sm ${manaOverflow ? 'gold-title' : 'app-title'}">
                ${pet.mana} <span class="opacity-50">/ ${pet.maxMana}</span>
              </span>
            </div>
            <div class="stat-bar-track h-2.5 rounded-full">
              <div class="stat-bar-fill stat-bar-mana" style="width: ${manaPct}%"></div>
            </div>
          </div>
        </div>

        ${bottomActionsHtml}
      </article>
    `;
  }

  function renderPetsTab() {
    const grid = document.getElementById('pets-grid');
    const emptyState = document.getElementById('empty-pets-state');
    const emptyTitle = document.getElementById('empty-pets-title');
    const emptySub = document.getElementById('empty-pets-subtitle');
    const countPill = document.getElementById('pets-count-pill');
    const searchInput = document.getElementById('pets-search-input');
    const clearBtn = document.getElementById('pets-clear-search-btn');

    recalculateAllPets(state);
    const allPets = Array.isArray(state.pets) ? state.pets : [];
    const q = (state.petsSearchQuery || '').trim().toLowerCase();

    if (searchInput && document.activeElement !== searchInput) {
      searchInput.value = state.petsSearchQuery || '';
    }
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !q);
      clearBtn.classList.toggle('flex', Boolean(q));
    }

    const charsById = {};
    for (const c of state.characters || []) {
      if (c && c.id) charsById[c.id] = c;
    }

    const filtered = allPets.filter((p) => {
      if (!p) return false;
      if (!q) return true;
      const nameStr = String(p.name || '').toLowerCase();
      const speciesStr = String(p.species || '').toLowerCase();
      const ownerName = p.ownerCharId && charsById[p.ownerCharId]
        ? String(charsById[p.ownerCharId].name || '').toLowerCase()
        : '';
      return nameStr.includes(q) || speciesStr.includes(q) || ownerName.includes(q);
    });

    if (countPill) {
      countPill.textContent = `${filtered.length} / ${allPets.length} PET(S)`;
    }

    if (!grid || !emptyState) return;

    if (filtered.length === 0) {
      grid.innerHTML = '';
      grid.classList.add('hidden');
      emptyState.classList.remove('hidden');
      emptyState.classList.add('flex');
      if (emptyTitle) {
        emptyTitle.textContent = q ? 'NENHUM PET ENCONTRADO' : 'NENHUM PET CADASTRADO';
      }
      if (emptySub) {
        emptySub.textContent = q
          ? `Nenhum companheiro corresponde à busca "${state.petsSearchQuery}".`
          : (isEffectiveMaster()
              ? 'Clique em "Novo Pet" para cadastrar companheiros com múltiplas passivas, ativas e supremas.'
              : 'O Mestre ainda não cadastrou companheiros nesta sala.');
      }
      return;
    }

    emptyState.classList.add('hidden');
    emptyState.classList.remove('flex');
    grid.classList.remove('hidden');
    grid.innerHTML = filtered.map((pet) => buildPetCardHtml(pet)).join('');
  }

  // ---------------------------------------------------------------------------
  // ABA 6: MISSÕES
  // ---------------------------------------------------------------------------
  const QUEST_STATUS_BADGES = {
    PENDENTE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    ACEITA: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    EM_PROGRESSO: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    PAUSADA: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    CONCLUIDA: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    RECUSADA: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    CANCELADA: 'bg-zinc-700/30 text-zinc-400 border-zinc-600/30',
  };

  function renderQuestsTab() {
    const grid = document.getElementById('quests-list-grid');
    if (!grid) return;

    const searchInput = document.getElementById('quests-search-input');
    if (searchInput && document.activeElement !== searchInput) {
      searchInput.value = state.questsSearchQuery || '';
    }
    const statusSelect = document.getElementById('quests-status-filter');
    if (statusSelect) {
      statusSelect.value = state.questsStatusFilter || 'ALL';
    }

    const canAccept = isEffectiveMaster() || hasPermission('mission_accept');
    const canApprove = isEffectiveMaster() || hasPermission('mission_approve');
    const canManage = isEffectiveMaster() || hasPermission('mission_manage');
    const itemsById = {};
    for (const it of state.itemsCatalog) itemsById[it.id] = it;

    const allQuests = state.quests || [];
    if (allQuests.length === 0) {
      grid.innerHTML = `<div class="col-span-full py-12 text-center app-muted">Nenhuma missão cadastrada.</div>`;
      return;
    }

    const query = (state.questsSearchQuery || '').trim().toLowerCase();
    const statusFilter = state.questsStatusFilter || 'ALL';

    const filteredQuests = allQuests.filter((q) => {
      if (statusFilter !== 'ALL' && q.status !== statusFilter) return false;
      if (!query) return true;

      // 1. Título
      if ((q.title || '').toLowerCase().includes(query)) return true;
      // 2. Descrição
      if ((q.description || '').toLowerCase().includes(query)) return true;

      // 3. Personagem que aceitou
      const charObj = (state.characters || []).find((c) => c.id === q.acceptedByCharacterId);
      const charName = q.acceptedByCharacterName || charObj?.name || '';
      if (charName.toLowerCase().includes(query)) return true;

      // 4. Itens de recompensa
      const rw = q.rewards || {};
      let rewardItemMatch = false;
      if (Array.isArray(rw.items)) {
        rewardItemMatch = rw.items.some((it) => {
          const tpl = itemsById[it.itemId];
          const name = tpl ? tpl.nome : String(it.itemId || '');
          return name.toLowerCase().includes(query);
        });
      }
      if (!rewardItemMatch && Array.isArray(rw.itemIds)) {
        rewardItemMatch = rw.itemIds.some((id) => {
          const tpl = itemsById[id];
          return tpl && tpl.nome.toLowerCase().includes(query);
        });
      }
      return rewardItemMatch;
    });

    if (filteredQuests.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full py-12 text-center app-muted space-y-2">
          <p class="text-xs">Nenhuma missão encontrada com os filtros selecionados.</p>
          <button type="button" data-action="clear-quests-filters" class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline inline-flex items-center gap-1.5">
            <iconify-icon icon="game-icons:cancel"></iconify-icon> <span>Limpar Filtros</span>
          </button>
        </div>
      `;
      return;
    }

    grid.innerHTML = filteredQuests
      .map((q) => {
        const rw = q.rewards || {};
        const rewardItems = [];
        if (Array.isArray(rw.items) && rw.items.length > 0) {
          rw.items.forEach((it) => {
            if (it && it.itemId) {
              const tpl = itemsById[it.itemId];
              const name = tpl ? tpl.nome : it.itemId;
              const qty = Math.max(1, Number(it.quantity || 1));
              rewardItems.push(`${qty}x ${name}`);
            }
          });
        } else if (Array.isArray(rw.itemIds)) {
          rw.itemIds.forEach((id) => {
            const tpl = itemsById[id];
            if (tpl) rewardItems.push(`1x ${tpl.nome}`);
          });
        }
        const rewardItemNames = rewardItems.join(', ');

        let acceptedBadgeHtml = '';
        if (q.acceptedByCharacterId) {
          const charObj = (state.characters || []).find((c) => c.id === q.acceptedByCharacterId);
          const charName = q.acceptedByCharacterName || charObj?.name || 'Personagem';
          acceptedBadgeHtml = `
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs font-mono">
              <iconify-icon icon="game-icons:hooded-figure" class="icon-gold"></iconify-icon>
              <span><strong>Aceita por:</strong> ${escapeHtml(charName)}</span>
            </div>
          `;
        }

        return `
        <div class="fantasy-card p-5 flex flex-col justify-between gap-4">
          <div class="space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <h3 class="font-serif-fantasy text-base font-extrabold gold-title">${escapeHtml(q.title)}</h3>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                QUEST_STATUS_BADGES[q.status] || QUEST_STATUS_BADGES.PENDENTE
              }">
                ${escapeHtml(q.status)}
              </span>
            </div>

            <p class="text-xs app-muted leading-relaxed">${escapeHtml(q.description)}</p>

            ${acceptedBadgeHtml}

            <!-- Pacote de Recompensas -->
            <div class="p-3 rounded-xl bg-black/25 border app-divider-border space-y-1.5">
              <div class="text-[10px] font-serif-fantasy uppercase tracking-wider gold-title font-bold">
                <iconify-icon icon="game-icons:chest"></iconify-icon> Pacote de Recompensas ${q.rewarded ? '(JÁ ENTREGUE <iconify-icon icon="game-icons:check-mark" style="color: #4ade80;"></iconify-icon>)' : ''}
              </div>
              <div class="flex flex-wrap gap-2 text-xs font-mono">
                ${rw.gold ? `<span class="text-amber-300 flex items-center gap-1"><iconify-icon icon="game-icons:two-coins" class="icon-gold"></iconify-icon> +${rw.gold} ${escapeHtml(state.room.currencyName)}</span>` : ''}
                ${rw.xp ? `<span class="text-amber-400 flex items-center gap-1"><iconify-icon icon="game-icons:sparkles" class="icon-gold"></iconify-icon> +${rw.xp} XP</span>` : ''}
                ${rw.attributePoints ? `<span class="text-emerald-400 flex items-center gap-1"><iconify-icon icon="game-icons:dna1"></iconify-icon> +${rw.attributePoints} Pts Atrib.</span>` : ''}
                ${rw.skillPoints ? `<span class="text-purple-400 flex items-center gap-1"><iconify-icon icon="game-icons:spell-book"></iconify-icon> +${rw.skillPoints} Pts Hab.</span>` : ''}
                ${rewardItemNames ? `<span class="text-sky-300 flex items-center gap-1"><iconify-icon icon="game-icons:knapsack"></iconify-icon> ${escapeHtml(rewardItemNames)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="pt-3 border-t app-divider-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-1.5">
              ${
                q.status === 'PENDENTE' && !q.acceptedByCharacterId && canAccept
                  ? `<button type="button" data-action="open-accept-quest" data-quest-id="${escapeHtml(q.id)}" class="px-3 py-1.5 rounded-lg font-bold btn-gold flex items-center gap-1.5"><iconify-icon icon="game-icons:tied-scroll"></iconify-icon> <span>Aceitar Missão</span></button>`
                  : ''
              }
              ${
                canApprove && q.status !== 'CONCLUIDA'
                  ? `<button type="button" data-quest-status="${escapeHtml(q.id)}" data-status="CONCLUIDA" class="px-3 py-1.5 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1"><iconify-icon icon="game-icons:check-mark"></iconify-icon> <span>Concluir &amp; Premiar</span></button>`
                  : ''
              }
            </div>

            ${
              canManage
                ? `
              <div class="flex items-center gap-1.5">
                <button type="button" data-edit-quest="${escapeHtml(q.id)}" class="px-2 py-1 rounded app-secondary-btn text-amber-300 hover:text-amber-200" title="Editar Missão">
                  <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
                </button>
                <select data-quest-select-status="${escapeHtml(q.id)}" class="px-2 py-1 app-input text-[11px] font-bold">
                  ${['PENDENTE', 'ACEITA', 'EM_PROGRESSO', 'PAUSADA', 'CONCLUIDA', 'RECUSADA', 'CANCELADA']
                    .map((st) => `<option value="${st}" ${q.status === st ? 'selected' : ''}>${st}</option>`)
                    .join('')}
                </select>
                <button type="button" data-delete-quest="${escapeHtml(q.id)}" class="px-2 py-1 rounded app-secondary-btn text-rose-400 hover:bg-rose-500/20" title="Excluir Missão">
                  <iconify-icon icon="game-icons:crowned-skull"></iconify-icon>
                </button>
              </div>
            `
                : ''
            }
          </div>
        </div>
      `;
      })
      .join('');
  }

  // ---------------------------------------------------------------------------
  // ABA 7: ADMINISTRAÇÃO & AUDITORIA PERPÉTUA COM FILTROS AVANÇADOS
  // ---------------------------------------------------------------------------
  function renderAdminTab() {
    const isMaster = isEffectiveMaster();
    const r = state.room || {};
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = String(v ?? '');
        el.disabled = !isMaster;
      }
    };
    setVal('cfg-room-name', r.name || 'SALA1');
    setVal('cfg-room-subtitle', r.subtitle || '');
    setVal('cfg-currency-name', r.currencyName || 'Ouro');
    setVal('cfg-wallet-mode', r.isSharedWallet !== false ? 'SHARED' : 'INDIVIDUAL');
    setVal('cfg-precedence', r.statModifierPrecedence || 'FLAT_FIRST');
    setVal('cfg-rounding', r.roundingMode || 'ROUND_DOWN');
    setVal('cfg-inv-unlimited', r.unlimitedInventory !== false ? 'true' : 'false');
    setVal('cfg-inv-limit', r.inventoryLimit || 10);
    setVal('cfg-room-quote', r.quote || '');

    const btnSaveConfig = document.querySelector('#form-room-config button[type="submit"]');
    if (btnSaveConfig) btnSaveConfig.classList.toggle('hidden', !isMaster);

    const logEl = document.getElementById('audit-log-container');
    if (!logEl) return;

    if (!isMaster && !hasPermission('system_view_audit_log')) {
      logEl.innerHTML = `<div class="p-8 text-center text-xs app-muted">Você não possui permissão para visualizar o log de auditoria.</div>`;
      const counterEl = document.getElementById('audit-log-counter');
      if (counterEl) counterEl.textContent = 'Acesso restrito pelo Mestre';
      return;
    }

    const allLogs = state.auditLog || [];

    // Preenchimento dinâmico dos selects de filtro
    const typeSelect = document.getElementById('audit-filter-type');
    const userSelect = document.getElementById('audit-filter-user');
    const searchInput = document.getElementById('audit-filter-search');
    const counterEl = document.getElementById('audit-log-counter');

    if (searchInput && searchInput.value !== (state.auditFilterSearch || '')) {
      searchInput.value = state.auditFilterSearch || '';
    }

    if (typeSelect) {
      const currentVal = state.auditFilterType || 'ALL';
      const types = Array.from(new Set(allLogs.map((l) => l.actionType).filter(Boolean))).sort();
      typeSelect.innerHTML =
        `<option value="ALL">Todos os Tipos</option>` +
        types.map((t) => `<option value="${escapeHtml(t)}" ${t === currentVal ? 'selected' : ''}>[${escapeHtml(t)}]</option>`).join('');
    }

    if (userSelect) {
      const currentVal = state.auditFilterUser || 'ALL';
      const users = Array.from(new Set(allLogs.map((l) => l.actorName).filter(Boolean))).sort();
      userSelect.innerHTML =
        `<option value="ALL">Todos os Usuários</option>` +
        users.map((u) => `<option value="${escapeHtml(u)}" ${u === currentVal ? 'selected' : ''}>${escapeHtml(u)}</option>`).join('');
    }

    // Filtragem em tempo real
    const q = (state.auditFilterSearch || '').trim().toLowerCase();
    const selType = state.auditFilterType || 'ALL';
    const selUser = state.auditFilterUser || 'ALL';

    const filteredLogs = allLogs.filter((entry) => {
      if (selType !== 'ALL' && entry.actionType !== selType) return false;
      if (selUser !== 'ALL' && entry.actorName !== selUser) return false;
      if (q) {
        const fullHaystack = `${entry.actionType || ''} ${entry.targetEntity || ''} ${entry.summary || ''} ${entry.actorName || ''} ${entry.createdAt || ''}`.toLowerCase();
        if (!fullHaystack.includes(q)) return false;
      }
      return true;
    });

    if (counterEl) {
      counterEl.textContent = `Exibindo ${filteredLogs.length} de ${allLogs.length} registros`;
    }

    if (filteredLogs.length === 0) {
      logEl.innerHTML = `<div class="p-8 text-center text-xs app-muted">Nenhum registro encontrado para os filtros aplicados.</div>`;
      return;
    }

    logEl.innerHTML = filteredLogs
      .map(
        (entry) => `
      <div class="p-3 rounded-xl bg-black/25 border app-divider-border text-xs space-y-1 hover:border-amber-500/30 transition">
        <div class="flex items-center justify-between">
          <span class="font-mono font-bold gold-title">[${escapeHtml(entry.actionType)}] ${escapeHtml(entry.targetEntity || '')}</span>
          <span class="text-[10px] font-mono app-muted">${escapeHtml(entry.createdAt || '')}</span>
        </div>
        <p class="app-label leading-relaxed">${escapeHtml(entry.summary || '')}</p>
        <div class="text-[10px] app-muted">Autor: <strong>${escapeHtml(entry.actorName || 'Sistema')}</strong></div>
      </div>
    `
      )
      .join('');
  }

  // ---------------------------------------------------------------------------
  // ABA EXCLUSIVA DO HOST: ÁRVORE DE HABILIDADES, CLASSES & RAÇAS
  // ---------------------------------------------------------------------------
  function renderHostRacesManagementHtml(searchQ) {
    const races = Array.isArray(state.races) && state.races.length > 0 ? state.races : buildDefaultRacesTemplate();
    const baseRaces = races.filter((r) => r && !r.isSubrace);
    const subRaces = races.filter((r) => r && Boolean(r.isSubrace));

    const qNorm = normalizeSkillSearchTerm(searchQ || '');
    const formatModsBadges = (effects) =>
      (effects || [])
        .map(
          (ef) =>
            `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950/50 text-emerald-300 border border-emerald-500/35"><iconify-icon icon="game-icons:lightning-branches"></iconify-icon> ${ef.value >= 0 ? '+' : ''}${ef.value}${ef.modifierType === 'PERCENT' ? '%' : ''} ${escapeHtml(formatEffectTargetLabel(ef.targetStat))}</span>`
        )
        .join('');

    const cardsHtml = baseRaces
      .map((baseRace) => {
        const children = subRaces.filter((sr) => sr.parentRaceId === baseRace.id);
        if (qNorm) {
          const hay = normalizeSkillSearchTerm(
            `${baseRace.name} ${baseRace.description} ${children.map((c) => `${c.name} ${c.description}`).join(' ')}`
          );
          if (!hay.includes(qNorm)) return '';
        }

        const baseModsHtml = formatModsBadges(baseRace.effects || baseRace.modifiers);
        const bonusPts = Math.max(0, Number(baseRace.bonusSkillPoints || 0));

        const subracesListHtml =
          children.length > 0
            ? `<div class="pt-3 mt-3 border-t app-divider-border space-y-2">
                <div class="text-[10px] font-serif-fantasy font-extrabold uppercase gold-title tracking-wider flex items-center gap-1.5">
                  <iconify-icon icon="game-icons:family-tree"></iconify-icon>
                  <span>Sub-raças de ${escapeHtml(baseRace.name)} (${children.length})</span>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  ${children
                    .map((sr) => {
                      const srMods = formatModsBadges(sr.effects || sr.modifiers);
                      const srBonus = Math.max(0, Number(sr.bonusSkillPoints || 0));
                      return `
                        <div class="p-3 rounded-xl bg-black/40 border app-divider-border flex flex-col justify-between gap-2">
                          <div class="space-y-1.5">
                            <div class="flex items-center justify-between gap-2">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/15 gold-title border border-amber-500/30">SUB-RAÇA</span>
                                <strong class="font-serif-fantasy font-black text-xs app-title">${escapeHtml(sr.name)}</strong>
                                ${
                                  srBonus > 0
                                    ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-purple-500/20 text-purple-200 border border-purple-500/40">+${srBonus} Pts Talento</span>`
                                    : ''
                                }
                              </div>
                              <div class="flex items-center gap-1 shrink-0">
                                <button type="button" data-host-edit-race="${escapeHtml(sr.id)}" class="w-7 h-7 rounded-lg app-icon-btn flex items-center justify-center text-xs" title="Editar Sub-raça">
                                  <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
                                </button>
                                <button type="button" data-host-delete-race="${escapeHtml(sr.id)}" class="w-7 h-7 rounded-lg app-icon-btn text-rose-400 hover:text-rose-300 flex items-center justify-center text-xs" title="Excluir Sub-raça">
                                  <iconify-icon icon="game-icons:trash-can"></iconify-icon>
                                </button>
                              </div>
                            </div>
                            ${sr.description ? `<p class="text-[11px] app-label leading-relaxed">${escapeHtml(sr.description)}</p>` : ''}
                            ${srMods ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${srMods}</div>` : ''}
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>`
            : '';

        return `
          <div class="fantasy-card p-4 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="space-y-1.5 max-w-3xl">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono font-black bg-amber-500/15 gold-title border border-amber-500/35">RAÇA BASE</span>
                  <h3 class="font-serif-fantasy text-base font-black uppercase gold-title">${escapeHtml(baseRace.name)}</h3>
                  ${
                    bonusPts > 0
                      ? `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold bg-purple-500/20 text-purple-200 border border-purple-500/45"><iconify-icon icon="game-icons:sparkles"></iconify-icon> +${bonusPts} Pontos de Talento na Criação</span>`
                      : ''
                  }
                </div>
                <p class="text-xs app-label leading-relaxed">${escapeHtml(baseRace.description || 'Sem descrição narrativa informada.')}</p>
                ${
                  baseModsHtml
                    ? `<div class="flex flex-wrap items-center gap-1.5 pt-1">${baseModsHtml}</div>`
                    : !bonusPts
                    ? `<div class="text-[10px] font-mono app-muted italic">Traços puramente narrativos (sem modificadores numéricos automáticos).</div>`
                    : ''
                }
              </div>

              <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-host-add-subrace="${escapeHtml(baseRace.id)}"
                  class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold btn-gold-outline flex items-center gap-1"
                  title="Criar uma Sub-raça vinculada a ${escapeHtml(baseRace.name)}"
                >
                  <iconify-icon icon="game-icons:plus"></iconify-icon>
                  <span>＋ Sub-raça</span>
                </button>
                <button
                  type="button"
                  data-host-edit-race="${escapeHtml(baseRace.id)}"
                  class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold btn-gold-outline flex items-center gap-1"
                >
                  <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  data-host-delete-race="${escapeHtml(baseRace.id)}"
                  class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 transition flex items-center gap-1"
                >
                  <iconify-icon icon="game-icons:trash-can"></iconify-icon>
                  <span>Excluir</span>
                </button>
              </div>
            </div>
            ${subracesListHtml}
          </div>
        `;
      })
      .filter(Boolean)
      .join('');

    return `
      <div class="space-y-3">
        ${
          cardsHtml ||
          `<div class="fantasy-card p-8 text-center text-xs app-muted">Nenhuma Raça ou Sub-raça encontrada.</div>`
        }
      </div>
    `;
  }

  function renderSkillTreesTab() {
    const container = document.getElementById('skill-trees-host-container');
    if (!container) return;

    const treesList = Array.isArray(state.skillTrees) ? state.skillTrees : [];
    const classesList = Array.isArray(state.classes) ? state.classes : [];
    const racesList = Array.isArray(state.races) && state.races.length > 0 ? state.races : buildDefaultRacesTemplate();

    const subTab = String(state.hostProgressionSubTab || 'TREES').toUpperCase();
    const isClassesMode = subTab === 'CLASSES';
    const isRacesMode = subTab === 'RACES';

    const countTreesEl = document.getElementById('host-subtab-count-trees');
    const countClassesEl = document.getElementById('host-subtab-count-classes');
    const countRacesEl = document.getElementById('host-subtab-count-races');
    if (countTreesEl) countTreesEl.textContent = String(treesList.length);
    if (countClassesEl) countClassesEl.textContent = String(classesList.length);
    if (countRacesEl) countRacesEl.textContent = String(racesList.length);

    document.querySelectorAll('#host-progression-subtabs [data-host-prog-subtab]').forEach((btn) => {
      const active = btn.getAttribute('data-host-prog-subtab') === subTab;
      btn.className = active
        ? 'px-3 py-1.5 rounded-lg text-xs font-serif-fantasy font-bold uppercase tracking-wider btn-gold flex items-center gap-1.5'
        : 'px-3 py-1.5 rounded-lg text-xs font-serif-fantasy font-bold uppercase tracking-wider app-secondary-btn flex items-center gap-1.5';
    });

    document.getElementById('btn-create-skill-tree')?.classList.toggle('hidden', subTab !== 'TREES');
    document.getElementById('btn-create-class')?.classList.toggle('hidden', !isClassesMode);
    document.getElementById('btn-create-race')?.classList.toggle('hidden', !isRacesMode);

    const searchQ = (state.hostSkillTreeSearchQuery || '').trim();
    const catFilter = String(state.hostSkillTreeCategoryFilter || 'ALL').toUpperCase();

    const searchInputEl = document.getElementById('host-skill-tree-search-input');
    if (searchInputEl && document.activeElement !== searchInputEl) {
      searchInputEl.value = state.hostSkillTreeSearchQuery || '';
    }
    document.getElementById('btn-host-skill-tree-search-clear')?.classList.toggle('hidden', !searchQ);
    document.getElementById('host-skill-tree-filter-pills')?.classList.toggle('hidden', isRacesMode);
    document.querySelectorAll('#host-skill-tree-filter-pills [data-host-st-filter]').forEach((btn) => {
      const isAct = btn.getAttribute('data-host-st-filter') === catFilter;
      btn.className = isAct
        ? 'px-3 py-1.5 rounded-lg text-xs font-bold btn-gold'
        : 'px-3 py-1.5 rounded-lg text-xs font-bold app-secondary-btn';
    });

    if (isRacesMode) {
      document.getElementById('host-skill-tree-search-bar')?.classList.remove('hidden');
      container.innerHTML = renderHostRacesManagementHtml(searchQ);
      return;
    }

    const items = isClassesMode ? classesList : treesList;
    const searchBarEl = document.getElementById('host-skill-tree-search-bar');
    if (searchBarEl) searchBarEl.classList.toggle('hidden', items.length === 0);

    if (items.length === 0) {
      container.innerHTML = `
        <div class="fantasy-card p-10 text-center space-y-3 border border-dashed app-divider-border">
          <div class="text-4xl gold-title flex justify-center">
            <iconify-icon icon="${isClassesMode ? 'game-icons:crested-helmet' : 'game-icons:family-tree'}"></iconify-icon>
          </div>
          <h3 class="font-serif-fantasy text-base font-black uppercase gold-title">
            ${isClassesMode ? 'Nenhuma Classe ou Subclasse Cadastrada' : 'Nenhuma Árvore de Habilidades Cadastrada'}
          </h3>
          <p class="text-xs app-muted max-w-lg mx-auto">
            ${
              isClassesMode
                ? 'Crie Classes Base (Nível 1+) e Subclasses (Nível 15+) com Efeito de Classe imediato e nós nos 4 quadrantes.'
                : 'Clique no botão abaixo ou em "＋ Nova Árvore" no topo para criar uma árvore de habilidades personalizada.'
            }
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button type="button" ${isClassesMode ? 'data-host-create-class="true"' : 'data-host-create-tree="true"'} class="btn-gold px-5 py-2 rounded-lg text-xs font-serif-fantasy font-black uppercase flex items-center gap-1.5">
              <iconify-icon icon="${isClassesMode ? 'game-icons:crested-helmet' : 'game-icons:sparkles'}"></iconify-icon>
              <span>${isClassesMode ? '＋ Criar Primeira Classe / Subclasse' : '＋ Criar Primeira Árvore'}</span>
            </button>
          </div>
        </div>
      `;
      return;
    }

    if (!state.activeSkillTreeId || !items.some((t) => t.id === state.activeSkillTreeId)) {
      state.activeSkillTreeId = items[0].id;
    }
    const activeTree = items.find((t) => t.id === state.activeSkillTreeId) || items[0];
    const allNodes = Array.isArray(activeTree.nodes)
      ? [...activeTree.nodes].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
      : [];
    const filteredNodes = allNodes.filter((n) => doesSkillNodeMatchFilter(n, null, searchQ, catFilter));

    const completionEffectsSummary = (activeTree.completionEffects || [])
      .map(
        (ef) =>
          `${ef.value >= 0 ? '+' : ''}${ef.value}${ef.modifierType === 'PERCENT' ? '%' : ''} ${formatEffectTargetLabel(
            ef.targetStat
          )}`
      )
      .join(' • ');

    const categoriesMeta = [
      {
        key: 'SUPREMA',
        title: 'Supremas',
        icon: 'game-icons:crowned-explosion',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/45',
      },
      {
        key: 'ATIVA',
        title: 'Ativas',
        icon: 'game-icons:fire-spell-cast',
        badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
      },
      {
        key: 'PASSIVA',
        title: 'Passivas',
        icon: 'game-icons:dragon-shield',
        badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/45',
      },
      {
        key: 'TALENTO',
        title: 'Talentos',
        icon: 'game-icons:sparkles',
        badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/45',
      },
    ];

    const visibleCategories =
      catFilter !== 'ALL' && catFilter !== 'ACQUIRED'
        ? categoriesMeta.filter((c) => c.key === catFilter)
        : categoriesMeta;

    const entityLabel = isClassesMode ? 'Classe' : 'Árvore';
    const coreEffectTitle = isClassesMode
      ? 'EFEITOS DE CLASSE (1 & 2 — ATIVOS NA FICHA)'
      : 'EFEITO DE ÁRVORE COMPLETA (100%)';
    const coreEffectBadge = isClassesMode ? '2 EFEITOS' : 'BÔNUS 100%';
    const activeClassSlots = isClassesMode ? getNormalizedClassSlots(activeTree) : null;

    container.innerHTML = `
      <!-- Barra de Abas das Árvores / Classes Cadastradas -->
      <div class="fantasy-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          ${items
            .map((t) => {
              const isSelected = t.id === activeTree.id;
              const nCount = Array.isArray(t.nodes) ? t.nodes.length : 0;
              const isHidden = Boolean(t.hiddenForPlayers || t.ocultarParaJogadores);
              const matchCount = searchQ ? countMatchingNodesInTree(t, null, searchQ, catFilter) : 0;
              return `
                <button
                  type="button"
                  data-host-select-tree="${escapeHtml(t.id)}"
                  class="px-3.5 py-2 rounded-xl text-xs font-serif-fantasy font-bold uppercase transition flex items-center gap-2 ${
                    isSelected ? 'btn-gold' : 'app-secondary-btn hover:border-amber-500/40'
                  }"
                >
                  <iconify-icon icon="${isClassesMode ? 'game-icons:crested-helmet' : 'game-icons:family-tree'}"></iconify-icon>
                  <span>${escapeHtml(t.name)}</span>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    isSelected ? 'bg-black/25 text-black font-black' : 'bg-black/40 gold-title'
                  }">${nCount} nós</span>
                  ${
                    searchQ && matchCount > 0
                      ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-black ${
                          isSelected
                            ? 'bg-emerald-900 text-emerald-200 border border-emerald-400/50'
                            : 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                        }">${matchCount} encontrado${matchCount !== 1 ? 's' : ''}</span>`
                      : ''
                  }
                  ${
                    isHidden
                      ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono bg-rose-900/80 text-rose-200 border border-rose-500/40" title="Oculta para jogadores">OCULTA</span>`
                      : ''
                  }
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-host-open-radial="${escapeHtml(activeTree.id)}"
            class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline flex items-center gap-1.5"
            title="Visualizar ${entityLabel} no Modal Radial de 4 Quadrantes"
          >
            <iconify-icon icon="game-icons:compass"></iconify-icon>
            <span>Abrir 4 Quadrantes</span>
          </button>
          <button
            type="button"
            data-host-edit-tree="${escapeHtml(activeTree.id)}"
            class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline flex items-center gap-1.5"
          >
            <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
            <span>Editar ${entityLabel}</span>
          </button>
          <button
            type="button"
            data-host-clone-tree="${escapeHtml(activeTree.id)}"
            class="px-3 py-1.5 rounded-lg text-xs font-bold btn-gold-outline flex items-center gap-1.5"
            title="Clonar / Duplicar esta ${entityLabel} inteira com novos IDs independentes"
          >
            <iconify-icon icon="game-icons:files"></iconify-icon>
            <span>Duplicar ${entityLabel}</span>
          </button>
          <button
            type="button"
            data-host-delete-tree="${escapeHtml(activeTree.id)}"
            class="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 transition flex items-center gap-1.5"
            title="Excluir esta ${entityLabel}"
          >
            <iconify-icon icon="game-icons:trash-can"></iconify-icon>
            <span>Excluir ${entityLabel}</span>
          </button>
          <button
            type="button"
            data-host-add-node="${escapeHtml(activeTree.id)}"
            class="px-3.5 py-1.5 rounded-lg text-xs font-serif-fantasy font-black uppercase btn-gold flex items-center gap-1.5"
          >
            <iconify-icon icon="game-icons:plus"></iconify-icon>
            <span>Adicionar Nó</span>
          </button>
        </div>
      </div>

      <!-- Card Principal da Árvore/Classe Selecionada + Efeito Central -->
      <div class="fantasy-card p-5 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-4 pb-3 border-b app-divider-border">
          <div class="space-y-1 max-w-3xl">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="font-serif-fantasy text-xl font-black uppercase gold-title flex items-center gap-2">
                <iconify-icon icon="${isClassesMode ? 'game-icons:crested-helmet' : 'game-icons:family-tree'}"></iconify-icon>
                <span>${escapeHtml(activeTree.name)}</span>
              </h3>
              ${
                activeTree.hiddenForPlayers || activeTree.ocultarParaJogadores
                  ? `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40"><iconify-icon icon="game-icons:eyeball"></iconify-icon> Oculta para Jogadores</span>`
                  : `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"><iconify-icon icon="game-icons:check-mark"></iconify-icon> Visível para Jogadores</span>`
              }
            </div>
            <p class="text-xs app-muted leading-relaxed">
              ${escapeHtml(activeTree.description || 'Sem descrição temática informada.')}
            </p>
          </div>

          <!-- Resumo do Efeito Central (100% ou 2 Efeitos de Classe) -->
          <div class="p-3.5 rounded-xl bg-[#181512] border border-[#c8aa6e]/35 min-w-[270px] max-w-md space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-serif-fantasy font-black text-[11px] uppercase gold-title flex items-center gap-1.5">
                <iconify-icon icon="game-icons:laurel-crown"></iconify-icon>
                <span>${coreEffectTitle}</span>
              </span>
              <span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-amber-500/20 text-amber-300 border border-amber-400/40">${coreEffectBadge}</span>
            </div>
            ${
              isClassesMode && activeClassSlots
                ? activeClassSlots
                    .map((slot, sIdx) => {
                      const sMods = (slot.effects || [])
                        .map(
                          (ef) =>
                            `${ef.value >= 0 ? '+' : ''}${ef.value}${ef.modifierType === 'PERCENT' ? '%' : ''} ${formatEffectTargetLabel(ef.targetStat)}`
                        )
                        .join(' • ');
                      return `
                        <div class="p-2 rounded-lg bg-[#12100d] border border-[#c8aa6e]/20 space-y-0.5">
                          <div class="text-[10px] font-mono font-bold text-[#c8aa6e]">EFEITO ${sIdx + 1}</div>
                          ${slot.description ? `<p class="text-[11px] app-label leading-snug">${escapeHtml(slot.description)}</p>` : ''}
                          ${
                            sMods
                              ? `<div class="text-[10px] font-mono font-bold text-amber-300">${escapeHtml(sMods)}</div>`
                              : !slot.description
                              ? `<div class="text-[10px] font-mono app-muted italic">Vazio</div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')
                : `
                  ${
                    activeTree.completionDescription
                      ? `<p class="text-[11px] text-amber-100/90 leading-snug mb-1">${escapeHtml(activeTree.completionDescription)}</p>`
                      : ''
                  }
                  ${
                    completionEffectsSummary
                      ? `<div class="px-2 py-1 rounded bg-black/45 border border-amber-500/30 text-[11px] font-mono font-bold text-amber-300 flex items-center gap-1.5">
                          <iconify-icon icon="game-icons:sparkles"></iconify-icon>
                          <span>${escapeHtml(completionEffectsSummary)}</span>
                        </div>`
                      : `<div class="text-[11px] font-mono app-muted italic">Nenhum modificador matemático configurado.</div>`
                  }
                `
            }
          </div>
        </div>

        <div class="flex items-center justify-between text-[11px] app-muted">
          <span><iconify-icon icon="game-icons:move"></iconify-icon> <strong>Dica do Mestre:</strong> Arraste os cards de nós (Drag &amp; Drop) para personalizar a ordem visual, ou clique em <strong>Duplicar</strong> em um nó para cloná-lo rapidamente.</span>
          <span class="font-mono font-bold gold-title">Exibindo: ${filteredNodes.length} / ${allNodes.length} Nó(s)</span>
        </div>

        <!-- 4 Seções de Categoria no Editor do Mestre -->
        <div class="space-y-4">
          ${visibleCategories
            .map((cat) => {
              const catNodes = filteredNodes.filter((n) => String(n.category || 'TALENTO').toUpperCase() === cat.key);
              if (searchQ && catNodes.length === 0 && visibleCategories.length > 1) return '';
              return `
                <div class="constellation-tier-section space-y-3">
                  <div class="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                    <div class="flex items-center gap-2">
                      <span class="px-2.5 py-1 rounded-lg text-xs font-serif-fantasy font-black uppercase border ${cat.badgeClass} flex items-center gap-1.5">
                        <iconify-icon icon="${cat.icon}"></iconify-icon>
                        <span>${cat.title}</span>
                      </span>
                      <span class="text-xs font-mono font-bold app-muted">(${catNodes.length})</span>
                    </div>
                    <button
                      type="button"
                      data-host-add-node="${escapeHtml(activeTree.id)}"
                      data-host-node-cat="${cat.key}"
                      class="px-2.5 py-1 rounded-lg text-[11px] font-bold btn-gold-outline flex items-center gap-1"
                    >
                      <iconify-icon icon="game-icons:plus"></iconify-icon>
                      <span>＋ Adicionar ${cat.key === 'TALENTO' ? 'Talento' : cat.key === 'PASSIVA' ? 'Passiva' : cat.key === 'ATIVA' ? 'Ativa' : 'Suprema'}</span>
                    </button>
                  </div>

                  ${
                    catNodes.length === 0
                      ? `<div class="relative z-10 p-4 rounded-xl bg-black/30 border border-dashed app-divider-border text-center text-xs app-muted">
                          ${searchQ ? 'Nenhum nó corresponde à pesquisa nesta categoria.' : 'Nenhum nó cadastrado nesta categoria ainda.'}
                        </div>`
                      : `<div class="constellation-nodes-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5" data-skill-nodes-dropzone="${escapeHtml(activeTree.id)}">
                          ${catNodes
                            .map((node) => renderHostSkillNodeCardHtml(activeTree, node))
                            .join('')}
                        </div>`
                  }
                </div>
              `;
            })
            .join('') ||
            `<div class="p-8 rounded-2xl bg-black/30 border border-dashed app-divider-border text-center text-xs app-muted">
              Nenhuma habilidade ou talento encontrado para a pesquisa <strong>"${escapeHtml(searchQ)}"</strong>.
            </div>`}
        </div>
      </div>
    `;
  }

  function renderHostSkillNodeCardHtml(tree, node) {
    const cat = String(node.category || 'TALENTO').toUpperCase();
    const subtypeLabel = node.subtype ? ` - ${String(node.subtype).toUpperCase()}` : '';
    const badgeLabel = `[${cat}${subtypeLabel}]`;

    const effectsSummary = (node.effects || node.modifiers || [])
      .map(
        (ef) =>
          `${ef.value >= 0 ? '+' : ''}${ef.value}${ef.modifierType === 'PERCENT' ? '%' : ''} ${formatEffectTargetLabel(
            ef.targetStat
          )}`
      )
      .join(' • ');

    let costMetaHtml = '';
    if (cat === 'TALENTO') {
      const maxR = Math.max(1, Number(node.maxRanks || 1));
      const cRank = Math.max(0, Number(node.costPerRank ?? node.unlockCost ?? 1));
      costMetaHtml = `
        <span class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 font-mono font-bold text-[10px]">
          Ranks: 0/${maxR} • Custo/Nv: ${cRank} pt(s)
        </span>
      `;
    } else {
      const uCost = Math.max(0, Number(node.unlockCost ?? 1));
      const maxUpg = Math.max(0, Number(node.maxUpgrades || 0));
      const upgCost = Math.max(0, Number(node.upgradeCost || 0));
      costMetaHtml = `
        <span class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 font-mono font-bold text-[10px]">
          Liberação: ${uCost} pt(s)${maxUpg > 0 ? ` • Melhorias: 0/${maxUpg} (${upgCost} pt/melhoria)` : ''}
        </span>
      `;
    }

    const combatTagsHtml = renderSkillCombatTags(node);

    return `
      <div
        class="constellation-node-card p-3.5 flex flex-col justify-between gap-2.5 cursor-grab active:cursor-grabbing"
        draggable="true"
        data-skill-node-card="${escapeHtml(node.id)}"
        data-tree-id="${escapeHtml(tree.id)}"
        data-skill-tree-id="${escapeHtml(tree.id)}"
      >
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5 mb-0.5">
                <span class="text-[10px] font-mono font-black gold-title">${escapeHtml(badgeLabel)}</span>
                ${costMetaHtml}
              </div>
              <h4 class="font-serif-fantasy font-black text-sm app-title truncate" title="${escapeHtml(node.name)}">
                ${escapeHtml(node.name)}
              </h4>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-host-clone-node="${escapeHtml(node.id)}"
                data-host-node-tree="${escapeHtml(tree.id)}"
                class="px-2 h-7 rounded-lg btn-gold-outline flex items-center justify-center gap-1 text-[10px] font-bold"
                title="Duplicar / Clonar este Nó na mesma árvore"
              >
                <iconify-icon icon="game-icons:files"></iconify-icon>
                <span>Duplicar</span>
              </button>
              <button
                type="button"
                data-host-edit-node="${escapeHtml(node.id)}"
                data-host-node-tree="${escapeHtml(tree.id)}"
                class="w-7 h-7 rounded-lg app-icon-btn flex items-center justify-center text-xs"
                title="Editar Nó"
              >
                <iconify-icon icon="game-icons:quill-ink"></iconify-icon>
              </button>
              <button
                type="button"
                data-host-delete-node="${escapeHtml(node.id)}"
                data-host-node-tree="${escapeHtml(tree.id)}"
                class="w-7 h-7 rounded-lg app-icon-btn text-rose-400 hover:text-rose-300 flex items-center justify-center text-xs"
                title="Excluir Nó"
              >
                <iconify-icon icon="game-icons:trash-can"></iconify-icon>
              </button>
            </div>
          </div>

          ${combatTagsHtml}

          <p class="text-[11px] app-label leading-relaxed whitespace-pre-wrap">${escapeHtml(node.description || '')}</p>

          ${
            node.upgradeDescription && Number(node.maxUpgrades || 0) > 0
              ? `<div class="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                  <strong class="gold-title uppercase text-[10px] font-mono">Melhoria (+${Number(node.upgradeCost || 0)} pt):</strong> ${escapeHtml(node.upgradeDescription)}
                </div>`
              : ''
          }

          ${
            effectsSummary
              ? `<div class="px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-500/35 text-[10px] font-mono font-bold text-emerald-300 flex items-center gap-1.5">
                  <iconify-icon icon="game-icons:lightning-branches"></iconify-icon>
                  <span>${cat === 'TALENTO' ? 'Por Nível: ' : 'Efeito: '}${escapeHtml(effectsSummary)}</span>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  function renderAll() {
    renderHeaderAndSidebarBadges();
    const active = state.activeTab;
    if (active === 'overview') {
      renderOverviewTab();
    } else if (active === 'characters') {
      renderCharactersTab();
    } else if (active === 'mesa' && typeof renderMesaTab === 'function') {
      renderMesaTab();
    } else if (active === 'catalog') {
      renderCatalogTab();
    } else if (active === 'shop') {
      renderShopTab();
    } else if (active === 'bestiary') {
      renderBestiaryTab();
    } else if (active === 'pets') {
      renderPetsTab();
    } else if (active === 'quests') {
      renderQuestsTab();
    } else if (active === 'skill-trees') {
      renderSkillTreesTab();
    } else if (active === 'admin') {
      renderAdminTab();
    }
    renderBattleSidebar();
    refreshOpenModalsIfAny();
    refreshAllRemoteCursorsVisibility();
  }

  // ===========================================================================
  // Modais e Fluxos Interativos (Transições Transitions.dev — Abertura 250ms / Fechamento 150ms)
  // ===========================================================================
  const modalCloseTimers = new WeakMap();
  const modalOpenTimers = new WeakMap();

  function isModalReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function parseCssTimeMs(rawValue, fallbackMs) {
    const raw = String(rawValue || '').trim();
    if (!raw) return fallbackMs;
    const num = parseFloat(raw);
    if (!Number.isFinite(num) || num < 0) return fallbackMs;
    if (raw.endsWith('ms')) return num;
    if (raw.endsWith('s')) return num * 1000;
    return num;
  }

  function getModalOpenDurationMs() {
    if (isModalReducedMotion()) return 0;
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return 250;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--modal-open-dur');
    return parseCssTimeMs(raw, 250);
  }

  function getModalCloseDurationMs() {
    if (isModalReducedMotion()) return 0;
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return 150;
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--modal-close-dur');
    return parseCssTimeMs(raw, 150);
  }

  let topModalZIndex = 100;

  function isModalElementOpen(el) {
    return Boolean(el && !el.classList.contains('hidden') && !el.classList.contains('is-closing'));
  }

  function resetTopModalZIndexIfIdle() {
    const anyOpen = document.querySelector('.modal-backdrop:not(.hidden), #modal-image-viewer:not(.hidden)');
    if (!anyOpen) topModalZIndex = 100;
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;

    const pendingClose = modalCloseTimers.get(el);
    if (pendingClose) {
      clearTimeout(pendingClose);
      modalCloseTimers.delete(el);
    }
    const pendingOpen = modalOpenTimers.get(el);
    if (pendingOpen) {
      clearTimeout(pendingOpen);
      modalOpenTimers.delete(el);
    }

    topModalZIndex += 10;
    el.style.zIndex = String(topModalZIndex);

    if (!el.classList.contains('hidden') && el.classList.contains('is-open') && !el.classList.contains('is-closing')) {
      refreshAllRemoteCursorsVisibility();
      return;
    }

    el.classList.remove('is-open', 'is-closing');
    el.classList.remove('hidden');

    if (isModalReducedMotion()) {
      el.classList.add('is-open');
    } else {
      // Garante que o navegador aplique o estado inicial (opacity: 0, scale: 0.96) antes de animar
      void el.offsetWidth;
      el.classList.add('is-open');

      if (id === 'modal-skill-tree') {
        const openMs = getModalOpenDurationMs();
        if (openMs > 0) {
          const openTimer = setTimeout(() => {
            modalOpenTimers.delete(el);
            if (isModalElementOpen(el)) {
              if (typeof layoutSkillTreeConnectors === 'function') layoutSkillTreeConnectors();
              if (typeof positionSkillInspector === 'function') positionSkillInspector();
            }
          }, openMs + 16);
          modalOpenTimers.set(el, openTimer);
        }
      }
    }

    refreshAllRemoteCursorsVisibility();
  }

  function closeModal(id) {
    if (id === 'modal-notes') {
      if (typeof flushCurrentTabContent === 'function') flushCurrentTabContent();
      if (typeof executeNotesAutoSave === 'function') executeNotesAutoSave();
    }
    if (id === 'modal-resistances') state.activeResistanceCharId = null;
    if (id === 'modal-buffs-nerfs') {
      state.activeBuffsNerfsCharId = null;
    }
    if (id === 'modal-char-sheet') state.activeSheetCharId = null;
    if (id === 'modal-pet-sheet') state.activePetSheetId = null;
    if (id === 'modal-pet-form') state.editingPetId = null;
    if (id === 'modal-char-inventory') state.activeInventoryCharId = null;
    if (id === 'modal-skill-tree') {
      state.activeSkillTreeModalCharId = null;
      state.skillTreeSelectedNodeId = null;
      state.skillTreeDropdownOpen = false;
    }

    const el = document.getElementById(id);
    if (!el) {
      if (id === 'modal-buffs-nerfs' && typeof resetBnForm === 'function') resetBnForm();
      refreshAllRemoteCursorsVisibility();
      return;
    }

    const pendingOpen = modalOpenTimers.get(el);
    if (pendingOpen) {
      clearTimeout(pendingOpen);
      modalOpenTimers.delete(el);
    }

    if (el.classList.contains('hidden')) {
      const pendingClose = modalCloseTimers.get(el);
      if (pendingClose) {
        clearTimeout(pendingClose);
        modalCloseTimers.delete(el);
      }
      el.classList.remove('is-open', 'is-closing');
      el.style.zIndex = '';
      resetTopModalZIndexIfIdle();
      if (id === 'modal-buffs-nerfs' && typeof resetBnForm === 'function') resetBnForm();
      refreshAllRemoteCursorsVisibility();
      return;
    }

    if (el.classList.contains('is-closing')) {
      return;
    }

    const closeMs = getModalCloseDurationMs();
    if (closeMs <= 0) {
      el.classList.remove('is-open', 'is-closing');
      el.classList.add('hidden');
      el.style.zIndex = '';
      resetTopModalZIndexIfIdle();
      if (id === 'modal-buffs-nerfs' && typeof resetBnForm === 'function') resetBnForm();
      refreshAllRemoteCursorsVisibility();
      return;
    }

    el.classList.remove('is-open');
    el.classList.add('is-closing');
    refreshAllRemoteCursorsVisibility();

    const closeTimer = setTimeout(() => {
      modalCloseTimers.delete(el);
      el.classList.remove('is-closing', 'is-open');
      el.classList.add('hidden');
      el.style.zIndex = '';
      resetTopModalZIndexIfIdle();
      if (id === 'modal-buffs-nerfs' && typeof resetBnForm === 'function') resetBnForm();
      refreshAllRemoteCursorsVisibility();
    }, closeMs);
    modalCloseTimers.set(el, closeTimer);
  }

  function refreshOpenModalsIfAny() {
    const resModal = document.getElementById('modal-resistances');
    if (state.activeResistanceCharId || isModalElementOpen(resModal)) {
      const resCharId = state.activeResistanceCharId || document.getElementById('single-res-char-id')?.value;
      const char = findCombatEntityById(resCharId, state);
      if (char) {
        state.activeResistanceCharId = char.id;
        renderResistancesPanelContent(char);
      } else {
        closeModal('modal-single-resistance');
        closeModal('modal-resistances');
      }
    }
    const bnModal = document.getElementById('modal-buffs-nerfs');
    if (state.activeBuffsNerfsCharId || isModalElementOpen(bnModal)) {
      const bnCharId = state.activeBuffsNerfsCharId || document.getElementById('buffs-nerfs-char-id')?.value;
      const char = findCombatEntityById(bnCharId, state);
      if (char) {
        state.activeBuffsNerfsCharId = char.id;
        renderBuffsNerfsModalContent(char);
      } else {
        closeModal('modal-buffs-nerfs');
      }
    }
    const sheetModal = document.getElementById('modal-char-sheet');
    if (state.activeSheetCharId || isModalElementOpen(sheetModal)) {
      const sheetCharId = state.activeSheetCharId;
      const char = state.characters.find((c) => c.id === sheetCharId);
      if (char) renderCharacterSheetModalContent(char);
      else closeModal('modal-char-sheet');
    }
    const petSheetModal = document.getElementById('modal-pet-sheet');
    if (state.activePetSheetId || isModalElementOpen(petSheetModal)) {
      const petId = state.activePetSheetId;
      const pet = (state.pets || []).find((p) => p && p.id === petId);
      if (pet && typeof renderPetSheetModalContent === 'function') {
        renderPetSheetModalContent(pet);
      } else {
        closeModal('modal-pet-sheet');
      }
    }
    const petFormModal = document.getElementById('modal-pet-form');
    if (isModalElementOpen(petFormModal)) {
      const petFormId = document.getElementById('pet-form-id')?.value;
      if (petFormId && !(state.pets || []).some((p) => p && p.id === petFormId)) {
        closeModal('modal-pet-form');
      }
    }
    const invModal = document.getElementById('modal-char-inventory');
    if (state.activeInventoryCharId || isModalElementOpen(invModal)) {
      const invCharId = state.activeInventoryCharId;
      const char = state.characters.find((c) => c.id === invCharId);
      if (char) renderCharacterInventoryModalContent(char);
      else closeModal('modal-char-inventory');
    }
    const skillTreeModal = document.getElementById('modal-skill-tree');
    if (isModalElementOpen(skillTreeModal)) {
      if (typeof renderSkillTreeConstellationModal === 'function') {
        renderSkillTreeConstellationModal();
      }
    }
    const skillDetailModal = document.getElementById('modal-skill-detail');
    if (isModalElementOpen(skillDetailModal)) {
      if (typeof renderSkillDetailTreeSkillsSection === 'function') {
        renderSkillDetailTreeSkillsSection();
      }
    }
    const charFormModal = document.getElementById('modal-char-form');
    if (isModalElementOpen(charFormModal)) {
      const charFormId = document.getElementById('char-form-id')?.value;
      if (charFormId && !state.characters.some((c) => c.id === charFormId)) {
        closeModal('modal-char-form');
      }
    }
    const genSkillsModal = document.getElementById('modal-general-skills');
    if (isModalElementOpen(genSkillsModal)) {
      const genType = document.getElementById('general-skills-target-type')?.value;
      const genTargetId = document.getElementById('general-skills-target-id')?.value;
      if (genType === 'character' && genTargetId && !state.characters.some((c) => c.id === genTargetId)) {
        closeModal('modal-general-skills');
      }
    }
    const memberModal = document.getElementById('modal-member');
    if (isModalElementOpen(memberModal) && state.editingMemberId) {
      const curPresetVal = document.getElementById('member-preset-select')?.value;
      renderMemberPresetDropdown(curPresetVal);
    }
  }

  function openConfirmModal({ icon, title, message, confirmText, onConfirm }) {
    document.getElementById('confirm-modal-icon').innerHTML = icon || '<iconify-icon icon="game-icons:hazard-sign"></iconify-icon>';
    document.getElementById('confirm-modal-title').textContent = title || 'CONFIRMAR';
    document.getElementById('confirm-modal-message').textContent = message || '';
    document.getElementById('btn-confirm-ok').innerHTML = confirmText || 'Confirmar';
    state.confirmCallback = onConfirm;
    openModal('modal-confirm');
  }

