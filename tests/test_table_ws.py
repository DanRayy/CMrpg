from __future__ import annotations

import copy
import json
from pathlib import Path

from fastapi.testclient import TestClient

import main
from table_engine import rects_overlap


def _setup_isolated_state(tmp_path: Path) -> Path:
    state_path = tmp_path / "test_state.json"
    sm = main.StateManager(state_path)
    # Prepare 2 player characters + 1 enemy
    sm.state["members"].extend(
        [
            {
                "id": "ip_26.99.88.77",
                "ip": "26.99.88.77",
                "name": "Jogador Um",
                "nickname": "Jogador1",
                "role": "JOGADOR",
                "characterId": "char_default_1",
                "permissions": main.default_permissions("JOGADOR_COMUM"),
            },
            {
                "id": "ip_26.99.88.78",
                "ip": "26.99.88.78",
                "name": "Jogador Dois",
                "nickname": "Jogador2",
                "role": "JOGADOR",
                "characterId": "char_default_2",
                "permissions": main.default_permissions("JOGADOR_COMUM"),
            },
        ]
    )
    for c in sm.state["characters"]:
        if c["id"] == "char_default_1":
            c["ownerMemberId"] = "ip_26.99.88.77"
            c["ownerIp"] = "26.99.88.77"
        elif c["id"] == "char_default_2":
            c["ownerMemberId"] = "ip_26.99.88.78"
            c["ownerIp"] = "26.99.88.78"

    sm.state["characters"].append(
        {
            "id": "char_enemy_test_1",
            "name": "Guardião de Cinzas (1)",
            "isEnemy": True,
            "bestiaryId": "bestiary_guardiao_cinzas",
            "ownerMemberId": "host_master",
            "ownerIp": "127.0.0.1",
            "level": 3,
            "baseMaxHp": 220,
            "maxHp": 220,
            "hp": 220,
        }
    )
    sm._recalculate_all()
    sm._save_sync()
    main.state_manager = sm
    main.ws_manager = main.ConnectionManager()
    return state_path


def _drain_until_type(ws, expected_type: str, max_msgs: int = 6) -> dict:
    for _ in range(max_msgs):
        msg = ws.receive_json()
        if msg.get("type") == expected_type:
            return msg
    raise AssertionError(f"Did not receive {expected_type}")


def test_legacy_state_migration_and_backup(tmp_path: Path) -> None:
    legacy_path = tmp_path / "legacy_state.json"
    default_data = main.build_default_campaign_state()
    default_data.pop("table", None)
    legacy_path.write_text(json.dumps(default_data, ensure_ascii=False), encoding="utf-8")

    sm = main.StateManager(legacy_path)
    bak_path = tmp_path / "legacy_state.json.pre-1.11.0.bak"
    assert bak_path.exists(), "Pre-1.11.0 backup file must be created on migration"
    assert "table" in sm.state
    assert set(sm.state["table"]["positions"].keys()) == {"char_default_1", "char_default_2"}


def test_persistence_across_restart_and_individual_views(tmp_path: Path) -> None:
    state_path = _setup_isolated_state(tmp_path)

    client_master = TestClient(main.app, client=("127.0.0.1", 51000))
    client_p1 = TestClient(main.app, client=("26.99.88.77", 51001))

    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Save distinct camera views for Master and Player 1
        ws_m.send_json({"type": "table_view", "x": -240, "y": -180, "zoom": 0.65})
        ack_m = _drain_until_type(ws_m, "table_view_saved")
        assert ack_m["view"] == {"x": -240.0, "y": -180.0, "zoom": 0.65}

        ws_p1.send_json({"type": "table_view", "x": -800, "y": -1200, "zoom": 1.15})
        ack_p1 = _drain_until_type(ws_p1, "table_view_saved")
        assert ack_p1["view"] == {"x": -800.0, "y": -1200.0, "zoom": 1.15}

        # Player 1 moves char_default_1
        ws_p1.send_json({"type": "table_move", "charId": "char_default_1", "x": 1100, "y": 2100})
        upd = _drain_until_type(ws_m, "table_update")
        assert upd["charId"] == "char_default_1"
        assert upd["position"] == {"x": 1100, "y": 2100}

    # Flush and simulate full server restart by instantiating a new StateManager from disk
    main.state_manager._save_sync()
    reloaded = main.StateManager(state_path)
    assert reloaded.state["table"]["positions"]["char_default_1"] == {"x": 1100, "y": 2100}
    assert reloaded.get_member_table_view("host_master") == {"x": -240.0, "y": -180.0, "zoom": 0.65}
    assert reloaded.get_member_table_view("ip_26.99.88.77") == {"x": -800.0, "y": -1200.0, "zoom": 1.15}
    # Player 1 disconnected, but char_default_1 is still on the table at the same spot!
    assert "char_default_1" in reloaded.state["table"]["positions"]


def test_multiplayer_permissions_and_concurrent_collisions(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)

    client_master = TestClient(main.app, client=("127.0.0.1", 52000))
    client_p1 = TestClient(main.app, client=("26.99.88.77", 52001))
    client_p2 = TestClient(main.app, client=("26.99.88.78", 52002))

    with (
        client_master.websocket_connect("/ws") as ws_m,
        client_p1.websocket_connect("/ws") as ws_p1,
        client_p2.websocket_connect("/ws") as ws_p2,
    ):
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")

        # 1. Universal drag permission: Player 1 CAN move Player 2's character
        ws_p1.send_json({
            "type": "REMOTE_CARD_DRAG",
            "cardId": "char_default_2",
            "x": 2180,
            "y": 2180,
            "user": "Jogador Um",
        })
        drag_preview = _drain_until_type(ws_m, "REMOTE_CARD_DRAG")
        assert drag_preview["cardId"] == "char_default_2"
        assert drag_preview["user"] == "Jogador Um"
        assert drag_preview["x"] == 2180
        assert drag_preview["y"] == 2180

        ws_p1.send_json({"type": "REMOTE_CARD_DROP", "cardId": "char_default_2", "x": 2200, "y": 2200})
        upd_p1_move = _drain_until_type(ws_m, "table_update")
        assert upd_p1_move["charId"] == "char_default_2"
        assert upd_p1_move["position"] == {"x": 2200, "y": 2200}
        assert main.state_manager.state["table"]["positions"]["char_default_2"] == {"x": 2200, "y": 2200}

        # 2. Universal enemy movement on Mesa: Player 1 CAN also move Enemy
        ws_p1.send_json({"type": "table_move", "charId": "char_enemy_test_1", "x": 900, "y": 400})
        upd_enemy_p1 = _drain_until_type(ws_m, "table_update")
        assert upd_enemy_p1["charId"] == "char_enemy_test_1"
        assert upd_enemy_p1["position"] == {"x": 900, "y": 400}
        assert main.state_manager.state["table"]["positions"]["char_enemy_test_1"] == {"x": 900, "y": 400}

        # 3. Master CAN move Player 2's character AND Enemy
        ws_m.send_json({"type": "table_move", "charId": "char_default_2", "x": 1800, "y": 1900})
        upd_m1 = _drain_until_type(ws_m, "table_update")
        assert upd_m1["charId"] == "char_default_2"
        assert upd_m1["position"] == {"x": 1800, "y": 1900}

        ws_m.send_json({"type": "table_move", "charId": "char_enemy_test_1", "x": 900, "y": 300})
        upd_m2 = _drain_until_type(ws_m, "table_update")
        assert upd_m2["charId"] == "char_enemy_test_1"
        assert upd_m2["position"] == {"x": 900, "y": 300}

        # 4. Concurrent moves to the exact same destination (2500, 1900):
        # Player 1 moves char_default_1 to (2500, 1900) and Player 2 moves char_default_2 to (2500, 1900)
        ws_p1.send_json({"type": "table_move", "charId": "char_default_1", "x": 2500, "y": 1900})
        ws_p2.send_json({"type": "table_move", "charId": "char_default_2", "x": 2500, "y": 1900})

        _drain_until_type(ws_m, "table_update")
        _drain_until_type(ws_m, "table_update")

        pos_1 = main.state_manager.state["table"]["positions"]["char_default_1"]
        pos_2 = main.state_manager.state["table"]["positions"]["char_default_2"]
        sz_1 = main.state_manager.state["table"]["sizes"]["char_default_1"]
        sz_2 = main.state_manager.state["table"]["sizes"]["char_default_2"]

        assert pos_1 == {"x": 2500, "y": 1900}
        assert pos_2 != {"x": 2500, "y": 1900}
        assert not rects_overlap(
            pos_1["x"], pos_1["y"], sz_1["w"], sz_1["h"],
            pos_2["x"], pos_2["y"], sz_2["w"], sz_2["h"],
        ), "Concurrent moves must never result in overlapping cards on the server"


def test_battle_activation_guards_and_region_enforcement(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)

    client_master = TestClient(main.app, client=("127.0.0.1", 53000))
    client_p1 = TestClient(main.app, client=("26.99.88.77", 53001))

    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Player 1 tries to activate battle or delete enemy via update_state -> blocked by server guard!
        forged_battle = copy.deepcopy(main.state_manager.state["battle"])
        forged_battle["isActive"] = True
        forged_chars = [c for c in main.state_manager.state["characters"] if not c.get("isEnemy")]
        ws_p1.send_json({"type": "update_state", "battle": forged_battle, "characters": forged_chars})
        sync_after_forged = _drain_until_type(ws_m, "state_sync")
        assert sync_after_forged["battle"]["isActive"] is False
        assert any(c.get("id") == "char_enemy_test_1" for c in sync_after_forged["characters"])

        # Master activates battle -> allowed, table enters battle mode
        master_battle = copy.deepcopy(main.state_manager.state["battle"])
        master_battle["isActive"] = True
        ws_m.send_json({"type": "update_state", "battle": master_battle})
        sync_battle = _drain_until_type(ws_m, "state_sync")
        assert sync_battle["table"]["battle"]["active"] is True

        # Player 1 tries to drag char_default_1 into the top enemy zone (y = 200) -> clamped to >= 1500
        ws_p1.send_json({"type": "table_move", "charId": "char_default_1", "x": 600, "y": 200})
        upd_hero = _drain_until_type(ws_m, "table_update")
        assert upd_hero["position"]["y"] >= 1500

        # Master tries to drag enemy into bottom player zone (y = 2200) -> clamped to top zone (y + h <= 1500)
        ws_m.send_json({"type": "table_move", "charId": "char_enemy_test_1", "x": 600, "y": 2200})
        upd_enemy = _drain_until_type(ws_m, "table_update")
        enemy_h = main.state_manager.state["table"]["sizes"]["char_enemy_test_1"]["h"]
        assert upd_enemy["position"]["y"] + enemy_h <= 1500


def test_undo_redo_restores_deleted_character_position_on_mesa(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 53010))

    with client_master.websocket_connect("/ws") as ws_m:
        _drain_until_type(ws_m, "state_sync")

        # Move char_default_1 to a custom position (1850, 2100)
        ws_m.send_json({"type": "table_move", "charId": "char_default_1", "x": 1850, "y": 2100})
        upd = _drain_until_type(ws_m, "table_update")
        assert upd["position"] == {"x": 1850, "y": 2100}

        # Delete char_default_1 with record_history=True
        remaining_chars = [c for c in main.state_manager.state["characters"] if c.get("id") != "char_default_1"]
        ws_m.send_json({
            "type": "update_state",
            "characters": remaining_chars,
            "record_history": True,
        })
        sync_after_del = _drain_until_type(ws_m, "state_sync")
        assert "char_default_1" not in sync_after_del["table"]["positions"]

        # Undo deletion -> char_default_1 must return at its exact previous position (1850, 2100)
        ws_m.send_json({"type": "undo"})
        sync_after_undo = _drain_until_type(ws_m, "state_sync")
        assert sync_after_undo["table"]["positions"].get("char_default_1") == {"x": 1850, "y": 2100}


def test_static_assets_and_mesa_markup(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53020))

    resp_html = client.get("/")
    assert resp_html.status_code == 200
    html = resp_html.text
    assert 'data-nav-tab="mesa"' in html
    assert 'data-nav-tab="characters"' in html
    assert 'id="tab-mesa"' in html
    assert 'id="tab-characters"' in html
    assert 'id="characters-grid"' in html
    assert 'id="modal-image-viewer"' in html
    assert 'id="mesa-viewport"' in html
    assert 'id="mesa-world"' in html
    assert 'id="mesa-tokens-layer"' in html
    assert 'js/05b-mesa-board.js' in html

    for asset in [
        "/styles.css",
        "/js/01-core-state.js",
        "/js/02-websocket-combat.js",
        "/js/03-tabs-renderers.js",
        "/js/04-modals-character-buffs.js",
        "/js/05-modals-notes-inventory-bestiary.js",
        "/js/05b-mesa-board.js",
        "/js/06-events-init.js",
    ]:
        r = client.get(asset)
        assert r.status_code == 200, f"Asset {asset} returned {r.status_code}"


