import {charge,winding} from './transients.ts'
import {defaultModel,parameter} from './electronics.ts'
import {PortHub} from './ports.ts'
import {DigitalChip,digitalKinds} from './digital.ts'
import {logicRail} from './blocks.ts'
import {controllers,controllerType,mappedPin} from './controllers.ts'
import { packVoltage, packChannels } from './pack.ts'
import {Matrix,matrixName} from './matrix.ts'
import {advanceStepper,stepperDriver} from './stepper.ts'
import {Bus} from './bus.ts'
import {boardPins} from './circuit.ts'
import {advanceRover, encoderLevels, pose, sampleWorld, wheelVoltage, type Pose} from './rover.ts'
import {solveBench} from './blockSignals.ts'
import type {Circuit} from './circuit.ts'
import { isLogic, logicLevel, pinout } from './logic.ts'
import { EdgeCapture, PulseGenerator } from './signals.ts'
import type { PinModes } from './circuit.ts'
import {
  gpio,
  analogFraction,
  digitalInput,
  isDHT,
  isAnalog,
  type Device,
  type Target,
  type Motion,
} from './hardware.ts'

// The sketch executes in a separate worker. JSPI suspends the C++ stack for Arduino delays.
export class Hardware {
  devices: Device[]
  target: Target
  pins: Motion = {}
  modes: PinModes = {}
  capture = new EdgeCapture()
  private generator = new PulseGenerator(this.capture)
  motion: Motion = {}
  bus:Bus
  serial = ''
  rx: number[] = []
  stepUntil=0
  us = 0
  triggers: Motion = {}
  pulses: Motion = {}
  targets: Motion = {}
  velocities: Motion = {}
  rover?: Pose
  private sceneSensors(){
    const c=this.circuit, s=this.rover
    if (!c?.course || !s) return
    s.angles={...this.motion}
    sampleWorld(s,c.course)
    if(c.course.manual)return
    for (const d of this.devices){
      if (d.id==='sonar'&&d.model==='HC-SR04')d.value=s.range
      if (d.model==='IR line sensor' && ['line-left','line-right'].includes(d.id)){
        d.value=s.ir[d.id==='line-left'?0:1]*100
        const id=gpio(d.pins[0],this.target)
        if(!['Output','PWM','Servo'].includes(this.modes[id]))this.pins[id]=d.value?(this.target==='uno'?5:3.3):0
      }
    }
  }
  steps:Record<string,number>={}
  private matrices=new Map<string,Matrix>()
  private circuit?:Circuit
  private solved?:ReturnType<typeof solveBench>
  private encoderRoutes = new Map<string, string[]>()
  private captureInput(id: string, time: number, network: ReturnType<typeof solveBench>) {
    if (['Output', 'PWM', 'Servo'].includes(this.modes[id]) || this.bus.claimed.has(id)) return
    const voltage = network.read(id)
    const threshold = this.target === 'uno' ? 2.5 : 1.65
    this.capture.record(id, time, typeof voltage === 'number' ? (voltage >= threshold ? 1 : 0) : null)
  }
  private reconnectEncoders(c: Circuit) {
    const affected = new Set([...this.encoderRoutes.values()].flat())
    for (const terminal of this.encoderRoutes.keys()) delete this.pins[terminal]
    this.encoderRoutes.clear()
    const rover = this.rover
    if (c.course && rover) {
      for (const [wheel, id] of ['U6', 'U7'].entries()) {
        const b = c.blocks?.find(b => b.id === id)
        if (!b || b.name !== 'Rotary Encoder Knob with Push Button' || !defaultModel(b)) continue
        encoderLevels(rover.turns[wheel]).forEach((level, channel) => {
          const terminal = id + ':' + (channel + 1)
          this.pins[terminal] = level * logicRail(c)
          this.encoderRoutes.set(terminal, [])
        })
      }
    }
    if (!affected.size && !this.encoderRoutes.size) return
    const network = this.network()
    if (!network) {
      for (const pin of affected) this.capture.record(pin, this.us, null)
      return
    }
    for (const [terminal, inputs] of this.encoderRoutes) {
      for (const pin of Object.keys(boardPins(this.target))) {
        if (!/^(IO|D|A)\d+$/.test(pin) || network.net(pin) !== network.net(terminal)) continue
        inputs.push(pin)
        affected.add(pin)
      }
    }
    for (const pin of affected) this.captureInput(pin, this.us, network)
  }
  setCircuit(c:Circuit){
    this.circuit=c
    this.ports.update(c)
    this.solved=undefined
    if(c.course){
      this.rover??=pose(c.course)
      this.devices=structuredClone(c.devices??[])
      for(const d of this.devices)if(d.id.startsWith('line-')&&d.model==='IR line sensor'){
        const id=gpio(d.pins[0],this.target)
        if(!['Output','PWM','Servo'].includes(this.modes[id]))delete this.pins[id]
      }
      this.sceneSensors()
    }
    this.reconnectEncoders(c)
    if(this.busOutputs.length)this.syncOutputs()
    this.sampleChips()
  }
  ports=new PortHub()
  private digital=new Map<string,DigitalChip>()
  private chipPins=new Set<string>()
  private sampleChips(){
    const c=this.circuit
    if(!c?.blocks?.some(b=>!b.path&&Object.hasOwn(digitalKinds,b.name)))return
    for(let pass=0;pass<=c.blocks.length;pass++){
      const solved=this.network()!
      const next:Record<string,number>={}
      for(const b of c.blocks){
        if(b.path||!Object.hasOwn(digitalKinds,b.name))continue
        const chip=this.digital.get(b.id)??new DigitalChip()
        this.digital.set(b.id,chip)
        Object.assign(next,chip.sample(b,solved,logicRail(c)))
      }
      const keys=Object.keys(next)
      if(keys.length===this.chipPins.size&&keys.every(p=>this.pins[p]===next[p]))return
      for(const p of this.chipPins)delete this.pins[p]
      Object.assign(this.pins,next)
      this.chipPins=new Set(keys)
      this.solved=undefined
    }
    throw Error('Logic feedback did not settle. Check the digital output connections.')
  }
  private busOutputs:string[]=[]
  private syncOutputs(){
    if(!this.circuit?.blocks?.length)return
    for(const id of this.busOutputs)delete this.pins[id]
    this.solved=undefined
    const values=this.bus.outputs(this.circuit,this.network()!)
    this.busOutputs=Object.keys(values)
    Object.assign(this.pins,values)
    this.solved=undefined
    this.sampleChips()
  }
  private network(){
    if(!this.circuit?.blocks?.length)return
    return this.solved??=solveBench(this.circuit,this.pins,this.modes,this.rover)
  }
  constructor(t: Target, devices: Device[], circuit?:Circuit) {
    this.circuit=circuit
    if(circuit)this.ports.update(circuit)
    this.bus=new Bus(t)
    this.target = t
    this.devices = devices
    if(circuit?.course)this.setCircuit(circuit)
    this.sampleChips()
  }
  private updateLogic() {
    for (const { model, pins } of this.devices) {
      if (!isLogic(model)) continue
      for (const { inputs, output } of pinout(model).gates) {
        const id = gpio(pins[output], this.target)
        if (['Output', 'Servo', 'PWM'].includes(this.modes[id]))
          throw Error(model + ' output conflicts with ' + id + '. Set the board pin to INPUT.')
        const ids = inputs.map((i) => gpio(pins[i], this.target))
        // Do not invent a level for floating inputs or average a pulse train into a bit.
        if (ids.some((pin) => !['Output', 'Pull-up'].includes(this.modes[pin]))) {
          delete this.pins[id]
          this.capture.record(id, this.us, null)
          continue
        }
        const high = logicLevel(
          model,
          ids.map((pin) => this.modes[pin] === 'Pull-up' || !!this.pins[pin]),
        )
        this.pins[id] = high ? (this.target === 'uno' ? 5 : 3.3) : 0
        this.capture.record(id, this.us, high ? 1 : 0)
      }
    }
  }
  private controller(){
    const c=this.circuit
    if(!c?.controller)return
    const b=c.blocks?.find(b=>b.id===c.controller)
    const k=controllerType(b)
    if(!b||!k)throw Error('Check controller pin labels and release manual drives.')
    return {b,k,spec:controllers[k]}
  }
  drive=(kind:number,pin:number,value:number)=>{
    this.setPin(kind,pin,value)
    this.sampleChips()
  }
  private setPin(kind: number, pin: number, value: number) {
    const active=this.controller()
    if(active){
      if(kind>2)throw Error('This controller supports digital I/O and averaged PWM only.')
      if(active.k==='devkit'&&pin>=34&&(kind!==0||value!==1))throw Error('Input-only GPIO '+pin)
      const id=mappedPin(active.b,active.k,pin)
      this.solved=undefined
      if(kind===0){
        this.modes[id]=value===2?'Output':value===3?'Pull-up':'Input'
        if(value===2)this.pins[id]??=0
        else delete this.pins[id]
      }else{
        this.modes[id]=kind===2?'PWM':'Output'
        this.pins[id]=active.spec.rail*(kind===2?Math.min(1,Math.max(0,value/255)):Number(!!value))
      }
      this.capture.record(id,this.us,this.pins[id]===undefined||kind===2?null:this.pins[id]?1:0)
      return
    }
    const esp = this.target === 'esp32'
    if (
      pin < 0 ||
      pin > (esp ? 39 : 19) ||
      (esp && [6, 7, 8, 9, 10, 11, 20, 24, 28, 29, 30, 31, 37, 38].includes(pin))
    )
      throw Error('Unavailable GPIO ' + pin)
    if (esp && pin >= 34 && (kind !== 0 || value === 2)) throw Error('GPIO ' + pin + ' is input only.')
    const id = gpio(pin, this.target),
      high = esp ? 3.3 : 5
    const rising=kind===1&&value===1&&!this.pins[id]
    this.solved=undefined
    if (kind === 0 || kind === 1) this.generator.stop(id)
    if (kind === 0) {
      this.modes[id] = value === 2 ? 'Output' : value === 3 ? 'Pull-up' : 'Input'
      if (value !== 2) delete this.pins[id]
      else this.pins[id] ??= 0
      this.capture.record(id, this.us, value !== 2 ? null : this.pins[id] ? 1 : 0)
      this.updateLogic()
      return
    }
    const duty = kind === 2 ? Math.max(0, Math.min(1, value / 255)) : value
    if (kind === 1 || kind === 2) {
      this.modes[id] = kind === 1 ? 'Output' : 'PWM'
      this.pins[id] = high * duty
      if (kind === 1) this.capture.record(id, this.us, value ? 1 : 0)
      else {
        const period = esp ? 1000 : pin === 5 || pin === 6 ? 1024 : 2040
        this.generator.set(id, this.us, period, period * duty)
      }
    }
    if (kind === 5) {
      this.modes[id] = 'Servo'
      delete this.pins[id]
      this.generator.set(id, this.us, 20000, value)
    }
    this.updateLogic()
    if(kind===3&&this.circuit?.blocks){
     for(const b of this.circuit.blocks)if(b.name==='Servo'&&!b.path&&b.pins.join(' ')==='PWM VCC GND'&&b.drive.every(v=>v===null)){
       const net=this.network()!,v=net.read(b.id+':2')
       if(net.net(id)!==net.net(b.id+':1'))continue
       const ok=typeof v==='number'&&v>=4.5&&v<=6&&net.net(b.id+':3')===net.net('GND')&&net.read(b.id+':3')===0
       this.bus.frame.lcd[b.id]=ok?Math.round(value)+'° commanded':'Check servo power'
       this.bus.dirty=true
     }
    }
    if(rising&&this.circuit?.blocks){
      for(const b of this.circuit.blocks){
        if(b.name===matrixName&&!b.path){
          const driver=this.matrices.get(b.id)??new Matrix()
          this.matrices.set(b.id,driver)
          const frame=driver.clock(b,this.network()!,id)
          if(frame){this.bus.frame.matrix[b.id]=frame;this.bus.dirty=true}
        }
        if(!stepperDriver(b.name)||b.path)continue
        const net=this.network()
        if(net&&net.read(id)===high)this.steps[b.id]=(this.steps[b.id]??0)+advanceStepper(b,this.circuit,net,id)
      }
    }
    for (const d of this.devices) {
      if (d.pins[0] !== pin) continue
      if (d.model === 'HC-SR04' && kind === 1) {
        if (value) this.triggers[pin] = this.us
        else if (pin in this.triggers) {
          if (this.us - this.triggers[pin] >= 10) this.pulses[d.pins[1]] = this.us
          delete this.triggers[pin]
        }
      }
      if (d.model === 'SG90' && kind === 3) this.targets[d.id] = value
      if (d.model === '28BYJ-48' && kind === 4) this.motion[d.id] = (this.motion[d.id] || 0) + value
    }
  }
  sense = (kind: number, pin: number, arg: number) => {
    const active=this.controller()
    if(active&&kind!==8&&kind!==9){
      if(kind!==1&&kind!==2)throw Error('This controller supports GPIO, ADC, averaged PWM and Serial only.')
      const id=mappedPin(active.b,active.k,pin,kind===1)
      const v=this.network()?.read(id)
      if(v==='Conflict')throw Error('Conflicting signals on '+id)
      const volts=typeof v==='number'?v:this.modes[id]==='Pull-up'?active.spec.rail:0
      return kind===1?Math.round(1023*Math.min(1,Math.max(0,volts/active.spec.rail))):Number(volts>=active.spec.rail/2)
    }
    if (kind === 1 && this.target === 'uno' && pin >= 0 && pin <= 5) pin += 14
    if(kind>=20&&kind<=27){
      const net=this.network()
      return this.circuit&&net?this.ports.access(kind,pin,arg,this.circuit,net):kind===22?-1:NaN
    }
    if(kind===17)return this.bus.duration
    if(kind===18){this.bus.period=arg===400000?2.5:10;return 0}
    if(kind>=10&&kind<=16){
      const net=this.network()
      if(!this.circuit||!net)return kind===13?2:0
      const value=this.bus.access(kind,pin,arg,this.us,this.circuit,net,this.rover)
      if(kind===13&&value===0)this.syncOutputs()
      if(kind===13||kind===14)this.bus.capture(this.capture,this.target,this.us,pin,kind===14,kind===13?value===0:value>0)
      return value
    }
    if (kind === 8) return this.rx.length
    if (kind === 9) return this.rx.shift() ?? -1
    const d = this.devices.find((x) => x.pins[kind === 3 ? 1 : 0] === pin)
    if (kind === 2) {
      const input = this.devices.find((x) => x.pins.at(-1) === pin)
      const level = input && digitalInput(input)
      if (level !== undefined) return level
      const id = gpio(pin, this.target)
      if (
        !(id in this.pins) &&
        this.devices.some(
          (d) => isLogic(d.model) && pinout(d.model).gates.some((g) => d.pins[g.output] === pin),
        )
      )
        throw Error(
          'Undefined logic level on ' + id + '. Drive every gate input with a digital output or pull-up.',
        )
      const signal=this.network()?.read(id)
      if(signal==='Conflict')throw Error('Conflicting signals on '+id)
      if(typeof signal==='number')return Number(signal >= (this.target==='uno'?2.5:1.65))
      return this.pins[id] ? 1 : 0
    }
    if (kind === 3) {
      if (!d || !arg || d.model !== 'HC-SR04' || !(pin in this.pulses) || this.us - this.pulses[pin] > 30000)
        return 0
      delete this.pulses[pin]
      const width = Math.round(58 * d.value)
      this.capture.record(gpio(pin,this.target),this.us,1)
      this.capture.record(gpio(pin,this.target),this.us+width,0)
      return width
    }
    if (kind === 1) {
      const esp = this.target === 'esp32'
      const max = esp ? 4095 : 1023
      const stick = this.devices.find((d) => d.model === 'Joystick' && d.pins[1] === pin)
      const device = stick ?? d
      if (!device || !isAnalog(device.model)) {
        const signal=this.network()?.read(gpio(pin,this.target))
        if(signal==='Conflict')throw Error('Conflicting analog signals on pin '+pin)
        return typeof signal==='number'?Math.round(max*Math.max(0,Math.min(1,signal/(esp?3.3:5)))):0
      }
      return Math.round(max * analogFraction(device, this.target, stick ? 1 : 0))
    }
    if (!d || !isDHT(d.model) || d.model !== 'DHT' + arg) return NaN
    return kind === 4 ? d.value : d.humidity
  }
  advance(dt: number) {
    const circuit=this.circuit
    if(circuit?.blocks?.length){
      if(charge(circuit,this.pins,this.modes,dt))this.solved=undefined
      for(const b of circuit.blocks){
        if(b.name==='GPS route replay'&&defaultModel(b)){
          this.ports.meters.set(b.id,(this.ports.meters.get(b.id)??0)+parameter(b)*dt/1e6)
        }
        if(b.name==='Motor winding lab'&&defaultModel(b)){
          const net=this.network()!
          const input=net.read(b.id+':3'),v=net.read(b.id+':1')
          const volts=typeof input==='number'&&input>=2&&typeof v==='number'&&net.net(b.id+':2')===net.net('GND')?v:0
          this.ports.coils.set(b.id,winding(this.ports.coils.get(b.id)?.current??0,volts,parameter(b)===1 ? 0.7 : 24,dt))
        }
      }
    }
    for (const d of this.devices) {
      if (d.model === 'SG90') {
        const angle = this.motion[d.id] ?? 90,
          step = dt * 0.0005
        this.motion[d.id] = angle + Math.max(-step, Math.min(step, (this.targets[d.id] ?? 90) - angle))
      }
      const level = digitalInput(d)
      if (level === undefined) continue
      const id = gpio(d.pins.at(-1)!, this.target)
      if (this.modes[id] === 'Output' || this.modes[id] === 'PWM' || this.modes[id] === 'Servo') continue
      this.capture.record(id, this.us, level)
    }
    const network=this.network()
    if(network&&this.circuit) for(const p of this.circuit.parts){
      if(p.kind!=='wire')continue
      for(const id of [p.a,p.b]){
        if (/^(IO|A|D)\d+$/.test(id)) this.captureInput(id, this.us, network)
      }
    }
    const c=this.circuit
    if(c?.course&&this.rover&&network){
      const edges: { terminal: string; level: number; time: number }[] = []
      advanceRover(this.rover, c.course, wheelVoltage(c, network.read), dt, (wheel, channel, level, time) => {
        const terminal = (wheel ? 'U7:' : 'U6:') + (channel + 1)
        if (this.encoderRoutes.has(terminal)) edges.push({ terminal, level, time })
      }, c.course.pack ? packChannels(c, network.net) : undefined)
      // Edges are emitted per wheel. Replay in time order even if both share a net.
      for (const { terminal, level, time } of edges.sort((a, b) => a.time - b.time)) {
        this.pins[terminal] = level * logicRail(c)
        this.solved = undefined
        for (const pin of this.encoderRoutes.get(terminal)!) {
          this.captureInput(pin, this.us + time, this.network()!)
        }
      }
      this.rover.voltage=packVoltage(c,this.rover)??NaN
      this.sceneSensors()
      this.solved=undefined
    }
    this.generator.advance(this.us, this.us + dt)
    this.us += dt
    for (const d of this.devices) {
      if (d.model === 'RGB LED') {
        const [r, g, b] = d.pins.map((pin) =>
          Math.round((255 * (this.pins[gpio(pin, this.target)] || 0)) / (this.target === 'esp32' ? 3.3 : 5)),
        )
        this.motion[d.id] = (r << 16) | (g << 8) | b
      }
      if (d.model === 'DC motor') {
        const [p, q] = d.pins.map((pin) => this.pins[gpio(pin, this.target)] || 0)
        const rpm = (((q ? -1 : 1) * p) / (this.target === 'esp32' ? 3.3 : 5)) * 240 * (1 - d.value / 100)
        const velocity = this.velocities[d.id] ?? 0
        this.velocities[d.id] = velocity + (rpm - velocity) * (1 - Math.exp(-dt / 110000))
        this.motion[d.id] = (this.motion[d.id] || 0) + this.velocities[d.id] * dt * 0.000006
      }
    }
  }
}
export async function runModel(
  binary: string,
  hw: Hardware,
  paused: () => boolean,
  emit: (data: unknown) => void,
  breakpoint?:()=>void,
) {
  type JSPI = {
    Suspending: new (f: (v: number) => Promise<void>) => WebAssembly.ImportValue
    promising: (f: WebAssembly.ExportValue) => () => Promise<void>
  }
  const api = WebAssembly as unknown as JSPI
  if (!api.Suspending)
    throw Error('This mode needs WebAssembly JSPI (Chrome, Edge, or Brave 137+). Use a Chromium browser or the Simtronix desktop app.')
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  let last = 0
  const wait = async (us: number) => {
    if (!Number.isFinite(us) || us < 0) throw Error('Invalid delay.')
    while (us > 0) {
      while (paused()&&hw.us>=hw.stepUntil) await sleep(10)
      const delta = Math.min(20000, us, paused()?hw.stepUntil-hw.us:Infinity)
      hw.advance(delta)
      us -= delta
      if (hw.us - last >= 16000 || (paused()&&hw.us>=hw.stepUntil)) {
        const elapsed = (hw.us - last) / 1000
        last = hw.us
        emit({
          ms: last / 1000,
          pins: hw.pins,
          modes: hw.modes,
          signals: hw.capture.flush(),
          serial: hw.serial,
          motion: hw.motion,
          rpm: hw.velocities,
          rover: hw.rover,
          steps: hw.steps,
          bus: hw.bus.dirty||hw.ports.dirty?{...hw.bus.frame,ports:hw.ports.frames}:undefined,
        })
        hw.ports.dirty=false
        hw.bus.dirty=false
        hw.serial = ''
        await sleep(elapsed)
      }
    }
  }
  let memory: WebAssembly.Memory
  const put = (s: string) => {
    if (hw.serial.length < 16384) hw.serial += s
  }
  const env = {
    sense: hw.sense,
    drive: hw.drive,
    clock_us: () => hw.us,
    wait_us: new api.Suspending(wait),
    sim_break: new api.Suspending(async (line:number)=>{
      hw.stepUntil=0
      breakpoint?.()
      emit({breakpoint:line,ms:hw.us/1000,pins:hw.pins,modes:hw.modes,signals:hw.capture.flush(),serial:hw.serial,rover:hw.rover})
      hw.serial=''
      last=hw.us
      while(paused()&&hw.us>=hw.stepUntil)await sleep(10)
    }),
    number: (n: number, digits: number) => put(n.toFixed(Math.max(0, Math.min(digits, 8)))),
    message: (address: number) => {
      const bytes = new Uint8Array(memory.buffer)
      let end = address
      while (bytes[end] && end - address < 4096) end++
      put(new TextDecoder().decode(bytes.subarray(address, end)))
    },
  }
  const module = await WebAssembly.compile(Uint8Array.from(atob(binary.trim()), (s) => s.charCodeAt(0)))
  const unsupported = WebAssembly.Module.imports(module).find(
    (i) => i.module !== 'env' || !Object.hasOwn(env, i.name),
  )
  if (unsupported)
    throw Error('Unsupported simulation API: ' + unsupported.name + '. Use Verify for the board build.')
  const instance = await WebAssembly.instantiate(module, { env })
  const ex = instance.exports
  memory = ex.memory as WebAssembly.Memory
  ;(ex.__wasm_call_ctors as () => void)()
  await api.promising(ex.flux_setup)()
  const loop = api.promising(ex.flux_loop)
  while (true) {
    const start = hw.us
    await loop()
    if (hw.us === start) await wait(1000)
  }
}
