import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logOutOutline, chevronForwardOutline } from 'ionicons/icons';
import { AuthService } from '../../core/services/auth.service';

export interface HubItem {
  path: string;
  label: string;
  hint: string;
  icon: string;
  query?: Record<string, string>;
}

export interface HubSection {
  title: string;
  items: HubItem[];
}

/**
 * The Settings tab of the phone / app footer, shared by the admin and the partner portal:
 * the person's card, grouped links (already filtered by what they may open), anything projected (e.g. the language switch), log out.
 */
@Component({
  selector: 'app-settings-hub',
  standalone: true,
  imports: [RouterLink, IonIcon],
  template: `
    <div class="hub" [class.urdu]="urdu()">
      <a class="me" [routerLink]="accountPath()" [queryParams]="accountQuery() || null">
        <span class="avatar" aria-hidden="true">{{ auth.initials() }}</span>
        <span class="me-text">
          <strong>{{ auth.displayName() }}</strong>
          <small>{{ auth.user()?.email }}</small>
          <em>@if (auth.partner(); as pt) { {{ pt.name }} · }{{ auth.roleLabel() }}</em>
        </span>
        <ion-icon name="chevron-forward-outline" aria-hidden="true"></ion-icon>
      </a>

      <ng-content />

      @for (section of sections(); track section.title) {
        <section class="group" [attr.aria-label]="section.title">
          <h2>{{ section.title }}</h2>
          <div class="card">
            @for (item of section.items; track item.path + item.label) {
              <a class="row" [routerLink]="item.path" [queryParams]="item.query || null">
                <span class="chip" aria-hidden="true"><ion-icon [name]="item.icon"></ion-icon></span>
                <span class="row-text">
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.hint }}</small>
                </span>
                <ion-icon class="chev" name="chevron-forward-outline" aria-hidden="true"></ion-icon>
              </a>
            }
          </div>
        </section>
      }

      <section class="group" [attr.aria-label]="accountTitle()">
        <h2>{{ accountTitle() }}</h2>
        <div class="card">
          <button type="button" class="row danger" (click)="auth.logout()">
            <span class="chip" aria-hidden="true"><ion-icon name="log-out-outline"></ion-icon></span>
            <span class="row-text"><strong>{{ logoutLabel() }}</strong><small>{{ logoutHint() }}</small></span>
          </button>
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .hub { max-width: 640px; margin: 0 auto; padding: 16px 16px 8px; display: flex; flex-direction: column; gap: 18px; }
    .hub.urdu .row-text, .hub.urdu h2 { font-family: var(--font-urdu); line-height: 1.75; letter-spacing: 0; text-transform: none; }
    .hub.urdu .row-text small { font-size: 13px; }

    .me {
      display: flex; align-items: center; gap: 14px; padding: 16px;
      background: linear-gradient(135deg, var(--c-dark-2), var(--c-dark));
      color: #fff; border-radius: var(--radius-lg); text-decoration: none; box-shadow: var(--shadow);
    }
    .avatar {
      width: 52px; height: 52px; border-radius: 50%; flex: none; display: grid; place-items: center;
      background: rgba(255, 255, 255, .14); border: 1px solid rgba(255, 255, 255, .22);
      font-weight: 700; font-size: 18px; letter-spacing: .02em;
    }
    .me-text { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.3; }
    .me-text strong { font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me-text small { font-size: 12.5px; color: rgba(255, 255, 255, .72); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me-text em { font-style: normal; font-size: 11.5px; margin-top: 4px; align-self: flex-start; padding: 2px 8px; border-radius: 999px; background: rgba(255, 255, 255, .14); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me > ion-icon { font-size: 18px; opacity: .7; }

    .group h2 { margin: 0 4px 8px; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--c-muted); font-weight: 700; }
    .card { background: var(--c-surface); border: 1px solid var(--c-line); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-sm); }

    .row {
      display: flex; align-items: center; gap: 14px; width: 100%; min-height: 64px; padding: 12px 14px;
      background: transparent; border: 0; text-align: left; font: inherit; color: var(--c-ink); text-decoration: none; cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .row + .row { border-top: 1px solid var(--c-line-soft); }
    .row:active { background: var(--c-hover); }
    .row:focus-visible { outline: none; background: var(--c-hover); box-shadow: inset 0 0 0 2px var(--c-green); }
    .chip {
      width: 40px; height: 40px; border-radius: 12px; flex: none; display: grid; place-items: center;
      background: var(--c-green-soft); color: var(--c-green); font-size: 20px;
    }
    .row-text { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.3; }
    .row-text strong { font-size: 15px; font-weight: 600; }
    .row-text small { font-size: 12.5px; color: var(--c-muted); }
    .chev { font-size: 16px; color: var(--c-faint); flex: none; }
    .row.danger .chip { background: var(--c-red-soft); color: var(--c-red); }
    .row.danger strong { color: var(--c-red); }
  `],
})
export class SettingsHubComponent {
  readonly auth = inject(AuthService);

  readonly sections = input.required<HubSection[]>();
  readonly accountPath = input<string>('/');
  readonly accountQuery = input<Record<string, string> | null>(null);
  readonly urdu = input(false);
  readonly accountTitle = input('Account');
  readonly logoutLabel = input('Log out');
  readonly logoutHint = input('Sign out of this device');

  constructor() {
    addIcons({ logOutOutline, chevronForwardOutline });
  }
}
