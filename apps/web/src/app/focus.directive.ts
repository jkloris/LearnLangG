import { Directive, ElementRef, inject, type AfterViewInit } from '@angular/core';

/** Focuses the element when it appears (e.g. "Continue" after feedback, so Enter goes on). */
@Directive({ selector: '[appFocus]' })
export class FocusDirective implements AfterViewInit {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.el.nativeElement.focus();
    });
  }
}
