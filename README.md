# DendrOSM <img src="favicon.svg" alt="" width="32" height="32">

Map of OpenStreetMap trees (`natural=tree`, and stumps `natural=tree_stump`), divided by region and designed for data quality control.

<img src="favicon.svg" alt="" width="20" height="20"> **Site**: https://ivanbranco.github.io/tree-osm-qa/

<img src="monumental-trees/favicon.svg" alt="" width="20" height="20"> **World map of monumental trees**: https://ivanbranco.github.io/tree-osm-qa/monumental-trees/

<img src="favicon-inat.svg" alt="" width="20" height="20"> **OSM ↔ iNaturalist matcher tool**

<img src="everydoor/icon.svg" alt="" width="20" height="20"> **Every Door plugin**: https://plugins.every-door.app/dendrosm

![Trees on DendrOSM: lobed and polygonal crowns, trunks, monumental trees with a yellow outline, stumps](docs/img/map-example.png)

*OpenStreetMap and OSM are trademarks of the OpenStreetMap Foundation. DendrOSM is not endorsed by or affiliated with the OpenStreetMap Foundation.*

## What it does

* **Checks the data**: 71 checks on measurements, species and genus names, Wikidata, links and monumental trees. Trees with at least one error have a red outline, and the card explains each error
* **Draws the trees** with their real measurements: crown, trunk, shape according to leaf type, colour according to leaf cycle, plus monumental trees, sacred trees, multiple trunks, ivy and stumps
* **Helps fix the data**: filters by species and by error type, a card with photo and links, opening the tree in iD, JOSM or MapComplete, a one-click fix in JOSM for errors and hints with only one possible fix, downloading the errors as GeoJSON
* **Shows what is missing**: the Completeness tab counts how many trees in view have species or genus, leaf type, leaf cycle, height, circumference, crown diameter, a photo and, for dioecious trees, the sex, and highlights on the map those that lack each one
* **Compares regions**: error ranking, by number or by percentage, and trends over time of errors and number of trees
* **Finds the record trees**: the Record trees tab shows the tallest tree, the thickest trunk, the most slender and the stockiest tree, the widest crown and the oldest tree, for all the loaded regions, for a country, for a region or for a species, each with its top ten; the three tallest can be compared to scale, and the oldest come with what happened in the world that year
* **World map of monumental trees**: all the monumental trees in the world, without the QA part, to share; it also counts how many trees of the Italian MASAF list are already on OpenStreetMap, by region
* **Every Door plugin**: tree species as shortcuts and the crown legend of the map, for mapping trees on the ground with [Every Door](https://every-door.app/)
* In Italian and English; other languages can be added by volunteers ([Translating DendrOSM](docs/translating.md))

## Regions

Italy, Poland, metropolitan France, Spain (in the autonomous communities and cities), the United Kingdom and Ireland (divided into regions), Austria (in the nine Länder), Switzerland (in the seven statistical regions), the states of Washington, Pennsylvania and Arizona in the United States; Portugal, Luxembourg, the Baltic states, Czechia, Slovenia, Croatia, Bosnia and Herzegovina, Serbia, Montenegro, Kosovo, Albania, North Macedonia, Greece, Bulgaria, Romania, Moldova, Iceland, the Faroe Islands, the European microstates (Andorra, Liechtenstein, Malta, Monaco, San Marino, Vatican City), Armenia, Mongolia, Japan, Venezuela, Chile, Senegal, the Falkland Islands and the French Southern and Antarctic Lands (one region each).

A new region can be requested from the menu ("+ Request a new region…") or by clicking an uncovered country on the map. You can also ask for a new region, or for an update of an existing one, by opening a [GitHub issue](https://github.com/ivanbranco/tree-osm-qa/issues/new?template=region.yml).

## Documentation

* [QA checks](docs/check.md): all the checks, with their thresholds and where they come from
* [The map](docs/mappa.md): how trees are drawn, filters, keyboard shortcuts, address parameters and language
* [The tree card](docs/scheda.md): data, photo, errors and hints, Fix with JOSM, the trunk drawings to scale
* [The panel tabs](docs/pannello.md): completeness, record trees, error ranking and trends
* [Data and updates](docs/dati.md): data files, the update Action, the world map and the repository structure
* [Every Door plugin](docs/everydoor.md): installing it, tree types and icons, species and genus shortcuts
* [Detailed drawings](docs/seedthree.md): the SeedThree tree models in the comparison windows, and how their images are made
* [Translating DendrOSM](docs/translating.md): how to translate the site into another language and send the translation

The site is static (GitHub Pages, MapLibre GL JS); data is downloaded from Overpass by GitHub Actions, which are started manually. The checks have automatic tests (`python scripts/test_checks.py`), run at every push that changes `scripts/` and before every data update.

## License and attribution

Data and boundaries © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL. The background of the image above is also © OpenStreetMap contributors.

The reference lists (`scripts/species_list.json` and `scripts/genus_list.json`) are derived from the [List of Species](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dtree/List_of_Species) and [List of Genus, Leaf cycle, Leaf type](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dtree/List_of_Genus,_Leaf_cycle,_Leaf_type) pages of the OpenStreetMap Wiki, licensed under [CC BY-SA 2.0](https://wiki.openstreetmap.org/wiki/Wiki_content_license).

The detailed drawings of the comparison windows (`seedthree/img/`) are renders of the tree models of [SeedThree](https://github.com/SkyeShark/SeedThree) by SkyeShark, licensed under the [MIT License](https://github.com/SkyeShark/SeedThree/blob/main/LICENSE). The idea of using SeedThree comes from the [UrbanEye3D](https://github.com/Zkir/UrbanEye3D) plugin for JOSM.

The list of codes and the data of the monumental trees of Italy (`scripts/masaf_list.json`, `scripts/masaf_trees.json`), used for a check and to show on the monumental trees map the trees not yet on OpenStreetMap, are derived from the MASAF list, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Masaf - Direzione generale dell'economia montana e delle foreste - Difor4 - "dataset AMI - Censimento alberi monumentali d'Italia vs. 11_2024".
