export const mascots = [
  'Spark',
  'Luna',
  'Kai',
  'Leo',
  'Mochi',
  'Pip',
  'Bao',
  'Scout',
  'Zuri',
  'Cobalt',
  'Mint',
  'Violet',
] as const
export const levels = ['New to robotics', 'Built a few circuits', 'Experienced'] as const
export const goals = ['Learn electronics', 'Build a robot', 'Teach a class', 'Test a prototype'] as const
export type Profile = {
  displayName: string
  college: string
  experience: (typeof levels)[number] | ''
  goal: (typeof goals)[number] | ''
  mascot: (typeof mascots)[number]
}
export function parseProfile(value: unknown): Profile {
  if (!value || typeof value !== 'object') throw Error('Invalid profile')
  const { displayName, college, experience, goal, mascot } = value as Profile
  const field = (s: string, max: number) =>
    typeof s === 'string' && s.trim().length <= max && !/[\x00-\x1f\x7f]/.test(s)
  if (
    !field(displayName, 50) ||
    !displayName.trim() ||
    !field(college, 100) ||
    !(experience === '' || levels.includes(experience)) ||
    !(goal === '' || goals.includes(goal)) ||
    !mascots.includes(mascot)
  )
    throw Error('Invalid profile')
  return { displayName: displayName.trim(), college: college.trim(), experience, goal, mascot }
}
