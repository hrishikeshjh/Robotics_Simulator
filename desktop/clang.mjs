// Freestanding WASM. Clang only sees these virtual files, never the user's home directory.
export async function compile(runClang, headers, board, source) {
  if (!/^[a-z0-9]{1,32}$/i.test(board) || typeof source !== 'string' || source.length > 32000)
    throw Error('Invalid board or sketch length.')
  let errors = ''
  const decoder = new TextDecoder()
  const options = {
    stderr(bytes) {
      if (bytes && errors.length < 3000) errors += decoder.decode(bytes).slice(0, 3000)
    },
  }
  const entry = source + '\nextern "C" void flux_setup(){setup();}\nextern "C" void flux_loop(){loop();}\n'
  const flags = [
    'clang++',
    '-std=c++17',
    '-O1',
    '-fno-exceptions',
    '-fno-rtti',
    '-ffreestanding',
    '-nostdlib',
    '-nostdinc',
    '-Iinclude',
    '-include',
    'Arduino.h',
    '-D' + board.toUpperCase(),
    '-Wl,--no-entry,--export=__wasm_call_ctors,--export=flux_setup,--export=flux_loop,--allow-undefined,--export-memory,--max-memory=16777216',
    'sketch.cpp',
    '-o',
    'sim.wasm',
  ]
  try {
    const files = await runClang(flags, { include: headers, 'sketch.cpp': entry }, options)
    const bytes = files['sim.wasm']
    if (!bytes || bytes.length > 1024 * 1024) throw Error('Invalid simulator output.')
    return bytes
  } catch (e) {
    throw Error(errors || e.message || 'Unable to compile the sketch.')
  }
}
