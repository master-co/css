import { chartForms, chartMarkup } from '@master/ui/behaviors/chart-core.js'
import { chartCartesian } from '@master/ui/behaviors/chart-cartesian.js'

/** The forms the blog's charts are drawn in, written by the server. */
chartForms(chartCartesian)

export { chartMarkup }
