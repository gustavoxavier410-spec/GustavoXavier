import { Directive, ElementRef, OnDestroy, afterNextRender, inject } from '@angular/core';
import { canEnhancePointer, clamp } from './motion';

/** Rotação máxima, em graus. Acima disso a imagem distorce e perde a leitura. */
const MAX_DEG = 6;
/** Contra-parallax da imagem dentro do card, em px. */
const MAX_PARALLAX = 12;

/**
 * Tilt 3D seguindo o cursor, com parallax interno.
 *
 * Escreve custom properties no host (`--tilt-x`, `--tilt-y`) e no elemento
 * `.tilt-interno` (`--par-x`, `--par-y`); o CSS compõe os transforms e cuida
 * do retorno suave. Só sob `(pointer: fine)` e sem reduced-motion.
 */
@Directive({ selector: '[appTilt]' })
export class Tilt implements OnDestroy {
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private inner: HTMLElement | null = null;
  private rect: DOMRect | null = null;
  private raf = 0;
  private rx = 0;
  private ry = 0;
  private bound = false;

  constructor() {
    afterNextRender(() => this.init());
  }

  ngOnDestroy(): void {
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    if (!this.bound) return;
    this.host.removeEventListener('pointerenter', this.onEnter);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerleave', this.onLeave);
  }

  private init(): void {
    if (!canEnhancePointer()) return;
    this.bound = true;
    this.inner = this.host.querySelector('.tilt-interno');
    this.host.addEventListener('pointerenter', this.onEnter, { passive: true });
    this.host.addEventListener('pointermove', this.onMove, { passive: true });
    this.host.addEventListener('pointerleave', this.onLeave, { passive: true });
  }

  private readonly onEnter = (): void => {
    this.rect = this.host.getBoundingClientRect();
    this.host.classList.add('is-tilt');
  };

  private readonly onMove = (event: PointerEvent): void => {
    const rect = this.rect;
    if (rect === null || rect.width === 0 || rect.height === 0) return;

    // -1 .. 1 a partir do centro do card
    const px = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const py = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

    this.ry = px * MAX_DEG;
    this.rx = -py * MAX_DEG;
    this.schedule(px, py);
  };

  private readonly onLeave = (): void => {
    this.host.classList.remove('is-tilt');
    this.rx = 0;
    this.ry = 0;
    this.schedule(0, 0);
  };

  private schedule(px: number, py: number): void {
    if (this.raf !== 0) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.host.style.setProperty('--tilt-x', `${this.rx.toFixed(2)}deg`);
      this.host.style.setProperty('--tilt-y', `${this.ry.toFixed(2)}deg`);
      if (this.inner !== null) {
        this.inner.style.setProperty('--par-x', `${(-px * MAX_PARALLAX).toFixed(2)}px`);
        this.inner.style.setProperty('--par-y', `${(-py * MAX_PARALLAX).toFixed(2)}px`);
      }
    });
  }
}
