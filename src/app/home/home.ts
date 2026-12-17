import { Component, ElementRef, OnDestroy, afterNextRender, inject } from '@angular/core';
import {
  EASE_SOFT,
  canEnhancePointer,
  clamp,
  lerp,
  pointerTracker,
  prefersReducedMotion,
  saveData,
  scrollTracker
} from '../shared/motion';
import { Magnetic } from '../shared/magnetic.directive';
import { Reveal } from '../shared/reveal.directive';
import { Tilt } from '../shared/tilt.directive';

@Component({
  selector: 'app-home',
  imports: [Reveal, Magnetic, Tilt],
  templateUrl: './home.html',
  styleUrls: ['./home.css', './home.motion.css']
})
export class Home implements OnDestroy {
  readonly whatsapp =
    'https://wa.me/5511979932176?text=Oi%2C%20Gustavo!%20Vi%20seu%20site%20e%20quero%20um%20or%C3%A7amento%20de%20site%20pra%20minha%20empresa.';

  readonly year = new Date().getFullYear();

  /** Palavras do nicho usadas na faixa decorativa (aria-hidden no template). */
  readonly marquee = [
    'vídeo',
    'drone',
    'filmagem aérea',
    'produtora',
    'orçamento',
    'WhatsApp',
    'site no ar',
    'portfólio'
  ];

  private readonly root: HTMLElement = inject(ElementRef).nativeElement;
  private readonly cleanups: Array<() => void> = [];
  private readonly faqAnims = new Map<HTMLDetailsElement, Animation>();

  constructor() {
    afterNextRender(() => {
      this.initHeader();
      this.initAnchors();
      this.initHeroCanvas();
      this.initPointerFx();
      this.initPrint();
      this.initFaq();
      this.initFab();
    });
  }

  ngOnDestroy(): void {
    for (const stop of this.cleanups) stop();
    this.cleanups.length = 0;
    for (const anim of this.faqAnims.values()) anim.cancel();
    this.faqAnims.clear();
  }

  private on<E extends Event = Event>(
    target: EventTarget,
    type: string,
    handler: (event: E) => void,
    options?: AddEventListenerOptions
  ): void {
    const listener = handler as EventListener;
    target.addEventListener(type, listener, options);
    this.cleanups.push(() => target.removeEventListener(type, listener));
  }

