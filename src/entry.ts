import { cloudOrigin } from './cloudOrigin'
import { loadingFailed, showLoader } from './loader'

const paths = ['/login', '/profile', '/admin']
const hosted = document.documentElement.dataset.hosted || location.origin === cloudOrigin
if (hosted && location.pathname === '/' && !location.hash && !location.search) {
  try {
    if (!localStorage.getItem('flux.active')) history.replaceState(null, '', '/login')
  } catch {
    history.replaceState(null, '', '/login')
  }
}

const portal = paths.includes(location.pathname)
void showLoader(
  portal
    ? 'Checking your session…'
    : new URLSearchParams(location.search).has('intro')
      ? 'Preparing your first LED…'
      : 'Opening your workbench…',
)
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
const load = portal ? import('./Portal') : import('./main')
void load.catch(() => loadingFailed('The app could not load. Check your connection.'))
