import { renderRelease } from './scenes'
import type { Theme } from '@master/internal-site/demo/illustration-materials.ts'
export default { id: 'tools', render: (theme: Theme) => renderRelease('tools', theme) }
