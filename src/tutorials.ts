import { adderLab } from './adderLab.ts'
import { climateLab } from './climateLab.ts'
import { controllerLab } from './controllerLab.ts'
import { driverLab } from './driverLab.ts'
import { lightLab } from './lightLab.ts'
import { matrixLab } from './matrixLab.ts'
import { motorLab } from './motorLab.ts'
import { regulatorLab } from './regulatorLab.ts'
import { roverLab, timedCourse } from './rover.ts'
import { scanLab } from './scanLab.ts'
import type { Target } from './hardware.ts'
import type { Project } from './project.ts'

export const tutorials: Record<string, (board: Target) => Project> = {
  '01-dial': (board) => controllerLab('nano', board),
  '02-power': regulatorLab,
  '03-adder': adderLab,
  '04-light': lightLab,
  '05-climate': climateLab,
  '06-matrix': matrixLab,
  '07-stepper': driverLab,
  '08-motors': motorLab,
  '09-pid': (board) => {
    const p = roverLab(board)
    p.circuit.course = timedCourse()
    p.name = 'PID line follower'
    return p
  },
  '10-scan': scanLab,
}
export type Bookmark = { slug: string; page: number }
export function bookmark(v?: Bookmark): Bookmark | undefined {
  if (
    v &&
    typeof v.slug === 'string' &&
    Object.hasOwn(tutorials, v.slug) &&
    Number.isInteger(v.page) &&
    v.page >= 0 &&
    v.page < 6
  )
    return { slug: v.slug, page: v.page }
}
export function parseGuide(text: string) {
  const [intro, ...chapters] = text.trim().split(/^## /m)
  const [heading, summary] = intro.trim().split('\n\n')
  return {
    title: heading.replace(/^# \d+\. /, ''),
    summary,
    chapters: chapters.map((chapter) => {
      const [name, ...body] = chapter.trim().split('\n\n')
      return { name, body }
    }),
  }
}
