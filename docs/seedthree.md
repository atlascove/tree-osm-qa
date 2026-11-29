[← DendrOSM](../README.md)

# Detailed drawings

The comparison windows ("Trunk comparison" and "Trunk from above" in the [tree card](scheda.md#trunk-comparison), "Top three compared" in [Record trees](pannello.md#top-three-compared)) can show, instead of the schematic drawing, a detailed tree: a model of the species generated with [SeedThree](https://github.com/SkyeShark/SeedThree) and brought to the mapped measurements. The idea comes from the [UrbanEye3D](https://github.com/Zkir/UrbanEye3D) plugin for JOSM, which uses SeedThree for its tree textures.

The same drawings are used by "Typical tree" in the species pages ([Tree card](scheda.md), "Typical sizes"), for the typical tree of the species; the drawing code is in `js/drawing.js`, shared by the map and the species pages.

The drawing is a model of the species, not of the tree: it does not reproduce its real shape (a hollow trunk, a pollarded or broken crown). The texts below the drawing say so.

## In the windows

When at least one tree of the window has a detailed drawing, an icon appears in the header next to ×: a circle cut diagonally, half flat brown and half wood with rings. Pressed (blue border), the window shows the detailed drawing; pressed again, the schematic one. Each window opens schematic: the choice is not remembered, and the `compare=` address parameter opens the schematic drawing. The images are loaded only when the icon is pressed (10–60 KB each); until they arrive, the schematic drawing stays.

* **Trunk comparison** and **the three tallest**: the tree from the side, as tall as `height`, with the crown as wide as `diameter_crown` (without it, the typical crown of the model, and a note says so). The trunk is drawn by the page with the mapped circumference at 1.3 m, the shape of the trunk of the model (narrowing upwards, flaring at the base) and the bark of the species; it is behind the crown, and in front of it below the first branch. The typical tree of the species is drawn in the same way, desaturated and lighter: the same model and height, with the typical circumference (height ÷ the median height/circumference of the species) and the typical crown for that circumference (× the median crown diameter/circumference of the species; for a species without it, the typical crown of the model), and a note gives its crown diameter; when the model cannot represent it (same rules as below), it stays schematic, and so does the typical trunk of all trees (OSM median). The references (person, house, Tower of Pisa) stay as in the schematic drawing. Among the three tallest, a tree without a detailed drawing stays schematic, and a note says so; an estimated trunk is drawn lighter, as in the schematic drawing
* **Trunk from above** and **the three thickest trunks**: the trunk cut at 1.3 m, seen from above, without leaves: the wood-coloured circle is the mapped circumference, and around it the bark of the model below that height (the flare at the base). The three thickest are side by side, at the same scale, each with the outline of its position and its number above, instead of one inside the other
* **The three widest crowns**: the crowns seen from above, side by side at the same scale, with their natural colours and the circle of `diameter_crown` around each

## Which trees

Only the species with a model (the species names that the site groups with them count too; the genus alone does not), currently *Prunus avium*, *Pseudotsuga menziesii*, *Liquidambar styraciflua*, *Liriodendron tulipifera*, *Salix babylonica*, *Malus domestica* and *Platanus occidentalis*. A tree stays schematic, also with the icon pressed, when:

* it has no `height` (side view) or no circumference (trunk seen from above)
* the height is outside 2–120 m, or the crown diameter outside 0.1–4 times the height
* the trunk is stockier than height/circumference 3, or more slender than 50 (the trunk of the model, which the drawn trunk covers)
* the model cannot reach the crown: the variant of its class (see below) is more than 15% narrower or wider, or needed its main branches opened by more than 30° (they would reach the ground), or should be stretched by more than 25% (or narrowed by more than 20%) to match the tree
* the trunk is wider than 5 m (the window draws a width reference behind it), or the tree has the circumference of each trunk in `multi_stemmed=*` (trunk seen from above)

The windows of the errors on the height/circumference ratio follow the same rules: with values the model cannot represent, the icon is not there.

## Images

The images are in `seedthree/img/`, one folder per species, with `manifest.json` (measurements of each image, read by the page). They are not made for each tree but for **variants**: classes of height (steps of ×1.6) and of crown diameter/height (steps of ×1.25), only those used by the trees of the regions and of the monumental trees map, plus the one of the typical tree of each species page (from the medians in `species/records.json`). The page brings the variant to the height of the tree and stretches it to the crown diameter. Each variant has a side image (with a thin trunk: the real one is drawn by the page, so the trunk class is not needed) and an image from above; each species has one image of the trunk cut at 1.3 m and one tile of bark. WebP, quality 60, twice the size shown in the window.

To fit the model to the measurements, `seedthree/bake/bake.js` changes the length of the trunk (height), the length of the main branches and, at their limit, their angle, then the length of the secondary branches (crown width), and the thickness (trunk). The presets of SeedThree are made for one size of tree, so the model is made fuller for taller trees and for crowns wider than the preset (more branches), and twigs and leaves follow the crown width, not the height (otherwise narrow crowns cannot be drawn); the cherry gets more leaves, the weeping willow hanging curtains in proportion to the tree.

### Updating

The images are made locally, on a computer with Node.js and Chrome (or Edge):

```
cd seedthree
npm install
npm run bake
```

`npm run bake` downloads SeedThree at the version written in `seedthree/species.json` (only the code and the textures of the species used, into `seedthree/vendor/`, not in the repository), reads the trees of `data/regions` and `data/world`, draws the variants that are missing, removes those no longer used and rewrites `manifest.json`. Run it again after the data of new regions or new trees of these species, and after regenerating the species pages (their medians can move the typical tree to another variant; until then, "Typical tree" stays schematic): until then, trees that need a variant that does not exist yet stay schematic (the summary of "Update tree data" says how many, see below). At the end it lists the species of SeedThree that have trees in the data but no drawings.

The classes and the limits (steps, height and crown/height limits, the stockiest and the most slender trunk) are written by `bake.mjs` in `manifest.json`, and the page and the summaries of the Actions read them from there, so all of them decide in the same way which variant a tree needs and which trees stay schematic anyway.

* **Adding a species**: add it to `species.json` (Latin name and key of the SeedThree preset), run `npm run bake` and check the drawings before publishing them
* **Changing the version of SeedThree**: change `commit` in `species.json` and run `npm run bake -- --all` (redraws everything); SeedThree is still an alpha version and a new version can change the look of the models

### Checks in the Actions

No Action makes or changes the images; two of them only write a few lines in their summary (`scripts/seedthree_report.py`, which reads the data already in the repository):

* **"Update tree data"**, at the end of every run: how many trees of the species with drawings stay schematic only because the variant of their class has not been prepared yet, per species (with the number of variants), and a reminder to run `npm run bake` again locally. The trees that stay schematic because of the rules above (no height, measurements outside the limits, variants that the model cannot draw) are not counted. The trees are those of all the regions and of the monumental trees map, not only those of the regions updated by that run. With no such tree, there is no line
* **"Update reference lists"**, by itself on the 1st of every month (when started by hand, only with the "Also check the SeedThree species" box ticked): the species of the SeedThree models in its latest version on GitHub that have trees on the site but no drawings yet, with the number of trees (and of those with `height`), or a short line saying there are none; and, for information only, whether SeedThree has a version newer than the one in `species.json` (the drawings stay at that version until it is changed by hand). It downloads only the list of the SeedThree presets and their small files, no textures. The monthly run does only this: the reference lists are updated only when the Action is started by hand

## License

SeedThree © SkyeShark, [MIT License](https://github.com/SkyeShark/SeedThree/blob/main/LICENSE) (copied in `seedthree/img/SeedThree-LICENSE.txt`): the images in `seedthree/img/` are renders of its models, with its bark textures.
