<script lang="ts">
  import type { SVGAttributes } from 'svelte/elements'

  let { class: className, ...props }: SVGAttributes<SVGSVGElement> = $props()
</script>

<!-- The 20px header uses the small cut. Align the M and allow ascenders and descenders outside its box. -->
<svg {...props} class={className} viewBox="0 -122 549.823087 124" role="img" aria-label="Master CSS">
  <image x="0" y="-122" href="/brand/v2/logo/master-css/master-css-horizontal-small-on-dark.svg" width="549.823087" height="124.256" class="hidden@apply(--site-light)" />
  <image x="0" y="-122" href="/brand/v2/logo/master-css/master-css-horizontal-small-on-light.svg" width="549.823087" height="124.256" class="hidden@apply(--site-dark)" />
</svg>
