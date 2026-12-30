<script lang="ts">
  import Image from '@master/internal-site/components/Image.svelte'
  import IconPlay from '@master/icons-svelte/native/24/soft/play'
  import { releaseFilm } from '../film'
  import poster from '../../../../assets/images/release-v2/film-poster.jpg'

  /**
   * A poster that becomes the YouTube player in place. Before hydration, or with a modified click,
   * it is a plain link to the video on YouTube.
   */
  let { label }: { label: string } = $props()
  let playing = $state(false)
  const embedUrl = `https://www.youtube-nocookie.com/embed/${releaseFilm.id}?rel=0&playsinline=1&autoplay=1`

  function play(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    playing = true
  }
</script>

<figure class="release-film">
  {#if playing}
    <iframe
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowfullscreen
      class="release-film-media"
      referrerpolicy="strict-origin-when-cross-origin"
      src={embedUrl}
      title={releaseFilm.title}></iframe>
  {:else}
    <a class="release-film-media release-film-poster" href={releaseFilm.watchUrl} onclick={play}>
      <Image alt="" fill sizes="(min-width: 52rem) 45rem, 100vw" src={poster} />
      <span class="release-film-play" aria-hidden="true"><IconPlay size={22} fill="currentColor" /></span>
      <span class="sr-only">{label}: {releaseFilm.title}</span>
    </a>
  {/if}
</figure>

<style>
  .release-film {
    position: relative;
    aspect-ratio: 16 / 9;
    margin-block: var(--line, 2rem);
    overflow: hidden;
    border-radius: var(--ui-radius-xl);
    background-color: oklch(14% 0.004 70);
    box-shadow: 0 0 0 1px var(--ui-line-contour);
  }

  .release-film-media {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    border: 0;
  }

  .release-film-poster {
    display: grid;
    place-items: center;
    color: white;

    & :global(img) {
      outline: 0;
      transition: scale 600ms ease, filter 300ms ease;
    }

    &:hover :global(img) {
      scale: 1.015;
      filter: brightness(1.08);
    }

    &:focus-visible {
      outline: 2px solid var(--ui-surface-ink);
      outline-offset: -4px;
      border-radius: inherit;
    }
  }

  /* One clear-glass disc over the dark poster, below the wordmark so it never covers it. */
  .release-film-play {
    position: relative;
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    margin-top: 32%;
    border-radius: 999px;
    background-color: rgb(255 255 255 / 0.12);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28), 0 0 0 1px rgb(255 255 255 / 0.14), 0 8px 24px -8px rgb(0 0 0 / 0.6);
    backdrop-filter: blur(8px);
    transition: background-color 200ms ease, scale 200ms ease;

    & :global(svg) {
      translate: 1px 0;
    }
  }

  .release-film-poster:is(:hover, :focus-visible) .release-film-play {
    background-color: rgb(255 255 255 / 0.2);
    scale: 1.06;
  }

  @media (prefers-reduced-motion: reduce) {
    .release-film-poster :global(img),
    .release-film-play {
      transition: none;
    }
  }
</style>
