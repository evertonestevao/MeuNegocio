import type { MetadataRoute } from "next";
import { buildSitemap } from "@/config/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemap();
}
