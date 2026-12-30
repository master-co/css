import { defaultProgram } from './default-program'
import { startGlobalRuntime } from './global-start'

// Unlike `global.min.js`, this script holds the default program, so a page can inline it.
startGlobalRuntime(async () => defaultProgram)
