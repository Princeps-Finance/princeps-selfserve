import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ICONS, type IconPath } from '../../../shared/icons/icons.generated';
import { APP_ICONS } from './app-icons';
import { ICON_SOURCE, type NavIconName } from './nav-icons';

/** A small filled icon drawn in the current text colour. Decorative: the label next to it says what it is. */
@Component({
  selector: 'app-svg-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      @for (p of paths(); track $index) {
        <path
          [attr.d]="p.d"
          [attr.transform]="p.t ?? null"
          [attr.fill-rule]="p.evenodd ? 'evenodd' : null"
          [attr.clip-rule]="p.evenodd ? 'evenodd' : null"
        />
      }
    </svg>
  `,
  styles: [':host { display: inline-flex; flex: none; line-height: 0; } svg { display: block; }'],
})
export class SvgIconComponent {
  readonly name = input.required<NavIconName>();
  readonly size = input(22);
  protected readonly paths = computed<IconPath[]>(() => {
    const s = ICON_SOURCE[this.name()] as { own?: string; generated?: string };
    return (s.own ? APP_ICONS[s.own] : ICONS[s.generated ?? '']) ?? [];
  });
}
