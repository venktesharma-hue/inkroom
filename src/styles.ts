export const presets = [
  { id: "pencil", name: "Pencil Sketch", family: "Graphite" },
  { id: "manga", name: "Manga Artist", family: "Color screentone" },
  { id: "pastel", name: "Oil Pastel", family: "Soft pigment" },
  { id: "crayon", name: "Kid Crayon", family: "Wax on paper" },
  { id: "ink", name: "Fine Ink", family: "Cross-hatching" },
  { id: "water", name: "Watercolor", family: "Pigment wash" },
] as const;
export type Style = (typeof presets)[number]["id"];
export type Controls = { style: Style; detail: number; contrast: number };
