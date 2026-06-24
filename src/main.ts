import Phaser from "phaser";
import "./style.css";
import { defaultSave, type SaveData, ytBridge } from "./ytBridge";

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

const GAME_WIDTH = 390;
const GAME_HEIGHT = 844;
const LANES = [92, 195, 298];

const palette = {
  ink: "#203a2d",
  paper: "#fff7df",
  paperDark: "#ead9ad",
  green: "#4d8c38",
  greenDark: "#2e5e28",
  red: "#df574c",
  yellow: "#f0b83f",
  blue: "#4a91b8",
  shelf: "#c8793a",
  floor: "#f4e8c7",
  shadow: "#17281f"
};

type UpgradeKey = keyof SaveData["upgrades"];

type SpawnType = "apple" | "bread" | "milk" | "coin" | "spill" | "box";

type FallingItem = {
  sprite: Phaser.GameObjects.Sprite;
  type: SpawnType;
  lane: number;
  hit: boolean;
};

const gameText = {
  fontFamily: "Arial, Helvetica, sans-serif",
  color: palette.ink
};

let globalReadySent = false;

function money(value: number): string {
  return `$${Math.floor(value)}`;
}

function cloneSave(save: SaveData): SaveData {
  return {
    version: save.version,
    cash: Math.max(0, Math.floor(save.cash)),
    bestScore: Math.max(0, Math.floor(save.bestScore)),
    upgrades: {
      cart: Math.max(0, Math.floor(save.upgrades.cart)),
      profit: Math.max(0, Math.floor(save.upgrades.profit)),
      magnet: Math.max(0, Math.floor(save.upgrades.magnet))
    }
  };
}

function notifyReadyOnce(): void {
  if (globalReadySent) return;
  globalReadySent = true;
  ytBridge.gameReady();
}

class MarketMusic {
  private context?: AudioContext;
  private master?: GainNode;
  private intervalId?: number;
  private step = 0;
  private userEnabled = true;
  private platformEnabled = ytBridge.isAudioEnabled();

  constructor() {
    ytBridge.onAudioChanged((isEnabled) => {
      if (!ytBridge.isInPlayables()) return;
      this.platformEnabled = isEnabled;
      this.syncPlayback();
    });
  }

  isEnabled(): boolean {
    return this.userEnabled && this.platformEnabled;
  }

  toggle(): boolean {
    this.userEnabled = !this.userEnabled;
    if (this.isEnabled()) {
      this.startFromGesture();
    } else {
      this.syncPlayback();
    }
    return this.isEnabled();
  }

  startFromGesture(): void {
    if (!this.isEnabled()) return;
    const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtor) return;

    this.context ??= new AudioCtor();
    this.master ??= this.createMaster(this.context);
    void this.context.resume().then(() => this.startLoop()).catch(() => undefined);
  }

  pause(): void {
    this.stopLoop();
    void this.context?.suspend().catch(() => undefined);
  }

  resume(): void {
    if (!this.context || !this.isEnabled()) return;
    void this.context.resume().then(() => this.startLoop()).catch(() => undefined);
  }

  playPickup(): void {
    if (!this.context || !this.master || !this.isEnabled()) return;
    const now = this.context.currentTime;
    this.playTone(880, now, 0.07, "square", 0.035);
    this.playTone(1174.66, now + 0.055, 0.08, "square", 0.025);
  }

  playBump(): void {
    if (!this.context || !this.master || !this.isEnabled()) return;
    const now = this.context.currentTime;
    this.playTone(130.81, now, 0.12, "sawtooth", 0.045);
  }

  private createMaster(context: AudioContext): GainNode {
    const master = context.createGain();
    master.gain.value = 0.12;
    master.connect(context.destination);
    return master;
  }

  private syncPlayback(): void {
    if (!this.context) return;
    if (this.isEnabled()) {
      void this.context.resume().then(() => this.startLoop()).catch(() => undefined);
    } else {
      this.pause();
    }
  }

  private startLoop(): void {
    if (this.intervalId || !this.context || !this.master || !this.isEnabled()) return;
    this.intervalId = window.setInterval(() => this.playStep(), 245);
    this.playStep();
  }

  private stopLoop(): void {
    if (!this.intervalId) return;
    window.clearInterval(this.intervalId);
    this.intervalId = undefined;
  }

  private playStep(): void {
    if (!this.context || !this.master || !this.isEnabled()) return;
    const now = this.context.currentTime;
    const bassLine = [196, 196, 246.94, 196, 293.66, 246.94, 220, 246.94];
    const melody = [392, 0, 493.88, 0, 587.33, 0, 493.88, 440];
    const current = this.step % bassLine.length;

    this.playTone(bassLine[current], now, 0.16, "triangle", 0.045);
    if (melody[current] > 0) {
      this.playTone(melody[current], now + 0.035, 0.105, "square", 0.025);
    }
    if (current === 0 || current === 4) {
      this.playTone(98, now, 0.07, "sine", 0.06);
    }

    this.step += 1;
  }

  private playTone(
    frequency: number,
    startAt: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
  }
}

