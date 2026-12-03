import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SearchComponent } from './search.component';

/** The phone's search: a page with the box ready to type in. (On a computer the box is in the top bar.) */
@Component({
  selector: 'app-search-page',
  imports: [SearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wrap"><app-search [autofocus]="true" /></div>`,
  styles: [':host { display: block; } .wrap { padding-top: var(--space-2); }'],
})
export class SearchPageComponent {}
