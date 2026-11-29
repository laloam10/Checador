import type { MetadataRoute } from "next";
import { identidad } from "@/lib/ambiente";

export default function manifest(): MetadataRoute.Manifest {
  const id = identidad();
  return {
    name: id.nombre === "Checador" ? "Checador: registro de jornada" : id.nombre,
    short_name: id.nombreCorto,
    description: "Registra tu entrada y salida y revisa tus horarios.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F5F8EC",
    theme_color: id.color,
    lang: "es-MX",
    icons: [
      { src: id.png(192), sizes: "192x192", type: "image/png" },
      { src: id.png(512), sizes: "512x512", type: "image/png" },
      { src: id.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
