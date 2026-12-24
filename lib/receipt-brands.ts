export const receiptBrands: Record<string, { name: string; logo: string; color: string; accent: string; detail: string; placeholder: string }> = {
  real_estate: { name: "Famocity Real Estate", logo: "/famocity-real-estate-logo.png", color: "#092f81", accent: "#c5a149", detail: "Property or estate", placeholder: "Property name and location" },
  property_agency: { name: "Famocity Property Agency", logo: "/famocity-property-agency-logo.png", color: "#123970", accent: "#bc9b52", detail: "Property or service", placeholder: "Property, inspection or consultancy" },
  interior_decor: { name: "Famocity Interior Decor", logo: "/famocity-interior-decor-logo.png", color: "#19335b", accent: "#b88b55", detail: "Project or room", placeholder: "Interior project or space" },
  solar_energy: { name: "Famocity Solar Energy", logo: "/famocity-solar-energy.png", color: "#103579", accent: "#d38e2f", detail: "Solar solution", placeholder: "Equipment or service" },
  ouscraft: { name: "Ouscraft Technology Hubs", logo: "/ouscraft-technology-hubs.png", color: "#075897", accent: "#73a72c", detail: "Device or service", placeholder: "Product, model or service" },
  famosave: { name: "Famosave", logo: "/famosave-logo.png", color: "#12604d", accent: "#c5a149", detail: "Savings purpose", placeholder: "Plan or payment purpose" }
};

export function receiptDescription(sector: string, description: string) {
  return sector === "ouscraft" ? description.replace(/^Device or service:\s*/i, "") : description;
}