const marketMusic = new MarketMusic();

function drawReceiptPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  color = palette.paper
): Phaser.GameObjects.Container {
  const container = scene.add.container(x, y);
  const paper = scene.add.graphics();
  paper.fillStyle(Phaser.Display.Color.HexStringToColor(color).color, 1);
  paper.lineStyle(3, Phaser.Display.Color.HexStringToColor(palette.ink).color, 1);
  paper.fillRoundedRect(-width / 2, -height / 2, width, height, 8);
  paper.strokeRoundedRect(-width / 2, -height / 2, width, height, 8);

  paper.lineStyle(1, Phaser.Display.Color.HexStringToColor(palette.paperDark).color, 1);
  for (let offset = -height / 2 + 20; offset < height / 2; offset += 24) {
    paper.lineBetween(-width / 2 + 18, offset, width / 2 - 18, offset);
  }

  container.add(paper);
  return container;
}

function makeStickerButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  fill: string,
  onClick: () => void
): Phaser.GameObjects.Container {
  const container = scene.add.container(x, y);
  const base = scene.add.graphics();
  const fillColor = Phaser.Display.Color.HexStringToColor(fill).color;
  const inkColor = Phaser.Display.Color.HexStringToColor(palette.ink).color;

  base.fillStyle(fillColor, 1);
  base.lineStyle(3, inkColor, 1);
  base.fillRoundedRect(-width / 2, -height / 2, width, height, 10);
  base.strokeRoundedRect(-width / 2, -height / 2, width, height, 10);
  base.lineStyle(2, Phaser.Display.Color.HexStringToColor("#ffffff").color, 0.5);
  base.lineBetween(-width / 2 + 14, -height / 2 + 12, width / 2 - 14, -height / 2 + 12);

  const text = scene.add
    .text(0, 1, label, {
      ...gameText,
      fontSize: "24px",
      fontStyle: "900"
    })
    .setOrigin(0.5);

  const hitZone = scene.add.zone(0, 0, width, height).setOrigin(0.5);

  container.add([base, text, hitZone]);
  container.setSize(width, height);
  hitZone.setInteractive({ useHandCursor: true });
  hitZone.on("pointerdown", (pointer: Phaser.Input.Pointer, localX: number, localY: number, event: Phaser.Types.Input.EventData) => {
    event.stopPropagation();
    marketMusic.startFromGesture();
    scene.tweens.add({ targets: container, scale: 0.94, duration: 60, yoyo: true });
    onClick();
  });
  return container;
}

function addPriceTag(
  scene: Phaser.Scene,
  x: number,
  y: number,
  textValue: string,
  fill = palette.yellow,
  fontSize = 18
): Phaser.GameObjects.Container {
  const container = scene.add.container(x, y);
  const tag = scene.add.graphics();
  tag.fillStyle(Phaser.Display.Color.HexStringToColor(fill).color, 1);
  tag.lineStyle(2, Phaser.Display.Color.HexStringToColor(palette.ink).color, 1);
  tag.fillRoundedRect(-72, -18, 144, 36, 6);
  tag.strokeRoundedRect(-72, -18, 144, 36, 6);
  tag.fillStyle(Phaser.Display.Color.HexStringToColor(palette.ink).color, 1);
  tag.fillCircle(-57, 0, 4);

  const label = scene.add
    .text(6, 1, textValue, {
      ...gameText,
      fontSize: `${fontSize}px`,
      fontStyle: "900",
      fixedWidth: 118,
      align: "center"
    })
    .setOrigin(0.5);

  container.add([tag, label]);
  return container;
}

function makeProgressBar(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number
): { frame: Phaser.GameObjects.Graphics; fill: Phaser.GameObjects.Graphics; setValue: (value: number) => void } {
  const frame = scene.add.graphics();
  const fill = scene.add.graphics();
  const draw = (value: number) => {
    fill.clear();
    fill.fillStyle(Phaser.Display.Color.HexStringToColor(palette.green).color, 1);
    fill.fillRoundedRect(x, y, Math.max(0, Math.min(1, value)) * width, height, 6);
  };

  frame.fillStyle(Phaser.Display.Color.HexStringToColor("#ffffff").color, 0.9);
  frame.lineStyle(2, Phaser.Display.Color.HexStringToColor(palette.ink).color, 1);
  frame.fillRoundedRect(x, y, width, height, 6);
  frame.strokeRoundedRect(x, y, width, height, 6);
  draw(0);
  return { frame, fill, setValue: draw };
}