def test_upload_image_and_compact_card_collision(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53030))

    # Minimal 1x1 PNG bytes
    png_1x1 = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
        b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    created_files = []
    try:
        # 1. Upload Character image (multipart)
        r_char = client.post(
            "/api/upload-image",
            data={"category": "personagens"},
            files={"file": ("cropped.png", png_1x1, "image/png")},
        )
        assert r_char.status_code == 200
        url_char = r_char.json()["url"]
        assert url_char.startswith("/static/img/fichas/personagens/char_")
        assert url_char.endswith(".png")
        disk_char = main.BASE_DIR / url_char.lstrip("/")
        assert disk_char.exists()
        created_files.append(disk_char)

        # 2. Upload Bestiary Enemy image (multipart)
        r_enemy = client.post(
            "/api/upload-image",
            data={"category": "inimigos"},
            files={"file": ("enemy.png", png_1x1, "image/png")},
        )
        assert r_enemy.status_code == 200
        url_enemy = r_enemy.json()["url"]
        disk_enemy = main.BASE_DIR / url_enemy.lstrip("/")
        created_files.append(disk_enemy)
        assert url_enemy.startswith("/static/img/fichas/inimigos/char_")
        assert disk_enemy.exists()

        # 3. Upload Catalog Item image (ARMA -> static/img/itens/armas/)
        r_item = client.post(
            "/api/upload-image",
            data={"category": "itens", "itemType": "ARMA"},
            files={"file": ("sword.png", png_1x1, "image/png")},
        )
        assert r_item.status_code == 200
        url_item = r_item.json()["url"]
        assert url_item.startswith("/static/img/itens/armas/item_")
        disk_item = main.BASE_DIR / url_item.lstrip("/")
        assert disk_item.exists()
        created_files.append(disk_item)

        # 4. Compact Mode 72x96 collision test on Mesa:
        # Place two compact cards at x=100, y=500 and x=180, y=500 (distance 80px > 72px width!)
        with client.websocket_connect("/ws") as ws_m:
            _drain_until_type(ws_m, "state_sync")
            chars = copy.deepcopy(main.state_manager.state["characters"])
            for c in chars:
                if c["id"] in ("char_default_1", "char_default_2"):
                    c["mesaCompact"] = True
                    c["isCompact"] = True
                    c["image"] = url_char
            ws_m.send_json({"type": "update_state", "characters": chars})
            sync_compact = _drain_until_type(ws_m, "state_sync")
            assert sync_compact["table"]["sizes"]["char_default_1"] == {"w": 72, "h": 96}
            assert sync_compact["table"]["sizes"]["char_default_2"] == {"w": 72, "h": 96}

            ws_m.send_json({"type": "table_move", "charId": "char_default_1", "x": 100, "y": 2200})
            upd1 = _drain_until_type(ws_m, "table_update")
            assert upd1["position"] == {"x": 100, "y": 2200}

            # Second compact card placed 80px to the right (x=180, y=2200) must NOT collide with first compact card!
            ws_m.send_json({"type": "table_move", "charId": "char_default_2", "x": 180, "y": 2200})
            upd2 = _drain_until_type(ws_m, "table_update")
            assert upd2["position"] == {"x": 180, "y": 2200}
    finally:
        for f in created_files:
            if f.exists():
                f.unlink()


def test_decoupled_mesa_compact_state_and_cards_rendering(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53040))

    with client.websocket_connect("/ws") as ws:
        _drain_until_type(ws, "state_sync")
        chars = copy.deepcopy(main.state_manager.state["characters"])
        for c in chars:
            if c["id"] == "char_default_1":
                c["mesaCompact"] = True
                c["isCompact"] = False
            elif c["id"] == "char_default_2":
                c["mesaCompact"] = False
                c["isCompact"] = True
        ws.send_json({"type": "update_state", "characters": chars})
        sync = _drain_until_type(ws, "state_sync")

        # Mesa table sizes must be strictly governed by mesaCompact:
        assert sync["table"]["sizes"]["char_default_1"] == {"w": 72, "h": 96}
        assert sync["table"]["sizes"]["char_default_2"] == {"w": 420, "h": 468}

        # Static asset query string must be v1.19.0
        resp = client.get("/")
        assert "js/01-core-state.js?v=1.19.3" in resp.text
        assert "js/03-tabs-renderers.js?v=1.19.3" in resp.text

        # Verify 03-tabs-renderers.js restricts compact mode exclusively to Mesa:
        js_resp = client.get("/js/03-tabs-renderers.js")
        assert "const forMesa = Boolean(opts && opts.forMesa);" in js_resp.text
        assert "const isCompact = forMesa &&" in js_resp.text
        assert "${forMesa ? `" in js_resp.text
        assert "<!-- Rodapé Inferior: Botão Modo Compacto (Exclusivo da Mesa) -->" in js_resp.text


def test_v1_13_2_features(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53040))

    # 1. Manual quality selector removed from index.html
    resp = client.get("/")
    assert resp.status_code == 200
    assert 'id="select-mesa-render-quality"' not in resp.text
    assert 'bg-[#0c0a08]' not in resp.text
    assert 'id="char-avatar-url"' in resp.text
    assert 'id="enemy-avatar-url"' in resp.text
    assert 'id="cat-item-avatar-url"' in resp.text

    # 2. Upload image with both cropped token and original full-res artwork
    fake_cropped = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    fake_orig = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x02\x00\x00\x00\x02\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"

    files = [
        ("file", ("token.png", fake_cropped, "image/png")),
        ("original_file", ("full_art.png", fake_orig, "image/png")),
    ]
    data = {"category": "personagens"}
    up_resp = client.post("/api/upload-image", data=data, files=files)
    assert up_resp.status_code == 200
    res_json = up_resp.json()
    assert "_token.png" in res_json["avatarUrl"]
    assert "_orig.png" in res_json["originalUrl"]
    assert res_json["url"] == res_json["avatarUrl"]

    # 3. State normalization preserves avatar and image
    with client.websocket_connect("/ws") as ws:
        _drain_until_type(ws, "state_sync")
        chars = copy.deepcopy(main.state_manager.state["characters"])
        chars[0]["image"] = res_json["originalUrl"]
        chars[0]["avatar"] = res_json["avatarUrl"]
        ws.send_json({"type": "update_state", "characters": chars})
        sync = _drain_until_type(ws, "state_sync")
        c0 = next(c for c in sync["characters"] if c["id"] == chars[0]["id"])
        assert c0["image"] == res_json["originalUrl"]
        assert c0["avatar"] == res_json["avatarUrl"]

    # 4. Custom dropdown component exists in js and css and opens upward (bottom: calc(100% + 4px))
    css_resp = client.get("/styles.css")
    assert ".fantasy-dropdown-wrapper" in css_resp.text
    assert ".fantasy-dropdown-menu" in css_resp.text
    assert "bottom: calc(100% + 4px)" in css_resp.text
    assert "#12100d" in css_resp.text
    assert "#241f18" in css_resp.text

    core_js = client.get("/js/01-core-state.js")
    assert "renderCustomModifierDropdownHtml" in core_js.text

    # Limpeza dos arquivos de teste gerados
    for key in ("avatarUrl", "originalUrl"):
        u = res_json.get(key)
        if u and u.startswith("/static/"):
            p = main.STATIC_DIR / u.replace("/static/", "")
            if p.exists():
                p.unlink()


def test_v1_13_4_turn_start_charges_and_enemy_guards(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 53020))
    client_p1 = TestClient(main.app, client=("26.88.77.66", 53021))

    # 1. HTML badge tooltip verification
    resp_html = client_master.get("/")
    assert 'title="Cargas de Combate (+1 automático no início do turno de cada jogador)"' in resp_html.text

    # 2. JS rules verification in static/js/02-websocket-combat.js
    resp_js = client_master.get("/js/02-websocket-combat.js")
    assert "+1 Carga de Batalha gerada no início do turno de ${actingChar.name}" in resp_js.text
    assert "Cargas NÃO são concedidas ao finalizar o turno" in resp_js.text

    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Cenário A: Iniciar combate com JOGADOR primeiro na fila -> charges inicia em 1
        start_battle_player_first = copy.deepcopy(main.state_manager.state["battle"])
        start_battle_player_first["isActive"] = True
        start_battle_player_first["orderIds"] = ["char_default_1", "char_enemy_test_1"]
        start_battle_player_first["currentTurnIndex"] = 0
        start_battle_player_first["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": start_battle_player_first})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["isActive"] is True
        assert sync["battle"]["charges"] == 1

        # Avançar turno para INIMIGO (index 1) -> Inimigo NÃO gera carga, mantém 1
        advance_to_enemy = copy.deepcopy(sync["battle"])
        advance_to_enemy["currentTurnIndex"] = 1
        advance_to_enemy["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": advance_to_enemy})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 1
        assert sync["battle"]["charges"] == 1

        # Se alguém tentar forjar aumento de cargas no turno de inimigo, servidor barra
        forged_enemy_charge = copy.deepcopy(sync["battle"])
        forged_enemy_charge["currentTurnIndex"] = 1
        forged_enemy_charge["charges"] = 99
        ws_p1.send_json({"type": "update_state", "battle": forged_enemy_charge})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["charges"] == 1

        # Avançar turno do INIMIGO para o JOGADOR (index 0 / rodada 2) -> Jogador ganha +1 no início do turno (Total: 2)
        advance_to_player = copy.deepcopy(sync["battle"])
        advance_to_player["currentTurnIndex"] = 0
        advance_to_player["roundNumber"] = 2
        advance_to_player["charges"] = 2
        ws_m.send_json({"type": "update_state", "battle": advance_to_player})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 0
        assert sync["battle"]["roundNumber"] == 2
        assert sync["battle"]["charges"] == 2

        # Resetar combate
        end_battle = copy.deepcopy(sync["battle"])
        end_battle["isActive"] = False
        end_battle["charges"] = 0
        ws_m.send_json({"type": "update_state", "battle": end_battle})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["isActive"] is False
        assert sync["battle"]["charges"] == 0

        # Cenário B: Iniciar combate com INIMIGO primeiro na fila -> charges inicia em 0
        start_battle_enemy_first = copy.deepcopy(sync["battle"])
        start_battle_enemy_first["isActive"] = True
        start_battle_enemy_first["orderIds"] = ["char_enemy_test_1", "char_default_1"]
        start_battle_enemy_first["currentTurnIndex"] = 0
        start_battle_enemy_first["charges"] = 0
        ws_m.send_json({"type": "update_state", "battle": start_battle_enemy_first})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["isActive"] is True
        assert sync["battle"]["charges"] == 0

        # Avançar do INIMIGO para o JOGADOR -> Jogador recebe sua primeira carga no início do turno (+1)
        first_player_turn = copy.deepcopy(sync["battle"])
        first_player_turn["currentTurnIndex"] = 1
        first_player_turn["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": first_player_turn})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 1
        assert sync["battle"]["charges"] == 1


def test_v1_13_5_navigation_presence_and_render_stability(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53030))

    # 1. HTML and assets checks
    resp_html = client.get("/")
    assert 'styles.css?v=1.19.3' in resp_html.text
    assert 'js/02-websocket-combat.js?v=1.19.3' in resp_html.text
    assert 'js/05b-mesa-board.js?v=1.19.3' in resp_html.text

    # 2. CSS Subpixel stabilization & GPU layer rules
    resp_css = client.get("/styles.css")
    assert "transform-style: preserve-3d" in resp_css.text
    assert "backface-visibility: hidden" in resp_css.text
    assert "transform: translate3d(0, 0, 0)" in resp_css.text
    assert "-webkit-transform-style: preserve-3d" in resp_css.text
    assert "-webkit-backface-visibility: hidden" in resp_css.text
    assert ".tabletop-container" in resp_css.text
    assert ".mesa-viewport" in resp_css.text

    # 3. JS zoom debounce (150ms) and no cyclic reflow loop
    resp_mesa_js = client.get("/js/05b-mesa-board.js")
    assert "debounce de 150ms" in resp_mesa_js.text
    assert "void worldEl.offsetHeight" not in resp_mesa_js.text

    # 4. JS Tab navigation and presence
    resp_combat_js = client.get("/js/02-websocket-combat.js")
    assert "bcSec.textContent = 'FICHAS'" in resp_combat_js.text
    assert "bcSec.textContent = 'MESA'" in resp_combat_js.text
    assert "location: state.activeTab === 'characters' ? 'fichas' : state.activeTab" in resp_combat_js.text
    assert "const normalizedTab = (rawTab === 'fichas' || rawTab === 'characters') ? 'characters' : (rawTab || 'overview')" in resp_combat_js.text

    # 5. WebSocket cursor_move retains fichas/characters and does not force-convert to mesa
    client_m = TestClient(main.app, client=("127.0.0.1", 53031))
    client_p = TestClient(main.app, client=("26.77.66.55", 53032))
    with client_m.websocket_connect("/ws") as ws_m, client_p.websocket_connect("/ws") as ws_p:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p, "state_sync")

        # Player moves cursor while on Fichas tab
        ws_p.send_json({
            "type": "cursor_move",
            "clientId": "client_fichas_test",
            "activeTab": "characters",
            "currentTab": "fichas",
            "location": "fichas",
            "relX": 0.5,
            "relY": 0.5,
        })
        msg = _drain_until_type(ws_m, "cursor_move")
        assert msg["activeTab"] == "characters"
        # Must not be converted to mesa on broadcast
        assert msg["activeTab"] != "mesa"


