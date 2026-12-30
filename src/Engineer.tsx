import { MascotFace } from './MascotFace'
import type { Profile } from './profile'

const kits = {
  Luna: ['#ff6697', '#dc4773', '#ffd6e9'],
  Kai: ['#2fc9c4', '#197d9d', '#b6ffff'],
  Leo: ['#ffae25', '#cd6421', '#ffe991'],
  Zuri: ['#ad86ff', '#7046c4', '#e8d8ff'],
  Mochi: ['#658dff', '#3262db', '#c3deff'],
  Pip: ['#f66cac', '#c73c70', '#ffe0ef'],
  Bao: ['#29b695', '#13846e', '#a2ffe2'],
  Scout: ['#ff6952', '#ab3b35', '#ffdbc3'],
  Spark: ['#ff802b', '#ef510d', '#ffdaa2'],
  Cobalt: ['#518cff', '#2855db', '#b9e6ff'],
  Mint: ['#26c5a0', '#008b7d', '#bcffe9'],
  Violet: ['#ab88ff', '#7753d7', '#ebdeff'],
}
export function Engineer({
  kit = 'Spark',
  portrait = false,
}: {
  kit?: Profile['mascot']
  portrait?: boolean
}) {
  const [paint, shadow, light] = kits[kit]
  return (
    <svg
      viewBox={portrait ? '48 10 224 224' : '0 0 320 315'}
      aria-hidden="true"
      className="engineer"
      fill="none"
      stroke="#112d55"
      strokeWidth="5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {!portrait && <ellipse cx="157" cy="292" rx="128" ry="12" stroke="none" fill="#123d9b" opacity=".45" />}
      <path d="M119 163h84l24 65-7 58H90l1-60Z" fill="#e7f5ff" />
      <path d="M121 181v57h75v-57l19 8 7 97H94l10-98Z" fill={paint} />
      <path d="M120 198h77v31h-77Z" fill="#153561" />
      <path d="M135 213h15m11 0h4" stroke="#6cecd9" />
      <path d="M95 199q-39 2-44 36l41 34 24-36Z" fill="#d3e7f9" />
      <path d="M209 190q45-6 53 35l-36 27-24-13Z" fill="#d3e7f9" />
      {['Spark', 'Cobalt', 'Mint', 'Violet'].includes(kit) ? (
        <>
          <path d="M82 87Q79 39 158 35t80 56l-3 55q-5 36-76 36t-77-38Z" fill="#f9fcff" />
          <path d="M83 125q11 38 77 38t75-37v20q-7 36-76 36t-77-38Z" fill="#bdd8ef" stroke="none" />
          <rect x="66" y="98" width="24" height="46" rx="11" fill={paint} />
          <rect x="230" y="98" width="24" height="46" rx="11" fill={paint} />
          <rect x="95" y="92" width="130" height="63" rx="28" fill="#112d55" />
          <path d="M111 115q4-10 16-10h28" stroke="#285484" />
          {kit === 'Violet' ? (
            <path d="m123 118 12 6-12 6m65-15v16" stroke="#9dffff" strokeWidth="7" />
          ) : (
            <path d="M131 116v13m57-13v13" stroke="#9dffff" strokeWidth="9" />
          )}
          <path d="M151 135q9 9 18 0" stroke="#9dffff" strokeWidth="4" />
          <path d="M77 81Q82 18 160 18t83 63Z" fill={paint} />
          <path d="M193 26q30 20 28 52h20q-5-39-48-52" fill={shadow} stroke="none" />
          <path d="M94 65q6-20 27-27" stroke={light} strokeWidth="7" />
          <path d="m142 65-3-41q0-10 10-10h22q10 0 10 10l-3 41" fill={paint} />
          <path d="m162 27-12 16h10l-3 13 13-17h-10Z" stroke="none" fill="white" />
          <rect x="65" y="72" width="190" height="20" rx="10" fill={paint} />
          <path d="M77 80h148" stroke={light} strokeWidth="3" />
        </>
      ) : (
        <MascotFace kit={kit} paint={paint} light={light} />
      )}
      {!portrait && (
        <>
          <g transform="rotate(-12 155 253)">
            <rect x="89" y="217" width="125" height="79" rx="10" fill="#119a88" />
            <path
              d="M101 231h28v14h38m34-11h-18v28h-42v20h-37m83-5h13m-96-20h13"
              stroke="#86e6be"
              strokeWidth="3"
            />
            <rect x="130" y="235" width="39" height="34" rx="3" fill="#142e50" />
            <path d="M139 242h6M98 240v24" stroke="#ffda77" />
            <circle cx="194" cy="281" r="4" fill="#ffda77" />
          </g>
          <path d="M56 239q-4 29 25 34l14-14-1-17-13-10Z" fill="#fff" />
          <rect x="80" y="231" width="18" height="41" rx="9" fill="#deeffb" />
          <g transform="rotate(18 257 232)">
            <path d="M249 270v-91q-27-22-5-47v23l13 6 12-6v-23q22 25-4 47v91q-8 16-16 0Z" fill="#b6d7f2" />
            <rect x="230" y="215" width="46" height="38" rx="15" fill="#f7fcff" />
            <path d="M253 227h21m-21 12h21" strokeWidth="3" />
          </g>
        </>
      )}
    </svg>
  )
}
