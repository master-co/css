/**
 * Posts first published at master.co, by their slug here with their slug there. Two of them also had addresses on this
 * site that browsers may still redirect to master.co from a permanent cache, so those took a new slug.
 */
export const movedPosts: Record<string, string> = {
  'vite-css-generation': 'bootstrapping-master-css-with-vite',
  'nextjs-progressive-rendering': 'master-css-next',
  'master-css-v2': 'master-css-v2',
  'master-css-v2-2': 'master-css-v2-2',
}
