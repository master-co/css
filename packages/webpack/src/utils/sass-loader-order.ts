interface LoaderItem {
  loader: string
  options?: any
}

export function isSassLoader(path: string) {
  return /[/\\]sass-loader[/\\]/.test(path)
}

/**
 * Let the host's Sass loader, with its options and package imports, compile a
 * stylesheet before Master CSS reads it. The original loader stays in front for
 * the entries that Sass cannot compile itself.
 */
export function runAfterSassLoader<T extends LoaderItem>(loaders: readonly T[], stylesheetLoader: string): T[] {
  const sassIndex = loaders.findIndex(({ loader }) => isSassLoader(loader))
  const stylesheetItem = loaders.find(({ loader }) => loader === stylesheetLoader)
  if (sassIndex === -1 || !stylesheetItem) return [...loaders]
  const sass = loaders[sassIndex]
  const beforeSass = loaders.slice(0, sassIndex).filter(({ loader }) => loader !== stylesheetLoader)
  return [
    // css-loader counts the loaders that also apply to `@import` and `composes` targets.
    ...beforeSass.map((item, index) => {
      const importLoaders = Number(item.options?.importLoaders)
      return /[/\\]css-loader[/\\]/.test(item.loader) && importLoaders >= beforeSass.length - index
        ? { ...item, options: { ...item.options, importLoaders: importLoaders + 1 } }
        : item
    }),
    { ...stylesheetItem },
    // A reference in a partial resolves against that partial, which only the map knows.
    typeof sass.options === 'string' ? sass : { ...sass, options: { ...sass.options, sourceMap: true } },
    ...loaders.slice(sassIndex + 1)
  ]
}
