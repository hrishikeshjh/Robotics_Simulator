import type { Profile } from './profile'

type Mascot = Profile['mascot']
const humans = {
  Luna: ['#ffcc9e', '#452754', '#8a5688'],
  Kai: ['#cd8254', '#28213f', '#514766'],
  Leo: ['#eead76', '#613b31', '#9c5a36'],
  Zuri: ['#934e38', '#30203a', '#644059'],
} as const
const animals = {
  Mochi: ['#ffc18a', '#fff6e7'],
  Pip: ['#fffafa', '#ffb2cb'],
  Bao: ['#fffffb', '#304462'],
  Scout: ['#ff8842', '#fff2d7'],
} as const

function Eyes({ wink = false }: { wink?: boolean }) {
  return (
    <>
      {[130, 190].map((x) => (
        <g key={x} transform={`translate(${x} 115)`}>
          {wink && x === 190 ? (
            <path d="M-9 3Q0-8 9 3" strokeWidth="7" />
          ) : (
            <>
              <ellipse rx="8" ry="12" fill="#112d55" stroke="none" />
              <circle cx="-2" cy="-5" r="3" fill="white" stroke="none" />
            </>
          )}
          <ellipse
            cx={x < 160 ? -11 : 11}
            cy="17"
            rx="11"
            ry="5"
            fill="#ff7b87"
            opacity=".65"
            stroke="none"
          />
        </g>
      ))}
    </>
  )
}