class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    this.cameras.main.setBackgroundColor(palette.ink);
    this.createTextures();
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, "printing receipts...", {
        ...gameText,
        color: palette.paper,
        fontSize: "22px",
        fontStyle: "900"
      })
      .setOrigin(0.5);

    ytBridge.firstFrameReady();

    ytBridge
      .loadSave()
      .then((save) => this.scene.start("Menu", { save }))
      .catch(() => this.scene.start("Menu", { save: structuredClone(defaultSave) }));
  }

  private createTextures(): void {
    const graphics = this.add.graphics({ x: 0, y: 0 });
    graphics.setVisible(false);

    const generate = (key: string, draw: (g: Phaser.GameObjects.Graphics) => void, width = 72, height = 72) => {
      graphics.clear();
      draw(graphics);
      graphics.generateTexture(key, width, height);
    };

    generate("cart", (g) => {
      g.fillStyle(0x2e5e28, 1);
      g.lineStyle(4, 0x203a2d, 1);
      g.fillRoundedRect(13, 22, 46, 30, 8);
      g.strokeRoundedRect(13, 22, 46, 30, 8);
      g.lineStyle(5, 0x203a2d, 1);
      g.lineBetween(18, 22, 10, 9);
      g.lineBetween(55, 22, 63, 9);
      g.fillStyle(0xf0b83f, 1);
      g.fillCircle(24, 58, 7);
      g.fillCircle(50, 58, 7);
      g.fillStyle(0xffffff, 0.28);
      g.fillRect(23, 28, 28, 5);
    });

    generate("apple", (g) => {
      g.fillStyle(0xdf574c, 1);
      g.lineStyle(3, 0x203a2d, 1);
      g.fillCircle(34, 39, 19);
      g.strokeCircle(34, 39, 19);
      g.fillStyle(0x4d8c38, 1);
      g.fillEllipse(43, 20, 21, 12);
      g.lineStyle(2, 0x203a2d, 1);
      g.strokeEllipse(43, 20, 21, 12);
      g.lineStyle(4, 0x6d4422, 1);
      g.lineBetween(34, 24, 37, 14);
      g.fillStyle(0xffffff, 0.38);
      g.fillCircle(27, 33, 5);
    });

    generate("bread", (g) => {
      g.fillStyle(0xc8793a, 1);
      g.lineStyle(3, 0x203a2d, 1);
      g.fillRoundedRect(13, 25, 47, 28, 13);
      g.strokeRoundedRect(13, 25, 47, 28, 13);
      g.lineStyle(3, 0xfff7df, 0.7);
      g.lineBetween(25, 30, 19, 42);
      g.lineBetween(38, 29, 32, 45);
      g.lineBetween(51, 31, 45, 43);
    });

    generate("milk", (g) => {
      g.fillStyle(0x4a91b8, 1);
      g.lineStyle(3, 0x203a2d, 1);
      g.fillRoundedRect(20, 18, 32, 43, 5);
      g.strokeRoundedRect(20, 18, 32, 43, 5);
      g.fillStyle(0xffffff, 1);
      g.fillRoundedRect(24, 33, 24, 17, 3);
      g.fillStyle(0xfff7df, 1);
      g.fillRect(27, 22, 18, 9);
      g.lineStyle(2, 0x203a2d, 1);
      g.lineBetween(25, 31, 47, 31);
    });

    generate("coin", (g) => {
      g.fillStyle(0xf0b83f, 1);
      g.lineStyle(4, 0x203a2d, 1);
      g.fillCircle(36, 36, 23);
      g.strokeCircle(36, 36, 23);
      g.fillStyle(0xfff7df, 0.55);
      g.fillCircle(28, 28, 6);
      g.lineStyle(4, 0x203a2d, 1);
      g.lineBetween(36, 23, 36, 49);
      g.lineBetween(28, 31, 44, 31);
      g.lineBetween(28, 42, 44, 42);
    });

    generate("spill", (g) => {
      g.fillStyle(0x4a91b8, 1);
      g.lineStyle(3, 0x203a2d, 1);
      g.fillEllipse(36, 43, 48, 24);
      g.strokeEllipse(36, 43, 48, 24);
      g.fillCircle(19, 32, 8);
      g.strokeCircle(19, 32, 8);
      g.fillCircle(54, 28, 6);
      g.strokeCircle(54, 28, 6);
      g.fillStyle(0xffffff, 0.35);
      g.fillEllipse(34, 38, 24, 8);
    });

    generate("box", (g) => {
      g.fillStyle(0xc8793a, 1);
      g.lineStyle(4, 0x203a2d, 1);
      g.fillRect(15, 18, 42, 42);
      g.strokeRect(15, 18, 42, 42);
      g.lineStyle(3, 0xfff7df, 0.75);
      g.lineBetween(15, 32, 57, 32);
      g.lineBetween(36, 18, 36, 60);
      g.lineStyle(3, 0x203a2d, 1);
      g.lineBetween(17, 20, 55, 58);
    });
  }
}

