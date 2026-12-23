import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { withStylesheetPublicationLock } from '../src/publication-lock'

vi.mock('node:os', { spy: true })

it('locks in the temporary directory when the account has no writable home', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'master-css-lock-')))
  try {
    const home = join(root, 'home')
    const temporary = join(root, 'tmp')
    writeFileSync(home, 'a file, so the cache directory cannot be created')
    mkdirSync(temporary)
    vi.mocked(tmpdir).mockReturnValue(temporary)
    vi.mocked(userInfo).mockReturnValue({ homedir: home, uid: 1234, gid: 1234, username: 'ci', shell: null } as ReturnType<typeof userInfo>)
    await expect(withStylesheetPublicationLock(() => 'published')).resolves.toBe('published')
    expect(existsSync(join(temporary, 'mastercss-1234/cli-publication-lock-v1'))).toBe(true)
    vi.mocked(userInfo).mockImplementation(() => { throw new Error('uv_os_get_passwd returned ENOENT') })
    await expect(withStylesheetPublicationLock(() => 'published')).resolves.toBe('published')
  } finally {
    vi.mocked(tmpdir).mockReset()
    vi.mocked(userInfo).mockReset()
    rmSync(root, { recursive: true, force: true })
  }
})
