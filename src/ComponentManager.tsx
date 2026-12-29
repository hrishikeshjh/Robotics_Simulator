import { useState } from 'react'
import {
  componentName,
  componentPins,
  verifyComponent,
  referenceComponents,
  type Component,
} from './components'
import { installed, changeInstall } from './componentStore'

export function ComponentManager({ shared = [] }: { shared?: Component[] }) {
  const [local, setLocal] = useState(() => installed())
  const [candidate, setCandidate] = useState<Component>()
  const [notice, notify] = useState('')
  const catalog = new Map(
    [...referenceComponents, ...shared, ...(candidate ? [candidate] : []), ...local].map((c) => [
      componentName(c),
      c,
    ]),
  )
  function change(c: Component, add: boolean) {
    try {
      setLocal(changeInstall(c, add))
      notify(
        add ? 'Installed. Find it under Add parts → Catalog.' : 'Removed. Existing projects keep their copy.',
      )
    } catch (e) {
      notify((e as Error).message)
    }
  }
  return (
    <details className="componentManager">
      <summary>Component packages · {local.length} installed</summary>
      <p>
        All input combinations are checked against built-in logic rules. Packages contain data only. Author
        and license are self-reported.
      </p>
      <label>
        Import JSON
        <input
          type="file"
          accept=".json"
          aria-label="Import component"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              if (file.size > 8192) throw Error()
              const input = JSON.parse(await file.text())
              if (!verifyComponent(input)) throw Error()
              setCandidate(input)
              notify('Verified ' + componentName(input) + '. Review before installing.')
            } catch {
              setCandidate(undefined)
              notify('Rejected file. Check format, size and logic outputs.')
            }
          }}
        />
      </label>
      <div className="componentRows">
        {[...catalog].map(([name, c]) => {
          const entry = local.find((item) => componentName(item) === name)
          return (
            <div key={name}>
              <strong>{name}</strong>
              <small>
                {c.author} · {c.license} · {c.rows.length} combinations checked
              </small>
              <code>{componentPins(c).join(' ')}</code>
              <div>
                <button
                  onClick={() => change(c, !entry)}
                  aria-label={(entry ? 'Remove ' : 'Install ') + c.model + ' ' + c.version}
                >
                  {entry ? 'Remove' : 'Install'}
                </button>
                <a
                  href={
                    'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(c, null, 2))
                  }
                  download={c.model + '-' + c.version + '.json'}
                >
                  Download JSON
                </a>
              </div>
            </div>
          )
        })}
      </div>
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}
