from __future__ import annotations

import copy
import math
from typing import Any, Dict, List, Optional, Tuple

# 5 Atributos Canônicos (02-ficha-e-atributos.md)
CANONICAL_ATTRIBUTES: List[str] = [
    "FORCA",
    "DESTREZA",
    "INTELIGENCIA",
    "SABEDORIA",
    "LABIA",
]

# 7 Resistências de Status Negativos do CMrpg
STATUS_RESISTANCE_TYPES: List[str] = [
    "Congelamento",
    "Choque",
    "Sangramento",
    "Chamas",
    "Veneno",
    "Atordoamento",
    "Cegueira",
]

# 7 Resistências Elementais / Tipos de Dano em Porcentagem (%)
ELEMENTAL_RESISTANCE_TYPES: Tuple[str, ...] = (
    "FISICO",
    "MAGICO",
    "PYRO",
    "CRYO",
    "ELETRICO",
    "PROFANO",
    "SACRO",
)

# 5 Tipos de Itens (03-itens-e-inventario.md)
ITEM_TYPES: List[str] = [
    "ARMADURA",
    "ARMA",
    "ACESSORIO",
    "CONSUMIVEL",
    "OUTRO",
]

# Todos os alvos válidos para o Motor de Efeitos de Itens se Equipado (ADR-007)
VALID_EFFECT_TARGETS: List[str] = [
    "VIDA",
    "ARMADURA",
    "MANA",
    "PA",
    "CAPACIDADE_PESO",
    "REGEN_VIDA",
    "REGEN_ARMADURA",
    "REGEN_MANA",
    "DEFESA",
    "ATAQUE",
    "ARCANA",
    "SANTIDADE",
    "RES_GERAL",
    "RES_FISICO",
    "RES_MAGICO",
    "RES_PYRO",
    "RES_CRYO",
    "RES_ELETRICO",
    "RES_PROFANO",
    "RES_SACRO",
    "ACUMULO_GERAL",
    "ACUMULO_CONGELAMENTO",
    "ACUMULO_CHOQUE",
    "ACUMULO_SANGRAMENTO",
    "ACUMULO_CHAMAS",
    "ACUMULO_VENENO",
    "ACUMULO_ATORDOAMENTO",
    "ACUMULO_CEGUEIRA",
    "FORCA",
    "DESTREZA",
    "INTELIGENCIA",
    "SABEDORIA",
    "LABIA",
]


def apply_rounding(value: float, rounding_mode: str = "ROUND_DOWN") -> int:
    """Aplica a estratégia de arredondamento configurada na sala (ADR-009)."""
    if abs(value - round(value)) < 1e-9:
        return int(round(value))
    if rounding_mode == "ROUND_UP":
        return int(math.ceil(value))
    return int(math.floor(value))


def get_attribute_modifier(score: int) -> int:
    """Tabela de modificadores de rolagem (02-ficha-e-atributos.md Seção 6)."""
    s = int(score)
    if s <= 1:
        return -5
    if s <= 3:
        return -3
    if s <= 5:
        return -2
    if s <= 7:
        return -1
    if s <= 9:
        return 0
    if s <= 11:
        return 1
    if s <= 13:
        return 2
    if s <= 15:
        return 3
    if s <= 17:
        return 4
    if s <= 19:
        return 5
    return 7


def get_passive_auto_success_dc(score: int) -> Optional[int]:
    """Mecânica de Sucesso Automático Passivo (02-ficha-e-atributos.md Seção 7)."""
    s = int(score)
    if s >= 19:
        return 11
    if s >= 17:
        return 8
    if s >= 15:
        return 5
    return None


def validate_point_buy(attributes: Dict[str, int]) -> Tuple[bool, str]:
    """
    Valida a distribuição de atributos Point Buy (Base 8, +17 pts = 57 pts totais, Regra do 1 Ponto).
    Retorna (valido, mensagem).
    """
    vals: List[int] = []
    for key in CANONICAL_ATTRIBUTES:
        v = int(attributes.get(key, 8))
        vals.append(v)

    if any(v < 7 for v in vals):
        return False, "Nenhum atributo pode ser menor que 7 na criação."

    reduced_count = sum(1 for v in vals if v == 7)
    if reduced_count > 1:
        return False, "Regra do 1 Ponto: no máximo 1 atributo pode ser reduzido de 8 para 7."

    max_allowed = 19 if reduced_count == 1 else 18
    if any(v > max_allowed for v in vals):
        return (
            False,
            f"Teto excedido: o valor máximo permitido nesta distribuição é {max_allowed}.",
        )

    total = sum(vals)
    if total > 57:
        return False, f"Total de pontos ({total}) excede o limite de 57 pontos."

    return True, "Distribuição válida."


def calculate_xp_required_for_level(level: int, rounding_mode: str = "ROUND_DOWN") -> int:
    """
    Calcula o XP necessário para subir do nível `level` para `level + 1` (ADR-011).
    Nível 1 -> 2 = 80 XP. Cresce +8% composto por nível.
    """
    lvl = max(1, int(level))
    req = 80
    for _ in range(1, lvl):
        req = apply_rounding(req * 1.08, rounding_mode)
    return req


def process_xp_and_level_up(
    char: Dict[str, Any],
    xp_added: int,
    rounding_mode: str = "ROUND_DOWN",
) -> int:
    """
    Adiciona XP ao personagem e processa múltiplos level-ups caso aplicável,
    concedendo +2 pontos de habilidade por nível ganho.
    Retorna quantos níveis o personagem subiu.
    """
    char["xp"] = max(0, int(char.get("xp", 0)) + int(xp_added))
    char["level"] = max(1, int(char.get("level", 1)))
    char["xpNext"] = calculate_xp_required_for_level(char["level"], rounding_mode)

    levels_gained = 0
    while char["xp"] >= char["xpNext"]:
        char["xp"] -= char["xpNext"]
        char["level"] += 1
        levels_gained += 1
        char["skillPoints"] = int(char.get("skillPoints", 0)) + 2
        char["xpNext"] = calculate_xp_required_for_level(char["level"], rounding_mode)

    return levels_gained


