// Visual-only policy. Motion needed to track fighters, bolts, aim and the
// shrinking safe zone remains continuous in both modes. Reduce the area and
// opacity of transient color overlays, not the information or hazard timing.
export function effectStyle(reduced: boolean) {
  return reduced
    ? {
        zoneFill: "#ac21461c",
        hatchSpacing: 1.1,
        hatchStroke: "#99254299",
        poolFill: "#be344c22",
        castFill: "#ff882218",
        protectionFill: "transparent",
      }
    : {
        zoneFill: "#ac21465c",
        hatchSpacing: 0.55,
        hatchStroke: "#99254288",
        poolFill: "#be344c60",
        castFill: "#ff882245",
        protectionFill: "#ffffff44",
      };
}

// Distinct static outlines remain identifiable in monochrome, irrespective
// of reduced-motion preference. Empty arrays are solid strokes.
export function effectDash(kind: "team" | "dodge" | "cast" | "active") {
  switch (kind) {
    case "team":
      return [0.18, 0.11];
    case "dodge":
      return [0.12, 0.09];
    case "cast":
      return [0.23, 0.14];
    case "active":
      return [];
  }
}
