import { Directive, ElementRef, OnDestroy, afterNextRender, inject } from '@angular/core';
import { canEnhancePointer, clamp, prefersReducedMotion } from './motion';

/** Deslocamento máximo do botão, em px. Sutil de propósito. */
const PULL = 8;
/** O rótulo anda um pouco mais que a casca, o que dá a sensação de profundidade. */
const LABEL_FACTOR = 0.4;

/**
 * Botão magnético: a casca é atraída pelo cursor dentro de um raio pequeno,
 * o rótulo acompanha com folga e o clique devolve um `scale` curto.
 *
 * Escreve só custom properties (`--mx`, `--my`), nunca `transform` inline —
 * assim o CSS compõe translate + press + hover sem um sobrescrever o outro.
 * Só registra listeners de ponteiro sob `(pointer: fine)`; em touch, o único
 * listener é o de vibração curta no toque.
 */
@Directive({ selector: '[appMagnetic]' })
export class Magnetic implements OnDestroy {
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private label: HTMLElement | null = null;
  private rect: DOMRect | null = null;
  private raf = 0;
  private x = 0;
  private y = 0;
  private pointerBound = false;

  constructor() {
    afterNextRender(() => this.init());
  }

  ngOnDestroy(): void {
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.host.removeEventListener('pointerdown', this.onPress);
    if (!this.pointerBound) return;
    this.host.removeEventListener('pointerenter', this.onEnter);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerleave', this.onLeave);
  }

  private init(): void {
    this.host.addEventListener('pointerdown', this.onPress, { passive: true });

    if (!canEnhancePointer()) return;
    this.pointerBound = true;
    this.label = this.host.querySelector('.btn-rotulo');
    this.host.addEventListener('pointerenter', this.onEnter, { passive: true });
    this.host.addEventListener('pointermove', this.onMove, { passive: true });
    this.host.addEventListener('pointerleave', this.onLeave, { passive: true });
  }

  /** Feedback tátil curto onde o aparelho suporta. Silencioso no resto. */
  private readonly onPress = (): void => {
    if (prefersReducedMotion()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
    }
  };

  /** O rect é lido uma vez por hover, não a cada movimento (zero layout thrash). */
  private readonly onEnter = (): void => {
    this.rect = this.host.getBoundingClientRect();
    this.host.classList.add('is-magnet');
  };

  private readonly onMove = (event: PointerEvent): void => {
    const rect = this.rect;
    if (rect === null) return;
    const halfW = rect.width / 2;
    const halfH = rect.height / 2;
    if (halfW === 0 || halfH === 0) return;

    this.x = clamp(((event.clientX - (rect.left + halfW)) / halfW) * PULL, -PULL, PULL);
    this.y = clamp(((event.clientY - (rect.top + halfH)) / halfH) * PULL, -PULL, PULL);
    this.schedule();
  };

  private readonly onLeave = (): void => {
    this.host.classList.remove('is-magnet');
    this.x = 0;
    this.y = 0;
    this.schedule();
  };

  private schedule(): void {
    if (this.raf !== 0) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.host.style.setProperty('--mx', `${this.x.toFixed(2)}px`);
      this.host.style.setProperty('--my', `${this.y.toFixed(2)}px`);
      if (this.label !== null) {
        this.label.style.setProperty('--mx', `${(this.x * LABEL_FACTOR).toFixed(2)}px`);
        this.label.style.setProperty('--my', `${(this.y * LABEL_FACTOR).toFixed(2)}px`);
      }
    });
  }
}
