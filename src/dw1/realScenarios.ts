import type { NewsTaskInput } from "./types.js";

export type RealSmokeScenario = NewsTaskInput & {
  queries?: string[];
};

export const expandedRealSmokeScenarios = [
  {
    topic: "US dollar moves impact on emerging market currencies",
    region: "Emerging Markets",
    timeRange: "latest",
    reportType: "impact_analysis",
    queries: [
      "US dollar strength impact emerging market currencies latest",
      "USD emerging market FX market reaction latest financial markets"
    ]
  },
  {
    topic: "US Treasury yields impact on global bond markets",
    region: "Global",
    timeRange: "latest",
    reportType: "impact_analysis"
  },
  {
    topic: "Oil prices impact on inflation and airline stocks",
    region: "Global",
    timeRange: "latest",
    reportType: "impact_analysis"
  },
  {
    topic: "Geopolitical tensions impact on gold and safe-haven assets",
    region: "Global",
    timeRange: "latest",
    reportType: "impact_analysis",
    queries: [
      "gold safe haven assets geopolitical tensions market reaction latest",
      "gold prices safe haven demand geopolitical risk latest financial markets"
    ]
  },
  {
    topic: "Mega-cap technology earnings impact on Nasdaq futures",
    region: "US",
    timeRange: "latest",
    reportType: "impact_analysis",
    queries: [
      "mega-cap technology earnings Nasdaq futures market reaction latest",
      "Magnificent Seven earnings impact Nasdaq futures stocks latest"
    ]
  }
] satisfies RealSmokeScenario[];
