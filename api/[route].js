import { sendJson } from '../server/cedar/_auth.js';
import ai from '../server/cedar/ai.js';
import access from '../server/cedar/cedar-access.js';
import adminAccess from '../server/cedar/cedar-admin-access.js';
import hub from '../server/cedar/cedar-hub.js';
import support from '../server/cedar/cedar-support.js';
import account from '../server/cedar/coach-account.js';
import games from '../server/cedar/coach-games.js';
import videos from '../server/cedar/coach-videos.js';

const routes = new Map([
  ['/api/ai', ai],
  ['/api/cedar-access', access],
  ['/api/cedar-admin-access', adminAccess],
  ['/api/cedar-hub', hub],
  ['/api/cedar-support', support],
  ['/api/coach-account', account],
  ['/api/coach-games', games],
  ['/api/coach-videos', videos],
]);

export default function dispatch(req, res) {
  // Use the public path and leave the request, including query and body, intact.
  const path = req.url?.split('?', 1)[0].replace(/\/$/, '');
  const handler = routes.get(path);
  return handler ? handler(req, res) : sendJson(res, 404, { error: 'Not found.' });
}
