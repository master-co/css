# Master CSS 2.0 release artwork

## Direction

The publication is called Fieldwork: a considered journal about spaces, objects and everyday rituals. Pale European white oak, linen, ceramic vessels and natural daylight provide the realistic material reference. Warm brown and sand are the publication's accents; the documentation frames retain the site's neutral Moonstone/Obsidian system.

Keep the work quiet and editorial: strong type hierarchy, generous insets, thin dividers, modest radii and restrained shadows. Avoid dashboard decoration, invented metrics, neon gradients and fake application controls. The opening journal is a working HTML specimen with native navigation and disclosures. Its imagery is generated, and the caption says so.

## Ownership

- `site/content/blog/master-css-v2/stories.ts`: publication copy and photograph metadata shared by the live journal and the drawings.
- `site/content/blog/master-css-v2/examples.ts`: theme definitions and public examples. `releaseTheme` owns the two accents and story inset.
- `site/content/blog/master-css-v2/journal.ts`: the independent responsive specimen, asset/setup guidance and portable explanation.
- `site/content/blog/master-css-v2/components/illustrations/`: the six figures, drawn in the page.
- `site/content/blog/master-css-v2/illustrations.ts`: titles, captions, alt text, the words inside each drawing and portable text equivalents.
- `photography/prompts.json`: image-generation provenance. The article shows the WebP files; the JPEG files are their full-quality sources.

The live journal explicitly supplies its font face, font family, size and line height. It must not inherit its intended typography from the documentation preview. Its only styling dependencies are the public preset and its displayed CSS. The 38rem breakpoint responds to the preview viewport; it is not presented as a preset breakpoint.

## Visual lessons

| Figure | Reader inference |
| --- | --- |
| Anatomy | The condition and the state are frames around the declaration, so both must match before it applies. |
| Tokens | One definition feeds two schemes. The hatching covers the inset itself, from `releaseTheme.inset`. |
| Layers | The utility sits above the component and replaces one declaration of it. |
| Delivery | Each mode generates its rules at one place, and only progressive may do so again in the browser. |
| Tools | The diagnostic names the overridden class, and the safe fix removes it. |
| MCP | Three questions and the server's own replies for the article's theme. `examples.test.ts` compares them. |

The tokens figure deliberately has no photography: only accent color and padding vary or remain invariant.