class MenuScene extends Phaser.Scene {
  private save: SaveData = structuredClone(defaultSave);

  constructor() {
    super("Menu");
  }

  init(data: { save?: SaveData }): void {
    this.save = cloneSave(data.save ?? defaultSave);
  }

  create(): void {
    notifyReadyOnce();
    this.drawMarketBackground();

    this.add
      .text(GAME_WIDTH / 2, 70, "POCKET\nMARKET RUSH", {
        ...gameText,
        color: palette.paper,
        align: "center",
        fontSize: "44px",
        fontStyle: "900",
        lineSpacing: -6
      })
      .setOrigin(0.5);

    addPriceTag(this, GAME_WIDTH / 2, 158, "fresh run daily", palette.yellow, 17);

    const panel = drawReceiptPanel(this, GAME_WIDTH / 2, 344, 314, 265);
    panel.add(
      this.add
        .text(0, -98, "today's shelf list", {
          ...gameText,
          fontSize: "22px",
          fontStyle: "900"
        })
        .setOrigin(0.5)
    );
    panel.add(
      this.add
        .text(-116, -54, "best sales", {
          ...gameText,
          fontSize: "17px",
          fontStyle: "700"
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(116, -54, money(this.save.bestScore), {
          ...gameText,
          fontSize: "18px",
          fontStyle: "900"
        })
        .setOrigin(1, 0.5)
    );
    panel.add(
      this.add
        .text(-116, -16, "cash drawer", {
          ...gameText,
          fontSize: "17px",
          fontStyle: "700"
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(116, -16, money(this.save.cash), {
          ...gameText,
          fontSize: "18px",
          fontStyle: "900"
        })
        .setOrigin(1, 0.5)
    );
    panel.add(
      this.add
        .text(0, 48, "Collect products, dodge spills, and stock shelves before closing.", {
          ...gameText,
          align: "center",
          fontSize: "17px",
          fontStyle: "700",
          lineSpacing: 6,
          wordWrap: { width: 238, useAdvancedWrap: true }
        })
        .setOrigin(0.5)
    );

    makeStickerButton(this, GAME_WIDTH / 2, 548, 255, 66, "PLAY", palette.yellow, () => {
      this.scene.start("Game", { save: this.save });
    });

    makeStickerButton(this, GAME_WIDTH / 2, 632, 255, 58, "UPGRADES", palette.paper, () => {
      this.scene.start("Upgrade", { save: this.save });
    });

    makeStickerButton(this, GAME_WIDTH / 2, 704, 190, 42, marketMusic.isEnabled() ? "MUSIC ON" : "MUSIC OFF", palette.paper, () => {
      marketMusic.toggle();
      this.scene.restart({ save: this.save });
    }).setScale(0.82);

    this.add
      .text(GAME_WIDTH / 2, 746, "Swipe or drag lanes. Arrow keys work on desktop.", {
        ...gameText,
        color: palette.paper,
        align: "center",
        fontSize: "15px",
        fontStyle: "700"
      })
      .setOrigin(0.5);
  }

  private drawMarketBackground(): void {
    const g = this.add.graphics();
    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.greenDark).color, 1);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.shelf).color, 1);
    g.fillRoundedRect(19, 184, 64, 500, 10);
    g.fillRoundedRect(307, 184, 64, 500, 10);

    for (let y = 210; y < 670; y += 68) {
      g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.paper).color, 1);
      g.fillRoundedRect(28, y, 46, 33, 5);
      g.fillRoundedRect(316, y + 18, 46, 33, 5);
      g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.red).color, 1);
      g.fillCircle(52, y + 16, 9);
      g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.green).color, 1);
      g.fillCircle(340, y + 34, 9);
    }

    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.shadow).color, 0.28);
    g.fillEllipse(GAME_WIDTH / 2, 805, 280, 44);
  }
}

