"""
Multiple Choice Chess (app/utils/multipleChoiceChess/gameState.server.ts + API routes)
Redis + Lambda coordination protocol written in Wunderspec.

Models concurrent requests across:
  - join.ts     -> joinGame()              (atomic Lua JOIN_SCRIPT)
  - move.ts     -> applyMove()             (atomic Lua MOVE_SCRIPT, refreshing mover last_seen)
  - resign.ts   -> resignGame()            (atomic Lua RESIGN_SCRIPT vs pre-fix raw HSET)
  - claimWin.ts -> claimWinByAbandonment() (atomic Lua CLAIM_WIN_SCRIPT vs pre-fix raw HSET)
  - state.ts    -> touchPlayer()           (refreshes player last_seen while active)

Commands:
  uvx --from wunderspec==0.141.1 wunderspec lint tests/specs/multiple_choice_chess.py
  uvx --from wunderspec==0.141.1 wunderspec check tests/specs/multiple_choice_chess.py --instance fixed_atomic --property all_safe
  node scripts/generate-mcc-traces.mjs
"""

from wunderspec import (
    And,
    Expr,
    Forall,
    Param,
    Set,
    StateVar,
    Val,
)
from wunderspec.machine import (
    Context,
    MachineStateBase,
    action,
    example,
    instance,
    invariant,
    state,
)


@state
class MCCState(MachineStateBase):
    COLORS: Param[set[str]]
    MAX_PLY: Param[int]
    FIX_ATOMIC_END: Param[bool]
    FIX_TOUCH_ON_MOVE: Param[bool]

    # Redis hash `multipleChoiceChess:game:<id>`
    status: StateVar[str]         # "waiting" | "active" | "complete"
    turn: StateVar[str]           # "white" | "black"
    ply: StateVar[int]            # 0..MAX_PLY (represents distinct FENs)
    result: StateVar[str]         # "none" | "white" | "black" | "draw"
    result_reason: StateVar[str]  # "none" | "checkmate" | "draw" | "resignation" | "abandonment"

    # Whether each player's last_seen is within the 90s abandonment threshold
    seen_fresh: StateVar[dict[str, bool]]

    # Per-player in-flight HTTP request state (split between getGame() and Redis write)
    # "idle" | "join_checked" | "move_checked" | "resign_checked" | "claim_checked"
    req_pc: StateVar[dict[str, str]]
    req_ply: StateVar[dict[str, int]]

    # Ghost / verification counters
    joins_succeeded: StateVar[int]
    terminal_acks: StateVar[int]
    result_overwritten: StateVar[bool]
    claimed_live_opponent: StateVar[bool]


def other_color(p: Expr) -> Expr:
    return Val("black").if_(p == "white").else_(Val("white"))


@action(init=True)
def init(c: Context[MCCState]):
    s = c.state
    s.status = Val("waiting")
    s.turn = Val("white")
    s.ply = Val(0)
    s.result = Val("none")
    s.result_reason = Val("none")
    s.seen_fresh = s.COLORS.map_to(lambda _: Val(True))
    s.req_pc = s.COLORS.map_to(lambda _: Val("idle"))
    s.req_ply = s.COLORS.map_to(lambda _: Val(0))
    s.joins_succeeded = Val(0)
    s.terminal_acks = Val(0)
    s.result_overwritten = Val(False)
    s.claimed_live_opponent = Val(False)


@action(inline=False)
def join_read(c: Context[MCCState], p: Expr):
    """join.ts: two callers can concurrently read status == 'waiting'."""
    s = c.state
    c.assume(s.req_pc[p] == "idle")
    c.assume(s.status == "waiting")
    s.req_pc[p] = Val("join_checked")


@action(inline=False)
def join_write(c: Context[MCCState], p: Expr):
    """gameState.server.ts: atomic Lua JOIN_SCRIPT."""
    s = c.state
    c.assume(s.req_pc[p] == "join_checked")
    won = c.cache(s.status == "waiting")
    s.status = Val("active").if_(won).else_(s.status)
    s.joins_succeeded = (s.joins_succeeded + 1).if_(won).else_(s.joins_succeeded)
    s.req_pc[p] = Val("idle")


