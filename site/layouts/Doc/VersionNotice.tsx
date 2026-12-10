import { useTranslation } from 'next-i18next'
import { useRouter } from 'next/router'
import { v2Equivalent } from '~/utils/archive'

export default function VersionNotice() {
    const { t } = useTranslation('common')
    const { pathname, locale } = useRouter()
    const { href, declaration } = v2Equivalent(pathname, locale)
    return (
        <aside className="flex flex-wrap:wrap align-items:baseline gap:4|12 mb:30 p:10|14 r:5 f:14 lh:1.5 f:fade-34 f:gray-60@dark bg:rgba(235,187,64,.1) bg:rgba(251,224,157,.08)@dark">
            <span>
                {t('This is the Master CSS v1 documentation.')}
                {declaration && <> {t('In v2, write a native declaration such as')} <code>{declaration}</code></>}
            </span>
            <a href={href}>{t('Read the v2 docs')} →</a>
        </aside>
    )
}
