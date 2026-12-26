import { TILE, type GameMap } from '../game/maps.ts';
import type { World } from '../game/world.ts';
import { LOOKS } from './figures.ts';

const PIXELS = 360;

/** Mała mapa w rogu: ściany, apteczki, ja, moja drużyna i inni ludzie. Wrogich botów nie zdradza. */
export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly walls = document.createElement('canvas');
  private map: GameMap | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  private prepare(map: GameMap): void {
    if (this.map === map) return;
    this.map = map;
    for (const canvas of [this.canvas, this.walls]) {
      canvas.width = PIXELS;
      canvas.height = Math.round((PIXELS * map.height) / map.width);
    }
    const ctx = this.walls.getContext('2d')!;
    const size = PIXELS / map.columns;
    const colors = { wall: '#8e9ac4', crate: '#9a7440', tree: '#4d8a55', furniture: '#4a5480', water: '#3c86a8' };
    map.block.forEach((block, cell) => {
      ctx.fillStyle = block ? colors[block] : map.indoor[cell] ? 'rgba(36, 44, 82, 0.9)' : 'rgba(20, 26, 52, 0.9)';
      ctx.fillRect((cell % map.columns) * size, Math.floor(cell / map.columns) * size, size + 0.5, size + 0.5);
    });
  }

  draw(world: World): void {
    const { player } = world;
    if (!player) return;
    this.prepare(world.map);
    const { ctx } = this;
    const scale = PIXELS / (world.map.columns * TILE);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.walls, 0, 0);
    ctx.fillStyle = '#58e08f';
    for (const medkit of world.medkits) {
      if (medkit.returnIn > 0) continue;
      ctx.fillRect(medkit.x * scale - 2, medkit.y * scale - 6, 4, 12);
      ctx.fillRect(medkit.x * scale - 6, medkit.y * scale - 2, 12, 4);
    }
    ctx.lineWidth = 4;
    // Ja na końcu, żeby nikt mnie nie zasłaniał.
    for (const fighter of [...world.fighters.filter((one) => one !== player), player]) {
      if (!fighter.alive || (fighter.team !== player.team && !fighter.human)) continue;
      const [x, y] = [fighter.x * scale, fighter.y * scale];
      const known = fighter === player || fighter.human;
      const color = LOOKS[fighter.look % LOOKS.length]!.shirt;
      // Ja jestem biały z kolorową obwódką, więc od razu widać, który to ja.
      ctx.fillStyle = fighter === player ? '#ffffff' : color;
      ctx.strokeStyle = fighter === player ? color : '#0a0d1c';
      if (known) {
        // Strzałka pokazuje, w którą stronę ktoś patrzy.
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(fighter.aim) * 25, y + Math.sin(fighter.aim) * 25);
        ctx.lineTo(x + Math.cos(fighter.aim + 1.2) * 12, y + Math.sin(fighter.aim + 1.2) * 12);
        ctx.lineTo(x + Math.cos(fighter.aim - 1.2) * 12, y + Math.sin(fighter.aim - 1.2) * 12);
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
