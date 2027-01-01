import { desktop, browserCompiler } from './desktop'
import { instrumentExamples } from './instrumentLab'
import { measurementLab } from './measurementLab'
import { rcLab } from './transients'
import { ports } from './ports'
import { portLab } from './portLab'
import { digitLab } from './digitLab'
import { climateLab } from './climateLab'
import { controllerLab } from './controllerLab'
import { profileKeys, controllers } from './controllers'
import type { Target } from './hardware'
import { adderLab } from './adderLab'
import { ComponentManager } from './ComponentManager'
import { regulatorLab } from './regulatorLab'
import { useEffect, useState } from 'react'
import { matrixLab } from './matrixLab'
import { driverLab } from './driverLab'
import { lightLab } from './lightLab'
import { scanLab } from './scanLab'
import { roverLab } from './rover'
import { components, packageInfo, type PackageInfo } from './packages'
import { encodeProject, readProject, type Project } from './project'
import { request } from './projectApi'

const builtins = [
  ['RC charge and discharge', rcLab],
  ['BH1750 + LCD', lightLab],
  ['SHT40 climate alarm', climateLab],
  ['Full adder · Logic package', adderLab],
  ['MAX7219 matrix', matrixLab],
  ['Seven-segment counter', digitLab],
  ['A4988 + NEMA 17', driverLab],
  ['Two-wheel rover', roverLab],
  ['Rover measurement run', measurementLab],
  ['Scanning sonar', scanLab],
  ['7805 + AMS1117 regulated power', regulatorLab],
  ...profileKeys.map(
    (key) =>
      [controllers[key].name + ' · ADC blink', (target: Target) => controllerLab(key, target)] as const,
  ),
  ...instrumentExamples,
  ...Object.keys(ports).map(
    (name) => [name + ' · SimPort', (target: Target) => portLab(name, target)] as const,
  ),
] as const
const catalog = () => request<{ items: PackageInfo[] }>('packages')
export function Examples({
  project,
  run,
  notify,
  preview,
}: {
  project: Project
  run: (task: () => Promise<void>) => Promise<void>
  notify: (s: string) => void
  preview: (p: Project) => void
}) {
  const [items, set] = useState<PackageInfo[]>([])
  const [available, status] = useState<boolean>()
  const [query, search] = useState('')
  const target = project.circuit.target ?? 'uno'
  const parts = components(project)
  useEffect(() => {
    if (browserCompiler) return
    let active = true
    catalog()
      .then((data) => {
        if (active) {
          set(data.items)
          status(true)
        }
      })
      .catch(() => {
        if (active) status(false)
      })
    return () => {
      active = false
    }
  }, [])
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const examples = items.filter((i) => matches([i.author, i.title, i.part, i.target].join(' ')))
  const labs = builtins.filter(([title]) => matches(title))
  return (
    <>
      <p>
        Preview a circuit and open a working copy. Built-in examples use your board.
      </p>
      <ComponentManager />
      <input
        type="search"
        aria-label="Find an example"
        placeholder="Search by component or author"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="vaultList examplesList">
        {labs.map(([title, create]) => (
          <button key={title} onClick={() => preview(create(target))}>
            {title}
            <small>
              Simtronix ·{' '}
              {title.endsWith('ADC blink') ? 'Controller preview' : target === 'esp32' ? 'ESP32' : 'Uno'}
            </small>
          </button>
        ))}
        {examples.map((item) => (
          <div className="exampleRow" key={item.id}>
            <button
              onClick={() =>
                run(async () => {
                  const data = await request('example', { id: item.id })
                  const next = readProject(data.body!)
                  if ((next.circuit.target ?? 'uno') !== item.target || !components(next).includes(item.part))
                    throw Error('Incompatible component example.')
                  preview(next)
                })
              }
            >
              <span>
                {item.title} · v{item.version}
                <small>
                  {item.part} · {item.author} · {item.license}
                </small>
              </span>
              <small>
                {item.target === target ? '' : 'Switch to '}
                {item.target === 'esp32' ? 'ESP32' : 'Uno'}
              </small>
            </button>
            {!!item.mine && (
              <button
                onClick={() =>
                  run(async () => {
                    await request('withdraw', { id: item.id })
                    set(items.filter((i) => i.id !== item.id))
                    notify('Withdrawn. Existing copies are unaffected.')
                  })
                }
              >
                Withdraw
              </button>
            )}
          </div>
        ))}
        {!labs.length && !examples.length && <p>No matching examples.</p>}
      </div>
      {!browserCompiler && available === false && <p>Configure sign-in on this server to enable community examples.</p>}
      {!browserCompiler && available && parts.length > 0 && (
        <details>
          <summary>Contribute a component example</summary>
          <form
            className="exampleForm"
            onSubmit={(e) => {
              e.preventDefault()
              const data = Object.fromEntries(new FormData(e.currentTarget))
              void run(async () => {
                const info = packageInfo(project, data)
                await request('publish', { ...info, body: encodeProject(project) })
                set((await catalog()).items)
                search('')
                notify('Published to this server.')
              })
            }}
          >
            <p>
              Signed-in contributors can share the entire current project, including both programs and notes,
              with everyone on this server. Remove private data first. Only share work you can license.
            </p>
            <label>
              Component
              <select name="part">
                {parts.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Author
              <input name="author" required maxLength={80} />
            </label>
            <label>
              License
              <input name="license" required maxLength={80} />
            </label>
            <label>
              Version
              <input name="version" required defaultValue="1.0.0" maxLength={14} />
            </label>
            <label>
              <input type="checkbox" required />I want to share this project publicly on this server.
            </label>
            <button className="primary">Publish example</button>
          </form>
        </details>
      )}
    </>
  )
}
