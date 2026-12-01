/** The guard world from the inertia scenario, without any rendering. */
import { createGuard, Night, Post } from "./inertia.ai.ts";

export const DT = 0.1; // seconds per tick
const SPEED = 70;      // px per second
const INSPECT_TIME = 1;
const REST_TIME = 2;
const GROWTH = 1 / 40; // suspicion gained per second while unchecked

export interface Settings {
  inertia: number;
  restCooldown: number;
  noise: number;
}

export class NightSim {
  time = 0;
  night: Night;
  reasoner: ReturnType<typeof createGuard>;
  /** Base suspicion before noise, per post. */
  private base: number[];
  private busy = 0;
  current = "";
  switches: number[] = []; // times when the target changed
  timeline: string[] = [];
  trail: { x: number; y: number }[] = [];
  walked = 0;

  constructor(public settings: Settings, private random: () => number = Math.random) {
    this.night = {
      guard: { x: 280, y: 170 },
      posts: [
        { name: "Gate", x: 80, y: 80, suspicion: 0 },
        { name: "Stables", x: 480, y: 90, suspicion: 0 },
        { name: "Well", x: 280, y: 300, suspicion: 0 },
      ],
    };
    this.base = [0.55, 0.5, 0.45];
    this.reasoner = createGuard(settings, () => this.time);
  }

  /** Rebuild the reasoner with new settings (history restarts). */
  configure(settings: Settings) {
    this.settings = settings;
    this.reasoner = createGuard(settings, () => this.time);
  }

  step() {
    const { night, settings } = this;
    night.posts.forEach((p, i) => {
      this.base[i] = Math.min(0.9, this.base[i] + GROWTH * DT);
      p.suspicion = Math.max(0, Math.min(1, this.base[i] + (this.random() - 0.5) * 2 * settings.noise));
    });

    const decision = this.reasoner.decide(night);
    const target = decision?.target as Post | undefined;
    const key = decision ? (target ? target.name : decision.action.type) : "Idle";
    if (key !== this.current) {
      this.switches.push(this.time);
      this.current = key;
      this.busy = 0;
    }
    this.timeline.push(key);
    if (this.timeline.length > 150) this.timeline.shift();

    const g = night.guard;
    if (target) {
      const d = Math.hypot(target.x - g.x, target.y - g.y);
      if (d > 1) {
        const step = Math.min(SPEED * DT, d);
        g.x += ((target.x - g.x) / d) * step;
        g.y += ((target.y - g.y) / d) * step;
        this.walked += step;
      } else if ((this.busy += DT) >= INSPECT_TIME) {
        this.base[night.posts.indexOf(target)] = 0; // all clear
        this.reasoner.endCurrent();
      }
    } else if (decision?.action.type === "Rest" && (this.busy += DT) >= REST_TIME) {
      this.reasoner.endCurrent();
    }

    this.trail.push({ x: g.x, y: g.y });
    if (this.trail.length > 80) this.trail.shift();
    this.time = Math.round((this.time + DT) * 10) / 10;
  }

  /** Target changes in the last `window` seconds. */
  recentSwitches(window = 10) {
    return this.switches.filter((t) => t > this.time - window).length;
  }
}
