# TP mody

Mody do World of Tanks od Tejren-Production. Nejjednodušší je nainstalovat je přes TP Mod Manager, kategorie **Tejren-Production**.

World of Tanks mods by Tejren-Production. The easiest way to install them is TP Mod Manager, category **Tejren-Production**.

Neoficiální projekt, není spojený s Wargaming.net. / Unofficial project, not affiliated with Wargaming.net.

## Jak přidat nebo aktualizovat mod

Každý mod má složku `mody/<id>/`:

- `mod.json`: název, popisky (cs + en), kategorie, verze a co mod potřebuje
- jeden soubor `.wotmod`
- `zmeny.md`: `## verze`, pod ní `**Česky**` a `**English**`
- `obrazky/`: screeny ze hry (WEBP, do 1 MB), vypsané v `images` v `mod.json`

Po nahrání do větve `main` GitHub mody sám zkontroluje, novou verzi dá do Releases a přepíše `katalog-v2.json`. Ten ručně neupravuj.

Kontrola předem, nic nemění: `node .github/scripts/katalog.js`

- Každá změna souboru `.wotmod` potřebuje vyšší `version`, stejnou i v `meta.xml` uvnitř modu.
- Popisky a obrázky jde měnit bez zvýšení verze.
- Mod s chybou se nevydá, v katalogu zůstane jeho poslední dobrá verze. Důvod je v záložce Actions.
- Knihovny, které umí TP Mod Manager doinstalovat: OpenWG GameFace, ModsListApi, ModsSettingsApi, GUIFlash.
