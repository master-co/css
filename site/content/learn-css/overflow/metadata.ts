import define from '@master/internal-site/utils/metadata'

export default define({
  title: { absolute: 'How do I keep rounded corners without clipping a shadow?' },
  description: 'Separate the box that paints a shadow from the layer that crops its content, then check every clipping ancestor.',
  category: 'Stacking and clipping',
  order: 4,
  fileURL: import.meta.url
})
