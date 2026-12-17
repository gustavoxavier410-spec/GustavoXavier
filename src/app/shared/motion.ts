/**
 * Utilidades de movimento compartilhadas.
 *
 * Regras que valem para todo efeito do site:
 *  - só animamos transform / opacity / filter;
 *  - nada inicializa sob `prefers-reduced-motion: reduce`;
 *  - efeitos de cursor só existem sob `(pointer: fine)`;
 *  - um único listener e um único requestAnimationFrame por tipo de evento,
 *    compartilhados por todos os assinantes.
 */

export const EASE_OUT_EXPO = 'cubic-bezier(.16, 1, .3, 1)';
export const EASE_SOFT = 'cubic-bezier(.22, .61, .36, 1)';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isFinePointer(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: fine)').matches;
}

/** Efeitos ricos de ponteiro: só com mouse/trackpad e sem reduced-motion. */
export function canEnhancePointer(): boolean {
  return isFinePointer() && !prefersReducedMotion();
}

/** Respeita o modo de economia de dados do navegador, quando existe. */
export function saveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData === true;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export type PointerFrame = (x: number, y: number) => void;
export type ScrollFrame = (scrollY: number, progress: number) => void;

/**
 * Um listener de pointermove e um rAF para todos os efeitos que seguem o
 * cursor (glow da hero, rastro de luz). Cada assinante interpola por conta
 * própria dentro do mesmo frame.
 */
class PointerTrackerImpl {
  private readonly subs = new Set<PointerFrame>();
  private x = 0;
  private y = 0;
  private raf = 0;
  private active = false;

  subscribe(fn: PointerFrame): () => void {
    this.subs.add(fn);
    this.start();
    return () => {
      this.subs.delete(fn);
      if (this.subs.size === 0) this.stop();
    };
  }

  private readonly onMove = (event: PointerEvent): void => {
    this.x = event.clientX;
    this.y = event.clientY;
  };

  private readonly frame = (): void => {
    for (const fn of this.subs) fn(this.x, this.y);
    this.raf = requestAnimationFrame(this.frame);
  };

  private start(): void {
    if (this.active) return;
    this.active = true;
    this.x = window.innerWidth / 2;
    this.y = window.innerHeight / 3;
    window.addEventListener('pointermove', this.onMove, { passive: true });
    this.raf = requestAnimationFrame(this.frame);
  }

  private stop(): void {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('pointermove', this.onMove);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

export const pointerTracker = new PointerTrackerImpl();

/** Mesmo princípio para o scroll: um listener, um rAF, vários assinantes. */
class ScrollTrackerImpl {
  private readonly subs = new Set<ScrollFrame>();
  private raf = 0;
  private active = false;

  subscribe(fn: ScrollFrame): () => void {
    this.subs.add(fn);
    this.start();
    this.schedule();
    return () => {
      this.subs.delete(fn);
      if (this.subs.size === 0) this.stop();
    };
  }

  private readonly onScroll = (): void => this.schedule();

  private schedule(): void {
    if (this.raf !== 0 || !this.active) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const y = window.scrollY;
      const progress = clamp(y / max, 0, 1);
      for (const fn of this.subs) fn(y, progress);
    });
  }

  private start(): void {
    if (this.active) return;
    this.active = true;
    window.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('resize', this.onScroll, { passive: true });
  }

  private stop(): void {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('resize', this.onScroll);
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

export const scrollTracker = new ScrollTrackerImpl();
