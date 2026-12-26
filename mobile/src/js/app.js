import Framework7 from 'framework7/bundle';
import $ from 'dom7';

import 'framework7/css/bundle';
import 'framework7-icons/css/framework7-icons.css';
import '../css/custom.css';

import routes from './routes.js';
import store from './store.js';
import { applyTheme, getTheme } from './function.js';
import App from '../app.f7';

applyTheme(getTheme());

const app = new Framework7({
  name: 'IBBIEN AI',
  theme: 'md',
  el: '#app',
  component: App,
  store,
  routes,
  colors: {
    primary: '#34495e',
  },
  panel: {
    swipe: true,
    swipeActiveArea: 28,
  },
  view: {
    browserHistory: false,
  },
});

window.addEventListener('uas:unauthorized', () => {
  store.dispatch('reset');
  $('#main-tabbar').addClass('tabbar-hidden');
  app.tab.show('#view-chat');
  const chatView = app.views.get('#view-chat');
  if (chatView) {
    chatView.router.navigate('/login/', { clearPreviousHistory: true });
  }
});

export default app;
