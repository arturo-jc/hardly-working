import { Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { getRouterSelectors } from '@ngrx/router-store';
import { MenuItem } from 'primeng/api';
import { MenuStyle } from 'primeng/menu';
import { Ripple } from 'primeng/ripple';
import { Tooltip } from 'primeng/tooltip';
import { BaseComponent } from 'primeng/basecomponent';

const { selectUrl } = getRouterSelectors();

interface UrlState {
  path: string;
  query: Map<string, string[]>;
}

@Component({
  selector: 'app-sidebar-menu',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, Ripple, Tooltip],
  templateUrl: './sidebar-menu.html',
  styleUrl: './sidebar-menu.scss',
  providers: [MenuStyle],
})
export class SidebarMenu extends BaseComponent {
  model = input.required<MenuItem[]>();
  collapsed = input<boolean>(false);
  componentName = 'Menu';
  _componentStyle = inject(MenuStyle);

  private store = inject(Store);
  private url = this.store.selectSignal(selectUrl);
  private urlState = computed(() => parseUrl(this.url() ?? ''));

  // At most one item lights up. Children with matching `queryParams` win
  // over their parent; otherwise the first top-level item whose path
  // matches (per its `routerLinkActiveOptions`) wins.
  private activeItem = computed<MenuItem | null>(() => {
    const url = this.urlState();
    const items = this.model();
    for (const item of items) {
      for (const child of item.items ?? []) {
        if (childMatches(child, url)) return child;
      }
    }
    for (const item of items) {
      if (topLevelMatches(item, url)) return item;
    }
    return null;
  });

  isActive(item: MenuItem): boolean {
    return this.activeItem() === item;
  }

  onCommand(event: MouseEvent, item: MenuItem) {
    item.command?.({ originalEvent: event, item });
  }
}

function parseUrl(url: string): UrlState {
  const [pathPart, ...rest] = url.split('?');
  const queryPart = rest.join('?').split('#')[0] ?? '';
  const params = new URLSearchParams(queryPart);
  const query = new Map<string, string[]>();
  for (const k of new Set(params.keys())) query.set(k, params.getAll(k));
  return { path: pathPart || '/', query };
}

// A child wins iff the path matches exactly *and* every `queryParams` key
// the child specifies has exactly one URL value, equal to the child's.
// Other URL params (e.g. `changeTypes`) are ignored — match is driven only
// by the keys the child cares about.
function childMatches(child: MenuItem, url: UrlState): boolean {
  if (!child.routerLink) return false;
  if (url.path !== routerLinkToPath(child.routerLink)) return false;
  for (const [k, v] of Object.entries(child.queryParams ?? {})) {
    const all = url.query.get(k);
    if (!all || all.length !== 1 || all[0] !== String(v)) return false;
  }
  return true;
}

// Top-level path matching honors `routerLinkActiveOptions.exact` (used by
// e.g. Dashboard so it doesn't light on every sub-route). Default = prefix.
function topLevelMatches(item: MenuItem, url: UrlState): boolean {
  if (!item.routerLink) return false;
  const path = routerLinkToPath(item.routerLink);
  const exact = item.routerLinkActiveOptions?.exact === true;
  if (exact) return url.path === path;
  return url.path === path || url.path.startsWith(path + '/');
}

function routerLinkToPath(link: unknown): string {
  const raw =
    typeof link === 'string'
      ? link
      : Array.isArray(link)
      ? link.map(String).join('/')
      : '';
  let n = raw.replace(/\/+/g, '/');
  if (!n.startsWith('/')) n = '/' + n;
  if (n.length > 1 && n.endsWith('/')) n = n.slice(0, -1);
  return n;
}