def test_cross_tab_flicker_and_sidebar_stability():
    client = TestClient(main.app)

    # 1. Sidebar containment & cursor styles
    resp_css = client.get("/styles.css")
    assert "contain: layout style" in resp_css.text
    assert "transition: transform 40ms linear" not in resp_css.text

    # 2. WebSocket cursor throttling & presence diffing
    resp_combat_js = client.get("/js/02-websocket-combat.js")
    assert "container.dataset.renderedSig === sig" in resp_combat_js.text
    assert "if (navPresenceChanged)" in resp_combat_js.text
    assert "if (!isSameTab || !isFresh)" in resp_combat_js.text

    # 3. Mesa drag/sync isolation from non-mesa tabs
    resp_mesa_js = client.get("/js/05b-mesa-board.js")
    assert "if (state.activeTab !== 'mesa') return;" in resp_mesa_js.text
    assert "renderCharactersTab" not in resp_mesa_js.text

    # 4. Fichas tab DOM signature caching
    resp_tabs_js = client.get("/js/03-tabs-renderers.js")
    assert "grid.dataset.renderedSig === sig" in resp_tabs_js.text

    # 5. LERP 60 FPS Interpolation engine on Mesa tokens and remote cursors
    assert "stepMesaInterpolations" in resp_mesa_js.text
    assert "startMesaInterpolation" in resp_mesa_js.text
    assert "requestAnimationFrame(stepMesaInterpolations)" in resp_mesa_js.text
    assert "stepRemoteCursorsInterpolations" in resp_combat_js.text
    assert "startRemoteCursorsInterpolation" in resp_combat_js.text
    assert "requestAnimationFrame(stepRemoteCursorsInterpolations)" in resp_combat_js.text
    assert ".mesa-token-remote-dragging" in resp_css.text
    assert "transition: transform 0.08s" not in resp_css.text


def test_realtime_buffs_and_debuffs_sync_without_reload(tmp_path: Path):
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53045))

    # 1. Verifica no código JS que a assinatura de renderização da aba Fichas inclui buffs/nerfs e atributos derivados
    resp_tabs_js = client.get("/js/03-tabs-renderers.js")
    assert "buildCharSignature" in resp_tabs_js.text
    assert "bnSig" in resp_tabs_js.text
    assert "resSig" in resp_tabs_js.text
    assert "elemSig" in resp_tabs_js.text
    assert "c.defense" in resp_tabs_js.text
    assert "data-buffs-sig=" in resp_tabs_js.text
    assert "modal-buffs-nerfs" in resp_tabs_js.text

    # 2. Verifica que a remoção e alteração de buffs atualizam o modal e limpam o formulário
    resp_buffs_js = client.get("/js/04-modals-character-buffs.js")
    assert "removeBuffNerf" in resp_buffs_js.text
    assert "resetBnForm" in resp_buffs_js.text
    assert "renderBuffsNerfsModalContent" in resp_buffs_js.text

    # 3. Testa ciclo WebSocket em tempo real para adição e sincronização de Buff com bônus de DEFESA
    with client.websocket_connect("/ws") as ws:
        init_data = _drain_until_type(ws, "state_sync")
        characters = init_data.get("characters") or []
        assert len(characters) > 0
        char = characters[0]
        char_id = char["id"]
        base_def = char.get("defense", 0)

        # Adiciona um Buff com +10 de Defesa
        buff = {
            "id": "bn_test_def_bonus",
            "type": "BUFF",
            "name": "Escudo Astral",
            "description": "+10 Defesa",
            "duration": 3,
            "isPermanent": False,
            "enabled": True,
            "modifiers": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 10}],
            "source": "Teste Unitário",
        }
        char.setdefault("buffsNerfs", []).append(buff)

        ws.send_json({
            "type": "update_state",
            "characters": characters,
            "record_history": True,
        })

        sync_data = _drain_until_type(ws, "state_sync")
        updated_chars = sync_data.get("characters") or []
        updated_char = next((c for c in updated_chars if c["id"] == char_id), None)
        assert updated_char is not None
        assert len(updated_char.get("buffsNerfs", [])) >= 1
        assert updated_char["defense"] == base_def + 10


def test_v1_13_8_all_32_permissions_and_skill_tree_category(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 53060))
    client_p1 = TestClient(main.app, client=("26.139.248.121", 53061))

    all_32_keys = [
        # Cat 1: Personagens & Fichas (7)
        "char_manage_own",
        "char_view_others",
        "char_create",
        "char_edit_others",
        "char_delete",
        "char_reorder",
        "char_grant_xp",
        # Cat 2: Combate, Turnos & Acúmulos (7)
        "combat_advance_own_turn",
        "combat_manage_battle",
        "combat_edit_order",
        "combat_advance_any_turn",
        "combat_manage_charges",
        "combat_apply_damage_others",
        "combat_manage_accumulations_others",
        # Cat 3: Itens, Inventário & Ouro (5)
        "inventory_view_others",
        "inventory_transfer_any",
        "inventory_edit_others",
        "item_manage_catalog",
        "gold_manage",
        # Cat 4: Loja, Mercadores & Escrow (3)
        "shop_buy_sell",
        "shop_manage_npcs",
        "shop_approve_escrow",
        # Cat 5: Bestiário & Invocação (4)
        "bestiary_view_revealed",
        "bestiary_view_hidden",
        "bestiary_manage",
        "bestiary_summon",
        # Cat 6: Missões & Sistema (5)
        "mission_accept",
        "mission_manage",
        "mission_approve",
        "system_undo_redo",
        "system_view_audit_log",
        # Cat 7: Árvore de Habilidades (1)
        "manageSkillTrees",
    ]
    assert len(all_32_keys) == 32

    # 1. Verify presets in main.py have all 32 keys and expected counts
    p_comum = main.default_permissions("JOGADOR_COMUM")
    p_sub = main.default_permissions("SUB_MESTRE")
    p_esp = main.default_permissions("ESPECTADOR")
    p_mestre = main.master_full_permissions()

    for k in all_32_keys:
        assert k in p_comum, f"Missing {k} in JOGADOR_COMUM"
        assert k in p_sub, f"Missing {k} in SUB_MESTRE"
        assert k in p_esp, f"Missing {k} in ESPECTADOR"
        assert p_mestre.get(k) is True, f"Master must have {k}=True"

    assert sum(1 for k in all_32_keys if p_comum[k]) == 12
    assert p_comum["manageSkillTrees"] is False
    assert p_sub["manageSkillTrees"] is True
    assert p_esp["manageSkillTrees"] is False

    # 2. Verify JS & HTML definitions for 7th category and non-truncated cards
    core_js = client_master.get("/js/01-core-state.js").text
    assert "id: 'skill_trees'" in core_js
    assert "title: 'Árvore de Habilidades'" in core_js
    assert "icon: 'game-icons:tree-branch'" in core_js
    assert "key: 'manageSkillTrees'" in core_js
    assert "Gerenciar Árvores de Habilidades (Controle Total)" in core_js
    assert "function canManageSkillTrees()" in core_js

    modals_js = client_master.get("/js/05-modals-notes-inventory-bestiary.js").text
    assert "break-words" in modals_js
    assert "line-clamp-2" in modals_js

    index_html = client_master.get("/").text
    assert 'id="modal-member"' in index_html
    assert "max-w-2xl" in index_html

    # 3. Verify normalize_members_list respects all 32 individual boolean toggles
    all_false_perms = {"preset": "JOGADOR_COMUM", **{k: False for k in all_32_keys}}
    norm_false = main.normalize_members_list([{"id": "ip_26.1.1.1", "ip": "26.1.1.1", "permissions": all_false_perms}])
    player_norm_f = next(m for m in norm_false if m["ip"] == "26.1.1.1")
    for k in all_32_keys:
        assert player_norm_f["permissions"][k] is False, f"{k} was not preserved as False"

    all_true_perms = {"preset": "PERSONALIZADO", **{k: True for k in all_32_keys}}
    norm_true = main.normalize_members_list([{"id": "ip_26.1.1.1", "ip": "26.1.1.1", "permissions": all_true_perms}])
    player_norm_t = next(m for m in norm_true if m["ip"] == "26.1.1.1")
    for k in all_32_keys:
        assert player_norm_t["permissions"][k] is True, f"{k} was not preserved as True"

    # 4. WebSocket end-to-end test: player blocked from skillTrees until manageSkillTrees is granted
    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Player 1 (default JOGADOR_COMUM, manageSkillTrees=False) tries to create a skill tree -> blocked!
        forged_tree = {
            "id": "tree_p1_test",
            "name": "Piromancia",
            "description": "Árvore criada por jogador",
            "hiddenForPlayers": False,
            "completionDescription": "+10 Ataque",
            "completionEffects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 10}],
            "nodes": [],
        }
        ws_p1.send_json({"type": "update_state", "skillTrees": [forged_tree]})
        sync_blocked = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        assert len(sync_blocked.get("skillTrees") or []) == 0

        # Master grants manageSkillTrees=True to Player 1's IP (26.139.248.121) and saves a custom preset
        members = copy.deepcopy(sync_blocked["members"])
        p1_mem = next(m for m in members if m.get("ip") == "26.139.248.121")
        p1_mem["nickname"] = "Nikiri Izune"
        p1_mem["permissions"]["manageSkillTrees"] = True
        p1_mem["permissions"]["preset"] = "preset_arquiteto"
        custom_presets = [
            {
                "id": "preset_arquiteto",
                "name": "Arquiteto de Árvores",
                "permissions": copy.deepcopy(p1_mem["permissions"]),
            }
        ]
        ws_m.send_json({
            "type": "update_state",
            "members": members,
            "customPermissionPresets": custom_presets,
        })
        _drain_until_type(ws_m, "state_sync")
        sync_granted = _drain_until_type(ws_p1, "state_sync")
        p1_synced = next(m for m in sync_granted["members"] if m.get("ip") == "26.139.248.121")
        assert p1_synced["permissions"]["manageSkillTrees"] is True
        assert p1_synced["permissions"]["skill_tree_manage"] is True
        assert len(sync_granted.get("customPermissionPresets") or []) == 1

        # Now Player 1 creates/edits a Skill Tree -> allowed and broadcast to everyone!
        ws_p1.send_json({"type": "update_state", "skillTrees": [forged_tree]})
        sync_created = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        assert len(sync_created.get("skillTrees") or []) == 1
        assert sync_created["skillTrees"][0]["name"] == "Piromancia"

        # Master revokes manageSkillTrees=False -> Player 1 is immediately blocked from deleting the tree
        members_revoked = copy.deepcopy(sync_created["members"])
        p1_rev = next(m for m in members_revoked if m.get("ip") == "26.139.248.121")
        p1_rev["permissions"]["manageSkillTrees"] = False
        p1_rev["permissions"]["skill_tree_manage"] = False
        ws_m.send_json({"type": "update_state", "members": members_revoked})
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        ws_p1.send_json({"type": "update_state", "skillTrees": []})
        sync_after_revoke = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        assert len(sync_after_revoke.get("skillTrees") or []) == 1


def test_v1_14_0_radial_skill_tree_modal_4_quadrants_and_core(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53070))

    # 1. Verify HTML structure for radial modal (#modal-skill-tree)
    html = client.get("/").text
    assert 'id="st-tree-dd-trigger"' in html
    assert 'id="st-tree-dd-label"' in html
    assert 'id="btn-st-modal-refund-tree"' in html
    assert 'id="skill-tree-modal-wrap"' in html
    assert 'id="st-inspector"' in html
    assert 'id="st-tooltip"' in html

    # 2. Verify CSS matte palette and radial 4-quadrant classes
    css = client.get("/styles.css").text
    for cls in [
        ".sk-shell",
        ".sk-dd-trigger",
        ".sk-dd-menu",
        ".sk-stage",
        ".sk-quad-passiva",
        ".sk-quad-talento",
        ".sk-quad-ativa",
        ".sk-quad-suprema",
        ".sk-core-medallion",
        ".sk-ring-progress",
        ".sk-core-effect",
        ".sk-inspector",
        ".sk-tooltip",
        "#131b24",
        "#1f1a12",
        "#1b1424",
        "#241315",
    ]:
        assert cls in css, f"Missing {cls} in styles.css"

    # 3. Verify JS radial rendering & inspection functions in 04-modals-character-buffs.js
    js_04 = client.get("/js/04-modals-character-buffs.js").text
    for fn in [
        "SK_QUADRANTS",
        "skRenderQuadrantHtml",
        "skRenderCoreHtml",
        "skRenderInspectorHtml",
        "positionSkillInspector",
        "layoutSkillTreeConnectors",
        "handleRefundWholeSkillTree",
    ]:
        assert fn in js_04, f"Missing {fn} in 04-modals-character-buffs.js"


