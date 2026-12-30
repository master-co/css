# Master CSS 2.0 release artwork

## Direction

The publication is called Fieldwork: a considered journal about spaces, objects and everyday rituals. Pale European white oak, linen, ceramic vessels and natural daylight provide the realistic material reference. Warm brown and sand are the publication's accents; the documentation frames retain the site's neutral Moonstone/Obsidian system.

Keep the work quiet and editorial: strong type hierarchy, generous insets, thin dividers, modest radii and restrained shadows. Avoid dashboard decoration, invented metrics, neon gradients and fake application controls. The opening journal is a working HTML specimen with native navigation and disclosures. Its imagery is generated, and the caption says so.

## Ownership

- `site/content/blog/master-css-v2/stories.ts`: publication copy and photograph metadata shared by the live journal and artwork.
- `site/content/blog/master-css-v2/examples.ts`: theme definitions and public examples. `releaseTheme` owns the two accents and story inset.
- `site/content/blog/master-css-v2/journal.ts`: the independent responsive specimen, asset/setup guidance and portable explanation.
- `scenes.ts` and `illustration.css`: seven paired static illustrations; six technical figures appear in the article. The Fieldwork scene draws the publication outside the working specimen.
- `site/content/blog/master-css-v2/illustrations.ts`: titles, captions, alt text and portable text equivalents.
- `photography/prompts.json`: image-generation provenance. The article shows the WebP files; the JPEG files are their full-quality sources.

The live journal explicitly supplies its font face, font family, size and line height. It must not inherit its intended typography from the documentation preview. Its only styling dependencies are the public preset and its displayed CSS. The 38rem breakpoint responds to the preview viewport; it is not presented as a preset breakpoint.

## Visual lessons

| Figure | Reader inference |
| --- | --- |
| Anatomy | A contiguous class combines a token, selector and media condition; colored leaders identify each part and the corresponding generated CSS. |
| Tokens | Shared definitions feed two schemes. The same inset is measured from each card's actual content edge; ruler widths come from `--spacing-story`. |
| MCP | Alternative local MCP clients connect to the same Master CSS tool contract and project definitions. Lines indicate connections, not an execution sequence or one shared process. |
| Layers | A component supplies the shared link. The utility changes only horizontal padding, with inspection bands distinguishing the measurement from the background. |
| Delivery | Four alternatives occupy separate horizontal paths. Prerender and Progressive both deliver CSS with the HTML. The dashed Progressive branch loads the engine when an uncovered class appears. |
| Tools | A real diagnostic identifies the overridden class. A distinct preview shows the safe replacement; this is not an invented editor interaction. |

Use 720 × 480 logical canvases and export at 2×. Labels must fit without overlap. Render with the illustration helper, which resolves annotation anchors and checks font loading and geometry:

```sh
bun .agents/skills/master-css-doc-illustrations/scripts/render.ts site/assets/images/release-v2/source/tokens.ts site/assets/images/release-v2
```

Change `tokens.ts` to another scene entry to regenerate that pair. Inspect both themes at article size after rendering. Figures scale within the article without a header enlargement control; text descriptions remain independently available on small screens.

## Review decisions

- Replaced the opening static mockup with the actual responsive journal. Three stories expand; local navigation stays inside the specimen.
- Open with a short product promise and the working journal; keep the detailed language walkthrough after the specimen.
- Added explicit type metrics after a standalone comparison found preview-frame inheritance. Public-preset output and live-preview geometry now agree.
- Allowed the masthead and navigation to wrap after a 200% text-size audit exposed clipping that scroll-width checks missed.
- Kept source code and generated CSS behind disclosures so the announcement reads as an article while remaining reproducible.

The tokens figure deliberately has no photography: only accent color and padding vary or remain invariant.
