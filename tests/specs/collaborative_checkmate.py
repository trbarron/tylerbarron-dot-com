"""
Collaborative Checkmate (app/utils/collaborativeCheckmate/game.server.ts)
Redis + Lambda turn-coordination protocol written in Wunderspec.

Models setup, alternating White/Black turns, 15s turn deadlines, Stockfish
computation, >20s stall recovery, and game finish. In a two-player game Maia plays
Black, so Black's turn is due the moment it starts.

Commands:
  uvx wunderspec lint tests/specs/collaborative_checkmate.py
  uvx wunderspec check tests/specs/collaborative_checkmate.py --instance fixed_2_workers --property all_safe
  uvx wunderspec check tests/specs/collaborative_checkmate.py --instance maia_2_workers --property all_safe
  node scripts/generate-cc-traces.mjs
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
class CCState(MachineStateBase):
    WORKERS: Param[set[str]]
    MAX_PLY: Param[int]
    FIX_CAS_SAVED: Param[bool]
    FIX_LOCK_TOKEN: Param[bool]
    MAIA: Param[bool]  # Maia plays Black

    # "setup" | "white_select" | "white_compute" | "black_select" | "black_compute" | "finished"
    phase: StateVar[str]
    ply: StateVar[int]
    turn_due: StateVar[bool]  # active selection turn reached deadline or team lock-in
    lock: StateVar[str]  # "none" | worker id
    stuck: StateVar[bool]  # computingSince > 20s and 15s lock expired
    started: StateVar[int]  # Redis games_started counter
    finished: StateVar[int]  # Redis games_finished counter
    stole_lock: StateVar[bool]  # a worker deleted another worker's lock
    pc: StateVar[dict[str, str]]  # "idle"|"saw_start"|"have_lock"|"choosing"|"finishing"
    w_ply: StateVar[dict[str, int]]  # ply captured by worker at beginCompute


def is_select(phase: Expr) -> Expr:
    return (phase == "white_select") | (phase == "black_select")


def is_compute(phase: Expr) -> Expr:
    return (phase == "white_compute") | (phase == "black_compute")


def compute_due(s: CCState) -> Expr:
    return (is_select(s.phase) & s.turn_due) | (is_compute(s.phase) & s.stuck)


@action(init=True)
def init(c: Context[CCState]):
    s = c.state
    s.phase = Val("setup")
    s.ply = Val(0)
    s.turn_due = Val(False)
    s.lock = Val("none")
    s.stuck = Val(False)
    s.started = Val(0)
    s.finished = Val(0)
    s.stole_lock = Val(False)
    s.pc = s.WORKERS.map_to(lambda _: Val("idle"))
    s.w_ply = s.WORKERS.map_to(lambda _: Val(0))


@action(inline=False)
def load_start(c: Context[CCState], w: Expr):
    """A poll loads the game while all four seats are ready in setup."""
    s = c.state
    c.assume(s.pc[w] == "idle")
    c.assume(s.phase == "setup")
    s.pc[w] = Val("saw_start")


@action(inline=False)
def commit_start(c: Context[CCState], w: Expr):
    """advance() runs update(start) and increments games_started."""
    s = c.state
    c.assume(s.pc[w] == "saw_start")
    did_start = c.cache(s.phase == "setup")
    s.phase = Val("white_select").if_(did_start).else_(s.phase)
    s.turn_due = Val(False).if_(did_start).else_(s.turn_due)
    bumps = did_start | ~s.FIX_CAS_SAVED
    s.started = (s.started + 1).if_(bumps).else_(s.started)
    s.pc[w] = Val("idle")


@action(inline=False)
def turn_deadline(c: Context[CCState]):
    """Active team submits moves and the 15s turn deadline elapses (due == 'compute')."""
    s = c.state
    c.assume(is_select(s.phase))
    c.assume(~s.turn_due)
    s.turn_due = Val(True)


@action(inline=False)
def acquire_lock(c: Context[CCState], w: Expr):
    """A poll sees due(game) == 'compute' and acquires lockKey with SET NX PX."""
    s = c.state
    c.assume(s.pc[w] == "idle")
    c.assume(compute_due(s))
    c.assume(s.lock == "none")
    s.lock = w
    s.pc[w] = Val("have_lock")


@action(inline=False)
def begin_compute(c: Context[CCState], w: Expr):
    """Inside the lock, update(beginCompute) marks the active side as computing."""
    s = c.state
    c.assume(s.pc[w] == "have_lock")
    can_begin = c.cache(compute_due(s))
    next_compute = Val("white_compute").if_(
        (s.phase == "white_select") | (s.phase == "white_compute")
    ).else_(Val("black_compute"))
    s.phase = next_compute.if_(can_begin).else_(s.phase)
    s.turn_due = Val(False).if_(can_begin).else_(s.turn_due)
    s.stuck = Val(False).if_(can_begin).else_(s.stuck)
    s.w_ply[w] = s.ply.if_(can_begin).else_(s.w_ply[w])
    s.pc[w] = Val("choosing").if_(can_begin).else_(Val("finishing"))


@action(inline=False)
def compute_stalls(c: Context[CCState]):
    """Stockfish stalls >20s: the 15s lock expires and retry becomes due."""
    s = c.state
    c.assume(is_compute(s.phase))
    c.assume(~s.stuck)
    s.lock = Val("none")
    s.stuck = Val(True)


@action(inline=False)
def apply_next_turn(c: Context[CCState], w: Expr):
    """Stockfish returns a non-terminal move: hand turn to the other team."""
    s = c.state
    c.assume(s.pc[w] == "choosing")
    c.assume(s.ply < s.MAX_PLY)
    did_apply = c.cache(is_compute(s.phase) & (s.ply == s.w_ply[w]))
    next_select = Val("black_select").if_(s.phase == "white_compute").else_(
        Val("white_select")
    )
    maias_turn = c.cache(s.MAIA & (s.phase == "white_compute"))
    s.phase = next_select.if_(did_apply).else_(s.phase)
    s.ply = (s.ply + 1).if_(did_apply).else_(s.ply)
    s.turn_due = maias_turn.if_(did_apply).else_(s.turn_due)
    s.stuck = Val(False).if_(did_apply).else_(s.stuck)
    s.pc[w] = Val("finishing")


@action(inline=False)
def apply_checkmate(c: Context[CCState], w: Expr):
    """Stockfish returns a game-ending move (checkmate/draw), or worker wakes up after game ended."""
    s = c.state
    c.assume(s.pc[w] == "choosing")
    did_apply = c.cache(is_compute(s.phase) & (s.ply == s.w_ply[w]))
    already_ended_same_ply = c.cache(
        (s.phase == "finished") & (s.ply == s.w_ply[w] + 1)
    )
    s.phase = Val("finished").if_(did_apply).else_(s.phase)
    s.ply = (s.ply + 1).if_(did_apply).else_(s.ply)
    s.stuck = Val(False).if_(did_apply).else_(s.stuck)
    # Buggy code checked `after.result && after.moves.length === ply + 1`,
    # which fired even on a no-op update. Fixed code gates on `saved`.
    records = did_apply | (~s.FIX_CAS_SAVED & already_ended_same_ply)
    s.finished = (s.finished + 1).if_(records).else_(s.finished)
    s.pc[w] = Val("finishing")


@action(inline=False)
def release_lock(c: Context[CCState], w: Expr):
    """finally releases lockKey (unconditional DEL vs token-checked UNLOCK_SCRIPT)."""
    s = c.state
    c.assume(s.pc[w] == "finishing")
    owns = c.cache(s.lock == w)
    other_holds = c.cache((s.lock != "none") & ~owns)
    s.stole_lock = s.stole_lock | (~s.FIX_LOCK_TOKEN & other_holds)
    clears = owns | ~s.FIX_LOCK_TOKEN
    s.lock = Val("none").if_(clears).else_(s.lock)
    s.pc[w] = Val("idle")


@action(inline=False)
def done(c: Context[CCState]):
    """Valid terminal state (keeps NoDeadlock satisfied in TLC)."""
    s = c.state
    c.assume(s.phase == "finished")
    c.assume(Forall(s.pc[w] == "idle" for w in s.WORKERS))


@action
def step(c: Context[CCState]):
    (
        a_load,
        a_start,
        a_deadline,
        a_lock,
        a_begin,
        a_stall,
        a_next,
        a_mate,
        a_unlock,
        a_done,
    ) = c.alternatives(
        "LoadStart",
        "CommitStart",
        "TurnDeadline",
        "AcquireLock",
        "BeginCompute",
        "ComputeStalls",
        "ApplyNextTurn",
        "ApplyCheckmate",
        "ReleaseLock",
        "Done",
    )
    with a_load:
        with c.one_of(c.state.WORKERS, "w") as w:
            load_start(c, w)
    with a_start:
        with c.one_of(c.state.WORKERS, "w") as w:
            commit_start(c, w)
    with a_deadline:
        turn_deadline(c)
    with a_lock:
        with c.one_of(c.state.WORKERS, "w") as w:
            acquire_lock(c, w)
    with a_begin:
        with c.one_of(c.state.WORKERS, "w") as w:
            begin_compute(c, w)
    with a_stall:
        compute_stalls(c)
    with a_next:
        with c.one_of(c.state.WORKERS, "w") as w:
            apply_next_turn(c, w)
    with a_mate:
        with c.one_of(c.state.WORKERS, "w") as w:
            apply_checkmate(c, w)
    with a_unlock:
        with c.one_of(c.state.WORKERS, "w") as w:
            release_lock(c, w)
    with a_done:
        done(c)


@invariant
def ply_bounded(s: CCState) -> Expr:
    return s.ply <= s.MAX_PLY + 1


@invariant
def started_once(s: CCState) -> Expr:
    return s.started <= 1


@invariant
def finished_once(s: CCState) -> Expr:
    return s.finished <= 1


@invariant
def lock_owner_only(s: CCState) -> Expr:
    return ~s.stole_lock


@invariant
def all_safe(s: CCState) -> Expr:
    return And(
        ply_bounded(s),
        started_once(s),
        finished_once(s),
        lock_owner_only(s),
    )


@example
def reached_finished(s: CCState) -> Expr:
    """Game reaches finished with both workers idle."""
    return (s.phase == "finished") & Forall(s.pc[w] == "idle" for w in s.WORKERS)


@example
def two_workers_raced_start(s: CCState) -> Expr:
    """Both workers loaded ready setup concurrently."""
    return (s.phase == "setup") & Forall(s.pc[w] == "saw_start" for w in s.WORKERS)


@example
def two_workers_computing(s: CCState) -> Expr:
    """A worker stalled >20s and the retry worker entered choosing alongside it."""
    return is_compute(s.phase) & Forall(s.pc[w] == "choosing" for w in s.WORKERS)


@example
def cross_turn_stale(s: CCState) -> Expr:
    """A worker from an earlier ply is still choosing while the next turn runs."""
    return (s.ply >= 1) & (
        ((s.pc["w1"] == "choosing") & (s.w_ply["w1"] < s.ply))
        | ((s.pc["w2"] == "choosing") & (s.w_ply["w2"] < s.ply))
    )


@instance
def buggy_2_workers() -> CCState:
    return CCState(
        WORKERS=Set("w1", "w2"),
        MAX_PLY=Val(2),
        FIX_CAS_SAVED=Val(False),
        FIX_LOCK_TOKEN=Val(False),
        MAIA=Val(False),
    )


@instance
def fixed_2_workers() -> CCState:
    return CCState(
        WORKERS=Set("w1", "w2"),
        MAX_PLY=Val(2),
        FIX_CAS_SAVED=Val(True),
        FIX_LOCK_TOKEN=Val(True),
        MAIA=Val(False),
    )


@instance
def maia_2_workers() -> CCState:
    return CCState(
        WORKERS=Set("w1", "w2"),
        MAX_PLY=Val(2),
        FIX_CAS_SAVED=Val(True),
        FIX_LOCK_TOKEN=Val(True),
        MAIA=Val(True),
    )
