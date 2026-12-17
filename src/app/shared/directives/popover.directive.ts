import { AfterViewInit, Directive, ElementRef, HostListener, NgZone, OnDestroy, inject, input, output } from '@angular/core';

/** Phones and small tablets: a menu opens as a sheet from the bottom of the screen instead of hanging off its button. */
const SHEET_MAX_WIDTH = 600;
const GAP = 6;
const EDGE = 8;

/**
 * Put on the panel of a dropdown (`<div class="menu" appPopover (popoverDismiss)="open.set(false)">`).
 *
 * - Wide screens: the panel sits under (or, when there is no room, above) its button, lined up with the button's edge, and is moved
 *   inward so no part of it is ever outside the screen; it scrolls when it is taller than the space left.
 * - Narrow screens: the panel becomes a bottom sheet with a dimmed background, large tap targets and its own scrolling.
 * - It follows the button when the page scrolls or the window / keyboard changes size, closes on Esc or a tap on the dimmed background.
 *
 * The button is the element right before the panel; give `[popoverAnchor]` to use another one.
 */
@Directive({ selector: '[appPopover]', standalone: true })
export class PopoverDirective implements AfterViewInit, OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);

  /** Another element to place the panel against (default: the element before the panel, else its parent). */
  readonly popoverAnchor = input<HTMLElement | null>(null);
  /** Which edge of the button the panel lines up with. */
  readonly popoverAlign = input<'start' | 'end'>('end');
  /** Emitted when Esc or the dimmed background asks to close the panel. */
  readonly popoverDismiss = output<void>();

  private backdrop: HTMLElement | null = null;
  /** Where the panel was before it was lifted to <body> as a sheet (a header or card can trap a fixed panel under its own layer). */
  private home: { parent: Node; next: Node | null } | null = null;
  private readonly keepClicksInside = (e: Event) => e.stopPropagation();
  private sheet = false;
  private frame = 0;
  private readonly onMove = () => this.schedule();

  ngAfterViewInit(): void {
    this.el.classList.add('pop');
    this.el.style.visibility = 'hidden';
    this.zone.runOutsideAngular(() => {
      window.addEventListener('resize', this.onMove);
      window.addEventListener('orientationchange', this.onMove);
      window.addEventListener('scroll', this.onMove, true);
      window.visualViewport?.addEventListener('resize', this.onMove);
    });
    this.place();
    this.el.style.visibility = '';
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onMove);
    window.removeEventListener('orientationchange', this.onMove);
    window.removeEventListener('scroll', this.onMove, true);
    window.visualViewport?.removeEventListener('resize', this.onMove);
    cancelAnimationFrame(this.frame);
    this.removeBackdrop();
    this.el.removeEventListener('click', this.keepClicksInside);
    this.home = null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.popoverDismiss.emit();
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.place());
  }

  private anchorEl(): HTMLElement | null {
    return this.popoverAnchor() ?? this.el.previousElementSibling as HTMLElement | null ?? this.el.parentElement;
  }

  private place(): void {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const s = this.el.style;

    if (vw <= SHEET_MAX_WIDTH) {
      if (!this.sheet) {
        this.sheet = true;
        this.el.classList.add('pop-sheet');
        for (const p of ['top', 'bottom', 'left', 'right', 'width', 'maxHeight', 'position']) s.removeProperty(p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
        this.addBackdrop();
        this.lift();
      }
      return;
    }
    if (this.sheet) {
      this.sheet = false;
      this.el.classList.remove('pop-sheet');
      this.removeBackdrop();
      this.drop();
    }

    const anchor = this.anchorEl();
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();

    // measure at its natural size first
    s.position = 'fixed';
    s.top = '0px';
    s.left = '0px';
    s.right = 'auto';
    s.bottom = 'auto';
    s.maxHeight = '';
    s.maxWidth = `${vw - EDGE * 2}px`;
    const w = this.el.offsetWidth;
    const h = this.el.scrollHeight;

    const wanted = this.popoverAlign() === 'end' ? r.right - w : r.left;
    const left = Math.min(Math.max(EDGE, wanted), Math.max(EDGE, vw - w - EDGE));

    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const flip = h > below && above > below;
    const room = Math.max(140, flip ? above : below);
    s.left = `${left}px`;
    s.maxHeight = `${room}px`;
    s.overflowY = 'auto';
    if (flip) {
      s.top = 'auto';
      s.bottom = `${vh - r.top + GAP}px`;
    } else {
      s.top = `${r.bottom + GAP}px`;
      s.bottom = 'auto';
    }
  }

  private addBackdrop(): void {
    if (this.backdrop) return;
    const b = document.createElement('div');
    b.className = 'pop-backdrop';
    b.addEventListener('click', () => this.zone.run(() => this.popoverDismiss.emit()));
    document.body.appendChild(b);
    this.backdrop = b;
  }

  /** Move the panel to <body> so the sheet is above everything. Taps inside it must not count as "outside" for the page's own handlers. */
  private lift(): void {
    if (this.home || !this.el.parentNode) return;
    this.home = { parent: this.el.parentNode, next: this.el.nextSibling };
    document.body.appendChild(this.el);
    this.el.addEventListener('click', this.keepClicksInside);
  }

  private drop(): void {
    this.el.removeEventListener('click', this.keepClicksInside);
    if (this.home && this.home.parent.isConnected) this.home.parent.insertBefore(this.el, this.home.next && this.home.next.parentNode === this.home.parent ? this.home.next : null);
    this.home = null;
  }

  private removeBackdrop(): void {
    this.backdrop?.remove();
    this.backdrop = null;
  }
}
