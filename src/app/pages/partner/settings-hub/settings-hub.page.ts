import { Component, computed, inject } from '@angular/core';
import { addIcons } from 'ionicons';
import { notificationsOutline, idCardOutline, shieldCheckmarkOutline, personCircleOutline } from 'ionicons/icons';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { HubSection, SettingsHubComponent } from '../../../shared/components/settings-hub.component';

interface Entry { path: string; en: string; ur: string; hintEn: string; hintUr: string; icon: string; permission?: string }

/** The Settings tab of the partner footer: notifications, users, roles, my account, language. */
@Component({
  selector: 'app-partner-settings-hub',
  standalone: true,
  imports: [SettingsHubComponent],
  template: `
    <app-settings-hub [sections]="sections()" accountPath="/partner/account" [urdu]="lang.isUrdu()"
      [accountTitle]="lang.t('Account', 'اکاؤنٹ')" [logoutLabel]="lang.t('Log out', 'لاگ آؤٹ')" [logoutHint]="lang.t('Sign out of this device', 'اس ڈیوائس سے باہر نکلیں')">
      <div class="lang" role="group" [attr.aria-label]="lang.t('Language', 'زبان')">
        <button type="button" [class.on]="!lang.isUrdu()" [attr.aria-pressed]="!lang.isUrdu()" (click)="lang.set('en')">English</button>
        <button type="button" class="urdu" [class.on]="lang.isUrdu()" [attr.aria-pressed]="lang.isUrdu()" (click)="lang.set('ur')">اردو</button>
      </div>
    </app-settings-hub>
  `,
  styles: [`
    .lang { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--c-surface); border: 1px solid var(--c-line); border-radius: 14px; box-shadow: var(--shadow-sm); }
    .lang button { height: 42px; border: 0; border-radius: 10px; background: transparent; font: inherit; font-weight: 600; color: var(--c-muted); cursor: pointer; }
    .lang button.urdu { font-family: var(--font-urdu); font-size: 16px; }
    .lang button.on { background: var(--c-green-soft); color: var(--c-green); }
    .lang button:focus-visible { outline: none; box-shadow: var(--focus-ring); }
  `],
})
export class PartnerSettingsHubPage {
  private auth = inject(AuthService);
  readonly lang = inject(LanguageService);

  constructor() {
    addIcons({ notificationsOutline, idCardOutline, shieldCheckmarkOutline, personCircleOutline });
  }

  private readonly items: Entry[] = [
    { path: '/partner/notification-center', en: 'Notification Center', ur: 'نوٹیفکیشن سینٹر', hintEn: 'Who is told about what', hintUr: 'کس کو کیا اطلاع ملے', icon: 'notifications-outline', permission: 'notifications.view' },
    { path: '/partner/users', en: 'Users', ur: 'صارفین', hintEn: 'Your staff and their logins', hintUr: 'آپ کا عملہ اور ان کے لاگ ان', icon: 'id-card-outline', permission: 'users.view' },
    { path: '/partner/roles', en: 'Roles & permissions', ur: 'رولز اور اجازتیں', hintEn: 'What each role may do', hintUr: 'ہر رول کیا کر سکتا ہے', icon: 'shield-checkmark-outline', permission: 'users.view' },
    { path: '/partner/account', en: 'My account', ur: 'میرا اکاؤنٹ', hintEn: 'Your name, phone and password', hintUr: 'آپ کا نام، فون اور پاس ورڈ', icon: 'person-circle-outline' },
  ];

  readonly sections = computed<HubSection[]>(() => {
    const items = this.items
      .filter((i) => !i.permission || this.auth.can(i.permission))
      .map((i) => ({ path: i.path, label: this.lang.t(i.en, i.ur), hint: this.lang.t(i.hintEn, i.hintUr), icon: i.icon }));
    return items.length ? [{ title: this.lang.t('Settings', 'ترتیبات'), items }] : [];
  });
}