class UpgradeScene extends Phaser.Scene {
  private save: SaveData = structuredClone(defaultSave);
  private cashText?: Phaser.GameObjects.Text;

  constructor() {
    super("Upgrade");
  }

  init(data: { save?: SaveData }): void {
    this.save = cloneSave(data.save ?? defaultSave);
  }

  create(): void {
    this.cameras.main.setBackgroundColor(palette.greenDark);
    this.drawStoreWall();

    this.add
      .text(GAME_WIDTH / 2, 48, "UPGRADE RECEIPT", {
        ...gameText,
        color: palette.paper,
        fontSize: "29px",
        fontStyle: "900"
      })
      .setOrigin(0.5);

    this.cashText = this.add
      .text(GAME_WIDTH / 2, 88, money(this.save.cash), {
        ...gameText,
        color: palette.yellow,
        fontSize: "24px",
        fontStyle: "900"
      })
      .setOrigin(0.5);

    this.addUpgradeRow(165, "bigger cart", "Carry more stock per pickup.", "cart", 70);
    this.addUpgradeRow(286, "better labels", "Each sale pays more cash.", "profit", 95);
    this.addUpgradeRow(407, "shelf magnet", "Pull nearby coins and products.", "magnet", 120);

    makeStickerButton(this, GAME_WIDTH / 2, 610, 255, 62, "BACK", palette.paper, () => {
      this.scene.start("Menu", { save: this.save });
    }).setDepth(20);
  }

  private addUpgradeRow(y: number, title: string, body: string, key: UpgradeKey, baseCost: number): void {
    const panel = drawReceiptPanel(this, GAME_WIDTH / 2, y, 330, 104, palette.paper);
    panel.setDepth(10);
    const level = this.save.upgrades[key];
    const cost = baseCost * (level + 1);
    const canBuy = level < 5 && this.save.cash >= cost;

    panel.add(
      this.add
        .text(-140, -30, title, {
          ...gameText,
          fontSize: "19px",
          fontStyle: "900"
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(-140, -4, body, {
          ...gameText,
          fontSize: "14px",
          fontStyle: "700",
          wordWrap: { width: 174 }
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(-140, 30, `level ${level}/5`, {
          ...gameText,
          color: palette.greenDark,
          fontSize: "15px",
          fontStyle: "900"
        })
        .setOrigin(0, 0.5)
    );

    const buy = makeStickerButton(this, GAME_WIDTH / 2 + 100, y + 22, 94, 42, level >= 5 ? "MAX" : money(cost), canBuy ? palette.yellow : palette.paperDark, () => {
      if (level >= 5 || this.save.cash < cost) return;
      this.save.cash -= cost;
      this.save.upgrades[key] += 1;
      ytBridge.saveGame(this.save);
      this.scene.restart({ save: this.save });
    });
    buy.setScale(0.95);
    buy.setDepth(20);
  }

  private drawStoreWall(): void {
    const g = this.add.graphics();
    g.setDepth(-20);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.greenDark).color, 1);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.shelf).color, 1);
    for (let y = 224; y < 520; y += 136) {
      g.fillRoundedRect(24, y, 342, 12, 6);
      g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.paperDark).color, 1);
      g.fillRoundedRect(44, y - 27, 42, 27, 5);
      g.fillRoundedRect(118, y - 38, 42, 38, 5);
      g.fillRoundedRect(192, y - 30, 42, 30, 5);
      g.fillRoundedRect(266, y - 42, 42, 42, 5);
      g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.shelf).color, 1);
    }
  }
}

class GameScene extends Phaser.Scene {
  private save: SaveData = structuredClone(defaultSave);
  private player!: Phaser.GameObjects.Sprite;
  private items: FallingItem[] = [];
  private lane = 1;
  private stock = 0;
  private runCash = 0;
  private closing = 60;
  private spawnMs = 0;
  private floorOffset = 0;
  private pausedBySystem = false;
  private pausedByOverlay = false;
  private pauseOverlay?: Phaser.GameObjects.Container;
  private stockBar?: ReturnType<typeof makeProgressBar>;
  private stockText?: Phaser.GameObjects.Text;
  private cashText?: Phaser.GameObjects.Text;
  private timeText?: Phaser.GameObjects.Text;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private escKey?: Phaser.Input.Keyboard.Key;
  private lastLaneInput = 0;

  constructor() {
    super("Game");
  }