def test_v1_15_0_charges_classes_subclasses_and_races(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53090))

    # 1. Verify HTML & JS fields for Cargas on Supremas, Classes/Subclasses, and Races/Sub-races
    html = client.get("/").text
    for elem_id in [
        'id="sn-charges-field-wrap"',
        'id="sn-form-charges"',
        'id="char-race-select"',
        'id="char-subrace-select"',
        'id="char-class-select"',
        'id="char-subclass-select"',
        'id="char-subclass-lock-hint"',
        'id="st-form-class-slots-section"',
        'id="modal-subclass-config"',
        'id="modal-race-form"',
        'id="host-progression-subtabs"',
    ]:
        assert elem_id in html, f"Missing {elem_id} in index.html"
    assert 'id="st-form-is-subclass"' not in html

    # 2. Verify the 5 default seeded races in state_sync and their modifiers / bonusSkillPoints
    with client.websocket_connect("/ws") as ws:
        init_sync = _drain_until_type(ws, "state_sync")
        races = init_sync.get("races") or []
        race_ids = {r["id"] for r in races}
        assert {"race_dragao", "race_humano", "race_elfo", "race_orc", "race_xituiara"}.issubset(race_ids)

        # Create a Base Class, two Subclasses (Level 15+), a Skill Tree with SUPREMA charges, and a Sub-race
        classes_payload = [
            {
                "id": "class_guerreiro",
                "name": "Guerreiro",
                "description": "Combatente de linha de frente.",
                "classEffectsSlots": [
                    {
                        "description": "+20 Vida Máxima.",
                        "effects": [{"targetStat": "VIDA", "modifierType": "FLAT", "value": 20}],
                    },
                    {
                        "description": "+5 Ataque.",
                        "effects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 5}],
                    },
                ],
                "nodes": [
                    {
                        "id": "node_cls_passiva_1",
                        "category": "PASSIVA",
                        "name": "Postura de Ferro",
                        "unlockCost": 2,
                        "effects": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 4}],
                    },
                    {
                        "id": "node_cls_suprema_1",
                        "category": "SUPREMA",
                        "name": "Fúria Titânica",
                        "unlockCost": 4,
                        "charges": "2 cargas",
                        "effects": [],
                    },
                ],
            },
            {
                "id": "subclass_paladino",
                "name": "Paladino",
                "description": "Classe sagrada.",
                "classEffectsSlots": [
                    {
                        "description": "+15 Santidade.",
                        "effects": [{"targetStat": "SANTIDADE", "modifierType": "FLAT", "value": 15}],
                    },
                    {
                        "description": "+10 Defesa.",
                        "effects": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 10}],
                    },
                ],
                "nodes": [
                    {
                        "id": "node_sub_passiva_1",
                        "category": "PASSIVA",
                        "name": "Aura Sagrada",
                        "unlockCost": 3,
                        "effects": [{"targetStat": "ARMADURA", "modifierType": "FLAT", "value": 30}],
                    },
                    {
                        "id": "node_sub_passiva_2",
                        "category": "PASSIVA",
                        "name": "Bastião Divino",
                        "unlockCost": 3,
                        "effects": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 6}],
                    },
                ],
            },
        ]

        trees_payload = [
            {
                "id": "tree_teste_passivas",
                "name": "Mestre de Armas",
                "completionEffects": [
                    {"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 50},
                ],
                "nodes": [
                    {
                        "id": "node_tree_passiva_1",
                        "category": "PASSIVA",
                        "name": "Lâmina Afiada",
                        "unlockCost": 2,
                        "effects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 3}],
                    },
                    {
                        "id": "node_tree_passiva_2",
                        "category": "PASSIVA",
                        "name": "Contra-Ataque",
                        "unlockCost": 2,
                        "effects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 3}],
                    },
                ],
            }
        ]

        # Test Humano (+8 bonusSkillPoints) + Base Class immediate effect (without 100% of nodes) + Level < 15 Subclass lock
        chars = copy.deepcopy(init_sync["characters"])
        c1 = chars[0]
        c1["level"] = 10
        c1["skillPoints"] = 0
        c1["appliedRaceBonusPoints"] = 0
        c1["raceId"] = "race_humano"
        c1["classId"] = "class_guerreiro"
        c1["subclassId"] = "subclass_paladino"  # Level 10 (< 15), so Subclass effect must NOT apply yet!
        c1["baseMaxHp"] = 100
        c1["baseAttack"] = 10
        c1["baseSantidade"] = 0

        # Test Dragão (+1 FORCA, +5 MANA, +8% RES_FISICO) on c2 at Level 15 (Subclass unlocked with 1-for-1 swap + 1 inherited node!)
        c2 = chars[1]
        c2["level"] = 15
        c2["raceId"] = "race_dragao"
        c2["classId"] = "class_guerreiro"
        c2["subclassId"] = "subclass_paladino"
        c2["subclassConfig"] = {
            "subclassId": "subclass_paladino",
            "baseReplacedSlotIndex": 1,  # Replaces Guerreiro Slot 2 (+5 ATAQUE)
            "subclassSelectedSlotIndex": 0,  # Activates Paladino Slot 1 (+15 SANTIDADE)
            "inheritedNodeId": "node_sub_passiva_1",
        }
        c2["baseMaxMana"] = 100
        c2["baseSantidade"] = 5
        c2["attributes"]["FORCA"] = 10
        c2["elementalResistances"]["FISICO"] = 10
        # Enable 4 passives across Base Class (1) + Inherited Subclass Node (1) + Skill Tree (2) -> unified 3/3 limit caps active passives at 3!
        c2["skillTreeProgress"] = {
            "node_cls_passiva_1": {"unlocked": True, "upgrades": 0, "enabled": True},
            "node_sub_passiva_1": {"unlocked": True, "upgrades": 0, "enabled": True},
            "node_tree_passiva_1": {"unlocked": True, "upgrades": 0, "enabled": True},
            "node_tree_passiva_2": {"unlocked": True, "upgrades": 0, "enabled": True},
        }

        ws.send_json(
            {
                "type": "update_state",
                "classes": classes_payload,
                "skillTrees": trees_payload,
                "characters": chars,
            }
        )
        sync = _drain_until_type(ws, "state_sync")

        # Verify charges preserved on SUPREMA node
        synced_cls = next(c for c in sync["classes"] if c["id"] == "class_guerreiro")
        sup_node = next(n for n in synced_cls["nodes"] if n["id"] == "node_cls_suprema_1")
        assert sup_node["charges"] == "2 cargas"

        # Verify c1 (Humano, Level 10, Guerreiro):
        # - Granted +8 skillPoints from Humano
        # - Base Class Guerreiro effect (+20 HP, +5 Attack) applied immediately even with 0% nodes unlocked
        # - Subclass Paladino (+15 Santidade) NOT applied because level 10 < 15
        sc1 = next(c for c in sync["characters"] if c["id"] == c1["id"])
        assert sc1["skillPoints"] == 8
        assert sc1["appliedRaceBonusPoints"] == 8
        assert sc1["maxHp"] == 120
        assert sc1["attack"] == 15
        assert sc1["santidade"] == 0

        # Verify c2 (Dragão, Level 15, Guerreiro + Paladino):
        # - Dragão: FORCA 10 -> 11, MANA 100 -> 105, RES_FISICO 10 -> 18
        # - Subclass Paladino (+15 Santidade) active at Level 15: Santidade 5 -> 20
        # - Unified 3/3 active passives limit enforced across Class + Subclass + Skill Tree
        sc2 = next(c for c in sync["characters"] if c["id"] == c2["id"])
        assert sc2["derived"]["effectiveAttributes"]["FORCA"]["effective"] == 11
        assert sc2["maxMana"] == 105
        assert sc2["derived"]["effectiveElementalResistances"]["FISICO"] == 18
        assert sc2["santidade"] == 20
        assert sc2["skillTreeProgress"]["node_tree_passiva_2"]["enabled"] is False


def test_enemy_multiple_turns_per_round(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 53040))
    client_p1 = TestClient(main.app, client=("26.1.1.2", 53041))

    # 1. HTML validation: Form enemy has turns-input, Form character does not
    resp_html = client_master.get("/")
    assert 'id="enemy-turns-input"' in resp_html.text
    assert 'Turnos / Rodada' in resp_html.text
    # Ensure modal-char-form does NOT have turnsPerRound or enemy-turns-input
    assert 'id="form-character"' in resp_html.text
    char_form_section = resp_html.text.split('id="form-character"')[1].split('</form>')[0]
    assert 'enemy-turns-input' not in char_form_section
    assert 'Turnos / Rodada' not in char_form_section

    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # 2. Add an enemy with 2 turns per round to bestiary
        new_boss = {
            "id": "bestiary_boss_hydra",
            "name": "Hidra Anfíbia",
            "level": 5,
            "turnsPerRound": 2,
            "maxHp": 300,
            "maxArmor": 50,
            "maxMana": 100,
            "regen": 15,
            "defense": 10,
            "attack": 22,
            "arcana": 0,
            "santidade": 0,
            "reveladoParaJogadores": True,
            "generalSkills": "Ataque Múltiplo de Cabeças",
            "attributes": {"FORCA": 18, "DESTREZA": 12, "INTELIGENCIA": 8, "SABEDORIA": 10, "LABIA": 4},
            "resistances": {
                "congelamento": {"current": 0, "max": 100},
                "choque": {"current": 0, "max": 100},
                "sangramento": {"current": 0, "max": 100},
                "chamas": {"current": 0, "max": 50},
                "veneno": {"current": 0, "max": 150},
                "atordoamento": {"current": 0, "max": 100},
                "cegueira": {"current": 0, "max": 100},
            },
            "elementalResistances": {"FISICO": 10, "MAGICO": 0, "PYRO": -20, "CRYO": 10, "ELETRICO": 0, "PROFANO": 0, "SACRO": 0},
        }

        updated_bestiary = list(main.state_manager.state.get("bestiary", [])) + [new_boss]
        ws_m.send_json({"type": "update_state", "bestiary": updated_bestiary})
        sync = _drain_until_type(ws_m, "state_sync")
        saved_boss = next(b for b in sync["bestiary"] if b["id"] == "bestiary_boss_hydra")
        assert saved_boss["turnsPerRound"] == 2

        # 3. Spawn enemy instance on table
        boss_inst = {
            "id": "char_enemy_hydra_1",
            "name": "Hidra Anfíbia (1)",
            "isEnemy": True,
            "bestiaryId": "bestiary_boss_hydra",
            "turnsPerRound": 2,
            "level": 5,
            "maxHp": 300,
            "hp": 300,
            "baseMaxHp": 300,
            "maxArmor": 50,
            "armor": 50,
            "baseMaxArmor": 50,
            "maxMana": 100,
            "mana": 100,
            "baseMaxMana": 100,
            "defense": 10,
            "attack": 22,
            "regen": 15,
            "reveladoParaJogadores": True,
            "ownerMemberId": "host_master",
            "ownerIp": "127.0.0.1",
            "isDead": False,
            "inventory": [],
            "attributes": {"FORCA": 18, "DESTREZA": 12, "INTELIGENCIA": 8, "SABEDORIA": 10, "LABIA": 4},
        }
        chars = list(main.state_manager.state.get("characters", [])) + [boss_inst]
        ws_m.send_json({"type": "update_state", "characters": chars})
        sync = _drain_until_type(ws_m, "state_sync")
        synced_enemy = next(c for c in sync["characters"] if c["id"] == "char_enemy_hydra_1")
        assert synced_enemy["isEnemy"] is True
        assert synced_enemy["turnsPerRound"] == 2

        # Regular player character must NOT have turnsPerRound
        player_char = next(c for c in sync["characters"] if c["id"] == "char_default_1")
        assert player_char.get("isEnemy") is not True
        assert "turnsPerRound" not in player_char

        # 4. Combat with Multi-Turn Enemy:
        # Queue: Hero ("char_default_1") -> Boss Turn 1 ("char_enemy_hydra_1") -> Boss Turn 2 ("char_enemy_hydra_1")
        battle_state = copy.deepcopy(main.state_manager.state["battle"])
        battle_state["isActive"] = True
        battle_state["orderIds"] = ["char_default_1", "char_enemy_hydra_1", "char_enemy_hydra_1"]
        battle_state["currentTurnIndex"] = 0
        battle_state["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": battle_state})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["isActive"] is True
        assert sync["battle"]["charges"] == 1
        assert sync["battle"]["currentTurnIndex"] == 0

        # Advance to Boss Turn 1 (index 1) -> Enemy turn: charges remain 1 (no charge generated by enemy)
        adv1 = copy.deepcopy(sync["battle"])
        adv1["currentTurnIndex"] = 1
        adv1["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": adv1})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 1
        assert sync["battle"]["charges"] == 1

        # Advance to Boss Turn 2 (index 2) -> Enemy turn: charges remain 1
        adv2 = copy.deepcopy(sync["battle"])
        adv2["currentTurnIndex"] = 2
        adv2["charges"] = 1
        ws_m.send_json({"type": "update_state", "battle": adv2})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 2
        assert sync["battle"]["charges"] == 1

        # Advance to Hero (index 0, Round 2) -> Player turn generates +1 charge (Total: 2)
        adv3 = copy.deepcopy(sync["battle"])
        adv3["currentTurnIndex"] = 0
        adv3["roundNumber"] = 2
        adv3["charges"] = 2
        ws_m.send_json({"type": "update_state", "battle": adv3})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["currentTurnIndex"] == 0
        assert sync["battle"]["roundNumber"] == 2
        assert sync["battle"]["charges"] == 2

        # Reset battle
        end_b = copy.deepcopy(sync["battle"])
        end_b["isActive"] = False
        end_b["charges"] = 0
        ws_m.send_json({"type": "update_state", "battle": end_b})
        sync = _drain_until_type(ws_m, "state_sync")
        assert sync["battle"]["isActive"] is False


