import { CUT_ANGLE, DEEP_ANGLE, LIGHT_ANGLE, slipDegrees, type LocalDrift } from "../driving/local-drift";
import { canDriftBoost } from "../driving/vehicle-commands";

interface MeterVehicle {
  runtime?: {
    localDrift?: LocalDrift;
    localForwardSpeed?: number;
    localRightSpeed?: number;
    physicsState?: number;
    driftLifecycleB50?: number;
    earlierBoost?: number;
  };
  speedRaceMode?: { kind: string };
}

const MAX_ANGLE = 42;
const arc = Array.from({length: 28}, (_, i) => {
  const angle = i * MAX_ANGLE / 28;
  const color = angle < CUT_ANGLE ? "#65f1bc" : angle < DEEP_ANGLE ? "#ffda55" : "#ff7162";
  return `<path d="M10 12v11" stroke="${color}" stroke-width="3" transform="rotate(${(i + 0.5) * 90 / 28} 10 104)"/>`;
}).join("");

/** Purely visual, mounted outside the touch pad so it also works on a Mac. */
export class DriftMeter {
  readonly element = document.createElement("div");
  private readonly needle: SVGGElement;
  private readonly angle: SVGTextElement;
  private readonly jets: SVGTextElement;
  private lastDegrees = -1;
  private lastLabel = "";
  private enabled = false;

  constructor(body: HTMLElement, private readonly mobile: boolean) {
    const el = this.element;
    el.className = "practice-drift";
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = `position:fixed;left:calc(50% + 12vh);top:51%;width:clamp(80px,22vh,154px);
      pointer-events:none;user-select:none;z-index:8;filter:drop-shadow(0 1px 2px #041128a8)`;
    el.innerHTML = `<svg viewBox="0 0 116 124" style="display:block;width:100%;font-family:Arial,sans-serif">
      <path d="M10 17.5A86.5 86.5 0 0 1 96.5 104" stroke="#04162d88" fill="none" stroke-width="15"/>
      ${arc}
      <g><path d="M10 3L15 11 10 40 5 11Z" stroke="#173253" stroke-width="1.4" fill="white"/></g>
      <g fill="white" text-anchor="middle" style="paint-order:stroke;stroke:#0a1e3acc;stroke-width:3;stroke-linejoin:round">
        <text x="36" y="83" font-size="24" font-weight="900" font-style="italic"></text>
        <text x="38" y="106" font-size="18" font-weight="800" fill="#9ef5ff"></text>
      </g>
    </svg>`;
    this.needle = el.querySelector("g")!;
    this.angle = el.querySelector("text")!;
    this.jets = el.querySelectorAll("text")[1]!;
    body.append(el);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.element.hidden = true;
  }

  update(vehicle: MeterVehicle): void {
    const r = vehicle.runtime;
    const jets = canDriftBoost(vehicle) ? (r?.earlierBoost ?? 0) > 0 ? 2 : 1 : 0;
    const drift = r?.localDrift;
    const show = this.enabled && (!!drift || jets > 0);
    if (this.element.hidden === show) this.element.hidden = !show;
    if (!show) return;
    const slip = Math.abs(slipDegrees(r?.localForwardSpeed ?? 0, r?.localRightSpeed ?? 0));
    const degrees = Math.floor(slip);
    if (degrees !== this.lastDegrees) {
      this.lastDegrees = degrees;
      this.angle.textContent = degrees + "°";
      this.needle.setAttribute("transform", `rotate(${Math.min(degrees / MAX_ANGLE, 1) * 90} 10 104)`);
    }
    const label = jets ? (this.mobile ? "小噴" : "C ") + "×" + jets
      : drift?.phase === "cut" ? "斷位"
      : drift?.trim ? "修角"
      : slip >= DEEP_ANGLE ? "重甩" : slip >= CUT_ANGLE ? "可斷位" : slip >= LIGHT_ANGLE ? "輕甩" : "";
    if (label !== this.lastLabel) this.jets.textContent = this.lastLabel = label;
  }
}
