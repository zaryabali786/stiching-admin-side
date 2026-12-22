import { Component, computed, inject } from '@angular/core';
import { addIcons } from 'ionicons';
import { pricetagsOutline, airplaneOutline, settingsOutline, layersOutline, constructOutline, colorFillOutline } from 'ionicons/icons';
import { AuthService } from '../../../core/services/auth.service';
import { HubSection, SettingsHubComponent } from '../../../shared/components/settings-hub.component';

interface Entry { path: string; label: string; hint: string; icon: string; module?: string }

/** The Settings tab of the admin footer: everything that is under "Setup" and "Build & theming" in the sidebar on a wide screen. */
@Component({
  selector: 'app-admin-settings-hub',
  standalone: true,
  imports: [SettingsHubComponent],
  template: `<app-settings-hub [sections]="sections()" accountPath="/admin/settings" [accountQuery]="{ tab: 'account' }" />`,
})
export class AdminSettingsHubPage {
  private auth = inject(AuthService);

  constructor() {
    addIcons({ pricetagsOutline, airplaneOutline, settingsOutline, layersOutline, constructOutline, colorFillOutline });
  }

  private readonly all: { title: string; items: Entry[] }[] = [
    {
      title: 'Setup',
      items: [
        { path: '/admin/price-list', label: 'Price list', hint: 'Stitching and service prices', icon: 'pricetags-outline', module: 'price_list' },
        { path: '/admin/shipping', label: 'Shipping rates', hint: 'Couriers, zones and weights', icon: 'airplane-outline', module: 'shipping' },
        { path: '/admin/settings', label: 'Settings', hint: 'Business, payments and emails', icon: 'settings-outline', module: 'settings' },
        { path: '/admin/shopify', label: 'Shopify stores', hint: 'Connected stores and sync', icon: 'layers-outline', module: 'settings' },
      ],
    },
    {
      title: 'Build & theming',
      items: [
        { path: '/admin/home-layout', label: 'App build & theme', hint: 'Customer app home, banners and look', icon: 'construct-outline', module: 'app_builder' },
        { path: '/admin/portal-theme', label: 'Portal theme', hint: 'Colours of this admin portal', icon: 'color-fill-outline', module: 'portal_theme' },
      ],
    },
  ];

  /** Only what this person may open; a section with nothing left disappears. */
  readonly sections = computed<HubSection[]>(() =>
    this.all
      .map((s) => ({ title: s.title, items: s.items.filter((i) => !i.module || this.auth.canAdminModule(i.module)) }))
      .filter((s) => s.items.length > 0)
  );
}
