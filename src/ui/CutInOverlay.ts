// ฉาก Cut-in ท่าไม้ตาย Overdrive เต็มจอสไตล์ Persona 5 / Honkai: Star Rail (0.7 วินาที)

export class CutInOverlay {
  private hideTimer: number | null = null;

  constructor(private readonly root: HTMLElement) {}

  public show(titleTh: string): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    const cleanTitle = titleTh.replace(/^⚡\s*OVERDRIVE!\s*/i, '').trim() || 'อัสนีบาตทลายสถาบัน!';

    this.root.innerHTML = `
      <div class="cutin-overlay" data-testid="overdrive-cutin">
        <div class="cutin-band">
          <div class="cutin-speedlines"></div>
          <img class="cutin-hero" src="./assets/sprites/leader_red.png" alt="เสือ Overdrive" />
          <div class="cutin-text">
            <div class="cutin-kicker">⚡ OVERDRIVE ULTIMATE!!</div>
            <div class="cutin-title">${cleanTitle}</div>
          </div>
        </div>
      </div>
    `;

    this.hideTimer = window.setTimeout(() => {
      this.root.innerHTML = '';
      this.hideTimer = null;
    }, 760);
  }

  public clear(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.root.innerHTML = '';
  }
}