@action(inline=False)
def player_goes_stale(c: Context[MCCState], p: Expr):
    """90s passes without player p polling state.ts."""
    s = c.state
    c.assume(s.status == "active")
    c.assume(s.seen_fresh[p])
    s.seen_fresh[p] = Val(False)


@action(inline=False)
def poll_touch(c: Context[MCCState], p: Expr):
    """state.ts: player p polls and touchPlayer() refreshes last_seen."""
    s = c.state
    c.assume(s.status == "active")
    c.assume(~s.seen_fresh[p])
    s.seen_fresh[p] = Val(True)


@action(inline=False)
def move_read(c: Context[MCCState], p: Expr):
    """move.ts: getGame() checks active & player's turn, validates legal move."""
    s = c.state
    c.assume(s.req_pc[p] == "idle")
    c.assume(s.status == "active")
    c.assume(s.turn == p)
    c.assume(s.ply < s.MAX_PLY)
    s.req_pc[p] = Val("move_checked")
    s.req_ply[p] = s.ply


@action(inline=False)
def move_write_continue(c: Context[MCCState], p: Expr):
    """MOVE_SCRIPT: non-terminal move (atomic on fen == fromFen & status == 'active')."""
    s = c.state
    c.assume(s.req_pc[p] == "move_checked")
    applied = c.cache((s.status == "active") & (s.ply == s.req_ply[p]))
    s.ply = (s.ply + 1).if_(applied).else_(s.ply)
    s.turn = other_color(p).if_(applied).else_(s.turn)
    s.seen_fresh[p] = Val(True).if_(applied & s.FIX_TOUCH_ON_MOVE).else_(s.seen_fresh[p])
    s.req_pc[p] = Val("idle")


@action(inline=False)
def move_write_checkmate(c: Context[MCCState], p: Expr):
    """MOVE_SCRIPT: checkmate move ends the game (move.ts also advances turn to nextTurn)."""
    s = c.state
    c.assume(s.req_pc[p] == "move_checked")
    applied = c.cache((s.status == "active") & (s.ply == s.req_ply[p]))
    s.ply = (s.ply + 1).if_(applied).else_(s.ply)
    s.turn = other_color(p).if_(applied).else_(s.turn)
    s.status = Val("complete").if_(applied).else_(s.status)
    s.result = p.if_(applied).else_(s.result)
    s.result_reason = Val("checkmate").if_(applied).else_(s.result_reason)
    s.terminal_acks = (s.terminal_acks + 1).if_(applied).else_(s.terminal_acks)
    s.seen_fresh[p] = Val(True).if_(applied & s.FIX_TOUCH_ON_MOVE).else_(s.seen_fresh[p])
    s.req_pc[p] = Val("idle")


@action(inline=False)
def move_write_draw(c: Context[MCCState], p: Expr):
    """MOVE_SCRIPT: draw move ends the game (enabled on ply 0 via 50-move clock)."""
    s = c.state
    c.assume(s.req_pc[p] == "move_checked")
    c.assume(s.req_ply[p] == 0)
    applied = c.cache((s.status == "active") & (s.ply == s.req_ply[p]))
    s.ply = (s.ply + 1).if_(applied).else_(s.ply)
    s.turn = other_color(p).if_(applied).else_(s.turn)
    s.status = Val("complete").if_(applied).else_(s.status)
    s.result = Val("draw").if_(applied).else_(s.result)
    s.result_reason = Val("draw").if_(applied).else_(s.result_reason)
    s.terminal_acks = (s.terminal_acks + 1).if_(applied).else_(s.terminal_acks)
    s.seen_fresh[p] = Val(True).if_(applied & s.FIX_TOUCH_ON_MOVE).else_(s.seen_fresh[p])
    s.req_pc[p] = Val("idle")


