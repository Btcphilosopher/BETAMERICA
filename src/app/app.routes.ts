import {Routes} from '@angular/router';
import {HomePage} from './pages/home';
import {SportsbookPage} from './pages/sportsbook';
import {LiveBettingPage} from './pages/live-betting';
import {EventDetailPage} from './pages/event-detail';
import {CasinoPage} from './pages/casino';
import {PromotionsPage} from './pages/promotions';
import {VipClubPage} from './pages/vip';
import {AccountPage} from './pages/account';
import {SupportPage} from './pages/support';
import {AdminPage} from './pages/admin';

export const routes: Routes = [
  {path: '', component: HomePage},
  {path: 'sports', component: SportsbookPage},
  {path: 'sports/:sportSlug', component: SportsbookPage},
  {path: 'live', component: LiveBettingPage},
  {path: 'event/:eventId', component: EventDetailPage},
  {path: 'casino', component: CasinoPage, data: {mode: 'CASINO'}},
  {path: 'live-casino', component: CasinoPage, data: {mode: 'LIVE_CASINO'}},
  {path: 'poker', component: CasinoPage, data: {mode: 'POKER'}},
  {path: 'promotions', component: PromotionsPage},
  {path: 'vip', component: VipClubPage},
  {path: 'account', component: AccountPage},
  {path: 'support', component: SupportPage},
  {path: 'admin', component: AdminPage},
  {path: '**', redirectTo: ''},
];
