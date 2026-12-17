"""Shared Christmas draft. One versioned snapshot per season."""
import json
import os
import random
import secrets
import sqlite3
from contextlib import closing
from pathlib import Path

from flask import Blueprint, jsonify, request

night = Blueprint("night", __name__)
brands = "601 604 606 634 636 638 654 655 688".split()
host_key = os.getenv("DRAFT_HOST_KEY")


def connect():
    if os.getenv("DATABASE_URL"):
        import psycopg2
        return psycopg2.connect(os.environ["DATABASE_URL"])
    path = Path(os.getenv("DRAFT_FILE", Path(__file__).with_name("prime-time-2026.sqlite")))
    return sqlite3.connect(path)


def initialize():
    with closing(connect()) as db, db:
        cur = db.cursor()
        cur.execute("CREATE TABLE IF NOT EXISTS christmas_nights (season INTEGER PRIMARY KEY, version INTEGER, snapshot TEXT)")
        cur.execute("""INSERT INTO christmas_nights VALUES (2026, 0,
            '{"players":[],"keys":{},"order":[],"picks":[],"sales":{},"scores":{},"places":[],"fee":20,"paid":{},"sent":{}}')
            ON CONFLICT (season) DO NOTHING""")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def change(s, data, host, player):
    action = data.get("action")
    names, order, picks = s["players"], s["order"], s["picks"]
    horse = data.get("horse")
    name = data.get("name")
    amount = data.get("amount")
    if action == "join":
        require(not order and len(names) < len(brands), "Registration is closed.")
        require(isinstance(name, str) and 0 < len(name.strip()) <= 28, "Enter a name.")
        name = name.strip()
        require(name.casefold() not in [n.casefold() for n in names], "That name is taken.")
        names.append(name)
        if not host:
            require(not player, "You already joined on this device.")
            key = secrets.token_urlsafe(24)
            s["keys"][key] = name
            return key
        return
    if action == "pick":
        require(len(picks) < len(order), "No pick is open.")
        require(host or player == order[len(picks)], "Wait for your turn.")
        require(horse in brands and horse not in picks, "Choose an available horse.")
        picks.append(horse)
        return
    require(host, "Commissioner access required.")
    if action == "reopen":
        require(s["places"] and not any(s["sent"].values()), "Clear paid prizes before correcting results.")
        s["places"] = []
        return
    if action in ("paid", "sent"):
        require(name in names and type(amount) is int and amount >= 0, "Check name and amount.")
        require(action != "sent" or s["places"], "Confirm results first.")
        s[action][name] = amount
        return
    require(not s["places"], "Reopen results to make changes.")
    if action == "remove":
        require(not order and name in names and not s["paid"].get(name), "Check registration and payments.")
        names.remove(name)
        s["keys"] = {k: v for k, v in s["keys"].items() if v != name}
    elif action == "draw":
        require(not order and len(names) >= 2, "Enter at least two players.")
        require(type(amount) is int and amount >= 0, "Enter a whole-dollar fee.")
        s["fee"] = amount
        s["order"] = random.SystemRandom().sample(names, len(names))
    elif action == "undo":
        require(picks and not s["sales"], "Remove auction sales first.")
        picks.pop()
    elif action == "sale":
        require(order and len(order) == len(picks) and horse in brands and horse not in picks, "Check the auction horse.")
        if not name:
            s["sales"].pop(horse, None)
        else:
            require(name in names and type(amount) is int and amount >= 2 and amount % 2 == 0, "Use $2 increments.")
            s["sales"][horse] = [name, amount]
    elif action == "results":
        require(order and len(order) == len(picks), "Finish drafting first.")
        scores = data.get("scores")
        require(isinstance(scores, dict) and all(h in brands and type(v) in (int, float) and 1 <= v <= 25
                                                for h, v in scores.items()), "Scores must be between 1 and 25.")
        s["scores"] = scores
        if data.get("final"):
            places = data.get("places")
            require(isinstance(places, list) and all(isinstance(h, str) for h in places)
                    and sorted(places) == brands, "Give every horse a unique place from 1 to 9.")
            require(all(h in picks or h in s["sales"] for h in places[:3]), "Assign an owner to each prize horse first.")
            s["places"] = places
    else:
        raise ValueError("Unknown action.")


@night.route("/api/night/2026", methods=["GET", "POST"])
def snapshot():
    supplied = request.headers.get("X-Host", "")
    host = secrets.compare_digest(supplied.encode(), (host_key or "commissioner").encode())
    if supplied and not host:
        return jsonify(error="Check the commissioner code."), 403
    key = request.headers.get("X-Player", "")
    with closing(connect()) as db, db:
        cur = db.cursor()
        cur.execute("SELECT version, snapshot FROM christmas_nights WHERE season=2026")
        version, raw = cur.fetchone()
        state = json.loads(raw)
        issued = None
        if request.method == "POST":
            data = request.get_json()
            if data.get("version") != version:
                return jsonify(error="Board changed. Check the latest picks and try again."), 409
            try:
                issued = change(state, data, host, state["keys"].get(key))
            except ValueError as error:
                return jsonify(error=str(error)), 400
            query = "UPDATE christmas_nights SET version=version+1, snapshot=? WHERE season=2026 AND version=?"
            if not isinstance(db, sqlite3.Connection):
                query = query.replace("?", "%s")
            cur.execute(query, (json.dumps(state), version))
            if cur.rowcount != 1:
                return jsonify(error="Another change just landed. Please retry."), 409
            version += 1
        player = state.pop("keys").get(issued or key)
        return jsonify(**state, version=version, host=host, protected=bool(host_key), player=player, key=issued)
