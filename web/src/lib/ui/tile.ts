// The colours an IconTile (and a Tile with an icon) can have. `primary` and `grey` are the
// app's own; the others tell sections apart, like the tiles on the settings hub. Each colour
// is a pair of tokens in tokens.css: --tile-<colour> and --tile-<colour>-subtle.
export const TILE_COLOURS = ['blue', 'green', 'purple', 'orange', 'pink', 'teal'] as const;

export type TileColour = (typeof TILE_COLOURS)[number];

export type TileTone = 'primary' | 'grey' | TileColour;
