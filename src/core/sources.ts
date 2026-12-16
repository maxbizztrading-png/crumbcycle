export interface Source { title: string; says: string; url: string }
export const SOURCES: Record<string, Source> = {
  "usda-mould": {
    title: "USDA FSIS, Molds on Food",
    says: "When mould growth is heavy, its threads run deep into the food and toxins may have spread through it.",
    url: "https://www.fsis.usda.gov/sites/default/files/media_file/2021-02/Molds_on_Food.pdf"
  },
  water: {
    title: "US FDA, Water Activity in Foods",
    says: "Drying food far enough, and keeping it dry, stops microbes from growing.",
    url: "https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/inspection-technical-guides/water-activity-aw-foods"
  },
  rework: {
    title: "Minnesota Department of Agriculture, Managing Food Allergen Risks",
    says: "Put leftovers that contain allergens back only into the same formulation.",
    url: "https://www.mda.state.mn.us/node/1531"
  },
  toast: {
    title: "Nutrition and Food Sciences Research 9(2), 2022: bakery waste in toast bread",
    says: "Tested 2 to 7% in place of flour and recommended no more than 2% for toast bread.",
    url: "https://nfsr.sbmu.ac.ir/article-1-567-en.pdf"
  },
  nofima: {
    title: "Nofima: crumbles from different bread types in bread and muffins",
    says: "10% of the flour could be replaced without a significant loss of quality. Loaves got smaller and firmer above that.",
    url: "https://nofima.com/publication/10336354/"
  },
  cookies: {
    title: "Guerra-Oliveira et al., Foods 10(4), 2021: waste bread in cookies",
    says: "Cookies with half the flour replaced by milled stale bread did not differ significantly from normal ones in hardness or lightness.",
    url: "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8391544/"
  },
  feed: {
    title: "Indian Journal of Animal Nutrition 41(1), 2024: bakery waste for broilers",
    says: "Trialled bakery waste in place of 5 to 20% of the maize in broiler feed.",
    url: "https://epubs.icar.org.in/index.php/IJAN/article/view/137080"
  },
  flour: {
    title: "Dawn, October 2026: Karachi mill prices",
    says: "Maida left Karachi mills at Rs 167 per kg. This is the starting flour price in the app.",
    url: "https://www.dawn.com/news/2035524"
  },
  climate: {
    title: "US EPA emission factors, 2021 (via Climatiq): bread sent to landfill",
    says: "580 kg CO2e per US short ton, which is 0.64 kg per kg. It describes US landfills, so it is only a rough guide for Karachi.",
    url: "https://www.climatiq.io/data/emission-factor/900c20ba-30dd-4708-92c9-30f3b6c36427"
  }
};
/** kg CO2e per kg of bread kept out of landfill: 580 / 907.18474 */
export const CO2E_PER_KG = 580 / 907.18474;
