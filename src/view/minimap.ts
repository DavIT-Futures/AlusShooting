import { TILE, type GameMap } from '../game/maps.ts';
import type { World } from '../game/world.ts';
import { settings } from '../settings.ts';
import { LOOKS } from './figures.ts';

const PIXELS = 360;
/** Spłaszczenie mapki w widoku z ukosa. */
const TILT = 0.62;

/** Mała mapa w rogu: ściany, apteczki, ja, moja drużyna i inni ludzie. Wrogich botów nie zdradza. */
export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly walls = document.createElement('canvas');
  private map: GameMap | null = null;
  private broken = 0;
  private iso = false;
  /** Obrót taki jak w widoku gry: cosinus i sinus jako 1 albo -1 oraz przesunięcie. */
  private turn = -1;
  private cos = 1;
  private sin = 1;
  private shiftX = 0;
  private shiftY = 0;
  private scale = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  private prepare(map: GameMap): void {
    if (this.map === map && this.broken === map.broken.size && this.iso === (settings.view === 'iso') && this.turn === settings.turn) return;
    this.map = map;
    this.broken = map.broken.size;
    this.iso = settings.view === 'iso';
    this.turn = settings.turn;
    this.cos = this.turn === 0 || this.turn === 3 ? 1 : -1;
    this.sin = this.turn < 2 ? 1 : -1;
    this.shiftX = (this.cos < 0 ? map.width : 0) + (this.sin > 0 ? map.height : 0);
    this.shiftY = (this.sin < 0 ? map.width : 0) + (this.cos < 0 ? map.height : 0);
    // Z ukosa mapka jest obrócona tak samo jak gra.
    this.scale = PIXELS / (this.iso ? map.width + map.height : map.width);
    for (const canvas of [this.canvas, this.walls]) {
      canvas.width = PIXELS;
      canvas.height = Math.round(this.iso ? PIXELS * TILT : (PIXELS * map.height) / map.width);
    }
    const ctx = this.walls.getContext('2d')!;
    const size = this.scale * TILE;
    if (this.iso) ctx.setTransform(this.cos, this.sin * TILT, -this.sin, this.cos * TILT, this.shiftX * this.scale, this.shiftY * TILT * this.scale);
    const colors = { wall: '#8e9ac4', crate: '#9a7440', tree: '#4d8a55', furniture: '#4a5480', water: '#3c86a8' };
    map.block.forEach((block, cell) => {
      ctx.fillStyle = block ? colors[block] : map.indoor[cell] ? 'rgba(36, 44, 82, 0.9)' : 'rgba(20, 26, 52, 0.9)';
      ctx.fillRect((cell % map.columns) * size, Math.floor(cell / map.columns) * size, size + 0.5, size + 0.5);
    });
  }

  private spot(x: number, y: number): [number, number] {
    const { scale, cos, sin } = this;
    return this.iso ? [(x * cos - y * sin + this.shiftX) * scale, (x * sin + y * cos + this.shiftY) * TILT * scale] : [x * scale, y * scale];
  }

  draw(world: World): void {
    const { player } = world;
    if (!player) return;
    this.prepare(world.map);
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.walls, 0, 0);
    ctx.fillStyle = '#58e08f';
    for (const medkit of world.medkits) {
      if (medkit.returnIn > 0) continue;
      const [x, y] = this.spot(medkit.x, medkit.y);
      ctx.fillRect(x - 2, y - 6, 4, 12);
      ctx.fillRect(x - 6, y - 2, 12, 4);
    }
    ctx.lineWidth = 4;
    // Ja na końcu, żeby nikt mnie nie zasłaniał.
    for (const fighter of [...world.fighters.filter((one) => one !== player), player]) {
      if (!fighter.alive || (fighter.team !== player.team && !fighter.human)) continue;
      const [x, y] = this.spot(fighter.x, fighter.y);
      const [aheadX, aheadY] = this.spot(fighter.x + Math.cos(fighter.aim), fighter.y + Math.sin(fighter.aim));
      const aim = Math.atan2(aheadY - y, aheadX - x);
      const known = fighter === player || fighter.human;
      const color = LOOKS[fighter.look % LOOKS.length]!.shirt;
      // Ja jestem biały z kolorową obwódką, więc od razu widać, który to ja.
      ctx.fillStyle = fighter === player ? '#ffffff' : color;
      ctx.strokeStyle = fighter === player ? color : '#0a0d1c';
      if (known) {
        // Strzałka pokazuje, w którą stronę ktoś patrzy.
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(aim) * 25, y + Math.sin(aim) * 25);
        ctx.lineTo(x + Math.cos(aim + 1.2) * 12, y + Math.sin(aim + 1.2) * 12);
        ctx.lineTo(x + Math.cos(aim - 1.2) * 12, y + Math.sin(aim - 1.2) * 12);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, known ? 12 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (fighter === player || !fighter.human) continue;
      ctx.font = '700 25px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      const half = ctx.measureText(fighter.name).width / 2 + 4;
      const textX = Math.max(half, Math.min(PIXELS - half, x));
      const textY = y > 45 ? y - 20 : y + 40;
      ctx.strokeText(fighter.name, textX, textY);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fighter.name, textX, textY);
      ctx.lineWidth = 4;
    }
  }
}
