# Brand guidelines

![Search-it brand sheet](brand-presentation.jpg)

## The idea

The symbol is a magnifying lens with the shoulders of a shield. Inside are a dot and a hyphen, two characters that decide where a web address leads. The hyphen is also the one in the name.

There is no tick and no padlock. Search-it shows evidence and never says a site is safe, so its logo must not say it either.

## Which file to use

| Use | File |
|---|---|
| Light background | [logo-primary.svg](logo-primary.svg). [logo-light.svg](logo-light.svg) is the same picture |
| Dark background | [logo-dark.svg](logo-dark.svg) |
| One colour, such as a stamp or engraving | [logo-monochrome.svg](logo-monochrome.svg), or [white](logo-monochrome-white.svg) |
| Small or square spaces | [logo-symbol.svg](logo-symbol.svg), or [for dark backgrounds](logo-symbol-dark.svg) |
| App icon | [app-icon.png](app-icon.png), 1024 pixels. Stores round the corners themselves |
| Browser tab | [favicon.ico](favicon.ico), with sizes from 16 to 256 pixels |
| Social profile picture | [social-profile.png](social-profile.png). Its margins allow a round crop |
| Link preview | [social-preview.jpg](social-preview.jpg) |
| README banner | [repository-banner.png](repository-banner.png) |

Prefer SVG. PNG copies with a clear background are beside each logo.

## Space and size

- Keep a third of the logo's height free on every side.
- Smallest full logo: 20 pixels high on screen, 6 mm in print. Below that use the symbol.
- Smallest symbol: 16 pixels. At that size use the favicon, which leaves out the dot.

## Colour

| Name | Value | Use | Contrast |
|---|---|---|---|
| Navy | `#123A6B` | Symbol, buttons, app icon | 11.4:1 with white |
| Ink | `#101C2C` | Text, staff menu | 17.1:1 on white |
| Amber | `#F2B632` | Hyphen on dark, highlights | 6.2:1 on navy |
| Deep amber | `#B36B00` | Hyphen on light | 4.2:1 on white. For shapes and large text, not small text |
| Mist | `#F3F6F8` | Page background | |

Green, orange and red belong to results. Do not use them for the brand.

## Type

Atkinson Hyperlegible Next for text and Atkinson Hyperlegible Mono for web addresses. Both use the SIL Open Font License. The letters in the logo are outlines, so the logo needs no font.

## Do not

- Stretch, tilt, recolour or add effects
- Put the light logo on a dark or busy background
- Retype the name in another typeface
- Add a tick, a padlock or words such as "safe" or "verified"
- Use the logo to suggest that Search-it endorses a website

## Name

Write **Search-it**: capital S, lower-case i, with the hyphen.

## Changing the logo

Every file here, and every app icon, is drawn from [`packages/ui/brand/mark.mjs`](../../packages/ui/brand/mark.mjs). Change that file and run `pnpm brand`. A test fails when the saved files no longer match it.

No trademark search has been done. Have one made before registering the name or logo.