def test_audio_files_presence() -> None:
    sound_dir = Path("static") / "sounds"
    assert sound_dir.is_dir()
    expected_files = ["buy_item.mp3", "equip_item.mp3", "move_item_to_player.mp3", "ui_hover_sound.mp3"]
    for fname in expected_files:
        fpath = sound_dir / fname
        assert fpath.is_file(), f"Arquivo de áudio {fname} não encontrado em {sound_dir}"
        assert fpath.stat().st_size > 1000, f"Arquivo de áudio {fname} está vazio ou corrompido"


def test_subclass_inheritance_mechanics() -> None:
    from rules_engine import compute_character_derived_stats

    cls_guerreiro = {
        "id": "cls_guerreiro",
        "name": "Guerreiro",
        "isClassEntity": True,
        "classEffectsSlots": [
            {
                "description": "+4 Força",
                "effects": [{"targetStat": "FORCA", "modifierType": "FLAT", "value": 4}],
            },
            {
                "description": "+10 Defesa",
                "effects": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 10}],
            },
        ],
        "nodes": [],
    }
    cls_mago = {
        "id": "cls_mago",
        "name": "Mago",
        "isClassEntity": True,
        "classEffectsSlots": [
            {
                "description": "+6 Inteligência",
                "effects": [{"targetStat": "INTELIGENCIA", "modifierType": "FLAT", "value": 6}],
            },
            {
                "description": "+25% Mana",
                "effects": [{"targetStat": "MANA", "modifierType": "PERCENT", "value": 25}],
            },
        ],
        "nodes": [
            {
                "id": "node_mago_arcana",
                "name": "Fluxo Etéreo",
                "category": "PASSIVA",
                "unlockCost": 2,
                "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 8}],
            },
            {
                "id": "node_mago_outro",
                "name": "Mente Oculta",
                "category": "TALENTO",
                "maxRanks": 3,
                "costPerRank": 1,
                "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 99}],
            },
            {
                "id": "node_mago_suprema",
                "name": "Apocalipse Arcano",
                "category": "SUPREMA",
                "unlockCost": 5,
                "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 500}],
            },
        ],
    }

    classes_catalog = [cls_guerreiro, cls_mago]

    char = {
        "id": "char_dan",
        "name": "Dan",
        "level": 15,
        "classId": "cls_guerreiro",
        "subclassId": None,
        "subclassConfig": None,
        "baseDefense": 5,
        "attributes": {"FORCA": 10, "DESTREZA": 10, "INTELIGENCIA": 10, "SABEDORIA": 10, "LABIA": 10},
        "inventory": [],
        "skillPoints": 5,
        "skillTreeProgress": {},
    }

    # 1. Sem subclasse: ambos os efeitos (Slot 1 +4 FORCA e Slot 2 +10 DEFESA) da Classe Base ficam ativos
    d1 = compute_character_derived_stats(char, [], {}, classes_catalog=classes_catalog)
    assert d1["effectiveAttributes"]["FORCA"]["effective"] == 14
    assert d1["effectiveDefense"] == 15
    assert d1["effectiveAttributes"]["INTELIGENCIA"]["effective"] == 10

    # 2. Configura Subclasse Mago (Nv. 15): substitui Efeito 1 de Guerreiro (+4 FORCA) pelo Efeito 1 de Mago (+6 INT),
    #    mantendo Efeito 2 de Guerreiro (+10 DEFESA), e herda exclusivamente node_mago_arcana.
    #    Mesmo se node_mago_outro estiver em skillTreeProgress, NÃO deve aplicar porque não é o nó herdado!
    char["subclassId"] = "cls_mago"
    char["subclassConfig"] = {
        "subclassId": "cls_mago",
        "baseReplacedSlotIndex": 0,
        "subclassSelectedSlotIndex": 0,
        "inheritedNodeId": "node_mago_arcana",
    }
    char["skillTreeProgress"]["node_mago_arcana"] = {"unlocked": True, "enabled": True}
    char["skillTreeProgress"]["node_mago_outro"] = {"rank": 3, "enabled": True}

    d2 = compute_character_derived_stats(char, [], {}, classes_catalog=classes_catalog)
    assert d2["effectiveAttributes"]["FORCA"]["effective"] == 10  # Slot 1 substituído
    assert d2["effectiveDefense"] == 15  # Slot 2 mantido
    assert d2["effectiveAttributes"]["INTELIGENCIA"]["effective"] == 16  # Slot 1 do Mago aplicado
    assert d2.get("effectiveArcana") == 8  # Apenas o 1 nó herdado aplicado (node_mago_outro ignorado!)

    # 3. SUPREMA nunca pode ser herdada como nó de subclasse
    char["subclassConfig"]["inheritedNodeId"] = "node_mago_suprema"
    char["skillTreeProgress"]["node_mago_suprema"] = {"unlocked": True, "enabled": True}
    d_sup = compute_character_derived_stats(char, [], {}, classes_catalog=classes_catalog)
    assert d_sup.get("effectiveArcana") == 0

    # 4. Remoção da Subclasse restaura ambos os efeitos originais da Classe Base
    char["subclassId"] = None
    char["subclassConfig"] = None
    char["skillTreeProgress"] = {}
    d3 = compute_character_derived_stats(char, [], {}, classes_catalog=classes_catalog)
    assert d3["effectiveAttributes"]["FORCA"]["effective"] == 14
    assert d3["effectiveDefense"] == 15
    assert d3["effectiveAttributes"]["INTELIGENCIA"]["effective"] == 10
    assert d3.get("effectiveArcana") == 0


def test_shop_purchase_proposals_flow(tmp_path: Path) -> None:
    state_path = _setup_isolated_state(tmp_path)
    client = TestClient(main.app)

    with client.websocket_connect("/ws?memberId=host_master") as ws_m:
        init_m = _drain_until_type(ws_m, "state_sync")
        assert "purchaseProposals" in init_m

        # Add a merchant stock item to test proposal
        test_npc = {
            "id": "npc_mercador_teste",
            "name": "Mercador de Teste",
            "stock": [{"itemId": "item_anel_rubi", "infinite": False, "quantity": 5}],
        }
        test_char = init_m["characters"][0]
        char_id = test_char["id"]
        # Give character 500 gold (and disable shared wallet for character gold testing)
        room_conf = copy.deepcopy(init_m["room"])
        room_conf["isSharedWallet"] = False

        chars = copy.deepcopy(init_m["characters"])
        for c in chars:
            if c["id"] == char_id:
                c["gold"] = 500

        npcs = copy.deepcopy(init_m.get("npcs", [])) + [test_npc]

        # 1. Create a purchase proposal for 2x anel de rubi for 200 gold
        proposal = {
            "id": "prop_test_1",
            "charId": char_id,
            "charName": test_char["name"],
            "merchantId": "npc_mercador_teste",
            "merchantName": "Mercador de Teste",
            "itemId": "item_anel_rubi",
            "itemName": "Anel de Rubi",
            "originalUnitPrice": 150,
            "quantity": 2,
            "proposedGold": 200,
            "message": "Pechincha de teste",
            "status": "PENDENTE",
            "createdAt": 1700000000,
        }

        ws_m.send_json({
            "type": "update_state",
            "room": room_conf,
            "characters": chars,
            "npcs": npcs,
            "purchaseProposals": [proposal],
        })
        sync = _drain_until_type(ws_m, "state_sync")
        assert len(sync["purchaseProposals"]) == 1
        assert sync["purchaseProposals"][0]["status"] == "PENDENTE"

        # 2. Master accepts proposal: deduct 200 gold, grant 2x item, reduce stock from 5 to 3, set status ACEITA
        chars_updated = copy.deepcopy(sync["characters"])
        buyer = next(c for c in chars_updated if c["id"] == char_id)
        buyer["gold"] -= 200
        buyer.setdefault("inventory", []).append({
            "id": "inv_test_anel",
            "itemId": "item_anel_rubi",
            "quantity": 2,
            "isEquipped": False,
            "status": "IN_INVENTORY",
        })

        npcs_updated = copy.deepcopy(sync["npcs"])
        npc_obj = next(n for n in npcs_updated if n["id"] == "npc_mercador_teste")
        stock_obj = next(s for s in npc_obj["stock"] if s["itemId"] == "item_anel_rubi")
        stock_obj["quantity"] = 3

        proposals_updated = copy.deepcopy(sync["purchaseProposals"])
        proposals_updated[0]["status"] = "ACEITA"

        ws_m.send_json({
            "type": "update_state",
            "characters": chars_updated,
            "npcs": npcs_updated,
            "purchaseProposals": proposals_updated,
        })
        sync_after = _drain_until_type(ws_m, "state_sync")

        b_after = next(c for c in sync_after["characters"] if c["id"] == char_id)
        assert b_after["gold"] == 300
        # Verify item added in inventory
        anel_items = [i for i in b_after["inventory"] if i["itemId"] == "item_anel_rubi"]
        assert len(anel_items) > 0
        assert sum(int(i.get("quantity", 1)) for i in anel_items) == 2

        # Verify stock decreased
        n_after = next(n for n in sync_after["npcs"] if n["id"] == "npc_mercador_teste")
        s_after = next(s for s in n_after["stock"] if s["itemId"] == "item_anel_rubi")
        assert s_after["quantity"] == 3

        # Verify proposal marked ACEITA
        assert sync_after["purchaseProposals"][0]["status"] == "ACEITA"


def test_v1_16_1_preferences_audio_and_shop_buttons(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53045))

    # 1. FastAPI app version check
    assert main.app.version == "1.19.3"

    # 2. HTML elements check
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.text

    # Header Preferences button with gear icon
    assert 'id="btn-open-preferences"' in html
    assert 'lucide:settings' in html

    # Shop buttons with rounded-lg
    assert 'id="btn-open-purchase-proposals"' in html
    assert 'class="app-secondary-btn rounded-lg px-3.5 py-2' in html

    # Modal Preferences structure
    assert 'id="modal-preferences"' in html
    assert 'PREFERÊNCIAS &amp; ÁUDIO' in html
    assert 'id="pref-notifications-toggle"' in html
    assert 'id="pref-volume-master"' in html
    assert 'id="pref-volume-master-val"' in html
    assert 'id="pref-volume-buy"' in html
    assert 'id="pref-volume-equip"' in html
    assert 'id="pref-volume-move"' in html
    assert 'id="pref-volume-hover"' in html
    assert 'data-test-sound="buy"' in html
    assert 'data-test-sound="equip"' in html
    assert 'data-test-sound="move"' in html
    assert 'data-test-sound="hover"' in html
    assert 'id="btn-pref-reset-defaults"' in html
    assert 'Restaurar Padrão (25%)' in html

    # 3. Check 03-tabs-renderers.js for rounded-lg on shop proposal button
    resp_js3 = client.get("/js/03-tabs-renderers.js")
    assert resp_js3.status_code == 200
    assert 'data-propose-buy' in resp_js3.text
    assert 'class="app-secondary-btn rounded-lg py-2 px-2.5' in resp_js3.text

    # 4. Check 01-core-state.js for audio preferences logic
    resp_js1 = client.get("/js/01-core-state.js")
    assert resp_js1.status_code == 200
    assert 'cmrpg_audio_preferences_v1' in resp_js1.text
    assert 'getEffectiveVolume' in resp_js1.text
    assert 'resetDefaults' in resp_js1.text
    assert 'openPreferencesModal' in resp_js1.text