function Maker({ kit, paint, light }: { kit: keyof typeof humans; paint: string; light: string }) {
  const [skin, hair, shine] = humans[kit]
  return (
    <>
      {kit === 'Luna' &&
        [98, 222].map((x) => (
          <g key={x} transform={`translate(${x} 60)`}>
            <path
              d="M-16 2Q-53 31-27 91L0 112L15 12Z"
              fill={hair}
              transform={x > 160 ? 'scale(-1 1)' : undefined}
            />
            <circle cy="0" r="33" fill={hair} />
            <path d="M-19-8Q-12-22 1-20" stroke={shine} strokeWidth="7" />
            <path d="M-19 24Q0 17 19 24" stroke={paint} strokeWidth="10" />
          </g>
        ))}
      {kit === 'Zuri' && (
        <path
          d="M88 106Q49 85 83 59Q64 28 103 29Q116-2 144 20Q170-1 189 23Q234 9 232 49Q272 57 236 112Z"
          fill={hair}
        />
      )}
      <rect x="79" y="39" width="162" height="130" rx="61" fill={hair} />
      <path d="M97 89Q101 55 160 55T223 89L225 128Q221 173 160 180Q99 173 95 128Z" fill={skin} />
      <path d="M91 114Q70 99 77 128Q80 143 98 142M229 114Q250 99 243 128Q240 143 222 142" fill={skin} />
      {kit === 'Leo' ? (
        <>
          <path
            d="M95 112Q107 142 134 139Q148 123 160 132Q172 123 186 139Q213 142 225 112V144Q219 180 160 188Q101 180 95 144Z"
            fill={hair}
          />
          <path d="M143 149Q160 168 177 149Z" fill="white" strokeWidth="3" />
          <path d="M125 159l7 6m52-1 8-7" stroke={shine} />
        </>
      ) : (
        <path d="M147 140Q160 154 173 140" strokeWidth="5" />
      )}
      <Eyes wink={kit === 'Kai'} />
      {kit === 'Luna' && (
        <>
          <path d="M88 105Q64 29 150 27Q242 16 232 107Q189 96 166 62Q150 88 103 90L92 112Z" fill={hair} />
          <path d="M112 66Q125 47 151 46" stroke={shine} strokeWidth="8" />
          <path d="M196 68l14 11m-7-20 14 11" stroke="#ffe363" strokeWidth="7" />
          <path d="m118 108 5 4m79-4-5 4" strokeWidth="4" />
        </>
      )}
      {kit === 'Kai' && (
        <>
          <path
            d="M91 100L67 76L83 73Q81 37 126 34L116 19Q151 11 172 29Q207 7 227 31L215 38Q248 46 235 98L202 71L190 85L175 63Q159 85 114 87L121 74Z"
            fill={hair}
          />
          <path d="M106 59Q130 40 152 49M189 43L201 39" stroke={shine} strokeWidth="8" />
          <path d="M179 96Q190 88 201 94" stroke={hair} />
          <path d="M85 99Q65 57 106 40" stroke={paint} strokeWidth="10" />
        </>
      )}
      {kit === 'Leo' && (
        <>
          <path d="M87 92Q70 40 115 27Q135 8 194 22Q245 32 233 87L217 90Q172 61 96 96Z" fill={paint} />
          <path d="M104 61Q137 31 192 43" stroke={light} strokeWidth="8" />
          <path d="M85 85Q136 51 229 69L258 83Q254 94 217 91Q172 78 86 100Z" fill={paint} />
          <path d="M114 101l21-4m48 0 21 4" stroke={hair} strokeWidth="7" />
        </>
      )}
      {kit === 'Zuri' && (
        <>
          <path
            d="M82 94Q67 69 96 62Q89 35 125 41Q145 14 162 39Q195 19 202 46Q241 41 235 86Q210 94 195 75Q174 90 157 70Q137 91 117 76Q99 99 82 94Z"
            fill={hair}
          />
          <path d="M99 61Q109 45 121 54M166 55Q181 43 191 55" stroke={shine} strokeWidth="8" />
          <path d="M149 113Q160 106 171 113" strokeWidth="5" />
          {[128, 192].map((x) => (
            <circle key={x} cx={x} cy="115" r="22" stroke="#14213e" fill="#d2fcff" fillOpacity=".16" />
          ))}
          <path d="M201 49l5 11 12 2-9 9 2 12-11-6-11 5 3-12-9-9 12-1Z" fill="#ffdf5a" strokeWidth="3" />
        </>
      )}
      {[84, 236].map((x) => (
        <g key={x}>
          <rect x={x - 12} y="99" width="24" height="43" rx="11" fill={paint} />
          <path d={`M${x} 110v12`} stroke={light} strokeWidth="5" />
        </g>
      ))}
    </>
  )
}
function Critter({ kit, paint }: { kit: keyof typeof animals; paint: string }) {
  const [fur, trim] = animals[kit]
  return (
    <>
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(320 0) scale(-1 1)' : undefined}>
          {kit === 'Bao' ? (
            <circle cx="99" cy="63" r="32" fill={trim} />
          ) : kit === 'Pip' ? (
            <>
              <path d="M107 85Q61 17 93 14Q119 9 137 76" fill={fur} />
              <path d="M98 33l21 41" stroke={trim} strokeWidth="13" />
            </>
          ) : (
            <>
              <path d="M83 108Q71 67 81 26Q87 14 137 61Z" fill={fur} />
              <path d="M94 47L94 78L115 64Z" fill={kit === 'Scout' ? '#513348' : '#ff8992'} stroke="none" />
            </>
          )}
        </g>
      ))}
      <path d="M82 105Q91 49 160 49T238 105Q257 180 160 181Q63 180 82 105Z" fill={fur} />
      {kit === 'Scout' && (
        <path d="M82 101Q114 95 160 144Q206 95 238 101L251 134Q230 174 160 181Q90 174 69 134Z" fill={trim} />
      )}
      {kit === 'Mochi' && (
        <>
          <path d="M139 55l4 16m17-19v25m21-22-4 16" stroke="#db793c" strokeWidth="9" />
          <ellipse cx="160" cy="148" rx="40" ry="25" fill={trim} stroke="none" />
          <path d="M99 130l-29-6m29 17-26 7m148-18 29-6m-29 17 26 7" strokeWidth="4" />
        </>
      )}
      {kit === 'Bao' &&
        [130, 190].map((x) => (
          <ellipse
            key={x}
            cx={x}
            cy="114"
            rx="21"
            ry="25"
            transform={`rotate(${x < 160 ? 30 : -30} ${x} 114)`}
            fill={trim}
            stroke="none"
          />
        ))}
      <Eyes wink={kit === 'Mochi'} />
      <path d="M153 130q7-4 14 0l-7 7Z" fill={kit === 'Pip' ? '#fa89ae' : '#112d55'} strokeWidth="3" />
      <path d="M141 142Q152 154 160 139Q168 154 179 142" strokeWidth="4" />
      {kit === 'Pip' && <path d="M210 65Q175 29 181 74L212 70Q252 99 238 52Z" fill={paint} />}
      {kit === 'Bao' && (
        <path d="M160 60Q124 30 140 22Q161 20 160 60Q168 20 193 33Q204 46 160 60Z" fill="#65ce91" />
      )}
      <path d="M126 175l34 19 34-19-6 28-28-8-28 8Z" fill={paint} />
    </>
  )
}

export function MascotFace({ kit, paint, light }: { kit: Mascot; paint: string; light: string }) {
  if (kit in humans) return <Maker kit={kit as keyof typeof humans} paint={paint} light={light} />
  return <Critter kit={kit as keyof typeof animals} paint={paint} />
}
