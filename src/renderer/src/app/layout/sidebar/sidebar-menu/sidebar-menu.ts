import { Component, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { MenuStyle } from 'primeng/menu';
import { Ripple } from 'primeng/ripple';
import { Tooltip } from 'primeng/tooltip';
import { BaseComponent } from 'primeng/basecomponent';

@Component({
  selector: 'app-sidebar-menu',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, Ripple, Tooltip],
  templateUrl: './sidebar-menu.html',
  styleUrl: './sidebar-menu.scss',
  providers: [MenuStyle],
})
export class SidebarMenu extends BaseComponent {
  model = input.required<MenuItem[]>();
  collapsed = input<boolean>(false);
  componentName = 'Menu';
  _componentStyle = inject(MenuStyle);

  onCommand(event: MouseEvent, item: MenuItem) {
    item.command?.({ originalEvent: event, item });
  }
}
