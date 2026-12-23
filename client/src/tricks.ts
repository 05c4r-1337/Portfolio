// Freestyle tricks as pure functions of progress: extra rotation around the quad's
// own axes, plus an offset in units of the quad's radius.

import type { Attitude } from './scene'

type Pose = Attitude & { dx: number; dy: number }
type Trick = { name: string; seconds: number; pose: (p: number) => Pose }

const TURN = Math.PI * 2
const level: Pose = { pitch: 0, yaw: 0, roll: 0, dx: 0, dy: 0 }
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
const smooth = (p: number) => p * p * (3 - 2 * p)
/** Pop up a little before rotating and settle back down after, like you do on the sticks. */
const pop = (p: number) => -0.45 * Math.sin(Math.PI * p)

const TRICKS: Trick[] = [
  { name: 'ROLL', seconds: 0.85, pose: p => ({ ...level, roll: TURN * ease(p), dy: pop(p) }) },
  { name: 'FLIP', seconds: 0.85, pose: p => ({ ...level, pitch: TURN * ease(p), dy: pop(p) }) },
  {
    name: 'POWER LOOP',
    seconds: 1.7,
    pose: p => {
      const a = TURN * smooth(p)
      return { ...level, pitch: -a, dx: Math.sin(a) * 0.8, dy: -(1 - Math.cos(a)) * 0.8 }
    },
  },
  { name: 'YAW SPIN', seconds: 1.1, pose: p => ({ ...level, yaw: TURN * 2 * ease(p), dy: pop(p) * 0.5 }) },
]

export class TrickPlayer {
  private next = 0
  private current: Trick | null = null
  private elapsed = 0

  get name(): string | null {
    return this.current?.name ?? null
  }

  /** Starts the next trick in the list; ignored while one is running. */
  start() {
    if (this.current) return
    this.current = TRICKS[this.next]
    this.next = (this.next + 1) % TRICKS.length
    this.elapsed = 0
  }

  step(dt: number): Pose {
    if (!this.current) return level
    this.elapsed += dt
    const p = this.elapsed / this.current.seconds
    if (p >= 1) {
      this.current = null
      return level
    }
    return this.current.pose(p)
  }
}
