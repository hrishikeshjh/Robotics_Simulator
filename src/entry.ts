import { cloudOrigin } from './cloudOrigin'

const paths = ['/login', '/profile', '/admin']
const hosted = document.documentElement.dataset.hosted || location.origin === cloudOrigin
let welcome = false
try {
  welcome =
    !!hosted &&
    location.pathname === '/' &&
    !location.hash &&
    !location.search &&
    !localStorage.getItem('flux.active') &&
    !localStorage.getItem('flux.tour.v1')
} catch {
  /* Explicitly allow guests with storage disabled. */
}
if (welcome) history.replaceState(null, '', '/login')
const load = paths.includes(location.pathname) ? import('./Portal') : import('./main')
void load.catch(() => {
  const splash = document.getElementById('splash')
  if (!splash) return
  const retry = document.createElement('button')
  retry.textContent = 'Reload Simtronix'
  retry.onclick = () => location.reload()
  splash.replaceChildren('The app could not load. Check your connection.', retry)
})