def compute_stat_with_modifiers(
    base_val: float,
    flat_sum: float,
    percent_sum: float,
    precedence: str = "FLAT_FIRST",
    rounding_mode: str = "ROUND_DOWN",
) -> int:
    """
    Calcula o valor final de um status aplicando bônus fixos e percentuais (ADR-009).
    FLAT_FIRST: (Base + sum(Flat)) * (1 + sum(Percent)/100)
    PERCENT_FIRST: (Base * (1 + sum(Percent)/100)) + sum(Flat)
    """
    pct_factor = 1.0 + (float(percent_sum) / 100.0)
    if precedence == "PERCENT_FIRST":
        raw_final = (float(base_val) * pct_factor) + float(flat_sum)
    else:
        raw_final = (float(base_val) + float(flat_sum)) * pct_factor
    return apply_rounding(raw_final, rounding_mode)


def extract_class_effect_slots(cls_obj: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Extrai os 2 slots de efeitos de uma Classe (com retrocompatibilidade automática do formato antigo para o Slot 1)."""
    raw_slots = cls_obj.get("classEffectsSlots")
    if isinstance(raw_slots, list) and len(raw_slots) > 0:
        slots: List[Dict[str, Any]] = []
        for idx in range(2):
            s = raw_slots[idx] if idx < len(raw_slots) and isinstance(raw_slots[idx], dict) else {}
            effs = s.get("effects") if isinstance(s.get("effects"), list) else (
                s.get("modifiers") if isinstance(s.get("modifiers"), list) else []
            )
            slots.append(
                {
                    "description": str(s.get("description") or "").strip(),
                    "effects": [e for e in effs if isinstance(e, dict)],
                }
            )
        return slots

    legacy_effs = cls_obj.get("completionEffects") if isinstance(cls_obj.get("completionEffects"), list) else (
        cls_obj.get("classEffects") if isinstance(cls_obj.get("classEffects"), list) else []
    )
    legacy_desc = str(cls_obj.get("completionDescription") or cls_obj.get("classEffectDescription") or "").strip()
    return [
        {"description": legacy_desc, "effects": [e for e in legacy_effs if isinstance(e, dict)]},
        {"description": "", "effects": []},
    ]


def compute_character_derived_stats(
    char: Dict[str, Any],
    items_catalog: List[Dict[str, Any]],
    room_settings: Dict[str, Any],
    skill_trees: Optional[List[Dict[str, Any]]] = None,
    classes_catalog: Optional[List[Dict[str, Any]]] = None,
    races_catalog: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Calcula carga (peso seletivo de itens equipados) e todos os status efetivos
    do personagem combinando base + itens equipados + buffs ativos de consumíveis +
    raça/sub-raça + classe/subclasse (efeito imediato e nós) + árvores de habilidades
    (incluindo bônus de 100% de conclusão e limite global de 3 passivas ativas).
    """
    precedence = room_settings.get("statModifierPrecedence", "FLAT_FIRST")
    rounding_mode = room_settings.get("roundingMode", "ROUND_DOWN")

    items_by_id = {it["id"]: it for it in items_catalog if isinstance(it, dict) and "id" in it}

    flat_mods: Dict[str, float] = {k: 0.0 for k in VALID_EFFECT_TARGETS}
    pct_mods: Dict[str, float] = {k: 0.0 for k in VALID_EFFECT_TARGETS}

    def _apply_eff_to_mods(eff_obj: Dict[str, Any], mult_factor: float = 1.0) -> None:
        if not isinstance(eff_obj, dict):
            return
        t_stat = eff_obj.get("targetStat") or eff_obj.get("stat")
        if t_stat == "RESISTENCIA_GERAL":
            t_stat = "RES_GERAL"
        elif t_stat == "ACUMULOS_GERAIS":
            t_stat = "ACUMULO_GERAL"
        if t_stat not in flat_mods:
            return
        try:
            val = float(eff_obj.get("value", 0)) * mult_factor
        except (ValueError, TypeError):
            val = 0.0
        m_type = str(eff_obj.get("modifierType") or eff_obj.get("mode") or "FLAT").upper()
        if m_type in ("PERCENT", "PERCENTUAL", "%"):
            pct_mods[t_stat] += val
        else:
            flat_mods[t_stat] += val

    # 1. Modificadores de Raça Base e Sub-raça
    if not char.get("isEnemy"):
        race_id = str(char.get("raceId") or "").strip()
        subrace_id = str(char.get("subraceId") or "").strip()
        races_list = [r for r in (races_catalog or []) if isinstance(r, dict)]
        base_race = next((r for r in races_list if r.get("id") == race_id and not r.get("isSubrace")), None)
        sub_race = next(
            (
                r
                for r in races_list
                if r.get("id") == subrace_id
                and bool(r.get("isSubrace"))
                and (not base_race or r.get("parentRaceId") == base_race.get("id"))
            ),
            None,
        )
        for r_obj in (base_race, sub_race):
            if not r_obj:
                continue
            for r_eff in (r_obj.get("effects") or r_obj.get("modifiers") or []):
                _apply_eff_to_mods(r_eff, 1.0)

    total_weight = 0.0
    inventory = char.get("inventory") or []

    for inv_entry in inventory:
        if not isinstance(inv_entry, dict):
            continue
        if not inv_entry.get("isEquipped"):
            continue
        if inv_entry.get("status") == "IN_ESCROW":
            continue
        item_tpl = items_by_id.get(inv_entry.get("itemId"))
        if not item_tpl:
            continue
        if item_tpl.get("equipavel", False):
            total_weight += float(item_tpl.get("peso", 0.0))
            direct_atk = float(item_tpl.get("ataque", item_tpl.get("attack", 0.0)) or 0.0)
            if direct_atk:
                flat_mods["ATAQUE"] += direct_atk
            direct_arc = float(item_tpl.get("arcana", 0.0) or 0.0)
            if direct_arc:
                flat_mods["ARCANA"] += direct_arc
            for eff in item_tpl.get("effects") or []:
                target = eff.get("targetStat")
                if target == "RESISTENCIA_GERAL":
                    target = "RES_GERAL"
                elif target == "ACUMULOS_GERAIS":
                    target = "ACUMULO_GERAL"
                if target not in flat_mods:
                    continue
                val = float(eff.get("value", 0))
                if eff.get("modifierType") == "PERCENT":
                    pct_mods[target] += val
                else:
                    flat_mods[target] += val

    # Buffs ativos de consumíveis por turno
    for buff in char.get("activeBuffs") or []:
        if not isinstance(buff, dict):
            continue
        if int(buff.get("remainingTurns", 0)) <= 0:
            continue
        for eff in buff.get("effects") or []:
            target = eff.get("targetStat")
            if target == "RESISTENCIA_GERAL":
                target = "RES_GERAL"
            elif target == "ACUMULOS_GERAIS":
                target = "ACUMULO_GERAL"
            if target not in flat_mods:
                continue
            val = float(eff.get("value", 0))
            if eff.get("modifierType") == "PERCENT":
                pct_mods[target] += val
            else:
                flat_mods[target] += val

    # Buffs e Nerfs manuais do combatente (com modificadores, permanência e toggle habilitado)
    for bn in char.get("buffsNerfs") or []:
        if not isinstance(bn, dict):
            continue
        if bn.get("enabled") is False:
            continue
        is_perm = bool(bn.get("isPermanent", False)) or bool(bn.get("permanent", False)) or bn.get("duration") is None
        dur = bn.get("duration")
        if not is_perm and dur is not None:
            try:
                if int(dur) <= 0:
                    continue
            except (ValueError, TypeError):
                pass

        for mod in bn.get("modifiers") or []:
            if not isinstance(mod, dict):
                continue
            t_stat = mod.get("targetStat") or mod.get("stat")
            if t_stat == "RESISTENCIA_GERAL":
                t_stat = "RES_GERAL"
            elif t_stat == "ACUMULOS_GERAIS":
                t_stat = "ACUMULO_GERAL"
            if t_stat not in flat_mods:
                continue
            try:
                val = float(mod.get("value", 0))
            except (ValueError, TypeError):
                val = 0.0
            m_type = str(mod.get("modifierType") or mod.get("mode") or "FLAT").upper()
            if m_type in ("PERCENT", "PERCENTUAL", "%"):
                pct_mods[t_stat] += val
            else:
                flat_mods[t_stat] += val

        if bn.get("paModifier") and not any(
            isinstance(m, dict) and (m.get("targetStat") or m.get("stat")) == "PA"
            for m in (bn.get("modifiers") or [])
        ):
            try:
                flat_mods["PA"] += float(bn["paModifier"])
            except (ValueError, TypeError):
                pass

    # Talentos legados da ficha (compatibilidade)
    for tal in char.get("talents") or []:
        if not isinstance(tal, dict):
            continue
        if tal.get("enabled") is False:
            continue
        for mod in (tal.get("modifiers") or tal.get("effects") or []):
            if not isinstance(mod, dict):
                continue
            t_stat = mod.get("targetStat") or mod.get("stat")
            if t_stat == "RESISTENCIA_GERAL":
                t_stat = "RES_GERAL"
            elif t_stat == "ACUMULOS_GERAIS":
                t_stat = "ACUMULO_GERAL"
            if t_stat not in flat_mods:
                continue
            try:
                val = float(mod.get("value", 0))
            except (ValueError, TypeError):
                val = 0.0
            m_type = str(mod.get("modifierType") or mod.get("mode") or "FLAT").upper()
            if m_type in ("PERCENT", "PERCENTUAL", "%"):
                pct_mods[t_stat] += val
            else:
                flat_mods[t_stat] += val

    # 2. Classes (2 Efeitos de Classe + Subclasse Nv. 15+ com substituição 1-por-1 e 1 nó herdado) + Árvores de Habilidades (20 pts = 100% + teto 3/3 Passivas Ativas)
    char_progress = char.get("skillTreeProgress")
    if not isinstance(char_progress, dict):
        char_progress = {}
        char["skillTreeProgress"] = char_progress

    base_cls: Optional[Dict[str, Any]] = None
    active_sub_cls: Optional[Dict[str, Any]] = None
    active_sub_cfg: Optional[Dict[str, Any]] = None

    if not char.get("isEnemy"):
        cls_list = [c for c in (classes_catalog or []) if isinstance(c, dict)]
        char_lvl = max(1, int(char.get("level", 1) or 1))
        cid = str(char.get("classId") or "").strip()
        base_cls = next((c for c in cls_list if c.get("id") == cid), None) if cid else None

        raw_cfg = char.get("subclassConfig") if isinstance(char.get("subclassConfig"), dict) else None
        scid = str((raw_cfg.get("subclassId") if raw_cfg else None) or char.get("subclassId") or "").strip()
        if char_lvl >= 15 and scid and scid != cid:
            active_sub_cls = next((c for c in cls_list if c.get("id") == scid), None)
            if active_sub_cls and isinstance(raw_cfg, dict):
                active_sub_cfg = raw_cfg

        if base_cls:
            base_slots = extract_class_effect_slots(base_cls)
            if (
                active_sub_cls is not None
                and active_sub_cfg is not None
                and active_sub_cfg.get("baseReplacedSlotIndex") in (0, 1)
                and active_sub_cfg.get("subclassSelectedSlotIndex") in (0, 1)
            ):
                rep_idx = int(active_sub_cfg["baseReplacedSlotIndex"])
                sub_idx = int(active_sub_cfg["subclassSelectedSlotIndex"])
                kept_idx = 1 - rep_idx
                sub_slots = extract_class_effect_slots(active_sub_cls)
                for c_eff in base_slots[kept_idx]["effects"]:
                    _apply_eff_to_mods(c_eff, 1.0)
                for c_eff in sub_slots[sub_idx]["effects"]:
                    _apply_eff_to_mods(c_eff, 1.0)
            else:
                for slot in base_slots:
                    for c_eff in slot["effects"]:
                        _apply_eff_to_mods(c_eff, 1.0)
        elif (
            active_sub_cls is not None
            and active_sub_cfg is not None
            and active_sub_cfg.get("baseReplacedSlotIndex") in (0, 1)
            and active_sub_cfg.get("subclassSelectedSlotIndex") in (0, 1)
        ):
            sub_slots = extract_class_effect_slots(active_sub_cls)
            for c_eff in sub_slots[int(active_sub_cfg["subclassSelectedSlotIndex"])]["effects"]:
                _apply_eff_to_mods(c_eff, 1.0)

    active_passives_applied = 0
    max_active_passives = 3

    def _process_container_nodes(container: Dict[str, Any], is_class_entity: bool = False) -> None:
        nonlocal active_passives_applied
        nodes = container.get("nodes") or []
        if not isinstance(nodes, list) or len(nodes) == 0:
            return

        spent_points = 0
        tree_completion_points_goal = 20

        for node in nodes:
            if not isinstance(node, dict):
                continue
            node_id = str(node.get("id") or "")
            if not node_id:
                continue
            cat = str(node.get("category") or "TALENTO").upper()
            n_prog = char_progress.get(node_id)
            if not isinstance(n_prog, dict):
                n_prog = {}

            if cat == "TALENTO":
                try:
                    max_ranks = max(1, int(node.get("maxRanks", 1) or 1))
                except (ValueError, TypeError):
                    max_ranks = 1
                raw_cost_per_rank = node.get("costPerRank") if node.get("costPerRank") is not None else node.get("unlockCost", 1)
                try:
                    cost_per_rank = max(0, int(round(float(raw_cost_per_rank if raw_cost_per_rank is not None else 1))))
                except (ValueError, TypeError):
                    cost_per_rank = 1
                try:
                    cur_rank = max(0, min(max_ranks, int(n_prog.get("rank", 0) or 0)))
                except (ValueError, TypeError):
                    cur_rank = 0
                unlocked = cur_rank > 0
                enabled = n_prog.get("enabled") is not False
                if unlocked:
                    spent_points += cur_rank * cost_per_rank
                mult = float(cur_rank)
            else:
                try:
                    max_upgrades = max(0, int(node.get("maxUpgrades", 0) or 0))
                except (ValueError, TypeError):
                    max_upgrades = 0
                raw_unlock_cost = node.get("unlockCost") if node.get("unlockCost") is not None else node.get("costPerRank", 1)
                try:
                    unlock_cost = max(0, int(round(float(raw_unlock_cost if raw_unlock_cost is not None else 1))))
                except (ValueError, TypeError):
                    unlock_cost = 1
                raw_upgrade_cost = node.get("upgradeCost", 1)
                try:
                    upgrade_cost = max(0, int(round(float(raw_upgrade_cost if raw_upgrade_cost is not None else 1))))
                except (ValueError, TypeError):
                    upgrade_cost = 1
                try:
                    raw_rank = int(n_prog.get("rank", 0) or 0)
                except (ValueError, TypeError):
                    raw_rank = 0
                unlocked = bool(n_prog.get("unlocked") or raw_rank > 0)
                try:
                    cur_upgrades = max(0, min(max_upgrades, int(n_prog.get("upgrades", 0) or 0))) if unlocked else 0
                except (ValueError, TypeError):
                    cur_upgrades = 0
                enabled = n_prog.get("enabled") is not False
                if unlocked:
                    spent_points += unlock_cost + (cur_upgrades * upgrade_cost)
                mult = 1.0

            if unlocked and enabled and mult > 0:
                if cat == "PASSIVA":
                    if active_passives_applied >= max_active_passives:
                        if isinstance(char_progress.get(node_id), dict):
                            char_progress[node_id]["enabled"] = False
                            char_progress[node_id]["active"] = False
                        continue
                    active_passives_applied += 1

                for eff in (node.get("effects") or node.get("modifiers") or []):
                    _apply_eff_to_mods(eff, mult)

        # Regra de Ativação de 100% por 20 pontos gastos (exclusiva para Árvores comuns; Classes já aplicam o efeito imediatamente)
        if not is_class_entity and spent_points >= tree_completion_points_goal:
            for c_eff in (container.get("completionEffects") or []):
                _apply_eff_to_mods(c_eff, 1.0)

    if base_cls:
        _process_container_nodes(base_cls, is_class_entity=True)

    # Habilidade herdada da Subclasse (1 único nó exclusivo: TALENTO, ATIVA ou PASSIVA — nunca SUPREMA)
    if active_sub_cls is not None and active_sub_cfg is not None:
        inh_node_id = str(active_sub_cfg.get("inheritedNodeId") or "").strip()
        if inh_node_id and isinstance(active_sub_cls.get("nodes"), list):
            inh_node = next(
                (
                    n
                    for n in active_sub_cls["nodes"]
                    if isinstance(n, dict)
                    and str(n.get("id") or "") == inh_node_id
                    and str(n.get("category") or "TALENTO").upper() in ("TALENTO", "ATIVA", "PASSIVA")
                ),
                None,
            )
            if inh_node:
                _process_container_nodes({"nodes": [inh_node]}, is_class_entity=True)

    for tree in (skill_trees or []):
        if isinstance(tree, dict):
            _process_container_nodes(tree, is_class_entity=False)

    base_attrs = char.get("attributes") or {}
    effective_attrs: Dict[str, Dict[str, Any]] = {}
    for attr_name in CANONICAL_ATTRIBUTES:
        b_val = int(base_attrs.get(attr_name, 8))
        eff_val = max(
            1,
            compute_stat_with_modifiers(
                b_val,
                flat_mods[attr_name],
                pct_mods[attr_name],
                precedence,
                rounding_mode,
            ),
        )
        effective_attrs[attr_name] = {
            "base": b_val,
            "effective": eff_val,
            "modifier": get_attribute_modifier(eff_val),
            "autoSuccessDc": get_passive_auto_success_dc(eff_val),
        }

    # Status vitais e de combate
    base_max_hp = int(char.get("baseMaxHp", char.get("maxHp", 80)))
    base_max_armor = int(char.get("baseMaxArmor", char.get("maxArmor", 0)))
    base_max_mana = int(char.get("baseMaxMana", char.get("maxMana", 100)))
    base_max_pa = int(char.get("baseMaxPa", char.get("maxPa", 3)))
    base_max_weight = float(char.get("baseMaxWeight", char.get("maxWeight", 27)))
    base_regen = float(char.get("baseRegen", char.get("regen", 20)))
    base_def = int(char.get("baseDefense", char.get("defense", 0)))
    base_atk = int(char.get("baseAttack", char.get("attack", 0)))
    base_arc = int(char.get("baseArcana", char.get("arcana", 0)))
    base_san = int(char.get("baseSantidade", char.get("santidade", 0)))
    base_res_dmg = float(char.get("baseResistancePercent", char.get("resistancePercent", 0)))
    base_red_dmg = float(char.get("baseDamageReductionPercent", char.get("damageReductionPercent", 0)))

    eff_max_hp = max(1, compute_stat_with_modifiers(base_max_hp, flat_mods["VIDA"], pct_mods["VIDA"], precedence, rounding_mode))
    eff_max_armor_raw = max(0, compute_stat_with_modifiers(base_max_armor, flat_mods["ARMADURA"], pct_mods["ARMADURA"], precedence, rounding_mode))
    eff_max_armor = eff_max_armor_raw

    eff_max_mana = max(0, compute_stat_with_modifiers(base_max_mana, flat_mods["MANA"], pct_mods["MANA"], precedence, rounding_mode))
    eff_max_pa = max(0, compute_stat_with_modifiers(base_max_pa, flat_mods["PA"], pct_mods["PA"], precedence, rounding_mode))
    eff_max_weight = max(0, compute_stat_with_modifiers(int(base_max_weight), flat_mods["CAPACIDADE_PESO"], pct_mods["CAPACIDADE_PESO"], precedence, rounding_mode))
    eff_regen = max(0, compute_stat_with_modifiers(base_regen, flat_mods["REGEN_MANA"], pct_mods["REGEN_MANA"], precedence, rounding_mode))
    eff_regen_vida = max(0, apply_rounding(flat_mods["REGEN_VIDA"] + (eff_max_hp * (pct_mods["REGEN_VIDA"] / 100.0)), rounding_mode))
    eff_regen_armadura = max(0, apply_rounding(flat_mods["REGEN_ARMADURA"] + (eff_max_armor * (pct_mods["REGEN_ARMADURA"] / 100.0)), rounding_mode))
    eff_def = compute_stat_with_modifiers(base_def, flat_mods["DEFESA"], pct_mods["DEFESA"], precedence, rounding_mode)
    eff_atk = compute_stat_with_modifiers(base_atk, flat_mods["ATAQUE"], pct_mods["ATAQUE"], precedence, rounding_mode)
    eff_arc = compute_stat_with_modifiers(base_arc, flat_mods["ARCANA"], pct_mods["ARCANA"], precedence, rounding_mode)
    eff_san = compute_stat_with_modifiers(base_san, flat_mods["SANTIDADE"], pct_mods["SANTIDADE"], precedence, rounding_mode)
    eff_res_dmg = max(0, min(100, apply_rounding(base_res_dmg, rounding_mode)))
    eff_red_dmg = max(0, min(100, apply_rounding(base_red_dmg, rounding_mode)))

    base_elem_res = char.get("elementalResistances") or {}
    effective_elem_res: Dict[str, float] = {}
    res_geral_bonus = float(flat_mods.get("RES_GERAL", 0.0)) + float(pct_mods.get("RES_GERAL", 0.0))
    for ek in ELEMENTAL_RESISTANCE_TYPES:
        b_er = float(base_elem_res.get(ek, 0.0))
        t_key = f"RES_{ek}"
        eff_er = b_er + float(flat_mods.get(t_key, 0.0)) + float(pct_mods.get(t_key, 0.0)) + res_geral_bonus
        effective_elem_res[ek] = int(eff_er) if eff_er.is_integer() else round(eff_er, 1)

    # Cálculo dos Limites Máximos de Acúmulos (Painel de Acúmulos / Resistências de Status)
    accumulation_stat_map = {
        "Congelamento": "ACUMULO_CONGELAMENTO",
        "Choque": "ACUMULO_CHOQUE",
        "Sangramento": "ACUMULO_SANGRAMENTO",
        "Chamas": "ACUMULO_CHAMAS",
        "Veneno": "ACUMULO_VENENO",
        "Atordoamento": "ACUMULO_ATORDOAMENTO",
        "Cegueira": "ACUMULO_CEGUEIRA",
    }
    flat_acum_geral = float(flat_mods.get("ACUMULO_GERAL", 0.0))
    pct_acum_geral = float(pct_mods.get("ACUMULO_GERAL", 0.0))

    effective_resistances: Dict[str, Dict[str, Any]] = {}
    char_resistances = char.get("resistances")
    if not isinstance(char_resistances, dict):
        char_resistances = {}
        char["resistances"] = char_resistances

    initial_resistances = (char.get("initial") or {}).get("resistances") or {}

    for r_name in STATUS_RESISTANCE_TYPES:
        cur_entry = char_resistances.get(r_name)
        if not isinstance(cur_entry, dict):
            cur_entry = {"current": 0, "max": 100}
            char_resistances[r_name] = cur_entry

        init_max = initial_resistances.get(r_name, {}).get("max")
        base_max = float(init_max if init_max is not None else (cur_entry.get("baseMax") if cur_entry.get("baseMax") is not None else (cur_entry.get("max") if cur_entry.get("max") is not None else 100.0)))
        cur_entry["baseMax"] = int(base_max)

        t_stat = accumulation_stat_map.get(r_name)
        indiv_flat = float(flat_mods.get(t_stat, 0.0)) if t_stat else 0.0
        indiv_pct = float(pct_mods.get(t_stat, 0.0)) if t_stat else 0.0
        tot_flat = flat_acum_geral + indiv_flat
        tot_pct = pct_acum_geral + indiv_pct

        eff_max = max(1, compute_stat_with_modifiers(int(base_max), tot_flat, tot_pct, precedence, rounding_mode))
        cur_val = int(cur_entry.get("current", 0))
        if cur_val > eff_max:
            cur_val = eff_max
            cur_entry["current"] = cur_val

        cur_entry["max"] = eff_max
        effective_resistances[r_name] = {
            "current": cur_val,
            "max": eff_max,
            "baseMax": int(base_max),
        }

    return {
        "totalWeight": round(total_weight, 2),
        "effectiveMaxWeight": eff_max_weight,
        "effectiveAttributes": effective_attrs,
        "effectiveElementalResistances": effective_elem_res,
        "effectiveResistances": effective_resistances,
        "effectiveMaxHp": eff_max_hp,
        "effectiveMaxArmor": eff_max_armor,
        "effectiveMaxArmorUnpenalized": eff_max_armor_raw,
        "effectiveMaxMana": eff_max_mana,
        "effectiveMaxPa": eff_max_pa,
        "effectiveRegen": eff_regen,
        "effectiveRegenVida": eff_regen_vida,
        "effectiveRegenArmadura": eff_regen_armadura,
        "effectiveDefense": eff_def,
        "effectiveAttack": eff_atk,
        "effectiveArcana": eff_arc,
        "effectiveSantidade": eff_san,
        "effectiveResistancePercent": eff_res_dmg,
        "effectiveDamageReductionPercent": eff_red_dmg,
    }


def compute_pet_derived_stats(
    pet: Dict[str, Any],
    state: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Calcula os atributos finais de um Pet combinando:
    1. Atributos base do Pet (`baseMaxHp`, `baseAttack`, `baseArcana`, `baseDefense`, `baseMaxArmor`, `baseMaxMana`, etc.)
    2. Bônus automáticos de crescimento ao estar vinculado a um personagem válido (`ownerCharId`) de nível `L >= 1`:
       - Bônus de HP Máximo: round(2.2 * L)
       - Bônus de Dano (`attack`): round(0.5 * L)
       - Bônus de Arcana (`arcana`): round(3.4 * L)
       - Bônus de Defesa (`defense`): round(0.8 * L)
    3. Modificadores de Buffs/Nerfs ativos e Habilidades (Passivas, Ativas e Supremas ilimitadas com `enabled != False`).
    Ajusta proporcionalmente `hp` quando `maxHp` muda por vínculo ou subida de nível, mantendo `hp <= maxHp` (exceto se já estiver em overflow manual explícito, ou limitando ao novo maxHp conforme a regra).
    """
    room_settings = (state or {}).get("room") or {}
    precedence = room_settings.get("statModifierPrecedence", "FLAT_FIRST")
    rounding_mode = room_settings.get("roundingMode", "ROUND_DOWN")

    owner_id = str(pet.get("ownerCharId") or "").strip()
    owner_char: Optional[Dict[str, Any]] = None
    if owner_id:
        for ch in ((state or {}).get("characters") or []):
            if isinstance(ch, dict) and not ch.get("isEnemy") and str(ch.get("id") or "").strip() == owner_id:
                owner_char = ch
                break

    if owner_char is not None:
        owner_level = max(1, int(owner_char.get("level", 1) or 1))
        growth_hp = int(round(2.2 * owner_level))
        growth_atk = int(round(0.5 * owner_level))
        growth_arc = int(round(3.4 * owner_level))
        growth_def = int(round(0.8 * owner_level))
    else:
        owner_level = 0
        growth_hp = 0
        growth_atk = 0
        growth_arc = 0
        growth_def = 0

    flat_mods: Dict[str, float] = {k: 0.0 for k in VALID_EFFECT_TARGETS}
    pct_mods: Dict[str, float] = {k: 0.0 for k in VALID_EFFECT_TARGETS}

    def _apply_eff(eff_obj: Dict[str, Any]) -> None:
        if not isinstance(eff_obj, dict):
            return
        t_stat = eff_obj.get("targetStat") or eff_obj.get("stat")
        if t_stat == "RESISTENCIA_GERAL":
            t_stat = "RES_GERAL"
        elif t_stat == "ACUMULOS_GERAIS":
            t_stat = "ACUMULO_GERAL"
        if t_stat not in flat_mods:
            return
        try:
            val = float(eff_obj.get("value", 0))
        except (ValueError, TypeError):
            val = 0.0
        m_type = str(eff_obj.get("modifierType") or eff_obj.get("mode") or "FLAT").upper()
        if m_type in ("PERCENT", "PERCENTUAL", "%"):
            pct_mods[t_stat] += val
        else:
            flat_mods[t_stat] += val

    # Buffs e Nerfs ativos do Pet
    for bn in pet.get("buffsNerfs") or []:
        if not isinstance(bn, dict):
            continue
        if bn.get("enabled") is False:
            continue
        is_perm = bool(bn.get("isPermanent", False)) or bool(bn.get("permanent", False)) or bn.get("duration") is None
        dur = bn.get("duration")
        if not is_perm and dur is not None:
            try:
                if int(dur) <= 0:
                    continue
            except (ValueError, TypeError):
                pass
        for mod in bn.get("modifiers") or []:
            _apply_eff(mod)
        if bn.get("paModifier") and not any(
            isinstance(m, dict) and (m.get("targetStat") or m.get("stat")) == "PA"
            for m in (bn.get("modifiers") or [])
        ):
            try:
                flat_mods["PA"] += float(bn["paModifier"])
            except (ValueError, TypeError):
                pass

    # Habilidades ilimitadas do Pet (passives, actives, supremes — sem limite de 3 passivas)
    for skill_list_key in ("passives", "actives", "supremes"):
        for sk in pet.get(skill_list_key) or []:
            if not isinstance(sk, dict):
                continue
            if sk.get("enabled") is False:
                continue
            for eff in (sk.get("effects") or sk.get("modifiers") or []):
                _apply_eff(eff)

    base_attrs = pet.get("attributes") or {}
    effective_attrs: Dict[str, Dict[str, Any]] = {}
    for attr_name in CANONICAL_ATTRIBUTES:
        b_val = int(base_attrs.get(attr_name, 8))
        eff_val = max(
            1,
            compute_stat_with_modifiers(
                b_val,
                flat_mods[attr_name],
                pct_mods[attr_name],
                precedence,
                rounding_mode,
            ),
        )
        effective_attrs[attr_name] = {
            "base": b_val,
            "effective": eff_val,
            "modifier": get_attribute_modifier(eff_val),
            "autoSuccessDc": get_passive_auto_success_dc(eff_val),
        }

    base_max_hp = max(1, int(pet.get("baseMaxHp", pet.get("maxHp", 60))))
    base_max_armor = max(0, int(pet.get("baseMaxArmor", pet.get("maxArmor", 0))))
    base_max_mana = max(0, int(pet.get("baseMaxMana", pet.get("maxMana", 50))))
    base_max_pa = max(0, int(pet.get("baseMaxPa", pet.get("maxPa", 2))))
    raw_regen = pet.get("baseRegen", pet.get("manaRegen", pet.get("regen", 15)))
    base_regen = float(raw_regen if raw_regen is not None else 15.0)
    base_def = int(pet.get("baseDefense", pet.get("defense", 0)))
    base_atk = int(pet.get("baseAttack", pet.get("attack", 0)))
    base_arc = int(pet.get("baseArcana", pet.get("arcana", 0)))
    base_san = int(pet.get("baseSantidade", pet.get("santidade", 0)))

    scaled_base_hp = base_max_hp + growth_hp
    scaled_base_atk = base_atk + growth_atk
    scaled_base_arc = base_arc + growth_arc
    scaled_base_def = base_def + growth_def

    eff_max_hp = max(1, compute_stat_with_modifiers(scaled_base_hp, flat_mods["VIDA"], pct_mods["VIDA"], precedence, rounding_mode))
    eff_max_armor = max(0, compute_stat_with_modifiers(base_max_armor, flat_mods["ARMADURA"], pct_mods["ARMADURA"], precedence, rounding_mode))
    eff_max_mana = max(0, compute_stat_with_modifiers(base_max_mana, flat_mods["MANA"], pct_mods["MANA"], precedence, rounding_mode))
    eff_max_pa = max(0, compute_stat_with_modifiers(base_max_pa, flat_mods["PA"], pct_mods["PA"], precedence, rounding_mode))
    eff_regen = max(0, compute_stat_with_modifiers(base_regen, flat_mods["REGEN_MANA"], pct_mods["REGEN_MANA"], precedence, rounding_mode))
    eff_regen_vida = max(0, apply_rounding(flat_mods["REGEN_VIDA"] + (eff_max_hp * (pct_mods["REGEN_VIDA"] / 100.0)), rounding_mode))
    eff_regen_armadura = max(0, apply_rounding(flat_mods["REGEN_ARMADURA"] + (eff_max_armor * (pct_mods["REGEN_ARMADURA"] / 100.0)), rounding_mode))
    eff_def = compute_stat_with_modifiers(scaled_base_def, flat_mods["DEFESA"], pct_mods["DEFESA"], precedence, rounding_mode)
    eff_atk = compute_stat_with_modifiers(scaled_base_atk, flat_mods["ATAQUE"], pct_mods["ATAQUE"], precedence, rounding_mode)
    eff_arc = compute_stat_with_modifiers(scaled_base_arc, flat_mods["ARCANA"], pct_mods["ARCANA"], precedence, rounding_mode)
    eff_san = compute_stat_with_modifiers(base_san, flat_mods["SANTIDADE"], pct_mods["SANTIDADE"], precedence, rounding_mode)

    base_elem_res = pet.get("elementalResistances") or {}
    effective_elem_res: Dict[str, float] = {}
    res_geral_bonus = float(flat_mods.get("RES_GERAL", 0.0)) + float(pct_mods.get("RES_GERAL", 0.0))
    for ek in ELEMENTAL_RESISTANCE_TYPES:
        b_er = float(base_elem_res.get(ek, 0.0))
        t_key = f"RES_{ek}"
        eff_er = b_er + float(flat_mods.get(t_key, 0.0)) + float(pct_mods.get(t_key, 0.0)) + res_geral_bonus
        effective_elem_res[ek] = int(eff_er) if eff_er.is_integer() else round(eff_er, 1)

    accumulation_stat_map = {
        "Congelamento": "ACUMULO_CONGELAMENTO",
        "Choque": "ACUMULO_CHOQUE",
        "Sangramento": "ACUMULO_SANGRAMENTO",
        "Chamas": "ACUMULO_CHAMAS",
        "Veneno": "ACUMULO_VENENO",
        "Atordoamento": "ACUMULO_ATORDOAMENTO",
        "Cegueira": "ACUMULO_CEGUEIRA",
    }
    flat_acum_geral = float(flat_mods.get("ACUMULO_GERAL", 0.0))
    pct_acum_geral = float(pct_mods.get("ACUMULO_GERAL", 0.0))

    effective_resistances: Dict[str, Dict[str, Any]] = {}
    pet_resistances = pet.get("resistances")
    if not isinstance(pet_resistances, dict):
        pet_resistances = {}
        pet["resistances"] = pet_resistances

    initial_resistances = (pet.get("initial") or {}).get("resistances") or {}
    for r_name in STATUS_RESISTANCE_TYPES:
        cur_entry = pet_resistances.get(r_name)
        if not isinstance(cur_entry, dict):
            cur_entry = {"current": 0, "max": 100}
            pet_resistances[r_name] = cur_entry
        init_max = initial_resistances.get(r_name, {}).get("max")
        base_max = float(
            init_max
            if init_max is not None
            else (
                cur_entry.get("baseMax")
                if cur_entry.get("baseMax") is not None
                else (cur_entry.get("max") if cur_entry.get("max") is not None else 100.0)
            )
        )
        cur_entry["baseMax"] = int(base_max)
        t_stat = accumulation_stat_map.get(r_name)
        indiv_flat = float(flat_mods.get(t_stat, 0.0)) if t_stat else 0.0
        indiv_pct = float(pct_mods.get(t_stat, 0.0)) if t_stat else 0.0
        eff_max = max(
            1,
            compute_stat_with_modifiers(
                int(base_max),
                flat_acum_geral + indiv_flat,
                pct_acum_geral + indiv_pct,
                precedence,
                rounding_mode,
            ),
        )
        cur_val = max(0, min(eff_max, int(cur_entry.get("current", 0))))
        cur_entry["current"] = cur_val
        cur_entry["max"] = eff_max
        effective_resistances[r_name] = {
            "current": cur_val,
            "max": eff_max,
            "baseMax": int(base_max),
        }

    # Ajuste proporcional de HP ao vincular, desvincular ou mudar nível/maxHp
    prev_max_hp = int(pet.get("_lastComputedMaxHp", pet.get("maxHp", eff_max_hp)) or eff_max_hp)
    raw_hp = pet.get("hp")
    is_dead = bool(pet.get("isDead", False))
    if raw_hp is None:
        next_hp = eff_max_hp
    else:
        cur_hp = max(0, int(raw_hp))
        if cur_hp == 0 or is_dead:
            next_hp = 0
        elif prev_max_hp > 0 and prev_max_hp != eff_max_hp:
            if cur_hp >= prev_max_hp:
                next_hp = eff_max_hp
            else:
                ratio = float(cur_hp) / float(prev_max_hp)
                next_hp = max(1, min(eff_max_hp, int(round(ratio * eff_max_hp))))
        else:
            next_hp = min(cur_hp, eff_max_hp) if not pet.get("_allowHpOverflow") else cur_hp

    pet["_lastComputedMaxHp"] = eff_max_hp
    pet["maxHp"] = eff_max_hp
    pet["hp"] = max(0, min(next_hp, eff_max_hp)) if not pet.get("_allowHpOverflow") else max(0, next_hp)
    pet["maxArmor"] = eff_max_armor
    pet["maxMana"] = eff_max_mana
    pet["maxPa"] = eff_max_pa
    pet["manaRegen"] = eff_regen
    pet["regen"] = eff_regen
    pet["defense"] = eff_def
    pet["attack"] = eff_atk
    pet["arcana"] = eff_arc
    pet["santidade"] = eff_san

    derived = {
        "ownerCharId": owner_char["id"] if owner_char else None,
        "ownerCharName": owner_char.get("name") if owner_char else None,
        "ownerLevel": owner_level,
        "growthBonus": {
            "hp": growth_hp,
            "attack": growth_atk,
            "arcana": growth_arc,
            "defense": growth_def,
        },
        "effectiveAttributes": effective_attrs,
        "effectiveElementalResistances": effective_elem_res,
        "effectiveResistances": effective_resistances,
        "effectiveMaxHp": eff_max_hp,
        "effectiveMaxArmor": eff_max_armor,
        "effectiveMaxMana": eff_max_mana,
        "effectiveMaxPa": eff_max_pa,
        "effectiveRegen": eff_regen,
        "effectiveRegenVida": eff_regen_vida,
        "effectiveRegenArmadura": eff_regen_armadura,
        "effectiveDefense": eff_def,
        "effectiveAttack": eff_atk,
        "effectiveArcana": eff_arc,
        "effectiveSantidade": eff_san,
    }
    pet["derived"] = derived
    return derived


def evaluate_damage_pipeline(
    attacker: Dict[str, Any],
    target: Dict[str, Any],
    rounding_mode: str = "ROUND_DOWN",
    is_true_damage: bool = False,
    degrade_armor_on_overload: bool = True,
) -> Dict[str, Any]:
    """
    Pipeline modular de cálculo de dano e penetrações (ADR-012 e 05-combate-e-turnos.md Seções 5 e 6).
    Ordem estrita:
    1. Dano Bruto = (DanoBase + Multiplicadores) * (1 + BonusDano%)
    2. Mitigação 1 — Defesa (com Letalidade %)
    3. Mitigação 2 — Resistência % (com Perfuração %)
    4. Mitigação 3 — Redução de Dano Final % (com Ruptura %)
    5. Arredondamento + Impacto na Armadura (com Sobrecarga) e HP.
    """
    base_damage = max(0.0, float(attacker.get("baseDamage", 0)))
    multipliers = float(attacker.get("statusMultipliers", 0))
    dmg_bonus_pct = float(attacker.get("damageBonusPercent", 0))
    lethality_pct = max(0.0, min(100.0, float(attacker.get("lethalityPercent", 0))))
    penetration_pct = max(0.0, min(100.0, float(attacker.get("penetrationPercent", 0))))
    rupture_pct = max(0.0, min(100.0, float(attacker.get("rupturePercent", 0))))

    target_def = float(target.get("defense", 0))
    target_res_pct = max(0.0, min(100.0, float(target.get("resistancePercent", 0))))
    target_red_pct = max(0.0, min(100.0, float(target.get("damageReductionPercent", 0))))
    current_armor = max(0, int(target.get("currentArmor", 0)))
    max_armor = max(0, int(target.get("maxArmor", 0)))
    current_hp = max(0, int(target.get("currentHp", 0)))

    d_base_effective = max(0.0, base_damage + multipliers)
    d_raw = d_base_effective * (1.0 + (dmg_bonus_pct / 100.0))

    if is_true_damage:
        effective_def = 0.0
        d1 = d_raw
        effective_res = 0.0
        d2 = d1
        effective_red = 0.0
        d_final_unrounded = d2
        final_damage = max(0, apply_rounding(d_final_unrounded, rounding_mode))
        next_armor = current_armor
        armor_degraded_by = 0
        next_hp = max(0, current_hp - final_damage)
    else:
        # Etapa 2: Defesa com Letalidade %
        effective_def = max(0.0, target_def * (1.0 - (lethality_pct / 100.0)))
        d1 = max(0.0, d_raw - effective_def)

        # Etapa 3: Resistência % com Perfuração %
        effective_res = max(0.0, min(100.0, target_res_pct * (1.0 - (penetration_pct / 100.0))))
        d2 = d1 * (1.0 - (effective_res / 100.0))

        # Etapa 4: Redução de Dano Final % com Ruptura %
        effective_red = max(0.0, min(100.0, target_red_pct * (1.0 - (rupture_pct / 100.0))))
        d_final_unrounded = d2 * (1.0 - (effective_red / 100.0))

        # Etapa 5: Arredondamento e absorção de Armadura
        final_damage = max(0, apply_rounding(d_final_unrounded, rounding_mode))

        if final_damage > current_armor:
            overflow_damage = final_damage - current_armor
            next_armor = 0
            armor_degraded_by = 0
            next_hp = max(0, current_hp - overflow_damage)
        else:
            next_armor = current_armor - final_damage
            armor_degraded_by = 0
            next_hp = current_hp

    return {
        "dBaseEffective": round(d_base_effective, 2),
        "dRaw": round(d_raw, 2),
        "effectiveDefense": round(effective_def, 2),
        "dAfterDefense": round(d1, 2),
        "effectiveResistancePercent": round(effective_res, 2),
        "dAfterResistance": round(d2, 2),
        "effectiveReductionPercent": round(effective_red, 2),
        "dFinalUnrounded": round(d_final_unrounded, 2),
        "finalDamage": final_damage,
        "previousArmor": current_armor,
        "nextArmor": next_armor,
        "armorDegradedBy": armor_degraded_by,
        "previousHp": current_hp,
        "nextHp": next_hp,
        "becameDead": next_hp == 0 and current_hp > 0,
    }