@action(inline=False)
def resign_read(c: Context[MCCState], p: Expr):
    """resign.ts: getGame() sees status == 'active'."""
    s = c.state
    c.assume(s.req_pc[p] == "idle")
    c.assume(s.status == "active")
    s.req_pc[p] = Val("resign_checked")


@action(inline=False)
def resign_write(c: Context[MCCState], p: Expr):
    """resignGame(): atomic Lua RESIGN_SCRIPT (fixed) vs unconditional HSET (buggy)."""
    s = c.state
    c.assume(s.req_pc[p] == "resign_checked")
    winner = other_color(p)
    was_active = c.cache(s.status == "active")
    was_complete = c.cache(s.status == "complete")
    writes = c.cache(was_active | ~s.FIX_ATOMIC_END)
    overwrites = c.cache(
        writes & was_complete & ((s.result != winner) | (s.result_reason != "resignation"))
    )
    s.status = Val("complete").if_(writes).else_(s.status)
    s.result = winner.if_(writes).else_(s.result)
    s.result_reason = Val("resignation").if_(writes).else_(s.result_reason)
    s.terminal_acks = (s.terminal_acks + 1).if_(writes).else_(s.terminal_acks)
    s.result_overwritten = s.result_overwritten | overwrites
    s.req_pc[p] = Val("idle")


@action(inline=False)
def claim_read(c: Context[MCCState], p: Expr):
    """claimWin.ts: getGame() sees status == 'active' & opponent inactive >= 90s."""
    s = c.state
    c.assume(s.req_pc[p] == "idle")
    c.assume(s.status == "active")
    other = other_color(p)
    c.assume(~s.seen_fresh[other])
    s.req_pc[p] = Val("claim_checked")


@action(inline=False)
def claim_write(c: Context[MCCState], p: Expr):
    """claimWinByAbandonment(): atomic Lua CLAIM_WIN_SCRIPT (fixed) vs unconditional HSET (buggy)."""
    s = c.state
    c.assume(s.req_pc[p] == "claim_checked")
    other = other_color(p)
    was_active = c.cache(s.status == "active")
    was_complete = c.cache(s.status == "complete")
    opp_live = c.cache(s.seen_fresh[other])
    writes = c.cache((was_active & ~opp_live) | ~s.FIX_ATOMIC_END)
    overwrites = c.cache(
        writes & was_complete & ((s.result != p) | (s.result_reason != "abandonment"))
    )
    claimed_live = c.cache(writes & opp_live)
    s.status = Val("complete").if_(writes).else_(s.status)
    s.result = p.if_(writes).else_(s.result)
    s.result_reason = Val("abandonment").if_(writes).else_(s.result_reason)
    s.terminal_acks = (s.terminal_acks + 1).if_(writes).else_(s.terminal_acks)
    s.result_overwritten = s.result_overwritten | overwrites
    s.claimed_live_opponent = s.claimed_live_opponent | claimed_live
    s.req_pc[p] = Val("idle")


@action(inline=False)
def done(c: Context[MCCState]):
    """Terminal stutter once complete and no in-flight requests remain."""
    s = c.state
    c.assume(s.status == "complete")
    c.assume(Forall(s.req_pc[p] == "idle" for p in s.COLORS))