def test_v1_16_2_character_card_redesign(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53046))

    assert main.app.version == "1.19.3"

    resp_js3 = client.get("/js/03-tabs-renderers.js")
    assert resp_js3.status_code == 200
    js3 = resp_js3.text

    # Header: level badge, unified subtitle, icon dock, full-width XP bar
    assert "char-card-level-badge" in js3
    assert "char-card-icon-dock" in js3
    assert "EXPERIÊNCIA" in js3

    # Tactical box: PA, DEF, Skill points, 3-col grid (ATAQUE/ARCANA, REGEN, CARGA) + accumulations inside
    assert "char-tactical-box" in js3
    assert "char-tactical-cell" in js3
    assert "REGEN" in js3
    assert "CARGA" in js3

    # Bottom 6 action buttons in 3x2 grid with matte finish and icons on left
    assert 'data-action="pill-damage"' in js3
    assert 'data-action="pill-attr"' in js3
    assert 'data-action="pill-reset"' in js3
    assert 'data-action="pill-notes"' in js3
    assert "card-action-btn" in js3

    # CSS classes present and zero glow on avatar/tactical box
    resp_css = client.get("/styles.css")
    assert resp_css.status_code == 200
    assert ".char-card-level-badge" in resp_css.text
    assert ".char-card-icon-dock" in resp_css.text
    assert ".char-tactical-box" in resp_css.text
    assert ".card-action-btn" in resp_css.text


def test_v1_16_3_combat_stat_toggle(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53047))

    assert main.app.version == "1.19.3"

    resp_js1 = client.get("/js/01-core-state.js")
    assert "cardCombatStatMode: {}" in resp_js1.text

    resp_js3 = client.get("/js/03-tabs-renderers.js")
    assert 'data-action="toggle-combat-stat"' in resp_js3.text
    assert "state.cardCombatStatMode?.[c.id]" in resp_js3.text

    resp_js6 = client.get("/js/06-events-init.js")
    assert "action === 'toggle-combat-stat'" in resp_js6.text
    assert "renderMesaBoard()" in resp_js6.text


def test_v1_16_4_class_subclass_node_purchase_and_equip_shortcut(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53048))

    assert main.app.version == "1.19.3"

    resp_js4 = client.get("/js/04-modals-character-buffs.js")
    assert resp_js4.status_code == 200
    js4 = resp_js4.text
    assert "function isClassContainerEquippedOnChar(" in js4
    assert "data-st-equip-vocation=" in js4
    assert "Equipar Classe na Ficha" in js4

    resp_js6 = client.get("/js/06-events-init.js")
    assert resp_js6.status_code == 200
    assert "[data-st-equip-vocation]" in resp_js6.text
    assert "handleSheetChangeCharacterVocation(cId, vocKind, vocId)" in resp_js6.text
    assert "const acquiredPassiveNodes = allAcquiredTreeNodes.filter(" in js4


def test_v1_16_6_skill_tree_20_points_completion_rule(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53049))

    assert main.app.version == "1.19.3"

    resp_js1 = client.get("/js/01-core-state.js")
    assert "const TREE_COMPLETION_POINTS_GOAL = 20;" in resp_js1.text
    assert "spentPoints >= TREE_COMPLETION_POINTS_GOAL" in resp_js1.text

    resp_js4 = client.get("/js/04-modals-character-buffs.js")
    assert "20/20 pts (Completa)" in resp_js4.text
    assert "pts para 100%" in resp_js4.text

    with client.websocket_connect("/ws") as ws:
        init_sync = _drain_until_type(ws, "state_sync")

        # Tree has 40 total possible points across 4 nodes, with +100 VIDA and +25 ATAQUE completionEffects
        tree_20pts = {
            "id": "tree_arcana_20pts",
            "name": "Arcanismo Profundo",
            "completionDescription": "+100 Vida e +25 Ataque ao investir 20 pontos.",
            "completionEffects": [
                {"targetStat": "VIDA", "modifierType": "FLAT", "value": 100},
                {"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 25},
            ],
            "nodes": [
                {
                    "id": "nd_talento_1",
                    "category": "TALENTO",
                    "name": "Foco Mental",
                    "maxRanks": 6,
                    "costPerRank": 2,  # up to 12 pts
                    "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 2}],
                },
                {
                    "id": "nd_ativa_1",
                    "category": "ATIVA",
                    "name": "Raio Astral",
                    "unlockCost": 4,
                    "maxUpgrades": 3,
                    "upgradeCost": 2,  # up to 10 pts
                    "effects": [],
                },
                {
                    "id": "nd_suprema_1",
                    "category": "SUPREMA",
                    "name": "Singularidade",
                    "unlockCost": 10,  # 10 pts
                    "effects": [],
                },
                {
                    "id": "nd_passiva_extra",
                    "category": "PASSIVA",
                    "name": "Mente Eterna",
                    "unlockCost": 8,  # 8 pts (never unlocked in this test!)
                    "effects": [],
                },
            ],
        }

        chars = copy.deepcopy(init_sync["characters"])
        c1 = chars[0]
        c1["baseMaxHp"] = 100
        c1["baseAttack"] = 10
        c1["classId"] = None
        c1["subclassId"] = None
        c1["raceId"] = "race_humano"  # 0 stat modifiers on HP/ATAQUE

        # 1) Invest 18 points (rank 5 * 2 = 10 pts + unlock 4 + 2 upgrades * 2 = 8 pts -> total 18 pts < 20)
        c1["skillTreeProgress"] = {
            "nd_talento_1": {"rank": 5, "enabled": True},
            "nd_ativa_1": {"unlocked": True, "upgrades": 2, "enabled": True},
        }
        ws.send_json({"type": "update_state", "skillTrees": [tree_20pts], "characters": chars})
        sync_18 = _drain_until_type(ws, "state_sync")
        c1_18 = next(c for c in sync_18["characters"] if c["id"] == c1["id"])
        assert c1_18["maxHp"] == 100
        assert c1_18["attack"] == 10

        # 2) Invest 20 points (upgrade nd_ativa_1 from 2 -> 3 upgrades => +2 pts => total 20 pts, with 2 nodes still untouched/unmaxed!)
        chars_20 = copy.deepcopy(sync_18["characters"])
        c1_mut = next(c for c in chars_20 if c["id"] == c1["id"])
        c1_mut["skillTreeProgress"]["nd_ativa_1"]["upgrades"] = 3
        ws.send_json({"type": "update_state", "characters": chars_20})
        sync_20 = _drain_until_type(ws, "state_sync")
        c1_20 = next(c for c in sync_20["characters"] if c["id"] == c1["id"])
        assert c1_20["maxHp"] == 200
        assert c1_20["attack"] == 35

        # 3) Refund 1 rank of nd_talento_1 (-2 pts => total 18 pts < 20) -> completionEffects deactivated!
        chars_refund = copy.deepcopy(sync_20["characters"])
        c1_ref = next(c for c in chars_refund if c["id"] == c1["id"])
        c1_ref["skillTreeProgress"]["nd_talento_1"]["rank"] = 4
        ws.send_json({"type": "update_state", "characters": chars_refund})
        sync_ref = _drain_until_type(ws, "state_sync")
        c1_after_ref = next(c for c in sync_ref["characters"] if c["id"] == c1["id"])
        assert c1_after_ref["maxHp"] == 100
        assert c1_after_ref["attack"] == 10


def test_v1_17_0_legacy_class_migration_and_subclass_ws_flow(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53050))

    resp_html = client.get("/")
    assert 'id="st-form-is-subclass"' not in resp_html.text
    assert 'id="st-form-subclass-wrap"' not in resp_html.text
    assert 'Classes &amp; Subclasses' not in resp_html.text
    assert 'id="modal-subclass-config"' in resp_html.text

    resp_js4 = client.get("/js/04-modals-character-buffs.js")
    assert "Abrir Subclasse" not in resp_js4.text
    assert "openSubclassConfigModal" in resp_js4.text
    assert "HERDADA VIA SUBCLASSE" in resp_js4.text

    with client.websocket_connect("/ws") as ws:
        init_sync = _drain_until_type(ws, "state_sync")

        # 1) Legacy class format (only completionDescription + completionEffects + old isSubclass=True)
        #    must auto-migrate into classEffectsSlots[0] and remove isSubclass!
        legacy_cls = {
            "id": "cls_legacy_berserker",
            "name": "Berserker",
            "isSubclass": True,
            "completionDescription": "Fúria Sangrenta",
            "completionEffects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 12}],
            "nodes": [
                {
                    "id": "nd_ber_suprema",
                    "name": "Cataclismo",
                    "category": "SUPREMA",
                    "unlockCost": 5,
                    "effects": [],
                },
                {
                    "id": "nd_ber_ativa",
                    "name": "Golpe Brutal",
                    "category": "ATIVA",
                    "unlockCost": 3,
                    "effects": [],
                },
            ],
        }
        modern_cls = {
            "id": "cls_sentinela",
            "name": "Sentinela",
            "classEffectsSlots": [
                {"description": "Escudo Vivo", "effects": [{"targetStat": "VIDA", "modifierType": "FLAT", "value": 30}]},
                {"description": "Muralha", "effects": [{"targetStat": "ARMADURA", "modifierType": "FLAT", "value": 20}]},
            ],
            "nodes": [],
        }

        chars = copy.deepcopy(init_sync["characters"])
        c1 = chars[0]
        c1["level"] = 15
        c1["baseMaxHp"] = 100
        c1["baseMaxArmor"] = 10
        c1["baseAttack"] = 5
        c1["raceId"] = "race_humano"
        c1["classId"] = "cls_sentinela"
        c1["subclassId"] = "cls_legacy_berserker"
        # Attempt to pass SUPREMA as inheritedNodeId -> backend normalization must reject SUPREMA and set inheritedNodeId=None!
        c1["subclassConfig"] = {
            "subclassId": "cls_legacy_berserker",
            "baseReplacedSlotIndex": 0,  # Replaces Sentinela Slot 1 (+30 VIDA), keeps Slot 2 (+20 ARMADURA)
            "subclassSelectedSlotIndex": 0,  # Picks Berserker migrated Slot 1 (+12 ATAQUE)
            "inheritedNodeId": "nd_ber_suprema",
        }

        ws.send_json({"type": "update_state", "classes": [legacy_cls, modern_cls], "characters": chars})
        sync = _drain_until_type(ws, "state_sync")

        ber_synced = next(c for c in sync["classes"] if c["id"] == "cls_legacy_berserker")
        assert "isSubclass" not in ber_synced
        assert len(ber_synced["classEffectsSlots"]) == 2
        assert ber_synced["classEffectsSlots"][0]["description"] == "Fúria Sangrenta"
        assert ber_synced["classEffectsSlots"][0]["effects"] == [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 12}]
        assert ber_synced["classEffectsSlots"][1] == {"description": "", "effects": []}

        c1_synced = next(c for c in sync["characters"] if c["id"] == c1["id"])
        assert c1_synced["subclassConfig"]["inheritedNodeId"] is None  # SUPREMA rejected!
        assert c1_synced["maxHp"] == 100  # Sentinela Slot 1 (+30) was replaced!
        assert c1_synced["maxArmor"] == 30  # 10 base + 20 Sentinela Slot 2 kept!
        assert c1_synced["attack"] == 17  # 5 base + 12 Berserker Slot 1 applied!


def test_v1_17_1_reflective_cards_3d_spring_tilt_and_bevel(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53051))

    assert main.app.version == "1.19.3"

    resp_html = client.get("/")
    assert 'id="pref-card-tilt-toggle"' in resp_html.text
    assert 'id="pref-card-tilt-strength"' in resp_html.text
    assert 'min="0.1"' in resp_html.text
    assert 'max="3"' in resp_html.text
    assert 'step="0.1"' in resp_html.text

    resp_css = client.get("/styles.css")
    assert resp_css.status_code == 200
    css = resp_css.text
    assert "perspective: 900px;" in css
    assert "transform-style: flat !important;" in css
    assert "translateZ(12px) rotateX(var(--rc-rotate-x, 0deg)) rotateY(var(--rc-rotate-y, 0deg))" in css
    assert "z-index: 45;" in css
    assert ".char-card-reflective-layer" in css
    assert ".mesa-token:not(.mesa-token-compact)" in css
    assert "--rc-grad-x" not in css
    assert "--rc-grad-y" not in css
    assert "backdrop-filter: none;" in css
    assert "prefers-reduced-motion: reduce" in css

    resp_js1 = client.get("/js/01-core-state.js")
    assert "cmrpg_card_tilt_preferences_v1" in resp_js1.text
    assert "window.CardTiltPrefs = CardTiltPrefs" in resp_js1.text

    resp_js3 = client.get("/js/03-tabs-renderers.js")
    assert 'class="char-card-reflective-layer"' in resp_js3.text

    resp_js5b = client.get("/js/05b-mesa-board.js")
    assert "function isMesaTiltSuspendedForCard(" in resp_js5b.text

    resp_js6 = client.get("/js/06-events-init.js")
    js6 = resp_js6.text
    assert "function initReflectiveCardsTilt()" in js6
    assert "CardTiltPrefs.getPreferences()" in js6
    assert "--rc-grad-x" not in js6
    assert "--rc-grad-y" not in js6
    assert "document.getElementById('mesa-viewport')" in js6
    assert "const FIXED_DT = 1 / 120;" in js6


