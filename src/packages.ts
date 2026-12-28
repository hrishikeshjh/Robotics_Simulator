import type { Project } from './project.ts'
export type PackageInfo = {
  id: string
  title: string
  author: string
  license: string
  version: string
  target: 'uno' | 'esp32'
  part: string
  mine: number
}
export function components(project: Project) {
  const { blocks = [], devices = [], parts } = project.circuit
  return [
    ...new Set([
      ...devices.map((d) => d.model),
      ...blocks.map((b) => b.name),
      ...parts.filter((p) => p.kind !== 'wire').map((p) => p.kind),
    ]),
  ]
}
export function packageInfo(project: Project, input: Record<string, unknown>) {
  const { author, license, version, part } = input
  if (
    typeof author !== 'string' ||
    typeof license !== 'string' ||
    typeof version !== 'string' ||
    typeof part !== 'string' ||
    ![author, license].every((s) => s.trim().length > 0 && s.length <= 80 && !/[\x00-\x1F]/.test(s)) ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version) ||
    !components(project).includes(part) ||
    !(project.language === 'python' ? project.python : project.code)?.trim()
  )
    throw Error(
      'Choose a placed component, include an example program and provide an author, license and version (1.0.0).',
    )
  return {
    title: project.name.slice(0, 100),
    author: author.trim(),
    license: license.trim(),
    version,
    part,
    target: project.circuit.target ?? 'uno',
  }
}
