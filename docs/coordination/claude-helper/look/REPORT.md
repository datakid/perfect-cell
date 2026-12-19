# Look check at 390, 768 and 1200, light and dark, original beside build (merge head ec16497)

Method: boot sheet, `5 kg + 300 g`, `y = sqrt(9`, `d = 2026-12-31 + 1` on both pages at 390, 768, 1200 wide in light and dark (48 full-page shots, shots.mjs); DOM checks for sideways overflow and tap-target size on six sheets plus a long-name sheet (dom-checks.mjs); text contrast of every text element on six sheets in both themes (contrast.mjs); the Sheets, Export and Share menus opened at 390 and 768 in both themes. Side-by-side images: cmp-*.jpg.

## Differences the board has not named
1. Sheets, Export and Share buttons are 26 px high (56x26, 54x26, 49x26 at 390; 73x26, 71x26, 49x26 at 768). Every control in the original page is 28 px or higher; no other control in the build is lower.
2. The Export and Sheets menus open at the left edge of the editor card (x 15 to 305 at 390) while their buttons sit at the right (x 211 to 360). The menu is not under its button (menu-Export-390-light.jpg).
3. The gutter hint for a syntax error starts with a capital: "Missing )" in the build, "missing )" in the original (error-390-dark). The message under the editor also reads "Missing )" in the build.

## Differences that follow the board
The Sheets, Export and Share row in the editor header; verdict labels (proven exact in place of unproven) and the solid border in place of the dashed one; no "8 of 8 starting points reached this value" line when the method is exact (page 44 px shorter at 390 and 768); date literals underlined dotted with "2026-12-31 read as a date" under the answer; the Insert ) fix button; a warning marker "!" with a cut text ("prise appe…") on a misspelled name (the full text is in the answer panel).

## Checked, no difference
No sideways scrolling in either page on any of the six sheets at 390 and 768; a 40-character unknown name overflows in both pages alike (scroll width 442 at 390) so that is the original's behaviour. All 570 text elements of the build and all 524 of the original have contrast 4.51:1 or more in light and dark. All three menus stay inside the viewport at 390 and 768 in both themes. Layout at 1200 matches the original apart from the items above.