  init(data: { save?: SaveData }): void {
    this.save = cloneSave(data.save ?? defaultSave);
  }

  create(): void {
    this.cameras.main.setBackgroundColor(palette.floor);
    this.cursors = this.input.keyboard?.createCursorKeys();
    this.escKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.items = [];
    this.lane = 1;
    this.stock = 0;
    this.runCash = 0;
    this.closing = 60;
    this.spawnMs = 0;
    this.floorOffset = 0;
    this.pausedByOverlay = false;
    this.pauseOverlay = undefined;

    this.drawHud();
    this.player = this.add.sprite(LANES[this.lane], 704, "cart").setScale(1.16).setDepth(20);
    this.addPointerControls();

    ytBridge.onPause(() => {
      this.pausedBySystem = true;
      marketMusic.pause();
      this.scene.pause();
    });
    ytBridge.onResume(() => {
      if (this.pausedBySystem) {
        this.pausedBySystem = false;
        marketMusic.resume();
        this.scene.resume();
      }
    });

    this.spawnItem();
  }

  update(_time: number, delta: number): void {
    if (this.pausedByOverlay) {
      if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
        this.closePauseOverlay();
      }
      return;
    }

    const dt = Math.min(delta, 33);
    this.floorOffset = (this.floorOffset + dt * 0.11) % 48;
    this.drawFloor();

    this.closing -= dt / 1000;
    this.timeText?.setText(`${Math.max(0, Math.ceil(this.closing))}s`);

    this.handleKeyboard();
    this.player.x = Phaser.Math.Linear(this.player.x, LANES[this.lane], 0.22);

    this.spawnMs += dt;
    const spawnEvery = Math.max(420, 720 - this.save.upgrades.cart * 20);
    if (this.spawnMs >= spawnEvery) {
      this.spawnMs = 0;
      this.spawnItem();
    }

    const speed = 235 + this.save.upgrades.cart * 7;
    const magnetRadius = 24 + this.save.upgrades.magnet * 12;

    for (const item of this.items) {
      item.sprite.y += (speed * dt) / 1000;

      const isGood = item.type !== "spill" && item.type !== "box";
      if (isGood && Math.abs(item.sprite.x - this.player.x) < magnetRadius && item.sprite.y > 520) {
        item.sprite.x = Phaser.Math.Linear(item.sprite.x, this.player.x, 0.08);
      }

      if (!item.hit && Math.abs(item.sprite.x - this.player.x) < 42 && Math.abs(item.sprite.y - this.player.y) < 45) {
        item.hit = true;
        this.collect(item);
      }
    }

    this.items = this.items.filter((item) => {
      if (item.sprite.y > GAME_HEIGHT + 80 || item.hit) {
        item.sprite.destroy();
        return false;
      }
      return true;
    });

