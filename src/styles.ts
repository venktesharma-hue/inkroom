export const presets = [
  { id: "pencil", name: "Pencil Sketch", family: "Graphite" },
  { id: "manga", name: "Manga Artist", family: "Color screentone" },
  { id: "pastel", name: "Oil Pastel", family: "Soft pigment" },
  { id: "crayon", name: "Kid Crayon", family: "Wax on paper" },
  { id: "ink", name: "Fine Ink", family: "Cross-hatching" },
  { id: "water", name: "Watercolor", family: "Pigment wash" },
  { id: "neon", name: "Cyberpunk Neon", family: "Neon rim light" },
  { id: "glass", name: "Stained Glass", family: "Leaded panes" },
  { id: "riso", name: "Risograph Poster", family: "Three-color print" },
  { id: "paper", name: "Cut-Paper Collage", family: "Layered paper" },
  { id: "retro", name: "Retro Game Portrait", family: "16-color pixel art" },
  { id: "stars", name: "Constellation Map", family: "Star chart" },
  { id: "wood", name: "Woodblock Print", family: "Carved grain" },
  { id: "clay", name: "Claymation", family: "Molded relief" },
  { id: "thermal", name: "Thermal Vision", family: "False color" },
  { id: "thread", name: "Embroidered Patch", family: "Thread and twill" },
  { id: "scratch", name: "Scratchboard", family: "White engraving" },
  { id: "vhs", name: "VHS Freeze-Frame", family: "Analog video" },
  { id: "atlas", name: "Topographic Atlas", family: "Contour lines" },
  { id: "cyan", name: "Cyanotype", family: "Prussian blue" },
  { id: "light", name: "Long-Exposure Light Painting", family: "Light trails" },
] as const;
export type Style = (typeof presets)[number]["id"];
export type Controls = {
  style: Style;
  detail: number;
  contrast: number;
  texture?: number;
};
