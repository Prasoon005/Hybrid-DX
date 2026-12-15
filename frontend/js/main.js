// Entry point: register screens, then start the app.
import { route, start } from './app.js';
import { register, signin } from './views/auth.js';
import { checkScans } from './views/check-scans.js';
import { checkSymptoms } from './views/check-symptoms.js';
import { chooser } from './views/chooser.js';
import { about } from './views/about.js';
import { activityPage, peoplePage } from './views/admin.js';
import { patientPage, patientsPage } from './views/doctor.js';
import { historyPage } from './views/history.js';
import { record } from './views/record.js';
import { guestReport, savedReport } from './views/report.js';
import { landing } from './views/landing.js';
import { moduleView } from './views/module.js';

route('/', landing);
route('/about', about);
route('/signin', signin);
route('/register', register);
route('/check', checkSymptoms);
route('/check/scans', checkScans);
route('/check/scan/:id', ({ id }) => moduleView({ id, inCheck: true }));
route('/report', guestReport);
route('/report/:id', savedReport);
route('/history', historyPage);
route('/record/:id', record);
route('/patients', patientsPage);
route('/patients/:id', patientPage);
route('/admin', activityPage);
route('/admin/people', peoplePage);
route('/scan', chooser);
route('/scan/:id', moduleView);

start();