    if (this.stock >= 100) {
      this.finishRun(true);
    } else if (this.closing <= 0) {
      this.finishRun(false);
    }
  }

  private drawFloor(): void {
    const existing = this.children.getByName("floor-lines");
    existing?.destroy();

    const g = this.add.graphics().setName("floor-lines").setDepth(-10);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(palette.floor).color, 1);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    g.fillStyle(Phaser.Display.Color.HexStringToColor("#e5d4a8").color, 1);
    g.fillRect(0, 0, 34, GAME_HEIGHT);
    g.fillRect(GAME_WIDTH - 34, 0, 34, GAME_HEIGHT);
    g.lineStyle(3, Phaser.Display.Color.HexStringToColor("#dac698").color, 1);
    g.lineBetween(130, 110, 88, GAME_HEIGHT);
    g.lineBetween(260, 110, 302, GAME_HEIGHT);
    g.lineStyle(2, Phaser.Display.Color.HexStringToColor("#e0cca0").color, 1);
    for (let y = -48 + this.floorOffset; y < GAME_HEIGHT + 48; y += 48) {
      g.lineBetween(36, y, GAME_WIDTH - 36, y + 20);
    }
  }

  private drawHud(): void {
    this.drawFloor();

    const top = drawReceiptPanel(this, GAME_WIDTH / 2, 55, 356, 82);
    top.setDepth(50);
    this.cashText = this.add
      .text(36, 35, money(0), {
        ...gameText,
        fontSize: "20px",
        fontStyle: "900"
      })
      .setDepth(51);
    this.timeText = this.add
      .text(336, 35, "60s", {
        ...gameText,
        fontSize: "20px",
        fontStyle: "900"
      })
      .setOrigin(1, 0)
      .setDepth(51);
    this.add
      .text(GAME_WIDTH / 2, 27, "STOCK GOAL", {
        ...gameText,
        fontSize: "14px",
        fontStyle: "900"
      })
      .setOrigin(0.5)
      .setDepth(51);
    this.stockBar = makeProgressBar(this, 116, 52, 158, 18);
    this.stockBar.frame.setDepth(51);
    this.stockBar.fill.setDepth(52);
    this.stockText = this.add
      .text(GAME_WIDTH / 2, 61, "0%", {
        ...gameText,
        fontSize: "12px",
        fontStyle: "900"
      })
      .setOrigin(0.5)
      .setDepth(53);

    makeStickerButton(this, 348, 117, 48, 40, "II", palette.paper, () => {
      this.showPauseOverlay();
    }).setDepth(60);
  }

  private showPauseOverlay(): void {
    if (this.pauseOverlay) return;
    this.pausedByOverlay = true;

    const overlay = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2).setDepth(100);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x203a2d, 0.68);
    dim.setInteractive();
    const panel = drawReceiptPanel(this, 0, 0, 292, 286);
    panel.add(
      this.add
        .text(0, -92, "PAUSED", {
          ...gameText,
          fontSize: "32px",
          fontStyle: "900"
        })
        .setOrigin(0.5)
    );
    const resume = makeStickerButton(this, 0, 10, 196, 56, "RESUME", palette.yellow, () => {
      this.closePauseOverlay();
    });
    const quit = makeStickerButton(this, 0, 86, 196, 50, "MENU", palette.paper, () => {
      overlay.destroy(true);
      this.pauseOverlay = undefined;
      this.pausedByOverlay = false;
      this.scene.start("Menu", { save: this.save });
    });
    overlay.add([dim, panel, resume, quit]);
    this.pauseOverlay = overlay;
  }

  private closePauseOverlay(): void {
    this.pauseOverlay?.destroy(true);
    this.pauseOverlay = undefined;
    this.pausedByOverlay = false;
  }

  private addPointerControls(): void {
    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (this.pausedByOverlay) return;
      if (!pointer.isDown) return;
      this.setLaneFromX(pointer.x);
    });
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.pausedByOverlay) return;
      this.setLaneFromX(pointer.x);
    });
  }

  private handleKeyboard(): void {
    if (this.pausedByOverlay) return;
    if (!this.cursors) return;
    if (this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
      this.showPauseOverlay();
      return;
    }
    const now = this.time.now;
    if (now - this.lastLaneInput < 150) return;
    if (this.cursors.left.isDown) {
      this.lane = Math.max(0, this.lane - 1);
      this.lastLaneInput = now;
    } else if (this.cursors.right.isDown) {
      this.lane = Math.min(2, this.lane + 1);
      this.lastLaneInput = now;
    }
  }

  private setLaneFromX(x: number): void {
    let bestLane = 0;
    let bestDistance = Number.MAX_VALUE;
    LANES.forEach((laneX, index) => {
      const distance = Math.abs(x - laneX);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestLane = index;
      }
    });
    this.lane = bestLane;
  }

  private spawnItem(): void {
    const weighted: SpawnType[] = [
      "apple",
      "bread",
      "milk",
      "coin",
      "coin",
      "spill",
      "box"
    ];
    const type = Phaser.Utils.Array.GetRandom(weighted);
    const lane = Phaser.Math.Between(0, 2);
    const sprite = this.add.sprite(LANES[lane], -50, type).setDepth(10);
    sprite.setScale(type === "coin" ? 0.78 : 0.88);
    this.tweens.add({
      targets: sprite,
      angle: type === "coin" ? 360 : Phaser.Math.Between(-7, 7),
      duration: type === "coin" ? 900 : 650,
      repeat: type === "coin" ? -1 : 0,
      yoyo: type !== "coin"
    });
    this.items.push({ sprite, type, lane, hit: false });
  }

  private collect(item: FallingItem): void {
    if (item.type === "spill" || item.type === "box") {
      marketMusic.playBump();
      this.stock = Math.max(0, this.stock - 10);
      this.cameras.main.shake(120, 0.009);
      this.floatText(this.player.x, this.player.y - 50, "cleanup!", palette.red);
      this.updateHud();
      return;
    }

    if (item.type === "coin") {
      marketMusic.playPickup();
      const cash = 8 + this.save.upgrades.profit * 3;
      this.runCash += cash;
      this.floatText(item.sprite.x, item.sprite.y, `+${money(cash)}`, palette.yellow);
    } else {
      marketMusic.playPickup();
      const stockGain = 9 + this.save.upgrades.cart * 2;
      const cashGain = 4 + this.save.upgrades.profit * 2;
      this.stock = Math.min(100, this.stock + stockGain);
      this.runCash += cashGain;
      this.floatText(item.sprite.x, item.sprite.y, "+stock", palette.green);
    }

    this.tweens.add({
      targets: this.player,
      scale: 1.25,
      duration: 70,
      yoyo: true
    });
    this.updateHud();
  }

  private updateHud(): void {
    this.cashText?.setText(money(this.runCash));
    this.stockBar?.setValue(this.stock / 100);
    this.stockText?.setText(`${Math.floor(this.stock)}%`);
  }

  private floatText(x: number, y: number, value: string, color: string): void {
    const label = this.add
      .text(x, y, value, {
        ...gameText,
        color,
        fontSize: "20px",
        fontStyle: "900",
        stroke: palette.paper,
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(80);
    this.tweens.add({
      targets: label,
      y: y - 48,
      alpha: 0,
      duration: 650,
      onComplete: () => label.destroy()
    });
  }

  private finishRun(success: boolean): void {
    const score = Math.floor(this.runCash + this.stock * 4 + (success ? 150 : 0));
    this.save.cash += this.runCash + (success ? 50 : 0);
    this.save.bestScore = Math.max(this.save.bestScore, score);
    ytBridge.saveGame(this.save);
    ytBridge.sendScore(this.save.bestScore);
    this.scene.start("Result", { save: this.save, score, success, earned: this.runCash + (success ? 50 : 0) });
  }
}

class ResultScene extends Phaser.Scene {
  private save: SaveData = structuredClone(defaultSave);
  private score = 0;
  private earned = 0;
  private success = false;

  constructor() {
    super("Result");
  }

  init(data: { save?: SaveData; score?: number; earned?: number; success?: boolean }): void {
    this.save = cloneSave(data.save ?? defaultSave);
    this.score = data.score ?? 0;
    this.earned = data.earned ?? 0;
    this.success = data.success ?? false;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(this.success ? palette.greenDark : palette.red);
    this.drawReceiptRain();

    const panel = drawReceiptPanel(this, GAME_WIDTH / 2, 336, 326, 394);
    panel.add(
      this.add
        .text(0, -150, this.success ? "SHELVES FULL" : "SHOP CLOSED", {
          ...gameText,
          fontSize: "31px",
          fontStyle: "900"
        })
        .setOrigin(0.5)
    );
    panel.add(
      this.add
        .text(0, -88, "run score", {
          ...gameText,
          fontSize: "18px",
          fontStyle: "700"
        })
        .setOrigin(0.5)
    );
    panel.add(
      this.add
        .text(0, -48, `${this.score}`, {
          ...gameText,
          color: palette.greenDark,
          fontSize: "42px",
          fontStyle: "900"
        })
        .setOrigin(0.5)
    );
    panel.add(
      this.add
        .text(-112, 20, "earned", {
          ...gameText,
          fontSize: "18px",
          fontStyle: "700"
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(112, 20, money(this.earned), {
          ...gameText,
          fontSize: "19px",
          fontStyle: "900"
        })
        .setOrigin(1, 0.5)
    );
    panel.add(
      this.add
        .text(-112, 58, "best sales", {
          ...gameText,
          fontSize: "18px",
          fontStyle: "700"
        })
        .setOrigin(0, 0.5)
    );
    panel.add(
      this.add
        .text(112, 58, `${this.save.bestScore}`, {
          ...gameText,
          fontSize: "19px",
          fontStyle: "900"
        })
        .setOrigin(1, 0.5)
    );

    makeStickerButton(this, GAME_WIDTH / 2, 586, 252, 62, "RUN AGAIN", palette.yellow, () => {
      this.scene.start("Game", { save: this.save });
    });
    makeStickerButton(this, GAME_WIDTH / 2, 666, 252, 56, "UPGRADES", palette.paper, () => {
      this.scene.start("Upgrade", { save: this.save });
    });
  }

  private drawReceiptRain(): void {
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 0.1);
    for (let i = 0; i < 18; i += 1) {
      const x = Phaser.Math.Between(16, GAME_WIDTH - 16);
      const y = Phaser.Math.Between(40, GAME_HEIGHT - 40);
      g.fillRoundedRect(x, y, 28, 44, 4);
    }
  }
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.CANVAS,
  parent: "game",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: palette.ink,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: false
  },
  scene: [BootScene, MenuScene, GameScene, ResultScene, UpgradeScene]
};

new Phaser.Game(config);
