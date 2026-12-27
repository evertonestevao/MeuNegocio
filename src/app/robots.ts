import type { MetadataRoute } from "next";
import { buildRobots, isIndexable } from "@/config/seo";

export default function robots(): MetadataRoute.Robots {
  return buildRobots(isIndexable());
}
