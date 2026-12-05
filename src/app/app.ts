import {ChangeDetectionStrategy, Component} from '@angular/core';
import {ShellLayout} from './layout/shell';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShellLayout],
  template: `<app-shell />`,
})
export class App {}
