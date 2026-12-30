import { renderRelease } from './scenes'
import type { Theme } from '@master/internal-site/demo/illustration-materials.ts'
export default { id: 'tokens', render: (theme: Theme) => renderRelease('tokens', theme) }
