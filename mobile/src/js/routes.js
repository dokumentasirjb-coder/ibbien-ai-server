import ChatPage from '../pages/chat.f7';
import RiwayatPage from '../pages/riwayat.f7';
import TentangPage from '../pages/tentang.f7';
import LoginPage from '../pages/login.f7';

const routes = [
  {
    path: '/',
    component: ChatPage,
  },
  {
    path: '/riwayat/',
    component: RiwayatPage,
  },
  {
    path: '/tentang/',
    component: TentangPage,
  },
  {
    path: '/login/',
    component: LoginPage,
  },
];

export default routes;