def test_v1_17_5_modal_open_close_transitions(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53052))

    assert main.app.version == "1.19.3"

    resp_css = client.get("/styles.css")
    assert resp_css.status_code == 200
    css = resp_css.text
    assert "--modal-open-dur: 250ms;" in css
    assert "--modal-close-dur: 150ms;" in css
    assert "--modal-scale: 0.96;" in css
    assert "--modal-scale-close: 0.96;" in css
    assert "--modal-ease: cubic-bezier(0.22, 1, 0.36, 1);" in css
    assert ".modal-backdrop.is-open" in css
    assert ".modal-backdrop.is-closing" in css
    assert "#modal-image-cropper > div" in css
    assert "#modal-image-viewer #image-viewer-stage" in css

    resp_js3 = client.get("/js/03-tabs-renderers.js")
    assert resp_js3.status_code == 200
    js3 = resp_js3.text
    assert "function getModalCloseDurationMs()" in js3
    assert "el.classList.add('is-open')" in js3
    assert "el.classList.add('is-closing')" in js3

    resp_js1 = client.get("/js/01-core-state.js")
    assert "openModal('modal-preferences')" in resp_js1.text

    resp_js6 = client.get("/js/06-events-init.js")
    assert "openModal('modal-image-viewer')" in resp_js6.text
    assert "closeModal('modal-image-viewer')" in resp_js6.text


def test_v1_17_6_sliding_tooltips_and_default_tilt_half_degree(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53053))

    assert main.app.version == "1.19.3"

    resp_html = client.get("/")
    assert resp_html.status_code == 200
    html = resp_html.text
    assert "icon-tooltips-enabled" in html
    assert 'id="pref-icon-tooltips-toggle"' in html
    assert 'value="0.5"' in html
    assert '0.5°' in html
    assert 'class="t-tt-group flex flex-wrap items-center gap-1.5" id="catalog-type-filters"' in html

    resp_css = client.get("/styles.css")
    css = resp_css.text
    assert "--tt-in-dur: 150ms;" in css
    assert "--tt-out-dur: 50ms;" in css
    assert "--tt-move-dur: 160ms;" in css
    assert "--tt-bg: #181512;" in css
    assert ".t-tt-group" in css
    assert '.t-tt[data-show="true"]' in css
    assert "body.icon-tooltips-enabled .tt-btn-label" in css

    resp_js1 = client.get("/js/01-core-state.js")
    js1 = resp_js1.text
    assert "cmrpg_icon_tooltips_enabled_v1" in js1
    assert "window.TooltipPrefs = TooltipPrefs" in js1
    assert "strength: 0.5," in js1

    resp_js3 = client.get("/js/03-tabs-renderers.js")
    js3 = resp_js3.text
    assert "char-card-icon-dock t-tt-group" in js3
    assert 'id="shop-type-filters"' in js3
    assert 'class="t-tt" role="tooltip"' in js3

    resp_js6 = client.get("/js/06-events-init.js")
    js6 = resp_js6.text
    assert "function initAnimatedTooltipGroups()" in js6
    assert "initAnimatedTooltipGroups();" in js6


def test_v1_17_7_optional_subclass_effect_keeps_both_base_class_effects(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53054))

    assert main.app.version == "1.19.3"

    classes_catalog = [
        {
            "id": "cls_sentinela",
            "name": "Sentinela",
            "classEffectsSlots": [
                {"description": "Bastião Vital", "effects": [{"targetStat": "VIDA", "modifierType": "FLAT", "value": 30}]},
                {"description": "Couraça Firme", "effects": [{"targetStat": "ARMADURA", "modifierType": "FLAT", "value": 20}]},
            ],
            "nodes": [],
        },
        {
            "id": "cls_mago",
            "name": "Mago",
            "classEffectsSlots": [
                {"description": "Mente Arcana", "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 25}]},
                {"description": "Fluxo Etéreo", "effects": [{"targetStat": "MANA", "modifierType": "FLAT", "value": 40}]},
            ],
            "nodes": [
                {
                    "id": "nd_mago_talento",
                    "category": "TALENTO",
                    "name": "Foco Arcano",
                    "maxRanks": 3,
                    "costPerRank": 1,
                    "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 4}],
                }
            ],
        },
    ]

    with client.websocket_connect("/ws") as ws:
        init_msg = _drain_until_type(ws, "state_sync")
        chars = copy.deepcopy(init_msg["characters"])
        c1 = chars[0]
        c1["level"] = 15
        c1["baseMaxHp"] = 100
        c1["baseMaxArmor"] = 10
        c1["baseMaxMana"] = 50
        c1["baseArcana"] = 0
        c1["raceId"] = None
        c1["subraceId"] = None
        c1["classId"] = "cls_sentinela"
        c1["subclassId"] = "cls_mago"
        # Subclasse ativa SEM pegar efeito da subclasse -> mantém AMBOS os 2 efeitos de Sentinela e aplica apenas a habilidade herdada!
        c1["subclassConfig"] = {
            "subclassId": "cls_mago",
            "baseReplacedSlotIndex": None,
            "subclassSelectedSlotIndex": None,
            "inheritedNodeId": "nd_mago_talento",
        }
        c1["skillTreeProgress"] = {
            "nd_mago_talento": {"unlocked": True, "rank": 2, "enabled": True},
        }

        ws.send_json({"type": "update_state", "classes": classes_catalog, "characters": chars})
        sync = _drain_until_type(ws, "state_sync")
        c1_synced = next(c for c in sync["characters"] if c["id"] == c1["id"])

        assert c1_synced["subclassConfig"]["baseReplacedSlotIndex"] is None
        assert c1_synced["subclassConfig"]["subclassSelectedSlotIndex"] is None
        assert c1_synced["subclassConfig"]["inheritedNodeId"] == "nd_mago_talento"
        assert c1_synced["maxHp"] == 130  # 100 base + 30 Sentinela Efeito 1 mantido!
        assert c1_synced["maxArmor"] == 30  # 10 base + 20 Sentinela Efeito 2 mantido!
        assert c1_synced["maxMana"] == 50  # Nenhum efeito de Mago (+40 MANA) aplicado!
        assert c1_synced["arcana"] == 8  # Apenas o talento herdado (2 ranks * +4 ARCANA) aplicado, sem os +25 ARCANA do Efeito 1 de Mago!

    resp_js4 = client.get("/js/04-modals-character-buffs.js")
    assert 'value="NONE"' in resp_js4.text
    assert "syncPairedSubclassSlotRadios" in resp_js4.text


def test_v1_19_0_pets_link_lock_theft_unlink_and_force_unlink(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 54010))
    client_p1 = TestClient(main.app, client=("26.99.88.77", 54011))
    client_p2 = TestClient(main.app, client=("26.99.88.78", 54012))

    with (
        client_master.websocket_connect("/ws") as ws_m,
        client_p1.websocket_connect("/ws") as ws_p1,
        client_p2.websocket_connect("/ws") as ws_p2,
    ):
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")

        # 1. Jogador comum NÃO pode criar Pet
        ws_p1.send_json({"type": "PET_CREATE", "pet": {"name": "Forjado"}})
        err_create = _drain_until_type(ws_p1, "pet_error")
        assert err_create["code"] == "FORBIDDEN"

        # 2. Mestre cria um Pet bloqueado (lockedByMaster=True) e um Pet livre com 4 passivas (sem limite de 3), 2 ativas e 2 supremas
        ws_m.send_json(
            {
                "type": "PET_CREATE",
                "pet": {
                    "id": "pet_locked_1",
                    "name": "Fênix Real",
                    "species": "Ave Solar",
                    "lockedByMaster": True,
                    "baseMaxHp": 100,
                },
            }
        )
        sync_1 = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        assert any(p["id"] == "pet_locked_1" and p["lockedByMaster"] is True for p in sync_1["pets"])

        ws_m.send_json(
            {
                "type": "PET_CREATE",
                "pet": {
                    "id": "pet_wolf_1",
                    "name": "Fenrir",
                    "species": "Lobo das Cinzas",
                    "lockedByMaster": False,
                    "baseMaxHp": 60,
                    "baseAttack": 10,
                    "baseArcana": 8,
                    "baseDefense": 4,
                    "passives": [
                        {"id": "pk1", "name": "Pelo Espesso", "enabled": True, "effects": [{"targetStat": "DEFESA", "modifierType": "FLAT", "value": 2}]},
                        {"id": "pk2", "name": "Faro Aguçado", "enabled": True, "effects": [{"targetStat": "ATAQUE", "modifierType": "FLAT", "value": 3}]},
                        {"id": "pk3", "name": "Sangue Lupino", "enabled": True, "effects": [{"targetStat": "VIDA", "modifierType": "FLAT", "value": 10}]},
                        {"id": "pk4", "name": "Uivo Astral", "enabled": True, "effects": [{"targetStat": "ARCANA", "modifierType": "FLAT", "value": 5}]},
                    ],
                    "actives": [
                        {"id": "ak1", "name": "Mordida", "description": "Ataque feroz"},
                        {"id": "ak2", "name": "Investida", "description": "Avança no alvo"},
                    ],
                    "supremes": [
                        {"id": "sk1", "name": "Eclipse Lupino", "charges": "2"},
                        {"id": "sk2", "name": "Fúria Ancestral", "charges": "3"},
                    ],
                },
            }
        )
        sync_2 = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        wolf_free = next(p for p in sync_2["pets"] if p["id"] == "pet_wolf_1")
        # Sem dono: aplica apenas as 4 passivas (todas ativas, sem limite de 3!)
        assert len(wolf_free["passives"]) == 4
        assert len(wolf_free["actives"]) == 2
        assert len(wolf_free["supremes"]) == 2
        assert wolf_free["maxHp"] == 70  # 60 + 10
        assert wolf_free["attack"] == 13  # 10 + 3
        assert wolf_free["arcana"] == 13  # 8 + 5
        assert wolf_free["defense"] == 6  # 4 + 2

        # 3. Bloqueio pelo Mestre impede PET_LINK por jogador
        ws_p1.send_json({"type": "PET_LINK", "petId": "pet_locked_1"})
        err_locked = _drain_until_type(ws_p1, "pet_error")
        assert err_locked["code"] == "PET_LOCKED_BY_MASTER"

        # 4. Jogador 1 vincula Fenrir (PET_LINK)
        ws_p1.send_json({"type": "PET_LINK", "petId": "pet_wolf_1"})
        sync_link_p1 = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        wolf_linked = next(p for p in sync_link_p1["pets"] if p["id"] == "pet_wolf_1")
        assert wolf_linked["ownerCharId"] == "char_default_1"

        # 5. Jogador 2 tenta roubar Fenrir -> bloqueado! E tenta desvincular -> bloqueado!
        ws_p2.send_json({"type": "PET_LINK", "petId": "pet_wolf_1"})
        err_steal = _drain_until_type(ws_p2, "pet_error")
        assert err_steal["code"] == "PET_ALREADY_IN_USE"

        ws_p2.send_json({"type": "PET_UNLINK", "petId": "pet_wolf_1"})
        err_unlink_other = _drain_until_type(ws_p2, "pet_error")
        assert err_unlink_other["code"] == "FORBIDDEN"

        # 6. Se Jogador 1 vincular um segundo Pet, o anterior (Fenrir) é desvinculado automaticamente
        ws_m.send_json(
            {
                "type": "PET_CREATE",
                "pet": {"id": "pet_raven_2", "name": "Muninn", "species": "Corvo Arcano", "baseMaxHp": 45},
            }
        )
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")

        ws_p1.send_json({"type": "PET_LINK", "petId": "pet_raven_2"})
        sync_swap = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        assert next(p for p in sync_swap["pets"] if p["id"] == "pet_wolf_1")["ownerCharId"] is None
        assert next(p for p in sync_swap["pets"] if p["id"] == "pet_raven_2")["ownerCharId"] == "char_default_1"

        # 7. Jogador 2 vincula Fenrir (agora livre); Jogador 1 desvincula Muninn (PET_UNLINK)
        ws_p2.send_json({"type": "PET_LINK", "petId": "pet_wolf_1"})
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")

        ws_p1.send_json({"type": "PET_UNLINK", "petId": "pet_raven_2"})
        sync_unlink_own = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        assert next(p for p in sync_unlink_own["pets"] if p["id"] == "pet_raven_2")["ownerCharId"] is None

        # 8. Mestre usa PET_FORCE_UNLINK em Fenrir (vinculado a Jogador 2) -> libera e registra em auditLog
        ws_m.send_json({"type": "PET_FORCE_UNLINK", "petId": "pet_wolf_1"})
        sync_force = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")
        assert next(p for p in sync_force["pets"] if p["id"] == "pet_wolf_1")["ownerCharId"] is None
        assert any(a.get("actionType") == "PET_FORCE_UNLINK" for a in sync_force["auditLog"])

        # 9. Se um Pet está vinculado e o Mestre edita ativando lockedByMaster=True -> desvincula automaticamente
        ws_p1.send_json({"type": "PET_LINK", "petId": "pet_wolf_1"})
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        _drain_until_type(ws_p2, "state_sync")

        ws_m.send_json({"type": "PET_UPDATE", "petId": "pet_wolf_1", "pet": {"lockedByMaster": True}})
        sync_lock_edit = _drain_until_type(ws_m, "state_sync")
        wolf_locked_now = next(p for p in sync_lock_edit["pets"] if p["id"] == "pet_wolf_1")
        assert wolf_locked_now["lockedByMaster"] is True
        assert wolf_locked_now["ownerCharId"] is None


