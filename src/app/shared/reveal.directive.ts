import {
  Directive,
  ElementRef,
  OnDestroy,
  afterNextRender,
  booleanAttribute,
  inject,
  input,
  numberAttribute
} from '@angular/core';
import { prefersReducedMotion } from './motion';

/** Teto do stagger: lista longa não pode demorar uma eternidade pra entrar. */
const STAGGER_CAP = 6;

/**
 * Scroll reveal reutilizável.
 *
 * Modos (`appReveal`):
 *  - `''`      → o próprio elemento sobe com fade + blur;
 *  - `'words'` → quebra o texto em palavras e sobe uma a uma, com máscara;
 *  - `'line'`  → não mexe no conteúdo, só marca o elemento (usado pelas
 *                linhas divisórias de seção, que se desenham no CSS).
 *
 * `appRevealStagger` escalona os filhos diretos em vez do host.
 * `appRevealOffset` soma passos de atraso (útil pra encadear blocos irmãos).
 *
 * O estado escondido é aplicado *pela diretiva*, nunca pelo CSS estático:
 * sem JS, ou sob `prefers-reduced-motion`, o conteúdo fica visível.
 * A animação roda uma única vez — o alvo é removido do observer na entrada.
 */
@Directive({ selector: '[appReveal]' })
export class Reveal implements OnDestroy {
  readonly mode = input<'' | 'words' | 'line'>('', { alias: 'appReveal' });
  readonly stagger = input(false, { alias: 'appRevealStagger', transform: booleanAttribute });
  readonly offset = input(0, { alias: 'appRevealOffset', transform: numberAttribute });

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private observer: IntersectionObserver | null = null;

  constructor() {
    afterNextRender(() => this.init());
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  private init(): void {
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;

    const mode = this.mode();
    if (mode === 'words') this.splitWords();
    else if (mode === 'line') this.host.classList.add('rv-line');
    else if (this.stagger()) this.prepareChildren();
    else this.host.classList.add('rv-fade');

    const offset = this.offset();
    if (offset > 0) this.host.style.setProperty('--rv-offset', String(offset));

    this.observer = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          obs.unobserve(entry.target);
        }
      },
      // threshold 0 + margem inferior negativa: dispara quando o topo do
      // elemento cruza ~88% da viewport, seja ele pequeno ou mais alto que a tela.
      { threshold: 0, rootMargin: '0px 0px -12% 0px' }
    );

    this.observer.observe(this.host);
  }

  /** Marca os filhos diretos e dá a cada um o seu índice de atraso. */
  private prepareChildren(): void {
    const children = Array.from(this.host.children) as HTMLElement[];
    for (let i = 0; i < children.length; i++) {
      children[i].classList.add('rv-fade');
      children[i].style.setProperty('--i', String(Math.min(i, STAGGER_CAP)));
    }
  }

  /**
   * Quebra o texto em palavras preservando os elementos internos (`.dim`,
   * `.marcador` etc.) — a recursão entra neles em vez de achatar a marcação.
   * O texto original vai pro `aria-label`, pra leitor de tela ler a frase
   * inteira e não uma palavra solta por vez.
   */
  private splitWords(): void {
    const original = (this.host.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (original === '') return;
    if (!this.host.hasAttribute('aria-label')) this.host.setAttribute('aria-label', original);

    let index = 0;

    const walk = (node: Node): void => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const parts = (child.textContent ?? '').split(/(\s+)/).filter((part) => part !== '');
          if (parts.length === 0) continue;

          const frag = document.createDocumentFragment();
          for (const part of parts) {
            if (part.trim() === '') {
              frag.appendChild(document.createTextNode(' '));
              continue;
            }
            const outer = document.createElement('span');
            outer.className = 'rv-word';
            const inner = document.createElement('span');
            inner.className = 'rv-word-i';
            inner.style.setProperty('--i', String(index++));
            inner.textContent = part;
            outer.appendChild(inner);
            frag.appendChild(outer);
          }
          node.replaceChild(frag, child);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      }
    };

    walk(this.host);
    this.host.classList.add('rv-words');
  }
}
