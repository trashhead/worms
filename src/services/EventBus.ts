import { EventEmitter } from "node:events"
import { Service } from "typedi"
import type { MatchEvent, Snapshot } from "../../shared/types"

interface Events {
  /** Stored game state changed. userIds includes anyone just removed. */
  "game-changed": [gameId: string, userIds: string[]]
  snapshot: [gameId: string, snapshot: Snapshot]
  "match-event": [gameId: string, event: MatchEvent]
}

/** Lets game logic publish updates without knowing about WebSockets. */
@Service()
export class EventBus extends EventEmitter<Events> {}
