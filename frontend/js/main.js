// Entry point: register screens, then start the app.
import { route, start } from './app.js';
import { register, signin } from './views/auth.js';
import { chooser } from './views/chooser.js';
import { landing } from './views/landing.js';
import { moduleView } from './views/module.js';

route('/', landing);
route('/signin', signin);
route('/register', register);
route('/scan', chooser);
route('/scan/:id', moduleView);

start();