def test_v1_19_0_pet_growth_formula_on_link_and_level_up(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 54020))
    client_p1 = TestClient(main.app, client=("26.99.88.77", 54021))

    with client_master.websocket_connect("/ws") as ws_m, client_p1.websocket_connect("/ws") as ws_p1:
        init_sync = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Ajusta char_default_1 para Nível 5
        chars = copy.deepcopy(init_sync["characters"])
        c1 = next(c for c in chars if c["id"] == "char_default_1")
        c1["level"] = 5
        ws_m.send_json({"type": "update_state", "characters": chars})
        _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")

        # Cria Pet base (HP 60, ATK 10, ARC 8, DEF 4)
        ws_m.send_json(
            {
                "type": "PET_CREATE",
                "pet": {
                    "id": "pet_growth_test",
                    "name": "Ignis",
                    "species": "Salamandra",
                    "baseMaxHp": 60,
                    "baseAttack": 10,
                    "baseArcana": 8,
                    "baseDefense": 4,
                },
            }
        )
        sync_base = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        pet_base = next(p for p in sync_base["pets"] if p["id"] == "pet_growth_test")
        assert pet_base["maxHp"] == 60
        assert pet_base["hp"] == 60
        assert pet_base["attack"] == 10
        assert pet_base["arcana"] == 8
        assert pet_base["defense"] == 4

        # Vincula ao personagem de Nível 5:
        # HP: 60 + round(2.2 * 5) = 71 | ATK: 10 + round(0.5 * 5) = 12 | ARC: 8 + round(3.4 * 5) = 25 | DEF: 4 + round(0.8 * 5) = 8
        ws_p1.send_json({"type": "PET_LINK", "petId": "pet_growth_test"})
        sync_lvl5 = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        pet_lvl5 = next(p for p in sync_lvl5["pets"] if p["id"] == "pet_growth_test")
        assert pet_lvl5["maxHp"] == 71
        assert pet_lvl5["hp"] == 71
        assert pet_lvl5["attack"] == 12
        assert pet_lvl5["arcana"] == 25
        assert pet_lvl5["defense"] == 8

        # Reduz HP do Pet para 35/71 e sobe o dono para Nível 10:
        # HP: 60 + round(2.2 * 10) = 82 | ATK: 10 + round(0.5 * 10) = 15 | ARC: 8 + round(3.4 * 10) = 42 | DEF: 4 + round(0.8 * 10) = 12
        pets_mod = copy.deepcopy(sync_lvl5["pets"])
        pets_mod[0]["hp"] = 35
        ws_p1.send_json({"type": "update_state", "pets": pets_mod})
        sync_dmg = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        assert sync_dmg["pets"][0]["hp"] == 35

        chars_lvl10 = copy.deepcopy(sync_dmg["characters"])
        next(c for c in chars_lvl10 if c["id"] == "char_default_1")["level"] = 10
        ws_m.send_json({"type": "update_state", "characters": chars_lvl10})
        sync_lvl10 = _drain_until_type(ws_m, "state_sync")
        _drain_until_type(ws_p1, "state_sync")
        pet_lvl10 = next(p for p in sync_lvl10["pets"] if p["id"] == "pet_growth_test")
        assert pet_lvl10["maxHp"] == 82
        assert pet_lvl10["attack"] == 15
        assert pet_lvl10["arcana"] == 42
        assert pet_lvl10["defense"] == 12
        assert pet_lvl10["hp"] == round((35 / 71) * 82)
        assert pet_lvl10["hp"] <= pet_lvl10["maxHp"]


def test_v1_19_0_pets_never_enter_turn_order_and_ui_contracts(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client_master = TestClient(main.app, client=("127.0.0.1", 54030))

    with client_master.websocket_connect("/ws") as ws_m:
        init_sync = _drain_until_type(ws_m, "state_sync")
        ws_m.send_json(
            {
                "type": "PET_CREATE",
                "pet": {
                    "id": "pet_battle_check",
                    "name": "Sombra",
                    "species": "Pantera",
                    "ownerCharId": "char_default_1",
                },
            }
        )
        sync_pet = _drain_until_type(ws_m, "state_sync")

        # Tenta injetar o Pet na fila de turnos (orderIds, turnOrder, participantsOrder) e em characters
        forged_battle = copy.deepcopy(sync_pet["battle"])
        forged_battle["isActive"] = True
        forged_battle["orderIds"] = ["char_default_1", "pet_battle_check", "char_enemy_test_1"]
        forged_battle["turnOrder"] = ["char_default_1", "pet_battle_check"]
        forged_battle["participantsOrder"].append({"id": "pet_battle_check", "name": "Sombra", "isPet": True})
        forged_chars = copy.deepcopy(sync_pet["characters"]) + [{"id": "pet_battle_check", "name": "Sombra", "isPet": True}]

        ws_m.send_json({"type": "update_state", "battle": forged_battle, "characters": forged_chars})
        sync_battle = _drain_until_type(ws_m, "state_sync")

        assert "pet_battle_check" not in sync_battle["battle"].get("orderIds", [])
        assert "pet_battle_check" not in sync_battle["battle"].get("turnOrder", [])
        assert all(p.get("id") != "pet_battle_check" for p in sync_battle["battle"].get("participantsOrder", []))
        assert all(c.get("id") != "pet_battle_check" for c in sync_battle["characters"])
        assert "pet_battle_check" not in sync_battle["table"]["positions"]

    # Verifica contratos de HTML/JS: Aba Pets abaixo de Bestiário, switch lockedByMaster, filtro em Fichas (ausente em Mesa) e botão Pet na ficha
    html = client_master.get("/").text
    assert 'styles.css?v=1.19.3' in html
    assert 'js/06-events-init.js?v=1.19.3' in html
    bestiary_nav_pos = html.index('data-nav-tab="bestiary"')
    pets_nav_pos = html.index('data-tab="pets"')
    quests_nav_pos = html.index('data-nav-tab="quests"')
    assert bestiary_nav_pos < pets_nav_pos < quests_nav_pos
    assert 'icon="game-icons:wolf-head"' in html
    assert 'id="tab-pets"' in html
    assert 'id="modal-pet-form"' in html
    assert 'id="pet-locked-by-master"' in html
    assert "Impedir que jogadores usem este pet" in html

    # Botão de filtro de batalha exclusivamente em #tab-characters (não em #tab-mesa)
    mesa_sec = html.split('id="tab-mesa"')[1].split('id="tab-characters"')[0]
    chars_sec = html.split('id="tab-characters"')[1].split('id="tab-catalog"')[0]
    assert "Mostrar apenas fichas em batalha" not in mesa_sec
    assert 'data-tooltip="Mostrar apenas fichas em batalha"' in chars_sec
    assert 'id="btn-fichas-battle-filter"' in chars_sec

    js4 = client_master.get("/js/04-modals-character-buffs.js").text
    assert "sheet-open-pet" in js4
    assert "openPetSheetModal" in js4


def test_v1_19_1_ui_and_copy_contracts(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53092))

    html = client.get("/").text
    assert 'styles.css?v=1.19.3' in html
    assert 'js/06-events-init.js?v=1.19.3' in html

    # 1. Ordem invertida na ficha completa (#modal-char-sheet):
    # Raça & Sub-raça + Árvore de Habilidades no grid superior; Classe Base & Subclasse logo abaixo.
    js4 = client.get("/js/04-modals-character-buffs.js").text
    race_pos = js4.index("<!-- Card Raça & Sub-raça -->")
    tree_pos = js4.index("<!-- Árvore de Habilidades & Talentos de Nível (Coluna Direita) -->")
    class_pos = js4.index("<!-- Card Classe Base & Subclasse (Nível 15+) — Seção Horizontal -->")
    assert race_pos < tree_pos < class_pos

    # 2. Botão "Pet" entre PA e DEF nos cards de personagem + assinatura + handler
    js3 = client.get("/js/03-tabs-renderers.js").text
    pa_pos = js3.index("${paPillHtml}")
    pet_btn_pos = js3.index("${equippedPetBtnHtml}")
    def_pos = js3.index("${defPillHtml}")
    assert pa_pos < pet_btn_pos < def_pos
    assert 'data-action="open-equipped-pet"' in js3
    assert "equippedPetSig" in js3

    js6 = client.get("/js/06-events-init.js").text
    assert "open-equipped-pet" in js6
    assert "handleCopyAcquiredSkillNode" in js6

    # 3. Botão Copiar + formatação exata nos modais de Ativa/Passiva/Suprema
    js5 = client.get("/js/05-modals-notes-inventory-bestiary.js").text
    assert "data-copy-skill-node=" in js5
    assert "formatAcquiredSkillCopyText" in js5
    assert "Copiar" in js5
    assert "Copiado" in js5
    assert "1500" in js5


def test_v1_19_2_tactical_top_row_and_pet_button_fixes(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53093))

    html = client.get("/").text
    assert 'styles.css?v=1.19.3' in html
    assert 'js/03-tabs-renderers.js?v=1.19.3' in html

    # 1. Linha superior do painel tático sem quebra de linha (flex-nowrap + whitespace-nowrap)
    js3 = client.get("/js/03-tabs-renderers.js").text
    assert "char-tactical-top-row flex items-center justify-between gap-1.5 flex-nowrap" in js3
    assert 'data-action="open-equipped-pet"' in js3
    assert "whitespace-nowrap shrink-0" in js3

    css = client.get("/styles.css").text
    assert ".char-tactical-top-row" in css

    # 2. Abertura da ficha do Pet sem ReferenceError e com stopPropagation/fallback ownerCharId
    js4 = client.get("/js/04-modals-character-buffs.js").text
    assert "renderSkillCombatMetadataTagsHtml" not in js4
    assert "renderSkillCombatTags(sk)" in js4

    js6 = client.get("/js/06-events-init.js").text
    assert "open-equipped-pet" in js6
    assert "e.stopPropagation();" in js6
    assert "String(p.ownerCharId) === String(charId)" in js6


def test_v1_19_3_pet_card_layout_and_dynamic_modal_zindex(tmp_path: Path) -> None:
    _setup_isolated_state(tmp_path)
    client = TestClient(main.app, client=("127.0.0.1", 53094))

    html = client.get("/").text
    assert 'styles.css?v=1.19.3' in html
    assert 'js/03-tabs-renderers.js?v=1.19.3' in html
    assert 'id="pets-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pt-8 mt-4"' in html

    # 1. Card vertical de Pet com painel tático e barras vitais
    js3 = client.get("/js/03-tabs-renderers.js").text
    assert 'data-action="toggle-pet-combat-stat"' in js3
    assert "BÔNUS VÍNCULO" in js3
    assert "lucide:trash-2" in js3
    assert "stat-bar-hp" in js3
    assert "stat-bar-armor" in js3
    assert "stat-bar-mana" in js3

    # 2. Empilhamento dinâmico de z-index em openModal / closeModal
    assert "let topModalZIndex = 100;" in js3
    assert "topModalZIndex += 10;" in js3
    assert "el.style.zIndex = String(topModalZIndex);" in js3
    assert "el.style.zIndex = '';" in js3

    # 3. Hierarquia base no CSS
    css = client.get("/styles.css").text
    assert "#modal-pet-sheet" in css
    assert "#modal-damage" in css
    assert "#modal-confirm" in css

    # 4. Alternância Ataque/Arcana do Pet e fechamento ESC pelo maior z-index
    js6 = client.get("/js/06-events-init.js").text
    assert "toggle-pet-combat-stat" in js6
    assert "openModals.sort" in js6




