  /** Header que encolhe, barra de progresso e indicador de seção ativa. */
  private initHeader(): void {
    const header = this.root.querySelector<HTMLElement>('.topo');
    const progresso = this.root.querySelector<HTMLElement>('.progresso');
    const indicador = this.root.querySelector<HTMLElement>('.menu-indicador');
    const links = Array.from(this.root.querySelectorAll<HTMLAnchorElement>('.menu a'));

    if (header !== null) {
      this.cleanups.push(
        scrollTracker.subscribe((y, avanco) => {
          header.classList.toggle('encolhido', y > 40);
          progresso?.style.setProperty('--p', avanco.toFixed(4));
        })
      );
    }

    if (links.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const alvos = new Map<Element, HTMLAnchorElement>();
    for (const link of links) {
      const id = link.getAttribute('href')?.slice(1);
      if (!id) continue;
      const secao = this.root.querySelector(`#${id}`);
      if (secao !== null) alvos.set(secao, link);
    }
    if (alvos.size === 0) return;

    const marcar = (link: HTMLAnchorElement | null): void => {
      for (const outro of links) {
        const ativo = outro === link;
        outro.classList.toggle('ativo', ativo);
        if (ativo) outro.setAttribute('aria-current', 'true');
        else outro.removeAttribute('aria-current');
      }
      if (indicador === null) return;
      if (link === null) {
        indicador.style.setProperty('--ind-o', '0');
        return;
      }
      indicador.style.setProperty('--ind-x', `${link.offsetLeft}px`);
      indicador.style.setProperty('--ind-w', `${link.offsetWidth}px`);
      indicador.style.setProperty('--ind-o', '1');
    };

    const visiveis = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visiveis.add(entry.target);
          else visiveis.delete(entry.target);
        }
        // A seção ativa é a que estiver cruzando a faixa central da tela.
        let ativa: Element | null = null;
        for (const secao of alvos.keys()) if (visiveis.has(secao)) ativa = secao;
        marcar(ativa === null ? null : alvos.get(ativa) ?? null);
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 }
    );
    for (const secao of alvos.keys()) observer.observe(secao);
    this.cleanups.push(() => observer.disconnect());
  }

  /**
   * Âncoras internas com rolagem suave e compensação do header encolhido
   * (o `scroll-padding-top` fixo do CSS erra depois que ele muda de altura).
   * Move o foco pro alvo, pra navegação por teclado não ficar pra trás.
   */
  private initAnchors(): void {
    const links = Array.from(this.root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
    const header = this.root.querySelector<HTMLElement>('.topo');

    for (const link of links) {
      this.on(link, 'click', (event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        const id = link.getAttribute('href')?.slice(1);
        if (!id) return;
        const alvo = document.getElementById(id);
        if (alvo === null) return;

        event.preventDefault();
        const offset = (header?.offsetHeight ?? 0) + 14;
        const top = alvo.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({
          top: Math.max(0, top),
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });

        if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
        alvo.focus({ preventScroll: true });
      });
    }
  }

  /** Grade de pontos com deriva lenta e parallax de scroll, atrás da hero. */
  private initHeroCanvas(): void {
    const hero = this.root.querySelector<HTMLElement>('.hero');
    const canvas = this.root.querySelector<HTMLCanvasElement>('.hero-grade');
    if (hero === null || canvas === null) return;

    if (prefersReducedMotion() || saveData()) {
      canvas.remove();
      return;
    }
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      canvas.remove();
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const GAP = 38;
    let w = 0;
    let h = 0;
    let shift = 0;
    let raf = 0;

    const resize = (): void => {
      w = hero.offsetWidth;
      h = hero.offsetHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const draw = (t: number): void => {
      raf = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, w, h);

      const cols = Math.ceil(w / GAP) + 1;
      const rows = Math.ceil(h / GAP) + 2;

      for (let i = 0; i < cols; i++) {
        const x = i * GAP;
        for (let j = 0; j < rows; j++) {
          const y = j * GAP + Math.sin(t * 0.0004 + i * 0.45 + j * 0.3) * 3 - shift;
          if (y < -GAP || y > h + GAP) continue;

          // Os pontos somem em direção à direita e ao rodapé da hero,
          // mantendo o peso visual onde está a headline.
          const fade = (1 - x / (w * 1.15)) * (1 - (y / h) * 0.55);
          if (fade <= 0.02) continue;

          const destaque = (i * 7 + j * 11) % 23 === 0;
          ctx.globalAlpha = clamp(fade * (destaque ? 0.55 : 0.16), 0, 1);
          ctx.fillStyle = destaque ? '#ff6b4a' : '#ffffff';
          const r = destaque ? 2 : 1.4;
          ctx.fillRect(x, y, r, r);
        }
      }
      ctx.globalAlpha = 1;
    };

    const parar = (): void => {
      if (raf === 0) return;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const tocar = (): void => {
      if (raf !== 0) return;
      raf = requestAnimationFrame(draw);
    };

    tocar();
    this.on(window, 'resize', resize, { passive: true });
    this.cleanups.push(
      scrollTracker.subscribe((y) => {
        shift = y * 0.12;
      })
    );
    this.cleanups.push(parar);

    // Não gasta bateria desenhando uma hero que já saiu da tela.
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) tocar();
            else parar();
          }
        },
        { threshold: 0 }
      );
      io.observe(hero);
      this.cleanups.push(() => io.disconnect());
    }

    if (typeof document !== 'undefined') {
      this.on(document, 'visibilitychange', () => {
        if (document.hidden) parar();
        else tocar();
      });
    }
  }

  /** Glow da hero e rastro de luz, ambos presos ao mesmo rAF do cursor. */
  private initPointerFx(): void {
    if (!canEnhancePointer()) return;

    const hero = this.root.querySelector<HTMLElement>('.hero');
    const glow = this.root.querySelector<HTMLElement>('.hero-glow');
    const rastro = this.root.querySelector<HTMLElement>('.rastro');
    if (hero === null && rastro === null) return;

    let gx = 0;
    let gy = 0;
    let tx = -400;
    let ty = -400;
    let primeiro = true;

    this.cleanups.push(
      pointerTracker.subscribe((x, y) => {
        if (glow !== null && hero !== null) {
          const alvoX = x - hero.offsetLeft;
          const alvoY = y + window.scrollY - hero.offsetTop;
          gx = lerp(gx, alvoX, 0.08);
          gy = lerp(gy, alvoY, 0.08);
          glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0)`;
        }
        if (rastro !== null) {
          if (primeiro) {
            tx = x;
            ty = y;
            primeiro = false;
            rastro.classList.add('ativo');
          }
          tx = lerp(tx, x, 0.12);
          ty = lerp(ty, y, 0.12);
          rastro.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        }
      })
    );

    if (hero !== null && glow !== null) {
      this.on(hero, 'pointerenter', () => glow.classList.add('ativo'), { passive: true });
      this.on(hero, 'pointerleave', () => glow.classList.remove('ativo'), { passive: true });
    }
  }

  /** O print do case entra com fade quando a imagem termina de carregar. */
  private initPrint(): void {
    const img = this.root.querySelector<HTMLImageElement>('.print img');
    if (img === null) return;
    // Nada de esconder a imagem pelo CSS: o estado inicial vem daqui, então
    // sem JS (ou com movimento reduzido) ela aparece normalmente.
    if (img.complete || prefersReducedMotion()) return;

    img.classList.add('pre');
    const marcar = (): void => img.classList.add('carregou');
    this.on(img, 'load', marcar, { passive: true });
    this.on(img, 'error', marcar, { passive: true });
  }

  /**
   * FAQ: o `<details>` nativo continua sendo a fonte da verdade (funciona sem
   * JS e com leitor de tela); aqui só interceptamos o toggle pra animar a altura.
   */
  private initFaq(): void {
    const itens = Array.from(this.root.querySelectorAll<HTMLDetailsElement>('.faq details'));

    for (const details of itens) {
      const summary = details.querySelector('summary');
      const corpo = details.querySelector<HTMLElement>('.faq-corpo');
      if (summary === null || corpo === null) continue;

      this.on(summary, 'click', (event: MouseEvent) => {
        if (prefersReducedMotion() || typeof corpo.animate !== 'function') return;
        event.preventDefault();
        this.animarDetails(details, corpo);
      });
    }
  }

  private animarDetails(details: HTMLDetailsElement, corpo: HTMLElement): void {
    const correndo = this.faqAnims.get(details);
    const alturaAtual = correndo !== undefined ? corpo.getBoundingClientRect().height : null;
    correndo?.cancel();
    this.faqAnims.delete(details);

    const abrindo = !details.open;
    if (abrindo) details.open = true;

    const cheia = corpo.scrollHeight;
    const de = alturaAtual !== null ? alturaAtual : abrindo ? 0 : cheia;
    const para = abrindo ? cheia : 0;

    details.classList.toggle('fechando', !abrindo);

    const anim = corpo.animate(
      [
        { height: `${de}px`, opacity: abrindo ? 0 : 1 },
        { height: `${para}px`, opacity: abrindo ? 1 : 0 }
      ],
      { duration: abrindo ? 380 : 300, easing: EASE_SOFT, fill: 'forwards' }
    );
    this.faqAnims.set(details, anim);

    anim.addEventListener('finish', () => {
      this.faqAnims.delete(details);
      details.classList.remove('fechando');
      if (!abrindo) details.open = false;
      // Só depois de fechar devolvemos a altura ao CSS: sem fill + cancel
      // nessa ordem, dá um frame de conteúdo aberto antes de sumir.
      anim.cancel();
    });
  }

  /** O FAB (só desktop, via CSS) entra depois que a hero sai da tela. */
  private initFab(): void {
    const fab = this.root.querySelector<HTMLElement>('.fab');
    const hero = this.root.querySelector<HTMLElement>('.hero');
    if (fab === null || hero === null || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) fab.classList.toggle('visivel', !entry.isIntersecting);
      },
      { threshold: 0 }
    );
    io.observe(hero);
    this.cleanups.push(() => io.disconnect());
  }
}