@action
def step(c: Context[MCCState]):
    (
        a_join_r,
        a_join_w,
        a_stale,
        a_touch,
        a_move_r,
        a_move_c,
        a_move_m,
        a_move_d,
        a_resign_r,
        a_resign_w,
        a_claim_r,
        a_claim_w,
        a_done,
    ) = c.alternatives(
        "JoinRead",
        "JoinWrite",
        "PlayerGoesStale",
        "PollTouch",
        "MoveRead",
        "MoveWriteContinue",
        "MoveWriteCheckmate",
        "MoveWriteDraw",
        "ResignRead",
        "ResignWrite",
        "ClaimRead",
        "ClaimWrite",
        "Done",
    )
    with a_join_r:
        with c.one_of(c.state.COLORS, "p") as p:
            join_read(c, p)
    with a_join_w:
        with c.one_of(c.state.COLORS, "p") as p:
            join_write(c, p)
    with a_stale:
        with c.one_of(c.state.COLORS, "p") as p:
            player_goes_stale(c, p)
    with a_touch:
        with c.one_of(c.state.COLORS, "p") as p:
            poll_touch(c, p)
    with a_move_r:
        with c.one_of(c.state.COLORS, "p") as p:
            move_read(c, p)
    with a_move_c:
        with c.one_of(c.state.COLORS, "p") as p:
            move_write_continue(c, p)
    with a_move_m:
        with c.one_of(c.state.COLORS, "p") as p:
            move_write_checkmate(c, p)
    with a_move_d:
        with c.one_of(c.state.COLORS, "p") as p:
            move_write_draw(c, p)
    with a_resign_r:
        with c.one_of(c.state.COLORS, "p") as p:
            resign_read(c, p)
    with a_resign_w:
        with c.one_of(c.state.COLORS, "p") as p:
            resign_write(c, p)
    with a_claim_r:
        with c.one_of(c.state.COLORS, "p") as p:
            claim_read(c, p)
    with a_claim_w:
        with c.one_of(c.state.COLORS, "p") as p:
            claim_write(c, p)
    with a_done:
        done(c)


@invariant
def at_most_one_join(s: MCCState) -> Expr:
    return s.joins_succeeded <= 1


@invariant
def single_terminal_outcome(s: MCCState) -> Expr:
    return s.terminal_acks <= 1


@invariant
def result_immutable(s: MCCState) -> Expr:
    return ~s.result_overwritten


@invariant
def no_abandonment_on_live_opponent(s: MCCState) -> Expr:
    return ~s.claimed_live_opponent


@invariant
def complete_has_result(s: MCCState) -> Expr:
    return (s.status != "complete") | ((s.result != "none") & (s.result_reason != "none"))


@invariant
def all_safe(s: MCCState) -> Expr:
    return And(
        at_most_one_join(s),
        single_terminal_outcome(s),
        result_immutable(s),
        no_abandonment_on_live_opponent(s),
        complete_has_result(s),
    )


@example
def reached_complete(s: MCCState) -> Expr:
    """Game reaches complete with no in-flight requests remaining."""
    return (s.status == "complete") & Forall(s.req_pc[p] == "idle" for p in s.COLORS)


@example
def raced_join(s: MCCState) -> Expr:
    """Two join requests concurrently read status == 'waiting'."""
    return (s.status == "waiting") & Forall(s.req_pc[p] == "join_checked" for p in s.COLORS)


@example
def raced_double_resign(s: MCCState) -> Expr:
    """Both players concurrently passed resign.ts getGame() before either wrote."""
    return (s.status == "active") & Forall(s.req_pc[p] == "resign_checked" for p in s.COLORS)


@example
def raced_move_and_resign(s: MCCState) -> Expr:
    """One player is mid-move while the other is mid-resign."""
    return (s.status == "active") & (
        ((s.req_pc["white"] == "move_checked") & (s.req_pc["black"] == "resign_checked"))
        | ((s.req_pc["black"] == "move_checked") & (s.req_pc["white"] == "resign_checked"))
    )


@example
def raced_claim_and_reconnect(s: MCCState) -> Expr:
    """A player holds an in-flight abandonment claim after the opponent became live again."""
    return (s.status == "active") & (
        ((s.req_pc["white"] == "claim_checked") & s.seen_fresh["black"])
        | ((s.req_pc["black"] == "claim_checked") & s.seen_fresh["white"])
    )


@instance
def buggy_current() -> MCCState:
    return MCCState(
        COLORS=Set("white", "black"),
        MAX_PLY=Val(2),
        FIX_ATOMIC_END=Val(False),
        FIX_TOUCH_ON_MOVE=Val(False),
    )


@instance
def fixed_atomic() -> MCCState:
    return MCCState(
        COLORS=Set("white", "black"),
        MAX_PLY=Val(2),
        FIX_ATOMIC_END=Val(True),
        FIX_TOUCH_ON_MOVE=Val(True),
    )
